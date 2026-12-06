"""Plan rules, independent validation and session-owned SQLite persistence."""

from copy import deepcopy

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from backend.app.config import Settings
from backend.app.exercises import load_catalog
from backend.app.main import create_app
from backend.app.models import WorkoutPlanRecord
from backend.app.plans import (PlanGenerationError, create_workout_schedule,
                               validate_workout_plan)
from backend.app.schemas import ProfileInput


@pytest.fixture
def profile_data():
    return dict(name="Demo Kullanıcı", birthDate="1990-04-15", heightCm=175.5,
                weightKg=72.5, goal="general_fitness", additionalGoals=[],
                level="beginner", days=["wed", "mon"], durationMinutes=30,
                location="home", equipment=["none"], notes="No structured restrictions here.")


@pytest.fixture
def profile(profile_data):
    return ProfileInput.model_validate(profile_data)


@pytest.fixture(scope="module")
def catalog():
    return load_catalog()


@pytest.fixture
def settings(tmp_path):
    return Settings(database_url=f"sqlite:///{tmp_path / 'plans.sqlite3'}")


@pytest.fixture
def client(settings):
    with TestClient(create_app(settings)) as test_client:
        yield test_client


def owner(client, profile_data=None):
    token = client.post("/sessions").json()["accessToken"]
    headers = {"Authorization": f"Bearer {token}"}
    if profile_data is not None:
        assert client.put("/profile", headers=headers, json=profile_data).status_code == 200
    return headers


def codes(result):
    return {issue.code for issue in result.errors}


def draft(plan):
    return deepcopy(plan.model_dump(mode="json"))


def test_deterministic_days_and_recomputed_duration(profile, catalog):
    first = create_workout_schedule(profile, catalog)
    second = create_workout_schedule(profile, tuple(reversed(catalog)))
    assert [day.model_dump() for day in first.days] == [day.model_dump() for day in second.days]
    assert [day.day for day in first.days] == ["mon", "wed"]
    assert first.generated_by == "rule_based"
    assert validate_workout_plan(first, profile, catalog).valid
    for day in first.days:
        assert len(day.exercises) >= 3
        assert day.estimated_total_seconds <= profile.duration_minutes * 60
        assert [exercise.order for exercise in day.exercises] == list(range(1, len(day.exercises) + 1))


@pytest.mark.parametrize("equipment,location", [(["none"], "home"), (["dumbbell"], "home"), (["gym"], "gym")])
def test_plan_respects_equipment_and_location(profile_data, catalog, equipment, location):
    profile = ProfileInput.model_validate({**profile_data, "equipment": equipment, "location": location,
                                           "durationMinutes": 15})
    plan = create_workout_schedule(profile, catalog)
    assert validate_workout_plan(plan, profile, catalog).valid
    known = {item.id: item for item in catalog}
    available = set(equipment) - {"none", "gym"}
    assert all(set(known[item.exercise_id].required_equipment) <= available
               for day in plan.days for item in day.exercises)


def test_insufficient_catalog_and_avoided_tags_do_not_relax(profile, catalog):
    with pytest.raises(PlanGenerationError) as exc:
        create_workout_schedule(profile, tuple())
    assert exc.value.code == "insufficient_exercises"
    with pytest.raises(PlanGenerationError):
        create_workout_schedule(profile, catalog[:2])
    plan = create_workout_schedule(profile, catalog, avoid_movement_tags=["squat", "push"])
    assert validate_workout_plan(plan, profile, catalog,
                                 avoid_movement_tags=["squat", "push"]).valid
    known = {item.id: item for item in catalog}
    assert all(not {"squat", "push"}.intersection(known[item.exercise_id].movement_tags)
               for day in plan.days for item in day.exercises)


@pytest.mark.parametrize("mutation,expected", [
    (lambda p: p["days"][0]["exercises"][0].update(exercise_id="fake_exercise"), "unknown_exercise"),
    (lambda p: p["days"][0].update(estimated_total_seconds=1), "duration_mismatch"),
    (lambda p: p["days"][0]["exercises"][0].update(sets=0), "invalid_sets"),
    (lambda p: p["days"][0]["exercises"][0].update(repetitions=0), "invalid_repetitions"),
    (lambda p: p["days"][0]["exercises"][0].update(rest_seconds=-1), "invalid_rest"),
    (lambda p: p["days"][0]["exercises"][0].update(order=2), "invalid_exercise_order"),
    (lambda p: p["days"].pop(), "missing_day"),
    (lambda p: p["days"].append(deepcopy(p["days"][0])), "duplicate_day"),
    (lambda p: p["days"][0]["exercises"][0].update(duration_seconds=60), "invalid_prescription"),
])
def test_validator_rejects_invalid_drafts(profile, catalog, mutation, expected):
    plan = draft(create_workout_schedule(profile, catalog))
    mutation(plan)
    assert expected in codes(validate_workout_plan(plan, profile, catalog))


