import secrets
from datetime import timedelta, timezone
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import text
from sqlalchemy.orm import Session

from . import repository
from .auth import current_session, hash_token, utc_now
from .database import get_db
from .errors import APIError
from .models import DemoSession
from .schemas import ErrorResponse, ProfileInput, ProfileResponse, SessionResponse

router = APIRouter(responses={status: {"model": ErrorResponse} for status in (401, 404, 422, 503)})
DB = Annotated[Session, Depends(get_db)]
Owner = Annotated[DemoSession, Depends(current_session)]


@router.get("/health")
def health(db: DB):
    db.execute(text("SELECT 1"))
    return {"status": "ok"}


@router.post("/sessions", response_model=SessionResponse, status_code=201)
def create_session(request: Request, db: DB):
    token, now = secrets.token_urlsafe(32), utc_now()
    expires = now + timedelta(days=request.app.state.settings.session_days)
    db.add(DemoSession(token_hash=hash_token(token), created_at=now, expires_at=expires))
    db.commit()
    return SessionResponse(accessToken=token, expiresAt=expires.replace(tzinfo=timezone.utc))


@router.get("/profile", response_model=ProfileResponse)
def get_profile(owner: Owner, db: DB):
    profile = repository.find_profile(db, owner.token_hash)
    if profile is None:
        raise APIError(404, "profile_not_found", "No profile exists for this session.")
    return repository.profile_response(profile)


@router.put("/profile", response_model=ProfileResponse)
def put_profile(payload: ProfileInput, owner: Owner, db: DB):
    return repository.profile_response(repository.save_profile(db, owner.token_hash, payload))


@router.delete("/profile", status_code=204)
def delete_profile(owner: Owner, db: DB):
    profile = repository.find_profile(db, owner.token_hash)
    if profile is None:
        raise APIError(404, "profile_not_found", "No profile exists for this session.")
    repository.remove_profile(db, profile)
    return Response(status_code=204)
