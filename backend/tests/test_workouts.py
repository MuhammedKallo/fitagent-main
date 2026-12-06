from concurrent.futures import ThreadPoolExecutor
from datetime import date, timedelta
from urllib.parse import quote

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import inspect, select

from backend.app.auth import hash_token
from backend.app.config import Settings
from backend.app.main import create_app
from backend.app.models import WorkoutFeedbackRecord
from backend.app.workouts import list_workout_history


@pytest.fixture
def settings(tmp_path):
    return Settings(database_url=f"sqlite:///{tmp_path / 'feedback.sqlite3'}")


@pytest.fixture
def client(settings):
    with TestClient(create_app(settings)) as client:
        yield client


def owner(client):
    token = client.post('/sessions').json()['accessToken']
    headers = {'Authorization': f'Bearer {token}'}
    response = client.put('/profile', headers=headers, json=dict(
        name='Demo User', birthDate='1990-04-15', heightCm=175.5, weightKg=72.5,
        goal='general_fitness', additionalGoals=[], level='beginner', days=['mon', 'wed'],
        durationMinutes=30, location='home', equipment=['none'], notes=''))
    assert response.status_code == 200
    return headers


@pytest.fixture
def setup(client):
    headers = owner(client)
    plan = client.post('/plans/generate', headers=headers).json()
    progress = client.get('/progress', headers=headers, params={'plan_id': plan['id']}).json()
    return headers, plan, progress


def submit(client, headers, identifier, **patch):
    return client.post(f'/workouts/{quote(identifier, safe="")}/feedback', headers=headers, json={
        'status': 'completed', 'difficulty': 3, 'pain_reported': False, 'note': 'Synthetic workout note.', **patch})


def test_feedback_upsert_edit_and_weekly_ratio(client, setup):
    headers, plan, progress = setup
    assert (progress['planned'], progress['completed'], progress['skipped'], progress['unmarked'], progress['completion_rate']) == (2, 0, 0, 2, 0)
    monday, wednesday = progress['workouts']
    first = submit(client, headers, monday['workout_id'])
    assert first.status_code == 200
    assert first.json()['difficulty'] == 3
    repeat = submit(client, headers, monday['workout_id'])
    assert repeat.status_code == 200 and repeat.json()['created_at'] == first.json()['created_at']
    assert submit(client, headers, wednesday['workout_id'], status='skipped', difficulty=None).status_code == 200
    data = client.get('/progress', headers=headers, params={'plan_id': plan['id']}).json()
    assert (data['completed'], data['skipped'], data['unmarked'], data['completion_rate']) == (1, 1, 0, .5)
    edited = submit(client, headers, monday['workout_id'], status='skipped', pain_reported=True, difficulty=5, note='Edited synthetic note.')
    assert edited.status_code == 200 and edited.json()['pain_reported'] is True
    data = client.get('/progress', headers=headers, params={'plan_id': plan['id']}).json()
    assert (data['completed'], data['skipped'], data['completion_rate']) == (0, 2, 0)
    assert len(data['history']) == 2
    with client.app.state.database.sessions() as db:
        assert len(db.scalars(select(WorkoutFeedbackRecord)).all()) == 2


@pytest.mark.parametrize('patch', [
    {'difficulty': 0}, {'difficulty': 6}, {'difficulty': 1.5}, {'difficulty': '3'}, {'difficulty': True},
    {'status': 'pending'}, {'pain_reported': 'yes'}, {'note': 'x' * 501}, {'session_hash': 'forged'},
])
def test_invalid_feedback_never_persists(client, setup, patch):
    headers, _, progress = setup
    response = submit(client, headers, progress['workouts'][0]['workout_id'], **patch)
    assert response.status_code == 422
    assert response.json()['error']['code'] == 'validation_error'
    with client.app.state.database.sessions() as db:
        assert db.scalars(select(WorkoutFeedbackRecord)).all() == []


def test_weeks_and_plan_versions_are_distinct(client, setup):
    headers, plan, progress = setup
    first = progress['workouts'][0]
    assert submit(client, headers, first['workout_id']).status_code == 200
    next_week = date.fromisoformat(progress['week_start']) + timedelta(days=7)
    second_progress = client.get('/progress', headers=headers, params={'plan_id': plan['id'], 'week_start': str(next_week)}).json()
    assert second_progress['completed'] == 0 and second_progress['unmarked'] == 2
    second = second_progress['workouts'][0]
    assert second['workout_id'] != first['workout_id']
    assert submit(client, headers, second['workout_id'], status='skipped').status_code == 200
    other_plan = client.post('/plans/generate', headers=headers).json()
    other_progress = client.get('/progress', headers=headers, params={'plan_id': other_plan['id']}).json()
    assert other_progress['completed'] == 0 and other_progress['planned'] == 2
    assert other_progress['workouts'][0]['workout_id'] != first['workout_id']
    # Without plan_id the latest applicable version is selected, not summed with the old version.
    default = client.get('/progress', headers=headers).json()
    assert default['plan_id'] == other_plan['id'] and default['planned'] == 2
    assert len(default['history']) == 1  # Next week's record is outside the default range.
    with client.app.state.database.sessions() as db:
        assert len(db.scalars(select(WorkoutFeedbackRecord)).all()) == 2


