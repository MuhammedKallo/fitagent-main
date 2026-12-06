"""Small Groq Chat Completions HTTP adapter. No automatic retries or body logging."""

import json
from time import monotonic

import httpx
from fastapi import Request

from .config import Settings
from .errors import APIError

GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions"
MAX_RESPONSE_BYTES = 256_000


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
                    message = body["choices"][0]["message"]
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
