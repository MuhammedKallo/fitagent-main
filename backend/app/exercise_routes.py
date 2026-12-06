"""Public catalog query; no session or profile dependency."""

from typing import Annotated

from fastapi import APIRouter, Query, Request
from pydantic import BaseModel, Field

from .errors import APIError
from .exercises import (
    Difficulty, Equipment, Exercise, Goal, Location, MovementTag, MuscleGroup,
    SearchEquipment, search_exercises,
)
from .schemas import ErrorResponse

router = APIRouter(tags=["exercises"], responses={422: {"model": ErrorResponse}})


class ExerciseSearchResponse(BaseModel):
    items: list[Exercise]
    count: int


@router.get("/exercises", response_model=ExerciseSearchResponse)
def list_exercises(
    request: Request,
    location: Location | None = None,
    level: Difficulty | None = None,
    equipment: Annotated[list[SearchEquipment] | None, Query()] = None,
    muscle_groups: Annotated[list[MuscleGroup] | None, Query()] = None,
    avoid_movement_tags: Annotated[list[MovementTag] | None, Query()] = None,
    goal: Goal | None = None,
    limit: Annotated[int, Query(ge=1, le=50)] = 20,
    ids: Annotated[list[Annotated[str, Field(pattern=r"^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$")]] | None, Query(max_length=50)] = None,
) -> ExerciseSearchResponse:
    try:
        catalog = request.app.state.catalog
        if ids is not None:
            wanted = set(ids)
            catalog = tuple(item for item in catalog if item.id in wanted)
        items = search_exercises(catalog, location=location, level=level,
                                 equipment=equipment, muscle_groups=muscle_groups,
                                 avoid_movement_tags=avoid_movement_tags, goal=goal, limit=limit)
    except ValueError as exc:
        raise APIError(422, "validation_error", str(exc)) from exc
    return ExerciseSearchResponse(items=items, count=len(items))
