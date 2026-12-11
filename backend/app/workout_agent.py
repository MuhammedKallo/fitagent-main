"""Bounded local tool loop; profile constraints always come from the server."""

import hashlib
import json
import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from time import monotonic
from typing import Callable, Literal
from uuid import uuid4

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from .errors import APIError
from .exercises import Exercise, MuscleGroup, search_exercises
from .groq_client import GroqClient
from .plans import (PlanGenerationError, PlanIssue, PlanValidationResult, WorkoutPlan,
                    create_workout_schedule, validate_workout_plan)
from .schemas import ProfileInput

PROMPT_VERSION = "workout-agent-v1"
PROMPT_PATH = Path(__file__).resolve().parents[1] / "prompts" / "workout_agent_v1.txt"
MAX_MODEL_CALLS = 12
MAX_TOOL_CALLS = 20
MAX_PLAN_ATTEMPTS = 3
MAX_AGENT_SECONDS = 120
logger = logging.getLogger("fitagent.agent")


def compact_json(value: object) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def configure_agent_logging() -> None:
    """Make the allowlisted demo events visible under the standard uvicorn CLI."""
    logger.setLevel(logging.INFO)
    if not logger.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(name)s %(message)s"))
        logger.addHandler(handler)


class Arguments(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class SearchArguments(Arguments):
    muscle_groups: list[MuscleGroup] = Field(default_factory=list, max_length=11)
    limit: int = Field(default=50, ge=1, le=50)


class ScheduleArguments(Arguments):
    candidate_ids: list[str] = Field(min_length=3, max_length=50)


class ValidateArguments(Arguments):
    plan: WorkoutPlan


class ProgressArguments(Arguments):
    pass  # Owner, plan version and date range are supplied exclusively by the server.


class AgentRevisionDecision(Arguments):
    decision: Literal["keep", "revise"]
    history_token: str
    plan: WorkoutPlan | None = None


@dataclass
class RevisionContext:
    current_plan: WorkoutPlan
    get_progress: Callable[[], dict]


class ToolFunction(Arguments):
    name: str = Field(max_length=80)
    arguments: str = Field(max_length=64_000)


class ToolCall(Arguments):
    id: str = Field(min_length=1, max_length=128)
    type: Literal["function"]
    function: ToolFunction


TOOL_ARGUMENTS = {
    "search_exercises": SearchArguments,
    "create_workout_schedule": ScheduleArguments,
    "validate_workout_plan": ValidateArguments,
}
TOOL_DESCRIPTIONS = {
    "search_exercises": "Find eligible exercises under fixed server profile constraints; optionally narrow muscle groups.",
    "create_workout_schedule": "Run the Python planner on distinct IDs previously returned by search_exercises.",
    "validate_workout_plan": "Independently validate a complete draft against the server profile and full catalog.",
}


def tool_schemas(revision: bool = False) -> list[dict]:
    arguments = dict(TOOL_ARGUMENTS)
    descriptions = dict(TOOL_DESCRIPTIONS)
    if revision:
        arguments["get_workout_progress"] = ProgressArguments
        descriptions["get_workout_progress"] = "Read server-scoped structured workout feedback. No identity/date parameters. Call this first."
    return [{"type": "function", "function": {
        "name": name, "description": descriptions[name],
        "parameters": schema.model_json_schema(),
    }} for name, schema in arguments.items()]


def planning_context(profile: ProfileInput, avoided: list[str]) -> dict:
    # Deliberate allowlist. No name, DOB, measurements, notes or bearer/session ID.
    return {"goal": profile.goal, "level": profile.level, "days": profile.days,
            "duration_minutes": profile.duration_minutes, "location": profile.location,
            "equipment": profile.equipment, "avoid_movement_tags": avoided}


def _failure(code: str, status: int = 502) -> APIError:
    return APIError(status, code, "The workout agent could not produce a valid plan.")


def generate_agent_plan(profile: ProfileInput, catalog: tuple[Exercise, ...], *,
                        avoid_movement_tags: list[str], client: GroqClient,
                        timeout_seconds: float, revision: RevisionContext | None = None,
                        prompt_override: Path | None = None) -> WorkoutPlan | AgentRevisionDecision:
    prompt_path = prompt_override or (PROMPT_PATH if revision is None else PROMPT_PATH.with_name("workout_revision_v1.txt"))
    prompt_version = PROMPT_VERSION if revision is None else "workout-revision-v1"
    if prompt_override:
        prompt_version = prompt_override.stem.replace('_', '-')
    arguments_by_name = dict(TOOL_ARGUMENTS)
    if revision:
        arguments_by_name["get_workout_progress"] = ProgressArguments
    context = {"planning_data": planning_context(profile, avoid_movement_tags),
               "plan_schema": WorkoutPlan.model_json_schema()}
    if revision:
        context.update(current_plan=revision.current_plan.model_dump(mode="json"),
                       decision_schema=AgentRevisionDecision.model_json_schema())
    messages = [
        {"role": "system", "content": prompt_path.read_text(encoding="utf-8")},
        {"role": "user", "content": compact_json(context)},
    ]
    started = monotonic()
    plan_id, created_at = str(uuid4()), datetime.now(timezone.utc)
    issued_ids: set[str] = set()
    completed_tools: set[str] = set()
    call_ids: set[str] = set()
    reviewed: dict[str, PlanValidationResult] = {}
    attempts = tool_count = submissions = 0
    history_data = None
    logger.info("agent_start prompt=%s", prompt_version)

    def stamp(plan: WorkoutPlan) -> WorkoutPlan:
        # No model-controlled DB identity, timestamps or provenance.
        return plan.model_copy(update={"id": plan_id, "created_at": created_at,
                                       "generated_by": "llm_agent"})

    def assess(value: object) -> tuple[WorkoutPlan | None, PlanValidationResult]:
        nonlocal attempts
        try:
            plan = stamp(WorkoutPlan.model_validate(value))
            fingerprint = json.dumps(plan.model_dump(mode="json", exclude={"id", "created_at"}), sort_keys=True)
        except ValidationError:
            plan = None
            fingerprint = json.dumps(value, sort_keys=True)
        digest = hashlib.sha256(fingerprint.encode()).hexdigest()
        if digest not in reviewed:
            if attempts >= MAX_PLAN_ATTEMPTS:
                raise _failure("agent_attempt_limit", 422)
            attempts += 1
        # Always run validation again, including when the model already used the
        # validator tool with the identical draft. Never trust its claimed result.
        checked = (validate_workout_plan(plan, profile, catalog, avoid_movement_tags=avoid_movement_tags)
                   if plan is not None else PlanValidationResult(False, (PlanIssue("invalid_plan_schema", "plan"),)))
        reviewed[digest] = checked
        logger.info("agent_validation valid=%s attempt=%d", checked.valid, attempts)
        if not checked.valid and attempts >= MAX_PLAN_ATTEMPTS:
            raise _failure("agent_attempt_limit", 422)
        return plan, checked

    def execute(name: str, arguments: Arguments) -> dict:
        nonlocal history_data
        if name == "get_workout_progress":
            history_data = revision.get_progress()
            return history_data
        if revision and history_data is None:
            raise _failure("agent_history_required", 422)
        if name == "search_exercises":
            items = search_exercises(catalog, location=profile.location, level=profile.level,
                                     equipment=profile.equipment, goal=profile.goal,
                                     avoid_movement_tags=avoid_movement_tags,
                                     muscle_groups=arguments.muscle_groups, limit=arguments.limit)
            issued_ids.update(item.id for item in items)
            # Eligibility is already enforced server-side. Only facts needed to
            # choose a diverse subset are sent; names/instructions/equipment and
            # repeated level facts do not need to consume model tokens.
            return {"items": [{"id": item.id, "muscle_groups": list(item.muscle_groups),
                               "exercise_type": item.exercise_type, "movement_tags": list(item.movement_tags)}
                              for item in items]}
        if name == "create_workout_schedule":
            ids = arguments.candidate_ids
            if len(ids) != len(set(ids)) or not set(ids) <= issued_ids:
                raise _failure("agent_invalid_tool_request")
            subset = tuple(item for item in catalog if item.id in ids)
            try:
                plan = create_workout_schedule(profile, subset, avoid_movement_tags=avoid_movement_tags)
            except PlanGenerationError:
                return {"error": {"code": "insufficient_exercises"}}
            # Pydantic restores omitted optional None fields for both validators
            # and API responses. Keep every actual prescription and day total.
            return {"plan": stamp(plan).model_dump(mode="json", exclude_none=True)}
        # Only a validated allowlisted name can reach this branch.
        _, checked = assess(arguments.plan.model_dump(mode="json"))
        return {"valid": checked.valid, "errors": [{"code": issue.code, "field": issue.field}
                                                    for issue in checked.errors]}

    for model_count in range(1, MAX_MODEL_CALLS + 1):
        remaining = MAX_AGENT_SECONDS - (monotonic() - started)
        if remaining <= 0:
            raise _failure("agent_timeout", 504)
        logger.info("agent_request call=%d forwarded_tool_results=%d", model_count,
                    sum(message["role"] == "tool" for message in messages))
        reply = client.complete(messages=messages, tools=tool_schemas(revision is not None), timeout=min(timeout_seconds, remaining))
        if monotonic() - started > MAX_AGENT_SECONDS:
            raise _failure("agent_timeout", 504)
        if not isinstance(reply, dict):
            raise _failure("groq_invalid_response")
        raw_calls = reply.get("tool_calls")
        if raw_calls:
            if not isinstance(raw_calls, list):
                raise _failure("agent_invalid_tool_request")
            if tool_count + len(raw_calls) > MAX_TOOL_CALLS:
                raise _failure("agent_tool_limit")
            # Validate the envelope before appending anything to the conversation.
            try:
                calls = [ToolCall.model_validate(raw) for raw in raw_calls]
            except ValidationError:
                raise _failure("agent_invalid_tool_request") from None
            messages.append({"role": "assistant", "content": None,
                             "tool_calls": [call.model_dump() for call in calls]})
            for call in calls:  # Intentionally sequential, even for a batch response.
                tool_count += 1
                name = call.function.name
                if name not in arguments_by_name or call.id in call_ids:
                    raise _failure("agent_invalid_tool_request")
                call_ids.add(call.id)
                try:
                    raw_arguments = json.loads(call.function.arguments)
                    arguments = arguments_by_name[name].model_validate(raw_arguments)
                except (ValueError, TypeError):
                    raise _failure("agent_invalid_tool_request") from None
                logger.info("agent_tool name=%s count=%d attempt=%d", name, tool_count, attempts)
                result = execute(name, arguments)
                logger.info("agent_tool_executed name=%s", name)
                completed_tools.add(name)
                messages.append({"role": "tool", "tool_call_id": call.id,
                                 "content": compact_json(result)})
            continue

        submissions += 1
        content = reply.get("content")
        try:
            value = json.loads(content) if isinstance(content, str) and len(content) <= 64_000 else None
        except ValueError:
            value = None
        if revision:
            try:
                decision = AgentRevisionDecision.model_validate(value)
            except ValidationError:
                raise _failure("agent_invalid_revision", 422) from None
            if history_data is None or decision.history_token != history_data["history_token"]:
                raise _failure("agent_history_required", 422)
            if decision.decision == "keep":
                if decision.plan is not None:
                    raise _failure("agent_invalid_revision", 422)
                logger.info("agent_revision_decision decision=keep")
                return decision
            value = decision.plan.model_dump(mode="json") if decision.plan else None
        plan, checked = assess(value)
        if checked.valid and completed_tools == set(arguments_by_name):
            logger.info("agent_complete models=%d tools=%d attempts=%d prompt=%s",
                        model_count, tool_count, attempts, prompt_version)
            return decision.model_copy(update={"plan": plan}) if revision else plan
        if submissions >= MAX_PLAN_ATTEMPTS:
            raise _failure("agent_attempt_limit", 422)
        # Do not echo freeform model text, invalid inputs, or reasoning.
        logger.info("agent_repair submission=%d attempt=%d", submissions, attempts)
        messages.append({"role": "assistant", "content": "{}"})
        messages.append({"role": "user", "content": compact_json({
            "repair_required": True,
            "errors": [issue.code for issue in checked.errors],
            "required_tools_remaining": sorted(set(arguments_by_name) - completed_tools),
        })})
    raise _failure("agent_model_limit")
