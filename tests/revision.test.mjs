import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiClient, ApiError } from '../src/services/api-client.ts';
import { PlanService } from '../src/services/plan-service.ts';
import { translate } from '../src/i18n/translations.ts';

const id = '11111111-1111-4111-8111-111111111111';
const newId = '22222222-2222-4222-8222-222222222222';
const owner = { baseUrl: 'http://localhost:8000', accessToken: 'a'.repeat(43), expiresAt: '2099-01-01', lastPlanId: id };
const plan = { id: newId, created_at: '2026-12-06T10:00:00Z', goal: 'general_fitness', generated_by: 'llm_agent', avoid_movement_tags: [],
  days: [{ day: 'mon', warmup_seconds: 180, cooldown_seconds: 120, estimated_total_seconds: 400,
    exercises: [{ exercise_id: 'bodyweight_squat', order: 1, sets: 1, repetitions: 10, duration_seconds: null, rest_seconds: 30 }] }] };
const change = { day: 'mon', field: 'sets', exercise_id: 'bodyweight_squat', name_tr: 'Çömelme', name_en: 'Squat', before: 2, after: 1 };
const revised = { decision: 'revise', reason_code: 'feedback_revision', plan, previous_plan_id: id, changes: [change], replayed: false };
const response = value => new Response(JSON.stringify(value));

test('explicit evaluation deduplicates double request and remembers a validated new ID', async () => {
  let calls = 0, remembered;
  const service = new PlanService(new ApiClient(owner.baseUrl, 1000, async (url, init) => {
    calls++;
    assert.equal(url, `${owner.baseUrl}/plans/${id}/revise`);
    assert.deepEqual(JSON.parse(init.body), {});
    assert.equal(init.headers.Authorization, `Bearer ${owner.accessToken}`);
    return response(revised);
  }), { getSession: async () => owner, rememberPlan: async value => { remembered = value; } });
  const a = service.revise(id), b = service.revise(id);
  assert.equal(a, b);
  assert.equal((await a).result.plan.id, newId);
  assert.equal(calls, 1);
  assert.equal(remembered, newId);
});

test('keep and provider failure do not replace the saved plan reference', async () => {
  for (const fails of [false, true]) {
    const service = new PlanService(new ApiClient(owner.baseUrl, 1000, async () => fails
      ? new Response(JSON.stringify({ error: { code: 'groq_not_configured' } }), { status: 503 })
      : response({ ...revised, decision: 'keep', reason_code: 'pain_reported', plan: { ...plan, id }, changes: [], previous_plan_id: null })),
    { getSession: async () => owner, rememberPlan: async () => { assert.fail('must retain original ID'); } });
    if (fails) await assert.rejects(service.revise(id), error => error instanceof ApiError && error.code === 'groq_not_configured');
    else assert.equal((await service.revise(id)).result.reason_code, 'pain_reported');
  }
});

test('revision labels have English equivalents', () => {
  for (const label of ['Planımı Değerlendir', 'Planın değişmedi.', 'Yeni plan sürümü oluşturuldu.', 'Önceki planı görüntüle']) {
    assert.notEqual(translate('en', label), label);
  }
});
