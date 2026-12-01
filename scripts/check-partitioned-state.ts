import assert from 'node:assert/strict';
import { PartitionedBotState, PARTITIONED_HEAD } from '../src/services/partitionedBotState';
import { TelegramBotManager } from '../server/telegramBot';

class MemoryStorage {
  data = new Map<string, any>();
  written: string[] = [];
  failAfter = Infinity;
  async get(key: string) { return structuredClone(this.data.get(key)); }
  async transaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    const pending = new Map<string, any>();
    const result = await fn({ put: async (key: string, value: any) => {
      if (pending.size >= this.failAfter) throw new Error('injected failure');
      pending.set(key, structuredClone(value));
    } });
    for (const [key, value] of pending) { this.data.set(key, value); this.written.push(key); }
    return result;
  }
}
const db = new MemoryStorage();
const manager = new TelegramBotManager('TEST:TOKEN', '42', true);
const legacy = manager.exportState();
legacy.users = Array.from({ length: 300 }, (_, i) => [String(i + 1), {
  id: String(i + 1), name: `مستخدم ${i}`, username: undefined, firstSeen: 1, lastSeen: 2, started: true, blocked: false, actions: 3
}]);
legacy.chats = Array.from({ length: 130 }, (_, i) => [String(i), { id: String(i), type: 'group', title: `مجموعة ${i}`, lastSeen: 1 }]);
legacy.games = [['-1', { id: '-1', status: 'playing', players: [{ id: '1', name: 'لاعب' }] }]];
legacy.whispers = [['2', { nested: [1, undefined, 'نص'], flag: false }]];
db.data.set('state', structuredClone(legacy));
const state = new PartitionedBotState(db);
assert.deepEqual(await state.load(), legacy);
// Migration failure must not leave a partial manifest or alter the original.
db.failAfter = 3;
await assert.rejects(() => state.save(legacy), /injected failure/);
assert.equal(db.data.has(PARTITIONED_HEAD), false);
assert.deepEqual(db.data.get('state'), legacy);
assert.equal(db.written.length, 0);
db.failAfter = Infinity;
await state.save(legacy);
assert.deepEqual(db.data.get('state'), legacy); // retained, not used as a live backup
assert.ok(db.data.has(PARTITIONED_HEAD));
const recovered = new PartitionedBotState(db);
const restored: any = await recovered.load();
assert.deepEqual(restored, legacy);
const resumed = new TelegramBotManager('TEST:TOKEN', '42', true);
resumed.importState(restored);
assert.deepEqual(resumed.exportState(), legacy);
// No write for identical data; one page for a single user's change.
db.written.length = 0;
await recovered.save(restored);
assert.deepEqual(db.written, []);
restored.users[145][1].actions++;
await recovered.save(restored);
assert.deepEqual(db.written, ['bot-state:v2:users:1']);
assert.equal((await new PartitionedBotState(db).load() as any).users[145][1].actions, 4);
// Failure after a successful migration must keep the previous complete version.
const before = await new PartitionedBotState(db).load();
restored.users[0][1].actions++;
restored.games[0][1].status = 'finished';
db.failAfter = 1;
await assert.rejects(() => recovered.save(restored), /injected failure/);
assert.deepEqual(await new PartitionedBotState(db).load(), before);
db.failAfter = Infinity;
await recovered.save(restored);
assert.deepEqual(await new PartitionedBotState(db).load(), restored);
// A missing or corrupt page must never silently fall back to the stale legacy state.
const missing = db.data.get('bot-state:v2:users:1');
db.data.delete('bot-state:v2:users:1');
await assert.rejects(() => new PartitionedBotState(db).load(), /Invalid bot state page/);
db.data.set('bot-state:v2:users:1', missing);
// Shrinking then regrowing pages must not reuse stale data.
restored.users = restored.users.slice(0, 100);
await recovered.save(restored);
restored.users.push(...legacy.users.slice(100));
await recovered.save(restored);
assert.deepEqual((await new PartitionedBotState(db).load() as any).users, restored.users);
// Map and Set are not compared using JSON; they must be saved even if changed in-place.
restored.customWords = new Set(['one']);
await recovered.save(restored);
restored.customWords.add('two');
await recovered.save(restored);
assert.deepEqual((await new PartitionedBotState(db).load() as any).customWords, new Set(['one', 'two']));
console.log('Partition migration, restart, change isolation, rollback and corruption tests passed.');
// Upgrade an actual v100-style manifest that predates the new optional maps.
const oldDb = new MemoryStorage(); oldDb.data = new Map(structuredClone([...db.data.entries()]));
const oldHead=oldDb.data.get(PARTITIONED_HEAD);
for(const key of ['playlists','playlistRuns','playlistDrafts','musicRecognitionDrafts','musicRecognitionQuota']) delete oldHead.pages[key];
oldDb.data.set(PARTITIONED_HEAD,oldHead);
const upgraded=new PartitionedBotState(oldDb);const oldState:any=await upgraded.load();
assert.deepEqual(oldState.playlists,[]);assert.deepEqual(oldState.musicRecognitionQuota,[]);
oldState.playlists=Array.from({length:35},(_,i)=>[String(i),{id:String(i),tracks:[{fileId:'A'.repeat(400)}]}]);
await upgraded.save(oldState);assert.equal(oldDb.data.get(PARTITIONED_HEAD).pages.playlists,3);
assert.deepEqual((await new PartitionedBotState(oldDb).load() as any).playlists,oldState.playlists);
console.log('v100 manifest upgrade and small playlist pages passed.');

// v102 recognition drafts and quota must not restore live flows; other persisted data survives.
const v102db = new MemoryStorage();
const v102 = structuredClone(legacy);
v102.musicRecognitionDrafts = [['222', Date.now()]];
v102.musicRecognitionQuota = [['global', {day:'2026-10-20',count:7}]];
v102.playlists = [['LIST23456789',{id:'LIST23456789',name:'قائمة',owner:'222',members:[],blocked:[],tracks:[]}]];
const beforeUpgrade = new PartitionedBotState(v102db); await beforeUpgrade.load(); await beforeUpgrade.save(v102);
const afterUpgrade = new PartitionedBotState(v102db); const from102:any = await afterUpgrade.load();
const bot103 = new TelegramBotManager('TEST:TOKEN','42',true); bot103.importState(from102);
const clean103:any = bot103.exportState();
assert.deepEqual(clean103.musicRecognitionDrafts, []); assert.deepEqual(clean103.musicRecognitionQuota, []);
assert.deepEqual(clean103.playlists, v102.playlists); assert.deepEqual(clean103.users, v102.users);
await afterUpgrade.save(clean103);
const loaded103:any = await new PartitionedBotState(v102db).load();
assert.deepEqual(loaded103.playlists, v102.playlists); assert.deepEqual(loaded103.musicRecognitionDrafts, []);
console.log('v102 recognition drafts retired; playlists and users retained.');
