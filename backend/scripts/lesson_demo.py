"""Local synthetic demo/evidence; no real profile or demo DB is read."""
import argparse
import json
import logging
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient

from backend.app.config import BACKEND_DIR, Settings
from backend.app.main import create_app


class EvidenceLog(logging.Handler):
    def __init__(self):
        super().__init__()
        self.events = []

    def emit(self, record):
        # Only our allowlisted event logger is attached; never capture HTTP bodies.
        if record.name == 'fitagent.agent':
            self.events.append(record.getMessage())


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--mode', choices=['rule_based', 'groq'], default='rule_based')
    parser.add_argument('--output', type=Path, default=Path('/private/tmp/fitagent-lesson-evidence.json'))
    args = parser.parse_args()
    settings = Settings.from_env()
    report = {'generated_at': datetime.now(timezone.utc).isoformat(),
              'evidence_type': 'live_groq_attempt' if args.mode == 'groq' else 'rule_based',
              'mode': args.mode, 'live_groq_verified': False, 'live_generation_verified': False,
              'live_revision_verified': False, 'profile_case': 'home_dumbbell_mat_45', 'checks': [], 'events': []}
    if args.mode == 'groq' and not settings.groq_api_key:
        report.update(status='not_verified', reason='missing_groq_key')
    else:
        trace = EvidenceLog()
        logging.getLogger('fitagent.agent').addHandler(trace)
        try:
            with TemporaryDirectory(prefix='fitagent-lesson-') as directory:
                isolated = replace(settings, database_url=f"sqlite:///{Path(directory) / 'demo.sqlite3'}")
                with TestClient(create_app(isolated)) as client:
                    headers = {'Authorization': f"Bearer {client.post('/sessions').json()['accessToken']}"}
                    profile = json.loads((BACKEND_DIR / 'fixtures/demo_profiles.json').read_text())[0]['profile']
                    assert client.put('/profile', headers=headers, json=profile).status_code == 200
                    report['checks'].append('profile_saved')
                    response = client.post('/plans/generate', headers=headers, json={'mode': args.mode})
                    if response.status_code != 201:
                        report.update(status='failed', error_code=response.json()['error']['code'])
                    else:
                        plan = response.json()
                        report['generated_by'] = plan['generated_by']
                        report['checks'].append('plan_generated_validated_and_saved')
                        data = client.get('/progress', headers=headers, params={'plan_id': plan['id']}).json()
                        for index, workout in enumerate(data['workouts'][:2]):
                            assert client.post(f"/workouts/{workout['workout_id']}/feedback", headers=headers, json={
                                'status': 'completed' if index == 0 else 'skipped', 'difficulty': 5 if index == 0 else None,
                                'pain_reported': False, 'note': ''}).status_code == 200
                        report['checks'].append('completed_skipped_and_score_saved')
                        evaluation = client.post(f"/plans/{plan['id']}/revise", headers=headers)
                        if evaluation.status_code == 200:
                            result = evaluation.json()
                            report['revision'] = {'decision': result['decision'], 'reason_code': result['reason_code'], 'changes': result['changes']}
                            if result['decision'] == 'revise':
                                assert client.get(f"/plans/{plan['id']}", headers=headers).json() == plan
                                report['checks'].append('previous_plan_accessible')
                                plan = result['plan']
                            report['checks'].append('evaluation_result_received')
                        else:
                            report['revision'] = {'error_code': evaluation.json()['error']['code'], 'status': evaluation.status_code}
                            assert client.get(f"/plans/{plan['id']}", headers=headers).json() == plan
                            report['checks'].append('evaluation_error_preserved_plan')
                        report['live_groq_verified'] = args.mode == 'groq'
                        report['status'] = 'passed' if evaluation.status_code == 200 or report['revision'].get('error_code') == 'groq_not_configured' else 'failed'
                if report.get('generated_by'):
                    with TestClient(create_app(isolated)) as reopened:
                        assert reopened.get('/profile', headers=headers).json()['profile'] == profile
                        assert reopened.get(f"/plans/{plan['id']}", headers=headers).json() == plan
                        assert len(reopened.get('/progress', headers=headers).json()['history']) == 2
                        report['checks'].append('profile_plan_history_restored_after_restart')
        finally:
            logging.getLogger('fitagent.agent').removeHandler(trace)
            report['events'] = trace.events
            report['live_generation_verified'] = args.mode == 'groq' and report.get('generated_by') == 'llm_agent'
            report['live_revision_verified'] = (report.get('revision', {}).get('decision') in ('keep', 'revise') and
                any(event == 'agent_tool_executed name=get_workout_progress' for event in trace.events))
            report['live_groq_verified'] = report['live_generation_verified'] or report['live_revision_verified']
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + '\n')
    print(f"{report['status']}: mode={args.mode}; live_groq_verified={report['live_groq_verified']}; report={args.output}")
    return int(report['status'] == 'failed')


if __name__ == '__main__':
    raise SystemExit(main())