def test_validator_recomputes_overrun_and_checks_catalog_restrictions(profile, catalog):
    known = {item.id: item for item in catalog}
    base = draft(create_workout_schedule(profile, catalog))
    overrun = deepcopy(base)
    for item in overrun["days"][0]["exercises"]:
        item["sets"] = 6
        item["duration_seconds"] = 600
        item["repetitions"] = None
        item["rest_seconds"] = 300
    assert "duration_exceeded" in codes(validate_workout_plan(overrun, profile, catalog))

    equipment = next(item for item in catalog if item.required_equipment and "home" in item.locations
                     and item.difficulty == "beginner")
    wrong_equipment = deepcopy(base)
    wrong_equipment["days"][0]["exercises"][0]["exercise_id"] = equipment.id
    assert "equipment_mismatch" in codes(validate_workout_plan(wrong_equipment, profile, catalog))
    advanced = next(item for item in catalog if item.difficulty == "advanced")
    wrong_level = deepcopy(base)
    wrong_level["days"][0]["exercises"][0]["exercise_id"] = advanced.id
    assert "level_mismatch" in codes(validate_workout_plan(wrong_level, profile, catalog))
    gym_only = next(item for item in catalog if item.locations == ("gym",))
    wrong_location = deepcopy(base)
    wrong_location["days"][0]["exercises"][0]["exercise_id"] = gym_only.id
    assert "location_mismatch" in codes(validate_workout_plan(wrong_location, profile, catalog))
    avoided = known[base["days"][0]["exercises"][0]["exercise_id"]].movement_tags[0]
    restricted = deepcopy(base)
    restricted["avoid_movement_tags"] = [avoided]
    assert "avoided_movement" in codes(validate_workout_plan(restricted, profile, catalog,
                                                              avoid_movement_tags=[avoided]))


def test_api_generate_read_persist_and_keep_old_plan(client, settings, profile_data):
    headers = owner(client, profile_data)
    first = client.post("/plans/generate", headers=headers)
    assert first.status_code == 201
    plan = first.json()
    assert plan["generated_by"] == "rule_based" and plan["goal"] == "general_fitness"
    assert [day["day"] for day in plan["days"]] == ["mon", "wed"]
    assert client.get(f"/plans/{plan['id']}", headers=headers).json() == plan
    second = client.post("/plans/generate", headers=headers, json={"avoid_movement_tags": ["squat"]})
    assert second.status_code == 201 and second.json()["id"] != plan["id"]
    assert client.get(f"/plans/{plan['id']}", headers=headers).json() == plan
    with client.app.state.database.sessions() as db:
        assert len(db.scalars(select(WorkoutPlanRecord)).all()) == 2
    with TestClient(create_app(settings)) as restarted:
        assert restarted.get(f"/plans/{plan['id']}", headers=headers).json() == plan


def test_api_requires_profile_and_isolates_sessions(client, profile_data):
    a = owner(client, profile_data)
    b = owner(client)
    assert client.post("/plans/generate", headers=b).json()["error"]["code"] == "profile_not_found"
    plan_id = client.post("/plans/generate", headers=a).json()["id"]
    assert client.get(f"/plans/{plan_id}", headers=b).status_code == 404
    assert client.get(f"/plans/{plan_id}").status_code == 401
    assert client.post("/plans/generate").status_code == 401
    assert client.get("/plans/not-a-uuid", headers=a).status_code == 422


def test_api_does_not_save_invalid_or_insufficient_plan(client, profile_data, monkeypatch):
    headers = owner(client, profile_data)
    client.app.state.catalog = tuple()
    response = client.post("/plans/generate", headers=headers)
    assert response.status_code == 422 and response.json()["error"]["code"] == "insufficient_exercises"
    client.app.state.catalog = load_catalog()
    original = create_workout_schedule

    def broken(*args, **kwargs):
        plan = original(*args, **kwargs)
        plan.days[0].exercises[0].exercise_id = "fake_exercise"
        return plan

    monkeypatch.setattr("backend.app.plan_routes.create_workout_schedule", broken)
    response = client.post("/plans/generate", headers=headers)
    assert response.status_code == 422 and response.json()["error"]["code"] == "invalid_plan"
    assert {field["code"] for field in response.json()["error"]["fields"]} >= {"unknown_exercise"}
    with client.app.state.database.sessions() as db:
        assert db.scalars(select(WorkoutPlanRecord)).all() == []


@pytest.mark.parametrize("body", [
    {"avoid_movement_tags": ["unknown"]},
    {"avoid_movement_tags": ["push", "push"]},
    {"avoid_movement_tags": "push"},
    {"unexpected": 1},
])
def test_api_rejects_invalid_constraints(client, profile_data, body):
    headers = owner(client, profile_data)
    response = client.post("/plans/generate", headers=headers, json=body)
    assert response.status_code == 422
    with client.app.state.database.sessions() as db:
        assert db.scalars(select(WorkoutPlanRecord)).all() == []


def test_openapi_documents_plan_routes(client):
    paths = client.get("/openapi.json").json()["paths"]
    assert "post" in paths["/plans/generate"]
    assert "get" in paths["/plans/{plan_id}"]
