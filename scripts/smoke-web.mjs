// Optional macOS/Chrome smoke test. Uses a fresh browser profile and a temporary SQLite DB.
// First export web with EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:18765.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdtemp, readFile, stat, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { once } from 'node:events';

const root = process.cwd();
const output = path.resolve(process.argv[2] ?? '/private/tmp/fitagent-stage1-web');
const chromeBin = process.env.CHROME_BIN ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const temporary = await mkdtemp(path.join(tmpdir(), 'fitagent-web-smoke-'));
const apiUrl = 'http://127.0.0.1:18765';
const revisionTest = process.argv.includes('--revision-test');
const lessonMode = process.argv.includes('--lesson') || revisionTest;
const trackingMode = process.argv.includes('--tracking');
const planMode = process.argv.includes('--plans') || trackingMode || lessonMode;
let backend, browser, ws;
const mime = { '.html':'text/html', '.js':'text/javascript', '.css':'text/css', '.png':'image/png', '.svg':'image/svg+xml', '.json':'application/json', '.ico':'image/x-icon', '.ttf':'font/ttf' };
const server = createServer(async (request, response) => {
  try {
    const route = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    let filename = path.resolve(output, `.${route === '/' ? '/index.html' : route}`);
    if (!filename.startsWith(`${output}${path.sep}`)) throw Error('path');
    try { if (!(await stat(filename)).isFile()) throw Error(); }
    catch { filename += '.html'; }
    const data = await readFile(filename);
    response.writeHead(200, { 'Content-Type': mime[path.extname(filename)] ?? 'application/octet-stream' });
    response.end(data);
  } catch { response.writeHead(404); response.end(); }
});

