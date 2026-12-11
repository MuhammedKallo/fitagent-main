"""Revision tests: fake Groq messages, real tools, transactions and temporary SQLite."""
import json
from datetime import datetime, timezone
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from threading import Barrier

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from backend.app.config import Settings
from backend.app.groq_client import get_groq_client
from backend.app.main import create_app
from backend.app.models import PlanState, PlanVersion, WorkoutFeedbackRecord, WorkoutPlanRecord
from backend.app.errors import APIError
from backend.app.plans import PlanIssue, PlanValidationResult

DEMO_PROFILE = dict(name="Demo User", birthDate="1990-04-15", heightCm=175.5, weightKg=72.5,
                    goal="general_fitness", additionalGoals=[], level="beginner", days=["mon", "wed", "fri"],
                    durationMinutes=45, location="home", equipment=["dumbbell", "mat"], notes="PRIVATE PROFILE NOTE")


def tool_result(messages, name):
    names = {call['id']: call['function']['name'] for message in messages for call in message.get('tool_calls', [])}
    return next(json.loads(message['content']) for message in reversed(messages)
                if message['role'] == 'tool' and names[message['tool_call_id']] == name)


class FakeRevision:
    def __init__(self, mode='revise', barrier=None, before_final=None):
        self.mode, self.barrier, self.before_final = mode, barrier, before_final
        self.requests = []
        self.draft = None

    def complete(self, *, messages, tools, timeout):
        self.requests.append(deepcopy(messages))
        step = len(self.requests)
        def call(name, args):
            return {'tool_calls': [{'id': f'call_{step}', 'type': 'function', 'function': {'name': name, 'arguments': json.dumps(args)}}]}
        if step == 1:
            if self.barrier:
                self.barrier.wait(timeout=10)
            if self.mode == 'bypass':
                return {'content': json.dumps({'decision': 'keep', 'history_token': 'invented', 'plan': None})}
            return call('get_workout_progress', {'owner': 'forged'} if self.mode == 'bad_args' else {})
        history = tool_result(messages, 'get_workout_progress')
        if self.mode == 'keep':
            return {'content': json.dumps({'decision': 'keep', 'history_token': history['history_token'], 'plan': None})}
        if step == 2:
            return call('search_exercises', {'limit': 50})
        if step == 3:
            return call('create_workout_schedule', {'candidate_ids': [item['id'] for item in tool_result(messages, 'search_exercises')['items']]})
        if step == 4:
            self.draft = tool_result(messages, 'create_workout_schedule')['plan']
            if self.mode == 'unchanged':
                self.draft = json.loads(messages[1]['content'])['current_plan']
            else:
                for day in self.draft['days']:
                    day['exercises'][0]['sets'] = max(1, day['exercises'][0]['sets'] - 1)
                    total = day['warmup_seconds'] + day['cooldown_seconds']
                    for index, item in enumerate(day['exercises']):
                        movement = item['repetitions'] * 4 if item.get('repetitions') is not None else item['duration_seconds']
                        total += item['sets'] * movement + (item['sets'] - (index == len(day['exercises']) - 1)) * item['rest_seconds']
                    day['estimated_total_seconds'] = total
            return call('validate_workout_plan', {'plan': self.draft})
        if self.before_final:
            callback, self.before_final = self.before_final, None
            callback()
        if self.mode == 'invalid':
            self.draft['days'][0]['exercises'][0]['exercise_id'] = f'unknown_{step}'
        return {'content': json.dumps({'decision': 'revise', 'history_token': history['history_token'], 'plan': self.draft})}


@pytest.fixture
def client(tmp_path):
    with TestClient(create_app(Settings(database_url=f"sqlite:///{tmp_path / 'revision.sqlite3'}"))) as client:
        yield client


def make_owner(client):
    headers = {'Authorization': f"Bearer {client.post('/sessions').json()['accessToken']}"}
    assert client.put('/profile', headers=headers, json=DEMO_PROFILE).status_code == 200
    return headers


@pytest.fixture
def setup(client):
    headers = make_owner(client)
    plan = client.post('/plans/generate', headers=headers).json()
    progress = client.get('/progress', headers=headers, params={'plan_id': plan['id']}).json()
    for index, workout in enumerate(progress['workouts'][:2]):
        assert client.post(f"/workouts/{workout['workout_id']}/feedback", headers=headers, json={
            'status': 'completed' if index == 0 else 'skipped', 'difficulty': 5 if index == 0 else None,
            'pain_reported': False, 'note': 'PRIVATE FEEDBACK NOTE'}).status_code == 200
    return headers, plan, progress


def install(client, fake):
    client.app.dependency_overrides[get_groq_client] = lambda: fake


