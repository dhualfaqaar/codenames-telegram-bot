import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const bundle = await build({ entryPoints: ['scripts/fixtures/quiz-runtime-worker.mjs'], bundle: true, write: false, platform: 'browser', format: 'esm', target: 'es2022', external: ['node:*'], logLevel: 'silent' });
const edits: any[] = [];
let failEdits = false;
const disk = await mkdtemp(join(tmpdir(), 'quiz-do-test-'));
const options: ConstructorParameters<typeof Miniflare>[0] = { modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2025-09-23', compatibilityFlags: ['nodejs_compat'], durableObjects: { TEST_BOT: { className: 'TestBotState', useSQLite: true } }, durableObjectsPersist: disk, bindings: { TELEGRAM_BOT_TOKEN: '123:TEST', OWNER_ID: '111' }, outboundService: async (req: Request) => {
  const name = new URL(req.url).pathname.split('/').pop();
  const body: any = await req.json().catch(() => ({}));
  if (name === 'editMessageText') {
    edits.push(body);
    if (failEdits) return Response.json({ ok: false, error_code: 429, description: 'Too Many Requests' });
  }
  if (name === 'getMe') return Response.json({ ok: true, result: { id: 123, is_bot: true, first_name: 'Bot', username: 'test_bot' } });
  return Response.json({ ok: true, result: { message_id: 77 } });
} };
let mf = new Miniflare(options);
const get = async (path: string) => (await mf.dispatchFetch(`https://local.test${path}`)).json() as Promise<any>;
const press = async (updateId: number, user: number, data: string) => {
  const response = await mf.dispatchFetch('https://local.test/update', { method: 'POST', body: JSON.stringify({ update_id: updateId, callback_query: { id: `id${updateId}`, from: { id: user, first_name: `${user}`, is_bot: false }, chat_instance: 'test', data, message: { message_id: 77, date: 1, chat: { id: -1001234, type: 'channel', title: 'قناة' } } } }) });
  assert.equal(response.status, 200);
};
try {
  const { correctIdx } = await get('/setup');
  await press(1, 111, `gqa:${correctIdx}:dialects:normal:-1001234`);
  await press(2, 222, `gqa:${(correctIdx + 1) % 4}:dialects:normal:-1001234`);
  const resultSnapshot = await get('/snapshot');
  assert.equal(resultSnapshot.game.status, 'result');
  const resultEdit = edits.at(-1);
  assert.deepEqual(resultEdit.reply_markup.inline_keyboard, [], 'result has no waiting button');
  assert(resultEdit.text.includes('✅') && resultEdit.text.includes('❌'), 'result shows both answer marks');
  assert(!resultEdit.text.includes(resultSnapshot.game.deck[0][1]), 'dialect result does not reveal the answer');
  // Restart the runtime with real persisted SQLite state and its scheduled alarm.
  await mf.dispose();
  mf = new Miniflare(options);
  // Wait for real workerd alarm execution, not a direct invocation of alarm().
  const until = Date.now() + 12000;
  let snapshot;
  do {
    await new Promise(resolve => setTimeout(resolve, 200));
    snapshot = await get('/snapshot');
  } while (snapshot.game.round === 1 && Date.now() < until);
  assert.equal(snapshot.game.round, 2, JSON.stringify(snapshot));
  assert.equal(snapshot.game.status, 'playing');
  assert(!edits.some(e => e.reply_markup?.inline_keyboard?.flat().some((b: any) => b.text === '⏳ الجولة الجاية…')));
  assert(edits.some(e => e.reply_markup?.inline_keyboard?.flat().some((b: any) => String(b.callback_data).startsWith('gqa:'))));
  // Simulate a lost alarm: the existing cron request wakes due games without
  // requiring a user tap. No production endpoint is added by this fixture.
  const second = await get('/setup');
  await press(3, 111, `gqa:${second.correctIdx}:dialects:normal:-1001234`);
  await press(4, 222, `gqa:${second.correctIdx}:dialects:normal:-1001234`);
  assert.equal((await get('/snapshot')).game.status, 'result');
  await get('/forget-alarm');
  await new Promise(resolve => setTimeout(resolve, 2200));
  assert.equal((await get('/snapshot')).game.round, 1);
  const cron = await mf.dispatchFetch('https://local.test/football-alerts', { method: 'POST' });
  assert.equal(cron.status, 200);
  assert.equal((await get('/snapshot')).game.round, 2);
  // Inline callbacks have no chat/message ID: the DO must retain and edit the
  // inline message on the automatic transition after a runtime restart.
  const inline = await get('/setup-inline');
  for (const [uid, player] of [[5, 111], [6, 222]]) {
    const response = await mf.dispatchFetch('https://local.test/update', { method: 'POST', body: JSON.stringify({ update_id: uid, callback_query: { id: `inline${uid}`, from: { id: player, first_name: String(player), is_bot: false }, inline_message_id: 'inline-message-test', chat_instance: 'inline', data: `gqa:${inline.correctIdx}:dialects:normal:gq_i_test123` } }) });
    assert.equal(response.status, 200);
  }
  assert.equal((await get('/snapshot?chat=gq_i_test123')).game.status, 'result');
  await mf.dispose(); mf = new Miniflare(options);
  const inlineUntil = Date.now() + 12000;
  let inlineSnap;
  do {
    await new Promise(resolve => setTimeout(resolve, 200));
    inlineSnap = await get('/snapshot?chat=gq_i_test123');
  } while (inlineSnap.game.round === 1 && Date.now() < inlineUntil);
  assert.equal(inlineSnap.game.round, 2);
  assert(edits.some(e => e.inline_message_id === 'inline-message-test' && e.reply_markup?.inline_keyboard?.flat().some((b: any) => String(b.callback_data).startsWith('gqa:'))));
  // Telegram may reject the question edit: persist a retry and pause the
  // question deadline, including across a real runtime restart.
  const failedEdit = await get('/setup');
  await press(9, 111, `gqa:${failedEdit.correctIdx}:dialects:normal:-1001234`);
  await press(10, 222, `gqa:${failedEdit.correctIdx}:dialects:normal:-1001234`);
  failEdits = true;
  let failedSnap: any;
  const failedUntil = Date.now() + 9000;
  do {
    await new Promise(resolve => setTimeout(resolve, 200));
    failedSnap = await get('/snapshot');
  } while (!failedSnap.game.boardRetryAt && Date.now() < failedUntil);
  assert.equal(failedSnap.game.round, 2);
  assert(failedSnap.game.boardRetryAt);
  failEdits = false;
  await mf.dispose(); mf = new Miniflare(options);
  const recoveryUntil = Date.now() + 10000;
  let recovered: any;
  do {
    await new Promise(resolve => setTimeout(resolve, 200));
    recovered = await get('/snapshot');
  } while (recovered.game.boardRetryAt && Date.now() < recoveryUntil);
  assert.equal(recovered.game.round, 2);
  assert(!recovered.game.boardRetryAt);
  assert(recovered.game.roundDeadline >= Date.now() + 12000);

  // The real runtime retries an alarm whose state write fails, and the retry
  // persists the transition instead of acknowledging and losing it.
  const failedSave = await get('/setup');
  await press(7, 111, `gqa:${failedSave.correctIdx}:dialects:normal:-1001234`);
  await press(8, 222, `gqa:${failedSave.correctIdx}:dialects:normal:-1001234`);
  const attemptsBefore = (await get('/snapshot')).alarmAttempts;
  await get('/fail-next-alarm-save');
  const retryUntil = Date.now() + 14000;
  let retrySnap;
  do {
    await new Promise(resolve => setTimeout(resolve, 200));
    retrySnap = await get('/snapshot');
  } while ((retrySnap.alarmAttempts < attemptsBefore + 2 || !retrySnap.alarm) && Date.now() < retryUntil);
  assert(retrySnap.alarmAttempts >= attemptsBefore + 2, JSON.stringify(retrySnap));
  assert.equal(retrySnap.game.round, 2);
  await mf.dispose(); mf = new Miniflare(options);
  assert.equal((await get('/snapshot')).game.round, 2, 'retry persisted transition across restart');
  // An independent result handoff progresses even if the durable alarm was
  // lost after the result was displayed, without a user tap or cron.
  const handoff = await get('/setup?handoff=1');
  await press(11, 111, `gqa:${handoff.correctIdx}:dialects:normal:-1001234`);
  await press(12, 222, `gqa:${handoff.correctIdx}:dialects:normal:-1001234`);
  const result = await get('/snapshot');
  assert.equal(result.game.status, 'result');
  const handoffAttempts = result.alarmAttempts;
  await get('/forget-alarm');
  // No polling/requests to keep the object awake during the result pause.
  await new Promise(resolve => setTimeout(resolve, 3000));
  const handoffSnap = await get('/snapshot');
  assert.equal(handoffSnap.alarmAttempts, handoffAttempts, 'no alarm or manual tap triggered the handoff');
  assert.equal(handoffSnap.game.round, 2, JSON.stringify(handoffSnap));
  assert.equal(handoffSnap.game.status, 'playing');
  await mf.dispose(); mf = new Miniflare(options);
  assert.equal((await get('/snapshot')).game.round, 2, 'handoff persisted across restart');
  // The alarm and fallback racing for the same result must not skip a round.
  const raced = await get('/setup?handoff=1');
  await press(13, 111, `gqa:${raced.correctIdx}:dialects:normal:-1001234`);
  await press(14, 222, `gqa:${raced.correctIdx}:dialects:normal:-1001234`);
  await new Promise(resolve => setTimeout(resolve, 3000));
  assert.equal((await get('/snapshot')).game.round, 2);
  await new Promise(resolve => setTimeout(resolve, 1200));
  assert.equal((await get('/snapshot')).game.round, 2, 'alarm and handoff must not double advance');
  console.log('Real workerd Durable Object alarm, failed-save retry, restart, cron, lost-alarm handoff and Telegram callbacks passed (Telegram mocked).');
} finally { await mf.dispose(); await rm(disk, { recursive: true, force: true }); }