async function waitFor(fn, label, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { try { const value = await fn(); if (value) return value; } catch {} await delay(100); }
  throw new Error(`Timed out: ${label}`);
}
async function stop(child) {
  if (!child || child.exitCode !== null || child.signalCode) return;
  const exited = once(child, 'exit'); child.kill('SIGTERM');
  await Promise.race([exited, delay(5000)]);
  if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
}
async function closeBrowser() {
  if (browser && browser.exitCode === null && !browser.signalCode && ws?.readyState === WebSocket.OPEN) {
    const exited = once(browser, 'exit');
    // Normal browser shutdown flushes localStorage; SIGTERM is a crash, not a user close.
    ws.send(JSON.stringify({ id:++sequence, method:'Browser.close' }));
    await Promise.race([exited, delay(5000)]);
  }
  ws?.close();
  await stop(browser);
}
async function startBackend(origin) {
  // The known test port must be free; never stop a user's existing process.
  try { await fetch(`${apiUrl}/health`, { signal: AbortSignal.timeout(500) }); throw Error('Test port 18765 already in use'); }
  catch (error) { if (error.message === 'Test port 18765 already in use') throw error; }
  backend = spawn(path.join(root, 'backend/.venv/bin/python'), ['-m','uvicorn',revisionTest ? 'backend.tests.demo_revision_app:app' : 'backend.app.main:app','--host','127.0.0.1','--port','18765','--no-access-log','--log-level','warning'], {
    cwd: root, stdio: ['ignore','ignore','pipe'],
    env: { ...process.env, DATABASE_URL: `sqlite:///${temporary}/test.sqlite3`, CORS_ORIGINS: origin, GROQ_API_KEY: '' },
  });
  let errors = ''; backend.stderr.on('data', chunk => { errors += chunk; });
  try { await waitFor(async () => backend.exitCode === null && (await fetch(`${apiUrl}/health`)).ok, 'backend startup'); }
  catch { throw Error(`Backend did not start: ${errors}`); }
}
let sequence = 0, puts = 0, planPosts = 0, catalogGets = 0, feedbackPosts = 0;
const planReads = [];
const networkDiagnostics = [];
const pending = new Map();
async function connectBrowser() {
  const chromeDir = path.join(temporary, 'chrome');
  await rm(path.join(chromeDir, 'DevToolsActivePort'), { force:true });
  browser = spawn(chromeBin, ['--headless=new','--no-first-run','--no-default-browser-check',
    '--disable-background-networking','--disable-sync','--disable-extensions',
    '--remote-debugging-address=127.0.0.1','--remote-debugging-port=0', `--user-data-dir=${chromeDir}`, 'about:blank'], { stdio:'ignore' });
  const port = await waitFor(async () => (await readFile(path.join(chromeDir,'DevToolsActivePort'),'utf8')).split('\n')[0], 'Chrome startup');
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find(item => item.type === 'page');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await once(ws, 'open');
  ws.addEventListener('message', event => {
    const data = JSON.parse(event.data);
    if (data.id) { const callback = pending.get(data.id); pending.delete(data.id); callback?.(data); }
    if (data.method === 'Network.requestWillBeSent' && data.params.request.url === `${apiUrl}/profile` && data.params.request.method === 'PUT') puts++;
    if (data.method === 'Network.requestWillBeSent') {
      const request = data.params.request;
      if (request.url === `${apiUrl}/plans/generate` && request.method === 'POST') planPosts++;
      if (request.url.startsWith(`${apiUrl}/exercises?`)) catalogGets++;
      if (request.url.startsWith(`${apiUrl}/plans/`) && request.method === 'GET' && /^\/plans\/[^/]+$/.test(new URL(request.url).pathname)) planReads.push(new URL(request.url).pathname.split('/').pop());
      if (request.url.includes('/workouts/') && request.method === 'POST') feedbackPosts++;
    }
    if (data.method === 'Network.loadingFailed') networkDiagnostics.push({ error: data.params.errorText, cors: data.params.corsErrorStatus });
    if (data.method === 'Network.responseReceived' && data.params.response.url.includes(':18765/'))
      networkDiagnostics.push({ route:new URL(data.params.response.url).pathname, status:data.params.response.status });
  });
  await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
  if (planMode) await send('Emulation.setDeviceMetricsOverride', { width:390, height:844, deviceScaleFactor:1, mobile:true });
}
function send(method, params = {}) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { pending.delete(id); reject(Error(`CDP timeout: ${method}`)); }, 20000);
    pending.set(id, result => { clearTimeout(timeout); result.error ? reject(Error(result.error.message)) : resolve(result.result); });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue:true, awaitPromise:true });
  if (result.exceptionDetails) throw Error(`Browser evaluation failed: ${result.exceptionDetails.text}`);
  return result.result?.value;
}
async function has(text) { return evaluate(`document.body.innerText.includes(${JSON.stringify(text)})`); }
// A screen guard prevents identical home/summary action names crossing routes.
// Ambiguous accessible names are failures, never silent first-match clicks.
async function click(label, twice = false, { route, heading, detail, sibling } = {}) {
  if (route) await waitFor(() => evaluate(`location.pathname===${JSON.stringify(route)}`), `screen ${route}`);
  if (heading) await waitFor(() => has(heading), `screen heading ${heading}`);
  const match = `x=>x.getAttribute('aria-label')===${JSON.stringify(label)}||x.textContent.trim()===${JSON.stringify(label)}`;
  let query = `[...document.querySelectorAll('[role="button"],button')].filter(x=>x.getClientRects().length && getComputedStyle(x).visibility!=='hidden').filter(${match})`;
  if (detail) query += `.filter(x=>x.textContent.includes(${JSON.stringify(detail)}))`;
  if (sibling) query += `.filter(x=>{for(let p=x.parentElement;p;p=p.parentElement){const buttons=[...p.querySelectorAll('[role="button"],button')];if(buttons.length>2)return false;if(buttons.length===2&&buttons.some(b=>b.getAttribute('aria-label')===${JSON.stringify(sibling)}))return true;}return false;})`;
  await waitFor(() => evaluate(`${query}.length>0`), `button ${label}`);
  assert.equal(await evaluate(`${query}.length`), 1, `ambiguous button: ${label}`);
  await evaluate(`{ const [element]=${query}; element.click(); ${twice ? 'element.click();' : ''} }`);
}
async function selected(label) {
  return evaluate(`[...document.querySelectorAll('[role="button"]')].some(x=>x.getClientRects().length&&x.getAttribute('aria-label')===${JSON.stringify(label)}&&x.getAttribute('aria-selected')==='true')`);
}
async function step(number) { await waitFor(() => has(`Adım ${number} / 6`), `profile step ${number}`); }
async function profileWizard() {
  await click('Planımı Oluştur', false, { route:'/', heading:'Planın, seninle başlar.' });
  await step(1);
  await click('Devam Et');
  await waitFor(() => has('Bir ana hedef seçin.'), 'invalid goal error');
  assert.equal(await has('Adım 1 / 6'), true);
  assert.equal(puts, 0); assert.equal(planPosts, 0);
  await click('Aktif kalma / genel fitness', false, { detail:'Farklı kas gruplarıyla dengeli bir rutin.' });
  await click('Devam Et'); await step(2); await click('Başlangıç');
  await click('Devam Et'); await step(3);
  for (const day of lessonMode ? ['Pazartesi','Çarşamba','Cuma'] : ['Pazartesi']) await click(day);
  await click('Geri', false, { sibling:'Devam Et' }); await step(2);
  assert.equal(await selected('Başlangıç'), true, 'back retains experience');
  await click('Devam Et'); await step(3);
  for (const day of lessonMode ? ['Pazartesi','Çarşamba','Cuma'] : ['Pazartesi'])
    assert.equal(await selected(day), true, 'forward retains weekdays');
  await click('Devam Et'); await step(4); await click(lessonMode ? '45 dk' : '30 dk');
  await click('Devam Et'); await step(5);
  for (const label of lessonMode ? ['Ev','Dambıl','Egzersiz matı'] : ['Ev','Ekipmansız']) await click(label);
  await click('Devam Et'); await step(6); await click('Kaydet ve Özeti Gör');
  await waitFor(() => has('Boy zorunludur.'), 'required personal field');
  assert.equal(await has('Adım 6 / 6'), true); assert.equal(puts, 0);
  await fill('İsim Soyisim','Demo Kullanıcı'); await fill('Doğum tarihi','15041990');
  await fill('Boy (cm)','175,5'); await fill('Kilo (kg)','72,5');
  await waitFor(async () => !(await has('Boy zorunludur.')), 'corrected error clears');
  await click('Kaydet ve Özeti Gör', true);
  await waitFor(() => has('Profilin kaydedildi.'), 'saved summary');
  assert.equal(puts, 1, 'double save sends one PUT'); assert.equal(planPosts, 0);
  console.log('PASS wizard: six ordered steps, invalid goal/required field, back/forward retention, double save → real API summary');
}
async function generatePlan() {
  await click('Kural tabanlı', false, { route:'/summary', heading:'Profilin bir bakışta' });
  await click('Planımı Oluştur', true, { route:'/summary', heading:'Profilin bir bakışta' });
  await waitFor(() => has('Haftalık şablon'), 'weekly plan');
  assert.equal(planPosts, 1, 'double create sends one POST');
}
async function calendarSmoke() {
  const before = planPosts;
  const detailQuery = `[...document.querySelectorAll('[role="button"]')].filter(x=>x.getClientRects().length&&x.getAttribute('aria-label')?.startsWith('Detay:'))`;
  assert.ok(await evaluate(`${detailQuery}.length>0`));
  await click('Çarşamba: Planlı antrenman');
  await waitFor(() => selected('Çarşamba: Planlı antrenman'), 'Wednesday selected');
  assert.ok(await evaluate(`${detailQuery}.length>0`));
  assert.equal(await evaluate(`[...document.querySelectorAll('[role="heading"]')].some(x=>x.getClientRects().length&&x.textContent==='Pazartesi')`), false, 'only selected day detail remains');
  await click('Salı: Antrenman planlanmamış');
  await waitFor(() => has('Bu gün için antrenman planlanmamış.'), 'unplanned day');
  assert.equal(await evaluate(`${detailQuery}.length`), 0);
  await click('Pazartesi: Planlı antrenman');
  assert.equal(planPosts, before, 'calendar selection never generates a plan');
  console.log('PASS calendar: Monday/Wednesday detail isolation, Tuesday empty state, no generation on day change');
}
async function fill(label, value) {
  await evaluate(`{ const element=document.querySelector('input[aria-label="'+${JSON.stringify(label)}+'"],textarea[aria-label="'+${JSON.stringify(label)}+'"]');
    const proto=element.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto,'value').set.call(element,${JSON.stringify(value)});
    element.dispatchEvent(new Event('input',{bubbles:true})); element.dispatchEvent(new Event('change',{bubbles:true})); }`);
}