def test_real_history_tool_keep_and_privacy(client, setup):
    headers, plan, _ = setup
    fake = FakeRevision('keep')
    install(client, fake)
    result = client.post(f"/plans/{plan['id']}/revise", headers=headers)
    assert result.status_code == 200 and result.json()['decision'] == 'keep'
    history = tool_result(fake.requests[-1], 'get_workout_progress')
    weekday = datetime.now(timezone.utc).weekday()
    assert (history['completed'], history['skipped'], history['unmarked']) == (1, int(weekday >= 2), int(weekday >= 4))
    assert history['average_difficulty'] == 5 and history['plan_id'] == plan['id']
    transcript = json.dumps(fake.requests)
    for secret in ('PRIVATE PROFILE NOTE', 'PRIVATE FEEDBACK NOTE', 'Demo User', '1990-04-15', headers['Authorization'][7:]):
        assert secret not in transcript
    with client.app.state.database.sessions() as db:
        assert len(db.scalars(select(WorkoutPlanRecord)).all()) == 1


def test_revision_diff_old_records_and_idempotent_replay(client, setup):
    headers, old, _ = setup
    fake = FakeRevision()
    install(client, fake)
    response = client.post(f"/plans/{old['id']}/revise", headers=headers)
    assert response.status_code == 200, response.text
    result = response.json()
    new = result['plan']
    assert result['decision'] == 'revise' and new['id'] != old['id'] and new['generated_by'] == 'llm_agent'
    assert result['previous_plan_id'] == old['id']
    assert any(change['field'] == 'sets' and change['after'] < change['before'] for change in result['changes'])
    assert client.get(f"/plans/{old['id']}", headers=headers).json() == old
    assert client.get(f"/plans/{new['id']}/version", headers=headers).json()['previous_plan_id'] == old['id']
    assert client.get(f"/plans/{old['id']}/version", headers=headers).json()['is_active'] is False
    assert len(client.get('/progress', headers=headers, params={'plan_id': old['id']}).json()['history']) == 2
    repeated = client.post(f"/plans/{old['id']}/revise", headers=headers).json()
    assert repeated['replayed'] is True and repeated['plan']['id'] == new['id']
    assert len(fake.requests) == 5, 'repeated request must not call Groq again'
    with client.app.state.database.sessions() as db:
        assert len(db.scalars(select(WorkoutPlanRecord)).all()) == 2
        assert len(db.scalars(select(WorkoutFeedbackRecord)).all()) == 2


def test_pain_and_insufficient_history_stop_before_model(client, setup):
    headers, plan, progress = setup
    fake = FakeRevision()
    install(client, fake)
    identifier = progress['workouts'][0]['workout_id']
    client.post(f'/workouts/{identifier}/feedback', headers=headers, json={'status': 'completed', 'difficulty': 5, 'pain_reported': True})
    result = client.post(f"/plans/{plan['id']}/revise", headers=headers).json()
    assert result['decision'] == 'keep' and result['reason_code'] == 'pain_reported'
    assert fake.requests == []
    other = make_owner(client)
    other_plan = client.post('/plans/generate', headers=other).json()
    result = client.post(f"/plans/{other_plan['id']}/revise", headers=other).json()
    assert result['reason_code'] == 'insufficient_history' and fake.requests == []


@pytest.mark.parametrize('mode', ['unchanged', 'invalid', 'bypass', 'bad_args'])
def test_unchanged_or_invalid_draft_never_adds_version(client, setup, mode):
    headers, old, _ = setup
    install(client, FakeRevision(mode))
    response = client.post(f"/plans/{old['id']}/revise", headers=headers)
    if mode == 'unchanged':
        assert response.status_code == 200 and response.json()['reason_code'] == 'unchanged'
    else:
        assert response.status_code in (422, 502)
    with client.app.state.database.sessions() as db:
        assert len(db.scalars(select(WorkoutPlanRecord)).all()) == 1
        assert db.scalar(select(PlanState.active_plan_id)) == old['id']


def test_concurrent_revisions_activate_one_child(client, setup):
    headers, old, _ = setup
    barrier = Barrier(2)
    client.app.dependency_overrides[get_groq_client] = lambda: FakeRevision(barrier=barrier)
    with ThreadPoolExecutor(max_workers=2) as pool:
        replies = list(pool.map(lambda _: client.post(f"/plans/{old['id']}/revise", headers=headers), range(2)))
    assert all(reply.status_code == 200 for reply in replies), [r.text for r in replies]
    assert replies[0].json()['plan']['id'] == replies[1].json()['plan']['id']
    with client.app.state.database.sessions() as db:
        assert len(db.scalars(select(WorkoutPlanRecord)).all()) == 2
        assert len(db.scalars(select(PlanVersion).where(PlanVersion.parent_plan_id == old['id'])).all()) == 1


