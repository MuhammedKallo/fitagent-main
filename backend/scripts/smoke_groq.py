"""Opt-in live Groq smoke: synthetic adult, temporary SQLite, no secret output.

Run from repo root: python -m backend.scripts.smoke_groq
"""

from dataclasses import replace
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient
from sqlalchemy import select

from backend.app.config import Settings
from backend.app.main import create_app
from backend.app.models import WorkoutPlanRecord


def main() -> int:
    settings = Settings.from_env()
    if not settings.groq_api_key:
        print("SKIP: GROQ_API_KEY is not configured; live Groq connection was not tested.")
        return 0
    # No demo database or real profile is read. Only this synthetic profile is sent
    # through the endpoint, and the agent uses its explicit planning allowlist.
    with TemporaryDirectory(prefix="fitagent-groq-") as directory:
        isolated = replace(settings, database_url=f"sqlite:///{Path(directory) / 'smoke.sqlite3'}")
        with TestClient(create_app(isolated)) as client:
            token = client.post("/sessions").json()["accessToken"]
            headers = {"Authorization": f"Bearer {token}"}
            response = client.put("/profile", headers=headers, json={
                "name": "Demo User", "birthDate": "1990-04-15", "heightCm": 175.5,
                "weightKg": 72.5, "goal": "general_fitness", "additionalGoals": [],
                "level": "beginner", "days": ["mon", "wed"], "durationMinutes": 15,
                "location": "home", "equipment": ["none"], "notes": "",
            })
            assert response.status_code == 200
            response = client.post("/plans/generate", headers=headers, json={"mode": "groq"})
            if response.status_code != 201:
                code = response.json().get("error", {}).get("code", "unknown_error")
                print(f"FAIL: live Groq plan request returned HTTP {response.status_code}, code={code}.")
                return 1
            plan = response.json()
            assert plan["generated_by"] == "llm_agent"
            assert client.get(f"/plans/{plan['id']}", headers=headers).json() == plan
            with client.app.state.database.sessions() as db:
                assert len(db.scalars(select(WorkoutPlanRecord)).all()) == 1
            print(f"PASS: live Groq tools, validation, SQLite and readback; days={len(plan['days'])}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