def test_owner_isolation_and_history_service_date_range(client, setup):
    a, plan, progress = setup
    b = owner(client)
    workout = progress['workouts'][0]
    assert submit(client, a, workout['workout_id']).status_code == 200
    assert submit(client, b, workout['workout_id']).status_code == 404
    assert client.get('/progress', headers=b, params={'plan_id': plan['id']}).status_code == 404
    assert client.get('/progress', headers=b).json()['history'] == []
    with client.app.state.database.sessions() as db:
        digest = hash_token(a['Authorization'][7:])
        when = date.fromisoformat(workout['workout_date'])
        history = list_workout_history(db, digest, when, when)
        assert len(history) == 1 and history[0].workout_id == workout['workout_id']
        assert list_workout_history(db, digest, when + timedelta(days=1), when + timedelta(days=1)) == []
        assert list_workout_history(db, hash_token(b['Authorization'][7:]), when, when) == []
    assert client.get('/progress').status_code == 401
    assert client.post(f"/workouts/{workout['workout_id']}/feedback", json={'status': 'completed', 'pain_reported': False}).status_code == 401


def test_bad_identifiers_dates_and_ranges(client, setup):
    headers, plan, progress = setup
    week = date.fromisoformat(progress['week_start'])
    for identifier in ['bad', f"{plan['id']}:tue:{week + timedelta(days=1)}", f"{plan['id']}:mon:{week + timedelta(days=1)}",
                       f"{plan['id']}:mon:{week - timedelta(days=7)}", f"{plan['id']}:mon:2026-02-30"]:
        assert submit(client, headers, identifier).status_code == 422
    for params in [
        {'week_start': str(week + timedelta(days=1))}, {'week_start': 'bad'},
        {'start_date': '2026-12-05', 'end_date': '2026-12-01'},
        {'start_date': '2020-01-01', 'end_date': '2026-01-01'},
    ]:
        assert client.get('/progress', headers=headers, params=params).status_code == 422


def test_no_plan_has_null_rate_and_no_automatic_skips(client, setup):
    empty_headers = owner(client)
    data = client.get('/progress', headers=empty_headers).json()
    assert data['planned'] == 0 and data['completion_rate'] is None and data['plan_id'] is None
    headers, plan, progress = setup
    before = date.fromisoformat(progress['week_start']) - timedelta(days=7)
    data = client.get('/progress', headers=headers, params={'plan_id': plan['id'], 'week_start': str(before)}).json()
    assert data['planned'] == 0 and data['completion_rate'] is None
    future = before + timedelta(days=14)
    data = client.get('/progress', headers=headers, params={'plan_id': plan['id'], 'week_start': str(future)}).json()
    assert data['unmarked'] == 2 and data['skipped'] == 0


def test_parallel_duplicate_submission_is_one_row(client, setup):
    headers, _, progress = setup
    identifier = progress['workouts'][0]['workout_id']
    with ThreadPoolExecutor(max_workers=2) as pool:
        replies = list(pool.map(lambda _: submit(client, headers, identifier), range(2)))
    assert all(reply.status_code == 200 for reply in replies)
    with client.app.state.database.sessions() as db:
        assert len(db.scalars(select(WorkoutFeedbackRecord)).all()) == 1


def test_additive_bootstrap_and_restart_preserve_existing_records(client, settings, setup):
    headers, plan, progress = setup
    # Simulate the previous schema: only the newly introduced, still empty table is absent.
    WorkoutFeedbackRecord.__table__.drop(client.app.state.database.engine)
    client.app.state.database.prepare()
    client.app.state.database.prepare()
    assert 'workout_feedback' in inspect(client.app.state.database.engine).get_table_names()
    assert client.get('/profile', headers=headers).status_code == 200
    assert client.get(f"/plans/{plan['id']}", headers=headers).status_code == 200
    assert submit(client, headers, progress['workouts'][0]['workout_id']).status_code == 200
    with TestClient(create_app(settings)) as restarted:
        data = restarted.get('/progress', headers=headers, params={'plan_id': plan['id']}).json()
        assert data['completed'] == 1 and len(data['history']) == 1
