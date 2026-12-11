"""Small Groq Chat Completions HTTP adapter. No automatic retries or body logging."""

import json
import logging
import math
import re
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from time import monotonic

import httpx
from fastapi import Request

from .config import Settings
from .errors import APIError

GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"
MAX_RESPONSE_BYTES = 256_000
MAX_ERROR_BYTES = 16_384
logger = logging.getLogger("fitagent.agent")


def _limit_type(body: object) -> tuple[str, str]:
    """Classify explicit provider wording only; never return freeform content.

    Groq's token headers always describe TPM, even on a request-rate error.
    Their presence alone therefore cannot establish the cause of a 429.
    """
    error = body.get("error") if isinstance(body, dict) else None
    if not isinstance(error, dict):
        return "unknown", "unknown"
    allowed = {"tpm": "tpm", "tokens_per_minute": "tpm", "rpm": "rpm", "requests_per_minute": "rpm",
               "tpd": "tpd", "tokens_per_day": "tpd", "rpd": "rpd", "requests_per_day": "rpd"}
    for field in ("limit_type", "type", "code"):
        value = error.get(field)
        if isinstance(value, str) and value.lower() in allowed:
            return allowed[value.lower()], "provider_field"
    message = error.get("message")
    if not isinstance(message, str) or len(message) > 8192:
        return "unknown", "unknown"
    patterns = {"tpm": r"\bTPM\b|\btokens? per minute\b", "rpm": r"\bRPM\b|\brequests? per minute\b",
                "tpd": r"\bTPD\b|\btokens? per day\b", "rpd": r"\bRPD\b|\brequests? per day\b"}
    found = [kind for kind, pattern in patterns.items() if re.search(pattern, message, re.IGNORECASE)]
    return (found[0], "provider_message") if len(found) == 1 else ("multiple", "provider_message") if found else ("unknown", "unknown")


def _retry_after(value: str | None) -> tuple[float | None, str | None]:
    if value is None or len(value) > 128:
        return None, None
    if re.fullmatch(r"\d{1,8}(?:\.\d{1,6})?", value.strip()):
        seconds = float(value.strip())
        return (seconds, None) if math.isfinite(seconds) and seconds <= 604800 else (None, None)
    try:
        when = parsedate_to_datetime(value)
        if when.tzinfo is None:
            return None, None
        when = when.astimezone(timezone.utc)
        return max(0.0, (when - datetime.now(timezone.utc)).total_seconds()), when.isoformat()
    except (ValueError, TypeError, OverflowError):
        return None, None


def _safe_integer(headers, name: str) -> int | None:
    value = headers.get(name, "")
    return int(value) if re.fullmatch(r"\d{1,12}", value) else None


def log_http_error(response: httpx.Response, deadline: float) -> None:
    body = None
    try:
        data = bytearray()
        for chunk in response.iter_bytes():
            if len(data) + len(chunk) > MAX_ERROR_BYTES or monotonic() > deadline:
                break
            data.extend(chunk)
        else:
            body = json.loads(data)
    except (ValueError, TypeError, httpx.HTTPError):
        pass  # Preserve the HTTP error even if its optional diagnostic body fails.
    kind, source = _limit_type(body)
    error = body.get("error", {}) if isinstance(body, dict) else {}
    known_codes = {"rate_limit_exceeded", "tool_use_failed", "json_validate_failed", "context_length_exceeded",
                   "invalid_request_error", "invalid_api_key", "model_not_found", "insufficient_quota"}
    provider_code = "unknown"
    if isinstance(error, dict):
        for field in ("code", "type"):
            if isinstance(error.get(field), str) and error[field] in known_codes:
                provider_code = error[field]
                break
    seconds, when = _retry_after(response.headers.get("retry-after"))
    logger.warning("groq_http_error status=%d limit_type=%s limit_source=%s provider_code=%s retry_after_seconds=%s retry_after_date=%s token_limit=%s token_remaining=%s request_limit=%s request_remaining=%s",
                   response.status_code, kind, source, provider_code, seconds, when,
                   _safe_integer(response.headers, "x-ratelimit-limit-tokens"),
                   _safe_integer(response.headers, "x-ratelimit-remaining-tokens"),
                   _safe_integer(response.headers, "x-ratelimit-limit-requests"),
                   _safe_integer(response.headers, "x-ratelimit-remaining-requests"))


class GroqClient:
    def __init__(self, settings: Settings):
        self.settings = settings

    def complete(self, *, messages: list[dict], tools: list[dict], timeout: float) -> dict:
        if not self.settings.groq_api_key:
            raise APIError(503, "groq_not_configured", "Groq is not configured on the backend.")
        deadline = monotonic() + timeout
        try:
            with httpx.Client(timeout=timeout, follow_redirects=False) as client:
                with client.stream("POST", GROQ_CHAT_URL, headers={
                    "Authorization": f"Bearer {self.settings.groq_api_key}",
                }, json={"model": self.settings.groq_model, "messages": messages,
                         "tools": tools, "tool_choice": "auto", "temperature": 0,
                         "max_completion_tokens": 8192}) as response:
                    # Never expose upstream error bodies, headers or exception strings.
                    if response.status_code != 200:
                        log_http_error(response, deadline)
                    if response.status_code == 429:
                        raise APIError(429, "groq_rate_limited", "Groq quota or rate limit reached.")
                    if response.status_code in (401, 403):
                        raise APIError(503, "groq_auth_failed", "Groq authentication is unavailable.")
                    if response.status_code in (408, 504):
                        raise APIError(504, "groq_timeout", "Groq request timed out.")
                    if response.status_code != 200:
                        raise APIError(502, "groq_unavailable", "Groq could not complete the request.")
                    data = bytearray()
                    for chunk in response.iter_bytes():
                        if monotonic() > deadline:
                            raise APIError(504, "groq_timeout", "Groq request timed out.")
                        data.extend(chunk)
                        if len(data) > MAX_RESPONSE_BYTES:
                            raise APIError(502, "groq_invalid_response", "Groq response was invalid.")
                    body = json.loads(data)
                    choice = body["choices"][0]
                    if not isinstance(choice, dict):
                        raise ValueError
                    if choice.get("finish_reason") == "length":
                        logger.warning("groq_output_truncated max_completion_tokens=8192")
                        raise APIError(502, "groq_output_truncated", "Groq output reached its token limit.")
                    message = choice["message"]
                    if not isinstance(message, dict):
                        raise ValueError
                    return message
        except httpx.TimeoutException:
            raise APIError(504, "groq_timeout", "Groq request timed out.") from None
        except httpx.HTTPError:
            raise APIError(502, "groq_unavailable", "Groq could not complete the request.") from None
        except (ValueError, KeyError, IndexError, TypeError):
            raise APIError(502, "groq_invalid_response", "Groq response was invalid.") from None


def get_groq_client(request: Request) -> GroqClient:
    return GroqClient(request.app.state.settings)
