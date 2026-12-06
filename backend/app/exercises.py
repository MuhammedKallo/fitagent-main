"""Validated, immutable catalog and deterministic search shared by HTTP and future tools."""

import json
from pathlib import Path
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, field_validator, model_validator

CATALOG_PATH = Path(__file__).resolve().parents[1] / "data" / "exercises.json"

Difficulty = Literal["beginner", "intermediate", "advanced"]
Location = Literal["home", "gym"]
Equipment = Literal["dumbbell", "resistance_band", "mat", "kettlebell", "pull_up_bar", "bench", "jump_rope"]
SearchEquipment = Equipment | Literal["none", "gym"]
Goal = Literal["lose_weight", "build_muscle", "gain_strength", "endurance", "flexibility", "general_fitness"]
ExerciseType = Literal["strength", "cardio", "mobility"]
MuscleGroup = Literal["quadriceps", "hamstrings", "glutes", "calves", "chest", "back", "shoulders", "biceps", "triceps", "core", "hips"]
MovementTag = Literal["squat", "lunge", "hip_hinge", "hip_extension", "push", "pull", "knee_flexion", "knee_extension", "calf_raise", "rotation", "anti_rotation", "brace", "carry", "jump", "step", "march", "stretch", "balance"]


class Exercise(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=True)

    id: str = Field(pattern=r"^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$", min_length=3, max_length=80)
    name_tr: str = Field(min_length=2, max_length=100)
    name_en: str = Field(min_length=2, max_length=100)
    muscle_groups: tuple[MuscleGroup, ...] = Field(min_length=1)
    difficulty: Difficulty
    required_equipment: tuple[Equipment, ...]
    locations: tuple[Location, ...] = Field(min_length=1)
    exercise_type: ExerciseType
    movement_tags: tuple[MovementTag, ...] = Field(min_length=1)
    instructions_tr: str = Field(min_length=12, max_length=300)
    instructions_en: str = Field(min_length=12, max_length=300)

    @field_validator("name_tr", "name_en", "instructions_tr", "instructions_en")
    @classmethod
    def no_blank_text(cls, value: str) -> str:
        if not value.strip() or value != value.strip():
            raise ValueError("Text must not be blank or padded")
        return value

    @field_validator("muscle_groups", "required_equipment", "locations", "movement_tags")
    @classmethod
    def unique_items(cls, value: tuple[str, ...]) -> tuple[str, ...]:
        if len(value) != len(set(value)):
            raise ValueError("List entries must be unique")
        return value


CATALOG_ADAPTER = TypeAdapter(list[Exercise])
LEVEL_RANK = {"beginner": 0, "intermediate": 1, "advanced": 2}


class SearchCriteria(BaseModel):
    """Validate Python callers as strictly as REST callers."""

    model_config = ConfigDict(extra="forbid")
    location: Location | None = None
    level: Difficulty | None = None
    equipment: list[SearchEquipment] | None = None
    muscle_groups: list[MuscleGroup] | None = None
    avoid_movement_tags: list[MovementTag] | None = None
    goal: Goal | None = None
    limit: int = Field(default=20, ge=1, le=50)

    @field_validator("limit", mode="before")
    @classmethod
    def integer_limit(cls, value: object) -> object:
        if type(value) is not int:
            raise ValueError("limit must be an integer")
        return value

    @model_validator(mode="after")
    def coherent_equipment(self):
        if self.equipment is not None:
            if len(self.equipment) != len(set(self.equipment)):
                raise ValueError("equipment entries must be unique")
            if ("none" in self.equipment or "gym" in self.equipment) and len(self.equipment) > 1:
                raise ValueError("none or gym cannot be combined with physical equipment")
        return self


def load_catalog(path: Path = CATALOG_PATH) -> tuple[Exercise, ...]:
    """Read and validate once at application startup; fail visibly on bad data."""
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        catalog = CATALOG_ADAPTER.validate_python(raw)
        if not 40 <= len(catalog) <= 60:
            raise ValueError(f"Expected 40–60 exercises, got {len(catalog)}")
        ids = [item.id for item in catalog]
        if len(ids) != len(set(ids)):
            raise ValueError("Exercise IDs must be unique")
        return tuple(catalog)
    except (OSError, UnicodeError, json.JSONDecodeError, ValueError) as exc:
        raise ValueError(f"Invalid exercise catalog at {path}: {exc}") from exc


def _goal_score(item: Exercise, goal: Goal | None) -> int:
    """A small preference score; it never changes eligibility."""
    if goal in ("lose_weight", "endurance"):
        return int(item.exercise_type == "cardio") * 2 + int("march" in item.movement_tags or "step" in item.movement_tags)
    if goal in ("build_muscle", "gain_strength"):
        return int(item.exercise_type == "strength") * 2 + int(
            "squat" in item.movement_tags or "hip_hinge" in item.movement_tags or "pull" in item.movement_tags
        )
    if goal == "flexibility":
        return int(item.exercise_type == "mobility") * 2 + int("stretch" in item.movement_tags)
    if goal == "general_fitness":
        return {"strength": 2, "cardio": 1, "mobility": 0}[item.exercise_type]
    return 0


def search_exercises(
    catalog: tuple[Exercise, ...],
    *,
    location: Location | None = None,
    level: Difficulty | None = None,
    equipment: list[SearchEquipment] | None = None,
    muscle_groups: list[MuscleGroup] | None = None,
    avoid_movement_tags: list[MovementTag] | None = None,
    goal: Goal | None = None,
    limit: int = 20,
) -> list[Exercise]:
    """Apply hard filters, then goal preference and stable ID tie-break.

    equipment=None means exploratory/unfiltered. []/['none']/['gym'] mean no
    demonstrated physical equipment. The profile's gym marker grants none.
    This function does not infer restrictions from free-text notes.
    """
    SearchCriteria(location=location, level=level, equipment=equipment,
                   muscle_groups=muscle_groups, avoid_movement_tags=avoid_movement_tags,
                   goal=goal, limit=limit)
    available = None if equipment is None else set(equipment) - {"none", "gym"}
    wanted_muscles = set(muscle_groups or ())
    avoided = set(avoid_movement_tags or ())

    eligible = [item for item in catalog
                if (location is None or location in item.locations)
                and (level is None or LEVEL_RANK[item.difficulty] <= LEVEL_RANK[level])
                and (available is None or set(item.required_equipment) <= available)
                and (not wanted_muscles or bool(wanted_muscles.intersection(item.muscle_groups)))
                and not avoided.intersection(item.movement_tags)]
    return sorted(eligible, key=lambda item: (-_goal_score(item, goal), item.id))[:limit]


def candidate_summaries(items: list[Exercise]) -> list[dict[str, object]]:
    """Compact, safe candidate facts for a future agent tool; no model call here."""
    return [{"id": item.id, "name_en": item.name_en, "muscle_groups": list(item.muscle_groups),
             "difficulty": item.difficulty, "required_equipment": list(item.required_equipment),
             "movement_tags": list(item.movement_tags)} for item in items]