def test_owner_isolation_and_profile_change(client, setup):
    headers, old, _ = setup
    other = make_owner(client)
    install(client, FakeRevision())
    assert client.post(f"/plans/{old['id']}/revise", headers=other).status_code == 404
    assert client.get(f"/plans/{old['id']}/version", headers=other).status_code == 404
    assert client.post(f"/plans/{old['id']}/revise").status_code == 401
    client.put('/profile', headers=headers, json={**DEMO_PROFILE, 'equipment': ['none']})
    result = client.post(f"/plans/{old['id']}/revise", headers=headers)
    assert result.status_code == 409 and result.json()['error']['code'] == 'profile_changed'


def test_feedback_change_during_agent_discards_draft(client, setup):
    headers, old, progress = setup
    def update_feedback():
        identifier = progress['workouts'][0]['workout_id']
        client.post(f'/workouts/{identifier}/feedback', headers=headers, json={'status': 'completed', 'difficulty': 4, 'pain_reported': False})
    install(client, FakeRevision(before_final=update_feedback))
    result = client.post(f"/plans/{old['id']}/revise", headers=headers)
    assert result.status_code == 409 and result.json()['error']['code'] == 'feedback_changed'
    assert client.get(f"/plans/{old['id']}/version", headers=headers).json()['is_active'] is True


def test_missing_groq_key_never_falls_back(client, setup):
    headers, old, _ = setup
    result = client.post(f"/plans/{old['id']}/revise", headers=headers)
    assert result.status_code == 503 and result.json()['error']['code'] == 'groq_not_configured'
    assert client.get(f"/plans/{old['id']}/version", headers=headers).json()['is_active'] is True


@pytest.mark.parametrize('status,code', [(429, 'groq_rate_limited'), (504, 'groq_timeout'), (502, 'groq_unavailable')])
def test_upstream_failure_preserves_active_version(client, setup, status, code):
    headers, old, _ = setup
    class FailingClient:
        def complete(self, **kwargs):
            raise APIError(status, code, 'Provider unavailable.')
    install(client, FailingClient())
    response = client.post(f"/plans/{old['id']}/revise", headers=headers)
    assert response.status_code == status and response.json()['error']['code'] == code
    assert client.get(f"/plans/{old['id']}/version", headers=headers).json()['is_active']
    with client.app.state.database.sessions() as db:
        assert len(db.scalars(select(WorkoutPlanRecord)).all()) == 1


def test_final_independent_validator_can_reject_tool_validated_plan(client, setup, monkeypatch):
    headers, old, _ = setup
    install(client, FakeRevision())
    monkeypatch.setattr('backend.app.revisions.validate_workout_plan', lambda *args, **kwargs:
                        PlanValidationResult(False, (PlanIssue('equipment_mismatch', 'days'),)))
    result = client.post(f"/plans/{old['id']}/revise", headers=headers)
    assert result.status_code == 422 and result.json()['error']['code'] == 'invalid_plan'
    assert client.get(f"/plans/{old['id']}/version", headers=headers).json()['is_active']


def test_new_pain_report_during_evaluation_cannot_be_overridden(client, setup):
    headers, old, progress = setup
    def pain():
        identifier = progress['workouts'][0]['workout_id']
        client.post(f'/workouts/{identifier}/feedback', headers=headers, json={'status': 'completed', 'difficulty': 5, 'pain_reported': True})
    install(client, FakeRevision(before_final=pain))
    result = client.post(f"/plans/{old['id']}/revise", headers=headers)
    assert result.status_code == 200 and result.json()['reason_code'] == 'pain_reported'
    with client.app.state.database.sessions() as db:
        assert len(db.scalars(select(WorkoutPlanRecord)).all()) == 1


def test_prompt_comparison_changes_only_system_prompt_not_tools_or_input():
    from backend.app.config import BACKEND_DIR
    from backend.app.exercises import load_catalog
    from backend.app.schemas import ProfileInput
    from backend.app.workout_agent import generate_agent_plan
    from backend.tests.test_agent import FakeGroq

    class ProtocolFake(FakeGroq):
        def __init__(self):
            super().__init__()
            self.protocol = []
        def complete(self, *, messages, tools, timeout):
            self.protocol.append((deepcopy(tools), timeout))
            return super().complete(messages=messages, tools=tools, timeout=timeout)
    clients = []
    profile = ProfileInput.model_validate(DEMO_PROFILE)
    for prompt in ('workout_basic_v1.txt', 'workout_agent_v1.txt'):
        fake = ProtocolFake()
        plan = generate_agent_plan(profile, load_catalog(), avoid_movement_tags=[], client=fake,
                                   timeout_seconds=20, prompt_override=BACKEND_DIR / 'prompts' / prompt)
        assert plan.generated_by == 'llm_agent'
        clients.append(fake)
    assert clients[0].protocol == clients[1].protocol
    assert clients[0].requests[0][1] == clients[1].requests[0][1]
    assert clients[0].requests[0][0] != clients[1].requests[0][0]