async function planSmoke(origin) {
  await click('Planımı Gör');
  await waitFor(() => has('Henüz kayıtlı planın yok.'), 'empty plan');
  await click('Profil özetine dön');
  await generatePlan();
  await waitFor(() => has('Kural tabanlı'), 'rule based source');
  await waitFor(() => has('Çapraz kol bacak uzatma'), 'Turkish catalog name');
  assert.equal(planPosts, 1, 'double create must send only one POST');
  assert.equal(catalogGets, 1, 'one batched catalog request for the plan');
  const id = await evaluate(`new URL(location.href).searchParams.get('id')`);
  assert.ok(id);
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('fitagent.session.v1')).lastPlanId===${JSON.stringify(id)}`), true);
  console.log('PASS plan: empty state → double create guarded → real FastAPI → weekly plan and batched catalog');

  await click('English');
  await waitFor(() => has('Bird dog'), 'English catalog name');
  assert.equal(await has('Warm-up'), true);
  assert.equal(await has('Rest'), true);
  assert.equal(await has('Rule based'), true);
  assert.equal(await has('Created with AI'), false);
  assert.equal(catalogGets, 1, 'language change must not fetch catalog again');
  const screenshot = await send('Page.captureScreenshot', { format:'png' });
  await writeFile('/private/tmp/fitagent-plan-en.png', Buffer.from(screenshot.data, 'base64'));
  console.log('PASS plan: English names, instructions, timing labels and correct generation source');

  await send('Page.reload', { ignoreCache:true });
  await waitFor(() => has('Bird dog'), 'plan reload');
  await closeBrowser();
  await connectBrowser(); await send('Page.navigate', { url:origin });
  await click('View My Plan');
  await waitFor(() => has('Bird dog'), 'reopened latest plan');
  assert.equal(planReads.at(-1), id, 'read the same persisted plan');
  assert.equal(planPosts, 1, 'reload/reopen must not generate again');
  console.log('PASS plan: reload and normal browser close/reopen → View My Plan → same plan ID without generation');

  await send('Page.navigate', { url:`${origin}/plan?id=00000000-0000-4000-8000-000000000000` });
  await waitFor(() => has('Plan not found.'), 'missing plan');
  assert.equal(await has('Bird dog'), false, 'missing plan must not display previous data');
  await click('Back to profile summary');
  await click('View My Plan');
  await waitFor(() => has('Bird dog'), 'old plan reference preserved after 404');
  console.log('PASS plan: 404 is distinct and does not remove the saved plan reference');

  await click('Back to profile summary');
  await stop(backend);
  await click('Create My Plan', true);
  await waitFor(() => has('Could not reach the server.'), 'generation offline error');
  await delay(350);
  assert.equal(planPosts, 2, 'failed generation must not retry automatically');
  assert.equal(await evaluate(`JSON.parse(localStorage.getItem('fitagent.session.v1')).lastPlanId===${JSON.stringify(id)}`), true);
  await click('View My Plan');
  await waitFor(() => has('Could not reach the server.'), 'plan load offline error');
  assert.equal(await has('Plan not found.'), false);
  await startBackend(origin);
  await click('Try again');
  await waitFor(() => has('Bird dog'), 'manual GET retry after backend restart');
  assert.equal(planPosts, 2);
  console.log('PASS plan: stopped backend → generation error, prior ID retained → GET retry after restart');

  await click('Back to profile summary');
  await click('Create with AI');
  await click('Try creating the plan again');
  await waitFor(() => has('The AI connection is not configured'), 'missing backend Groq key');
  await click('View My Plan');
  await waitFor(() => has('Bird dog'), 'prior plan after AI error');
  assert.equal(await has('Created with AI'), false);
  assert.equal(planReads.at(-1), id);
  console.log('PASS plan: real missing-key error never displays AI success; prior rule based plan stays accessible');
  console.log('RESULT: plan smoke passed in real Chrome at 390×844 with HTTP/FastAPI and temporary SQLite; native untested.');
}

async function trackingSmoke(origin) {
  await generatePlan();
  await waitFor(() => has('Çapraz kol bacak uzatma'), 'plan loaded');
  await click('İlerleme');
  await waitFor(() => has('İşaretlenmeyen: 1'), 'initial progress');
  await click('Takip');
  await click('Sonuç gir: Pazartesi');
  await click('Tamamlandı');
  await click('3 / 5');
  await click('Ağrı / rahatsızlık bildir');
  await fill('Antrenman notu', 'Synthetic tracking smoke note.');
  await click('Sonucu kaydet', true);
  await waitFor(() => has('Sonucu düzenle: Pazartesi'), 'saved tracking');
  await click('İlerleme');
  await waitFor(() => has('Tamamlanan: 1 / 1'), 'completed summary');
  await click('Antrenman geçmişi');
  assert.equal(feedbackPosts, 1, 'double submit must send one feedback request');
  assert.equal(await has('Zorluk: 3 / 5'), true);
  assert.equal(await has('Ağrı / rahatsızlık bildirildi.'), true);
  console.log('PASS tracking: complete + score + pain + note → guarded save → real SQLite and 100% weekly progress');

  await click('English');
  await waitFor(() => has('Completed: 1 / 1'), 'English progress');
  assert.equal(await has('Difficulty: 3 / 5'), true);
  assert.equal(await has('Pain or discomfort reported.'), true);
  await closeBrowser(); await connectBrowser();
  await send('Page.navigate', { url:origin });
  await click('View My Plan');
  await waitFor(() => has('Weekly template'), 'reopened plan');
  await click('Progress');
  await waitFor(() => has('Completed: 1 / 1'), 'feedback after normal browser reopen');
  await click('Workout history');
  assert.equal(await has('Synthetic tracking smoke note.'), true);
  assert.equal(planPosts, 1);
  assert.equal(feedbackPosts, 1);
  console.log('PASS tracking: normal close/reopen restores the same feedback, note, language and summary without POST');

  await click('Tracking');
  await click('Edit result: Monday');
  await click('Skipped');
  await fill('Workout note', 'Synthetic edited note.');
  await stop(backend);
  await click('Save result', true);
  await waitFor(() => has('Your input is preserved'), 'offline feedback error');
  assert.equal(await evaluate(`document.querySelector('textarea[aria-label="Workout note"]').value`), 'Synthetic edited note.');
  assert.equal(feedbackPosts, 2, 'offline submit is not retried automatically');
  await startBackend(origin);
  await click('Try saving the result again');
  await waitFor(() => has('Edit result: Monday'), 'edited result saved');
  await click('Progress');
  await waitFor(() => has('Skipped: 1'), 'edited skipped count');
  assert.equal(await has('Completed: 0 / 1'), true);
  assert.equal(await has('Synthetic edited note.'), true);
  console.log('PASS tracking: backend outage preserves draft → explicit retry updates the same workout');

  await click('Next week');
  await waitFor(() => has('Unmarked: 1'), 'next week is separate');
  assert.equal(await has('Completed: 0 / 1'), true);
  await click('Previous week');
  await waitFor(() => has('Skipped: 1'), 'previous week retained');
  await send('Page.reload', { ignoreCache:true });
  await waitFor(() => has('Weekly template'), 'plan after reload');
  await click('Progress');
  await waitFor(() => has('Skipped: 1'), 'edited feedback after reload');
  assert.equal(await has('Completed: 0 / 1'), true);
  assert.equal(feedbackPosts, 3);
  const screenshot = await send('Page.captureScreenshot', { format:'png' });
  await writeFile('/private/tmp/fitagent-tracking-en.png', Buffer.from(screenshot.data, 'base64'));
  console.log('PASS tracking: next week remains unmarked; correction and weekly rate survive reload');
  console.log('RESULT: workout tracking passed in real Chrome at 390×844, FastAPI and temporary SQLite; native untested.');
}

async function lessonSmoke(origin) {
  await generatePlan(); await calendarSmoke();
  const original = await evaluate(`new URL(location.href).searchParams.get('id')`);
  assert.ok(original);
  await click('İlerleme'); await waitFor(() => has('İşaretlenmeyen: 3'), 'three planned days');
  await click('Takip'); await click('Sonuç gir: Pazartesi'); await click('Tamamlandı'); await click('5 / 5');
  await fill('Antrenman notu', 'Synthetic lesson result.');
  // A calendar selection must not retarget an already-open feedback form.
  await click('Çarşamba: Planlı antrenman');
  assert.equal(await has('Açık form kendi gününe bağlı kalır'), true);
  assert.equal(await evaluate(`document.querySelector('textarea[aria-label="Antrenman notu"]').value`), 'Synthetic lesson result.');
  await click('Sonucu kaydet', true);
  await waitFor(() => has('Sonuç gir: Çarşamba'), 'Monday form saved, Wednesday selected');
  await click('Pazartesi: Planlı antrenman'); await click('Sonucu düzenle: Pazartesi');
  await click('4 / 5'); await fill('Antrenman notu', 'Synthetic edited lesson result.');
  await click('Sonucu kaydet'); await waitFor(() => has('Sonucu düzenle: Pazartesi'), 'edited Monday saved');
  await click('Çarşamba: Planlı antrenman'); await click('Sonuç gir: Çarşamba');
  await click('Atlandı'); await click('Sonucu kaydet');
  await waitFor(() => has('Sonucu düzenle: Çarşamba'), 'Wednesday skipped saved');
  await click('İlerleme'); await waitFor(() => has('Tamamlanan: 1 / 3'), 'one completed');
  await waitFor(() => has('Atlanan: 1'), 'one skipped');
  assert.equal(await has('İşaretlenmeyen: 1'), true);
  await click('Antrenman geçmişi'); await waitFor(() => has('Synthetic edited lesson result.'), 'edited note in history');
  assert.equal(await has('Zorluk: 4 / 5'), true); assert.equal(feedbackPosts, 3);
  await click('Planımı Değerlendir', true);
  let active = original;
  if (revisionTest) {
    await waitFor(() => has('Yeni plan sürümü oluşturuldu.'), 'fake-client revision');
    // The UI renders server-computed differences, not an invented model summary.
    assert.equal(await has('Egzersiz çıkarıldı'), true);
    await click('Yeni planı aç'); await waitFor(() => has('Haftalık şablon'), 'new version');
    active = await evaluate(`new URL(location.href).searchParams.get('id')`);
    assert.ok(active); assert.notEqual(active, original);
    await click('İlerleme'); await click('Önceki planı görüntüle');
    await waitFor(() => has('Haftalık şablon'), 'old version'); await click('İlerleme');
    await waitFor(() => has('Önceki bir plan sürümünü görüntülüyorsun.'), 'archived version');
    assert.equal(await has('Tamamlanan: 1 / 3'), true); assert.equal(await has('Atlanan: 1'), true);
    await click('Antrenman geçmişi'); await waitFor(() => has('Synthetic edited lesson result.'), 'old history preserved');
    await click('Etkin planı aç'); await waitFor(() => has('Haftalık şablon'), 'active version');
    assert.equal(planReads.at(-1), active);
    console.log('PASS MOCK ONLY: validated new version, real changes, old history and previous/active links');
  } else {
    await waitFor(() => has('AI bağlantısı sunucuda ayarlanmamış.'), 'explicit missing-key error');
    assert.equal(planReads.at(-1), original);
    assert.equal(await has('Yeni plan sürümü oluşturuldu.'), false);
    console.log('PASS lesson: missing-key error preserves rule based plan; no live Groq');
  }
  await closeBrowser(); await connectBrowser(); await send('Page.navigate', { url:origin });
  await click('Kayıtlı profilimi gör  →', false, { route:'/', heading:'Kaldığın yerden devam et.' });
  await waitFor(() => has('Dambıl'), 'profile restored');
  assert.equal(await has('Egzersiz matı'), true); assert.equal(await has('45'), true);
  await click('Planımı Gör', false, { route:'/summary', heading:'Profilin bir bakışta' });
  await waitFor(() => has('Haftalık şablon'), 'same saved plan');
  assert.equal(planReads.at(-1), active);
  await click('İlerleme');
  if (revisionTest) {
    await click('Önceki planı görüntüle'); await waitFor(() => has('Haftalık şablon'), 'reopened old version');
    await click('İlerleme');
  }
  await waitFor(() => has('Tamamlanan: 1 / 3'), 'restored completed');
  assert.equal(await has('Atlanan: 1'), true);
  await click('Antrenman geçmişi'); await waitFor(() => has('Synthetic edited lesson result.'), 'restored history');
  assert.equal(planPosts, 1); assert.equal(feedbackPosts, 3);
  await stop(backend); await send('Page.reload', { ignoreCache:true });
  await waitFor(() => has('Sunucuya ulaşılamadı.'), 'startup backend failure');
  await startBackend(origin); await click('Tekrar dene');
  await waitFor(() => has('Haftalık şablon'), 'retry after backend restart');
  await click('İlerleme'); await waitFor(() => has('Tamamlanan: 1 / 3'), 'history after server restart');
  console.log(`RESULT: ${revisionTest ? 'FAKE GROQ revision UI' : 'rule_based/missing-key lesson'} smoke passed; real Chrome 390×844 + FastAPI + temporary SQLite. Native/live Groq not tested.`);
}

try {
  await stat(path.join(output,'index.html'));
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0,'127.0.0.1',resolve); });
  const origin = `http://127.0.0.1:${server.address().port}`;
  await startBackend(origin);
  await connectBrowser();
  await send('Page.navigate', { url: origin });
  await profileWizard();
  if (lessonMode) {
    await lessonSmoke(origin);
  } else if (trackingMode) {
    await trackingSmoke(origin);
  } else if (planMode) {
    await planSmoke(origin);
  } else {
  await send('Page.reload', { ignoreCache:true });
  await waitFor(() => has('Profilin kaydedildi.'), 'reload restores summary');
  assert.equal(await evaluate(`document.querySelector('input')===null && document.body.innerText.includes('Demo Kullanıcı')`),true);
  console.log('PASS web: reload restores the saved profile from API');
  await click('English');
  await waitFor(() => has('Your profile is saved.'), 'English summary');
  await waitFor(() => evaluate(`localStorage.getItem('fitagent.language.v1')==='en'`), 'English preference stored');
  await closeBrowser();
  await connectBrowser(); await send('Page.navigate', { url:`${origin}/summary` });
  await waitFor(() => has('Your profile is saved.'), 'fresh browser process restores session and language');
  console.log('PASS web: closed/reopened Chrome keeps session, profile and English language');
  await click('Türkçe'); await click('Tercihlerimi Düzenle');
  for (let n=1;n<6;n++) { await step(n); await click('Devam Et'); }
  await step(6);
  await fill('Kilo (kg)','73,5');
  await stop(backend);
  await click('Kaydet ve Özeti Gör');
  await waitFor(() => has('Sunucuya ulaşılamadı.'), 'offline save error');
  assert.equal(await evaluate(`document.querySelector('input[aria-label="Kilo (kg)"]').value`),'73,5');
  assert.equal(await evaluate('location.pathname'),'/profile');
  console.log('PASS web: stopped backend shows error, retains draft and stays on form');
  await startBackend(origin);
  await click('Kaydet ve Özeti Gör');
  await waitFor(() => has('Profilin kaydedildi.'), 'retry saves');
  await send('Page.reload', { ignoreCache:true });
  await waitFor(() => has('Profilin kaydedildi.'), 'restores after backend restart');
  await click('Kişisel bilgiler ve ek tercihler');
  assert.equal(await has('73.5'),true);
  console.log('PASS web: backend restart → retry → updated profile survives reload');
  await stop(backend);
  await send('Page.reload', { ignoreCache:true });
  await waitFor(() => has('Sunucuya ulaşılamadı.'), 'startup outage is explicit');
  assert.equal(await has('Önce seni tanıyalım'),false);
  console.log('PASS web: startup network error is not mistaken for a missing profile');
  console.log('RESULT: 7 web smoke scenarios passed; real Chrome + HTTP + temporary SQLite. Native untested.');
  }
} catch (error) {
  // Diagnostics deliberately omit values, profile text and bearer tokens.
  if (ws?.readyState === WebSocket.OPEN) {
    console.error('Network diagnostics:', JSON.stringify(networkDiagnostics));
    console.error('Smoke diagnostics:', await evaluate(`JSON.stringify({
      route:location.pathname,
      fields:[...document.querySelectorAll('input,textarea')].map(x=>({label:x.getAttribute('aria-label'),empty:!x.value})),
      messages:[...document.querySelectorAll('[aria-live="polite"]')].map(x=>x.textContent),
      language:localStorage.getItem('fitagent.language.v1'),
      savedSummaryEnglish:document.body.innerText.includes('Your profile is saved.'),
      savedSummaryTurkish:document.body.innerText.includes('Profilin kaydedildi.')
    })`));
  }
  throw error;
} finally {
  ws?.close(); await stop(browser); await stop(backend);
  await new Promise(resolve => server.close(resolve));
  await rm(temporary, { recursive:true, force:true });
}
