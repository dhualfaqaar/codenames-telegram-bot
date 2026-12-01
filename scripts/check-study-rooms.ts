import assert from 'node:assert/strict';
import { StudyRooms } from '../src/services/studyRooms';

class Store {
  data = new Map<string, unknown>();
  async get<T>(key: string) { const v = this.data.get(key); return v === undefined ? undefined : structuredClone(v) as T; }
  async put(key: string, value: unknown) { this.data.set(key, structuredClone(value)); }
}
const store = new Store(); let now = Date.UTC(2026, 9, 20, 20, 50); // 23:50 Baghdad
let app = new StudyRooms(store, () => now);
const a = {id:'100001',name:'علي'}, b = {id:'100002',name:'سارة'}, c = {id:'100003',name:'نور'};
const req = (user: typeof a, action = '', body: any = {}) => app.handle(user, action ? 'POST' : 'GET', {...body,action});
const ok = async (user: typeof a, action = '', body: any = {}) => {const r = await req(user,action,body); assert.equal(r.status,200,JSON.stringify(r)); return r.data;};
assert.equal((await req({id:'bad',name:'bad'})).status,401);
const created = await ok(a,'create',{name:'صفنا'}); const id = created.room.id; assert.equal(id.length,12);
await ok(b,'join',{roomId:id}); await ok(c,'join',{roomId:id});
assert.equal((await req(b,'seat',{seat:0})).status,409);
const race = await Promise.all([req(b,'seat',{seat:5}),req(c,'seat',{seat:5})]);
assert.deepEqual(race.map(r=>r.status).sort(),[200,409]);
await ok(b,'mood',{mood:'🤓'}); assert.equal((await ok(a)).room.players.find((p:any)=>p.id===b.id).mood,'🤓');
assert.equal((await req(b,'chatToggle')).status,403); await ok(a,'chatToggle'); assert.equal((await req(b,'chat',{text:'hi'})).status,403); await ok(a,'chatToggle'); await ok(b,'chat',{text:'أهلاً'});
assert.equal((await ok(a)).room.messages[0].text,'أهلاً');
assert.equal((await req(b,'start',{minutes:1,breakMinutes:1,count:2,subject:'__proto__'})).status,400);
await ok(b,'start',{minutes:20,breakMinutes:5,count:2,subject:'رياضيات',goal:'فصل ١'});
now += 12*60000; let snap = await ok(b); assert.equal(snap.user.todayMs,2*60000); assert.equal(snap.user.yesterdayMs,10*60000); assert.equal(snap.user.totalMs,12*60000);
// Another member cannot manipulate B's timer: only their authenticated identity is used.
assert.equal((await req(a,'pause',{userId:b.id})).status,409);
await ok(b,'pause'); now += 30*60000; assert.equal((await ok(b)).user.totalMs,12*60000);
await ok(b,'resume'); now += 8*60000; snap=await ok(b); assert.equal(snap.user.session.phase,'break'); assert.equal(snap.user.totalMs,20*60000);
now += 5*60000; snap=await ok(b); assert.equal(snap.user.session.phase,'study'); assert.equal(snap.user.totalMs,20*60000);
// Recreate the service over persisted storage, as after Durable Object eviction.
app = new StudyRooms(store, () => now); now += 30*60000; snap=await ok(b); assert.equal(snap.user.session.phase,'finished'); assert.equal(snap.user.totalMs,40*60000); assert.equal(snap.user.subjects['رياضيات'],40*60000);
assert(!JSON.stringify((await ok(a)).room).includes('رياضيات')); assert(!JSON.stringify((await ok(a)).room).includes('فصل ١'));
assert.equal((await ok(b)).user.notes, '', 'old users have empty notes');
await ok(b,'notesSave',{text:'فصل أول\nسطر ثاني'}); assert.equal((await ok(b)).user.notes,'فصل أول\nسطر ثاني');
assert.equal((await ok(a)).user.notes,'', 'notes remain private'); assert(!JSON.stringify((await ok(a)).room).includes('فصل أول'));
assert.equal((await req(b,'notesSave',{text:'a'.repeat(4001)})).status,400);
app = new StudyRooms(store, () => now); assert.equal((await ok(b)).user.notes,'فصل أول\nسطر ثاني');
await ok(b,'taskAdd',{text:'واجب'}); const task=(await ok(b)).user.tasks[0]; await ok(b,'taskToggle',{id:task.id}); assert((await ok(b)).user.tasks[0].done); assert.equal((await req(a,'taskToggle',{id:task.id})).status,404);
assert.equal((await req(c,'kick',{userId:b.id})).status,403); await ok(a,'kick',{userId:b.id}); assert.equal((await req(b,'join',{roomId:id})).status,403); assert.equal((await ok(b)).room,null);
await ok(a,'leave'); assert.equal((await ok(c)).room.hostId,c.id);
assert.equal((await req(c,'zone',{zone:'invalid/tz'})).status,400);
console.log('Study rooms: identity, room permissions, seats, privacy, clocks, breaks, restart and local day boundary passed.');
