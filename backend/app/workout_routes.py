from datetime import date, datetime, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .auth import current_session
from .database import get_db
from .models import DemoSession
from .schemas import ErrorResponse
from .workouts import FeedbackInput, FeedbackResponse, ProgressResponse, get_progress, monday, save_feedback

router = APIRouter(tags=["workouts"], responses={status: {"model": ErrorResponse} for status in (401, 404, 422, 503)})
DB = Annotated[Session, Depends(get_db)]
Owner = Annotated[DemoSession, Depends(current_session)]


@router.post("/workouts/{workout_id}/feedback", response_model=FeedbackResponse)
def post_feedback(workout_id: str, payload: FeedbackInput, owner: Owner, db: DB):
    return save_feedback(db, owner.token_hash, workout_id, payload)


@router.get("/progress", response_model=ProgressResponse)
def progress(owner: Owner, db: DB, week_start: date | None = None, plan_id: UUID | None = None,
             start_date: date | None = None, end_date: date | None = None):
    return get_progress(db, owner.token_hash, week_start or monday(datetime.now(timezone.utc).date()),
                        plan_id=str(plan_id) if plan_id else None, start_date=start_date, end_date=end_date)
