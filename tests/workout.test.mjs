import test from 'node:test';
import assert from 'node:assert/strict';
import { ApiClient, ApiError } from '../src/services/api-client.ts';
import { WorkoutService, applyFeedback, currentWeek, shiftWeek, readFeedback, readProgress, workoutErrorText } from '../src/services/workout-service.ts';
import { translate } from '../src/i18n/translations.ts';

const planId = '11111111-1111-4111-8111-111111111111';
const identifier = `${planId}:mon:2026-12-07`;
const payload = { status: 'completed', difficulty: 3, pain_reported: true, note: 'Synthetic note.' };
const feedback = { ...payload, workout_id: identifier, plan_id: planId, day: 'mon', workout_date: '2026-12-07',
  created_at: '2026-12-07T12:00:00Z', updated_at: '2026-12-07T12:00:00Z' };
const progress = { plan_id: planId, week_start: '2026-12-07', week_end: '2026-12-13',
  planned: 1, completed: 0, skipped: 0, unmarked: 1, completion_rate: 0,
  workouts: [{ workout_id: identifier, plan_id: planId, day: 'mon', workout_date: '2026-12-07', feedback: null }], history: [] };
const owner = { baseUrl: 'http://localhost:8000', accessToken: 'a'.repeat(43), expiresAt: '2099-01-01T00:00:00Z' };
const response = (value, status = 200) => new Response(JSON.stringify(value), { status });
const code = expected => error => error instanceof ApiError && error.code === expected;

test('calendar weeks start on Monday and preserve date labels across year and DST boundaries', () => {
  assert.equal(currentWeek(new Date('2027-01-03T23:00:00Z')), '2026-12-28');
  assert.equal(shiftWeek('2026-12-28', 1), '2027-01-04');
  assert.equal(currentWeek(new Date('2026-03-29T23:00:00Z')), '2026-03-23');
  assert.equal(currentWeek(new Date('2027-01-03T23:30:00-08:00')), '2027-01-04');
  assert.equal(shiftWeek('2026-03-23', 1), '2026-03-30');
});

test('feedback uses the existing owner, sends only fields, and deduplicates double submission', async () => {
  let requests = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const service = new WorkoutService(new ApiClient(owner.baseUrl, 1000, async (url, init) => {
    requests++;
    assert.equal(url, `${owner.baseUrl}/workouts/${encodeURIComponent(identifier)}/feedback`);
    assert.equal(init.headers.Authorization, `Bearer ${owner.accessToken}`);
    assert.deepEqual(JSON.parse(init.body), payload);
    await gate;
    return response(feedback);
  }), { getSession: async () => owner });
  const a = service.save(identifier, payload);
  const b = service.save(identifier, payload);
  assert.equal(a, b);
  release();
  assert.deepEqual(await a, feedback);
  assert.equal(requests, 1);
});

test('network failure preserves input and allows an explicit retry of the same ID', async () => {
  let requests = 0;
  const before = structuredClone(payload);
  const service = new WorkoutService(new ApiClient(owner.baseUrl, 1000, async () => {
    requests++;
    if (requests === 1) throw new TypeError('offline');
    return response(feedback);
  }), { getSession: async () => owner });
  await assert.rejects(service.save(identifier, payload), code('network'));
  assert.equal(requests, 1);
  assert.deepEqual(payload, before);
  assert.deepEqual(await service.save(identifier, payload), feedback);
  assert.equal(requests, 2);
});

test('progress loads the selected plan/week with GET and never sends feedback automatically', async () => {
  const service = new WorkoutService(new ApiClient(owner.baseUrl, 1000, async (url, init) => {
    const params = new URL(url).searchParams;
    assert.equal(params.get('plan_id'), planId);
    assert.equal(params.get('week_start'), progress.week_start);
    assert.equal(init.method, 'GET');
    return response(progress);
  }), { getSession: async () => owner });
  assert.deepEqual(await service.progress(planId, progress.week_start), progress);
});

test('completed/skipped correction updates counts and one history entry without marking other days', () => {
  const completed = applyFeedback(progress, feedback);
  assert.equal(completed.completion_rate, 1);
  assert.equal(completed.unmarked, 0);
  const skipped = applyFeedback(completed, { ...feedback, status: 'skipped', difficulty: null });
  assert.equal(skipped.completed, 0);
  assert.equal(skipped.skipped, 1);
  assert.equal(skipped.completion_rate, 0);
  assert.equal(skipped.history.length, 1);
  assert.equal(readProgress(skipped).history[0].status, 'skipped');
  assert.equal(progress.unmarked, 1, 'input is not mutated');
});

test('empty week keeps completion_rate null', () => {
  const empty = { ...progress, workouts: [], planned: 0, unmarked: 0, completion_rate: null };
  assert.equal(readProgress(empty).completion_rate, null);
  assert.throws(() => readProgress({ ...empty, completion_rate: 0 }), code('invalid_response'));
});

test('late feedback response after session change is rejected', async () => {
  let current = owner;
  const service = new WorkoutService(new ApiClient(owner.baseUrl, 1000, async () => {
    current = null;
    return response(feedback);
  }), { getSession: async () => current });
  await assert.rejects(service.save(identifier, payload), code('session_changed'));
});

test('invalid scores, identifiers and misleading progress totals are rejected', () => {
  for (const patch of [{ difficulty: 0 }, { difficulty: 6 }, { difficulty: '3' }, { pain_reported: 'yes' }, { workout_id: 'wrong' }]) {
    assert.throws(() => readFeedback({ ...feedback, ...patch }), code('invalid_response'));
  }
  assert.throws(() => readProgress({ ...progress, skipped: 1 }), code('invalid_response'));
  assert.throws(() => readProgress({ ...progress, completion_rate: 1 }), code('invalid_response'));
});

test('tracking UI and errors have English translations', () => {
  for (const label of ['Antrenman takibi', 'Tamamlandı', 'Atlandı', 'Sonucu kaydet', 'Henüz veri yok', 'Antrenman geçmişi']) {
    assert.notEqual(translate('en', label), label);
  }
  for (const value of [new ApiError('network'), new ApiError('timeout'), new ApiError('invalid_workout_date'),
    new ApiError('validation_error'), new ApiError('plan_not_found', 404), new Error()]) {
    const text = workoutErrorText(value);
    assert.notEqual(translate('en', text), text);
  }
});
