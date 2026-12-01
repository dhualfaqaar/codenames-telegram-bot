import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const bundle = await build({ entryPoints: ['scripts/fixtures/quiz-runtime-worker.mjs'], bundle: true, write: false, platform: 'browser', format: 'esm', target: 'es2022', external: ['node:*'], logLevel: 'silent' });
const disk = await mkdtemp(join(tmpdir(), 'reminder-do-')); const messages: any[] = [];
const options: ConstructorParameters<typeof Miniflare>[0] = { modules: true, script: bundle.outputFiles[0].text, compatibilityDate: '2025-09-23', compatibilityFlags: ['nodejs_compat'], durableObjects: { TEST_BOT: { className: 'TestBotState', useSQLite: true } }, durableObjectsPersist: disk, bindings: { TELEGRAM_BOT_TOKEN: '123:TEST', OWNER_ID: '111' }, outboundService: async (req: Request) => {
  const name = new URL(req.url).pathname.split('/').pop(); const body: any = await req.json().catch(() => ({}));
  if (name === 'sendMessage') messages.push(body);
  if (name === 'getMe') return Response.json({ok:true,result:{id:123,is_bot:true,first_name:'Bot',username:'test_bot'}});
  return Response.json({ok:true,result:{message_id:7}});
} };
let mf = new Miniflare(options);
const get = async (path: string) => (await mf.dispatchFetch(`https://local.test${path}`)).json() as Promise<any>;
try {
  assert((await get('/setup-legacy-summaries')).ok);
  await mf.dispose(); mf = new Miniflare(options);
  // Let the real persisted, previously scheduled alarm fire after restart.
  await new Promise(resolve => setTimeout(resolve, 1800));
  assert((await get('/snapshot')).alarmAttempts >= 1, 'the persisted old alarm must actually fire');
  assert.equal(messages.length,0,'the old alarm itself must not send legacy summaries');
  const migrated=await get('/check-legacy-summaries');
  assert.equal(migrated.settings,500); assert.deepEqual(migrated.first,{zone:'Asia/Baghdad'}); assert.equal(migrated.deadline,null);
  assert.equal(messages.length,0,'legacy summary settings must never send messages after a DO restart');
  assert((await get('/setup-reminder')).alarm > Date.now());
  await mf.dispose(); mf = new Miniflare(options);
  const end = Date.now() + 12000; let snap: any;
  do { await new Promise(resolve => setTimeout(resolve, 200)); snap = await get('/reminder-snapshot'); } while (!snap.reminder?.done && Date.now() < end);
  assert(snap.reminder?.done, JSON.stringify(snap));
  assert.equal(messages.filter(m => m.text?.includes('تذكير: دراسة')).length, 1);
  assert(snap.reminder.deliveryToken);
  await mf.dispose(); mf = new Miniflare(options);
  const restored = await get('/reminder-snapshot'); assert(restored.reminder.done); assert.equal(restored.reminder.deliveryToken, snap.reminder.deliveryToken);
  console.log('Reminder SQLite durable alarm and restart delivery passed (Telegram mocked).');
} finally { await mf.dispose(); await rm(disk, {recursive:true,force:true}); }
