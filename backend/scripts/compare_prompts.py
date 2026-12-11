"""Controlled live prompt comparison. Missing key produces no invented results."""
import argparse
import json
import logging
import re
from datetime import datetime, timezone
from pathlib import Path

from backend.app.config import BACKEND_DIR, Settings
from backend.app.errors import APIError
from backend.app.exercises import load_catalog
from backend.app.groq_client import GroqClient
from backend.app.plans import validate_workout_plan
from backend.app.schemas import ProfileInput
from backend.app.workout_agent import (MAX_AGENT_SECONDS, MAX_MODEL_CALLS, MAX_PLAN_ATTEMPTS,
                                       MAX_TOOL_CALLS, configure_agent_logging, generate_agent_plan)
from backend.scripts.lesson_demo import EvidenceLog


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', type=Path, default=Path('/private/tmp/fitagent-prompt-comparison.json'))
    args = parser.parse_args()
    settings = Settings.from_env()
    prompts = ['workout_basic_v2.txt', 'workout_agent_v2.txt']
    cases = json.loads((BACKEND_DIR / 'fixtures/demo_profiles.json').read_text())
    report = {'generated_at': datetime.now(timezone.utc).isoformat(), 'evidence_type': 'live_groq_comparison',
              'status': 'not_verified', 'model': settings.groq_model,
              'settings': {'temperature': 0, 'completion_budgets': settings.completion_budgets(), 'candidate_limit': settings.groq_candidate_limit, 'timeout_seconds': settings.groq_timeout_seconds,
                           'max_model_calls': MAX_MODEL_CALLS, 'max_tool_calls': MAX_TOOL_CALLS,
                           'max_drafts': MAX_PLAN_ATTEMPTS, 'max_agent_seconds': MAX_AGENT_SECONDS},
              'prompts': [f'backend/prompts/{name}' for name in prompts],
              'profile_cases': [case['case'] for case in cases], 'runs': []}
    if not settings.groq_api_key:
        report['reason'] = 'missing_groq_key; no model outputs or comparison results were generated'
    else:
        configure_agent_logging()
        catalog = load_catalog()
        for case in cases:
            profile = ProfileInput.model_validate(case['profile'])
            for prompt in prompts:
                trace = EvidenceLog()
                logging.getLogger('fitagent.agent').addHandler(trace)
                run = {'case': case['case'], 'prompt': prompt, 'status': 'failed', 'output_format': None,
                       'independent_validation': None, 'constraint_checks': None}
                try:
                    plan = generate_agent_plan(profile, catalog, avoid_movement_tags=[], client=GroqClient(settings),
                                               timeout_seconds=settings.groq_timeout_seconds,
                                               prompt_override=BACKEND_DIR / 'prompts' / prompt)
                    checked = validate_workout_plan(plan, profile, catalog, avoid_movement_tags=[])
                    codes = {issue.code for issue in checked.errors}
                    run.update(status='passed' if checked.valid else 'invalid', output_format='draft_reference_and_plan_valid',
                               constraint_checks={name: code not in codes for name, code in {
                                   'equipment': 'equipment_mismatch', 'days': 'missing_day', 'time': 'duration_exceeded',
                                   'location': 'location_mismatch', 'level': 'level_mismatch'}.items()},
                               independent_validation=checked.valid)
                except APIError as exc:
                    run['error_code'] = exc.code
                finally:
                    logging.getLogger('fitagent.agent').removeHandler(trace)
                run['events'] = trace.events
                run['model_calls'] = sum(event.startswith('agent_request ') for event in trace.events)
                run['executed_tools'] = [event.split('name=')[1] for event in trace.events if event.startswith('agent_tool_executed ')]
                run['requested_tools'] = [match.group(1) for event in trace.events
                                          if (match := re.match(r'agent_tool name=([a-z_]+) ', event))]
                run['forwarded_tool_results'] = max([int(match.group(1)) for event in trace.events
                    if (match := re.search(r'forwarded_tool_results=(\d+)', event))], default=0)
                attempts = [int(match.group(1)) for event in trace.events if (match := re.search(r'agent_validation .*attempt=(\d+)', event))]
                run['draft_attempts'] = max(attempts, default=0)
                run['draft_retries'] = max(0, run['draft_attempts'] - 1)
                run['repair_requests'] = sum(event.startswith('agent_repair ') for event in trace.events)
                run['failed_validations'] = sum(event.startswith('agent_validation valid=False') for event in trace.events)
                run['required_tools_executed'] = {'search_exercises', 'create_workout_schedule', 'validate_workout_plan'} <= set(run['executed_tools'])
                report['runs'].append(run)
        report['status'] = 'executed_live'
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(f"{report['status']}: {len(report['runs'])} live runs; report={args.output}")


if __name__ == '__main__':
    main()
