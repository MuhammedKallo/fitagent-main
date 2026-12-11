"""One explicitly requested, bounded live API flow against disposable SQLite.

Run manually only: this uses real Groq quota. Never retries a failed HTTP request.
The report contains allowlisted events/flags and byte counts, never full messages.
"""
import argparse
import json
import logging
from dataclasses import replace
from datetime import datetime, timezone
from pathlib import Path
from tempfile import TemporaryDirectory

from fastapi.testclient import TestClient
from sqlalchemy import func, select

from backend.app.config import BACKEND_DIR, Settings
from backend.app.errors import APIError
from backend.app.groq_client import GroqClient, get_groq_client
from backend.app.main import create_app
from backend.app.models import WorkoutPlanRecord

MAX_LIVE_CALLS = 6


class SafeEvents(logging.Handler):
    def __init__(self):
        super().__init__()
        self.events = []

    def emit(self, record):
        # Only this application's deliberately sanitized event vocabulary.
        if record.name == 'fitagent.agent' and record.getMessage().startswith((
            'agent_', 'groq_http_error ', 'groq_tool_failure ', 'groq_output_truncated ', 'plan_final_validation ')):
            self.events.append(record.getMessage())


class BoundedClient:
    def __init__(self, settings):
        self.settings = settings
        self.adapter = GroqClient(settings)
        self.calls = []

    def complete(self, *, messages, tools, timeout):
        if len(self.calls) >= MAX_LIVE_CALLS:
            raise APIError(502, 'live_probe_call_limit', 'Live probe call budget reached.')
        call = {'number': len(self.calls)+1, 'forwarded_tool_results': sum(m['role']=='tool' for m in messages),
                'message_bytes': len(json.dumps(messages, ensure_ascii=False).encode()),
                'schema_bytes': len(json.dumps(tools).encode()),
                'output_budget': max((self.settings.completion_budgets()[item['function']['name']] for item in tools),
                                     default=self.settings.groq_final_tokens), 'completed': False}
        self.calls.append(call)
        result = self.adapter.complete(messages=messages, tools=tools, timeout=timeout)
        call['completed'] = True
        return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--live', action='store_true', required=True)
    parser.add_argument('--output', type=Path, default=Path('/private/tmp/fitagent-draft-flow.json'))
    args = parser.parse_args()
    settings = Settings.from_env()
    report = {'generated_at': datetime.now(timezone.utc).isoformat(), 'evidence_type':'live_groq_api',
              'profile_case':'home_dumbbell_mat_45', 'model': settings.groq_model,
              'completion_budgets':settings.completion_budgets(), 'candidate_limit':settings.groq_candidate_limit,
              'max_model_calls':MAX_LIVE_CALLS,
              'status':'not_verified', 'third_request_passed':False,
              'independent_final_validation':None, 'saved_plans':0, 'api_read_matches':False,
              'calls':[], 'events':[]}
    if not settings.groq_api_key or settings.groq_api_key == 'BURAYA_GROQ_API_ANAHTARINI_YAPISTIR':
        report['reason'] = 'missing_key'
    else:
        probe = BoundedClient(settings)
        trace = SafeEvents()
        logger = logging.getLogger('fitagent.agent')
        logger.addHandler(trace)
        try:
            with TemporaryDirectory(prefix='fitagent-draft-live-') as directory:
                isolated = replace(settings, database_url=f'sqlite:///{directory}/probe.sqlite3')
                with TestClient(create_app(isolated)) as api:
                    api.app.dependency_overrides[get_groq_client] = lambda: probe
                    token = api.post('/sessions').json()['accessToken']
                    headers = {'Authorization':f'Bearer {token}'}
                    case = next(case for case in json.loads((BACKEND_DIR/'fixtures/demo_profiles.json').read_text())
                                if case['case']==report['profile_case'])
                    saved = api.put('/profile', headers=headers, json=case['profile'])
                    report['profile_saved'] = saved.status_code==200
                    result = api.post('/plans/generate', headers=headers, json={'mode':'groq'})
                    report['api_status'] = result.status_code
                    if result.status_code == 201:
                        plan = result.json()
                        reread = api.get(f"/plans/{plan['id']}", headers=headers)
                        report['api_read_matches'] = reread.status_code==200 and reread.json()==plan
                    else:
                        # API exposes constant codes; never record upstream response bodies.
                        report['error_code'] = result.json().get('error',{}).get('code','unknown')
                    with api.app.state.database.sessions() as db:
                        report['saved_plans'] = db.scalar(select(func.count()).select_from(WorkoutPlanRecord))
            report['status'] = 'passed' if report['saved_plans']==1 and report['api_read_matches'] else 'failed'
        finally:
            logger.removeHandler(trace)
            report['calls'], report['events'] = probe.calls, trace.events
            report['third_request_passed'] = len(probe.calls)>=3 and probe.calls[2]['completed']
            finals = [event for event in trace.events if event.startswith('plan_final_validation ')]
            if finals:
                report['independent_final_validation'] = finals[-1].startswith('plan_final_validation valid=True ')
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2)+'\n')
    print(json.dumps({key: report[key] for key in ('status','third_request_passed','independent_final_validation','saved_plans','api_read_matches')}))


if __name__ == '__main__':
    main()
