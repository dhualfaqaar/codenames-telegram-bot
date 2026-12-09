import assert from 'node:assert/strict';
import { WhoKnowsDuels } from '../src/services/whoKnowsDuels';
import type { ProfileStore } from '../src/services/whoKnowsProfiles';
class Memory implements ProfileStore {data=new Map<string,unknown>();queue:Promise<unknown>=Promise.resolve();async get<T>(k:string):Promise<T|undefined>{const v=this.data.get(k);return v===undefined?undefined:structuredClone(v) as T;}async put(k:string,v:unknown){this.data.set(k,structuredClone(v));}transaction<T>(f:(t:Pick<ProfileStore,'get'|'put'>)=>Promise<T>):Promise<T>{const p=this.queue.then(()=>f(this));this.queue=p.catch(()=>{});return p;}}
const a={id:'111'},b={id:'222'},c={id:'333'}, store=new Memory(), s=new WhoKnowsDuels(store);
for(const mode of ['direct','rank','truth'] as const){
 const created:any=await s.handle(a,'create',{mode,name:'أحمد'}),id=created.data.room.id;
 assert.equal((await s.handle(c,'view',{id})).status,403);
 assert.equal((await s.handle(b,'join',{id,name:'علي'})).status,200);
 assert.equal((await s.handle(c,'join',{id,name:'ثالث'})).status,409);
 const total=mode==='direct'?10:mode==='rank'?4:3;
 for(let i=0;i<total;i++){
  const ownA=mode==='direct'?0:mode==='rank'?[0,1,2,3]:{statements:['أحب البحر','أحب الشاي','أحب السفر'],lie:1};
  const ownB=mode==='direct'?1:mode==='rank'?[3,2,1,0]:{statements:['أحب الصيف','أحب الرسم','أحب النوم'],lie:2};
  const first:any=await s.handle(a,'own',{id,value:ownA});assert.equal(first.data.room.phase,'own');assert(!JSON.stringify(first.data.room).includes('"lie"'));
  const second:any=await s.handle(b,'own',{id,value:ownB});assert.equal(second.data.room.phase,'guess');
  const viewA:any=await s.handle(a,'view',{id});assert(!JSON.stringify(viewA.data.room).includes('"lie"'));
  if(mode==='truth')assert.deepEqual(viewA.data.room.truthStatements,(ownB as {statements:string[];lie:number}).statements);
  const ga=mode==='direct'?1:mode==='rank'?[3,2,1,0]:2, gb=mode==='direct'?0:mode==='rank'?[0,1,2,3]:1;
  await s.handle(a,'guess',{id,value:ga});assert.equal((await s.handle(a,'guess',{id,value:ga})).status,409);
  const done:any=await s.handle(b,'guess',{id,value:gb});assert.equal(done.data.room.phase,i===total-1?'done':'own');
 }
 const end:any=await new WhoKnowsDuels(store).handle(a,'view',{id});assert.deepEqual(end.data.room.players.map((p:any)=>p.score),mode==='rank'?[16,16]:[total,total]);assert(!JSON.stringify(end.data).includes('winner'));
}
console.log('Simultaneous duels: 10 matching questions, ranking, two truths, server-held answers, no winner and restart passed.');
// The host chooses a total for every mode; old rooms remain readable.
for(const mode of ['direct','rank','truth'] as const){
 for(const total of [1,5,10,25]){
  const created:any=await s.handle(a,'create',{mode,name:'أحمد',total});assert.equal(created.status,200);const id=created.data.room.id;assert.equal(created.data.room.total,total);
  await s.handle(b,'join',{id,name:'علي'});const seen=new Set<string>();
  for(let round=0;round<total;round++){
   const av:any=await s.handle(a,'view',{id}),bv:any=await s.handle(b,'view',{id});assert.equal(av.data.room.total,total);assert.deepEqual(av.data.room.question,bv.data.room.question);
   if(mode!=='truth'){assert(!seen.has(av.data.room.question.id));seen.add(av.data.room.question.id)}
   const own=mode==='rank'?[0,1,2,3]:mode==='truth'?{statements:['واحد','اثنين','ثلاثة'],lie:0}:0;
   const guess=mode==='rank'?[0,1,2,3]:0;
   await s.handle(a,'own',{id,value:own});await s.handle(b,'own',{id,value:own});await s.handle(a,'guess',{id,value:guess});const next:any=await s.handle(b,'guess',{id,value:guess});assert.equal(next.data.room.phase,round===total-1?'done':'own');
  }
  const afterRestart:any=await new WhoKnowsDuels(store).handle(a,'view',{id});assert.equal(afterRestart.data.room.total,total);
 }
 for(const invalid of [0,26,-1,2.5,'10',null])assert.equal((await s.handle(a,'create',{mode,name:'أحمد',total:invalid})).status,400);
 const legacy:any=await s.handle(a,'create',{mode,name:'أحمد'});const oldId=legacy.data.room.id;const old:any=store.data.get('wkduel:room:'+oldId);delete old.total;store.data.set('wkduel:room:'+oldId,old);const restored:any=await s.handle(a,'view',{id:oldId});assert.equal(restored.data.room.total,mode==='direct'?10:mode==='rank'?4:3);
}
console.log('All three modes: custom lengths 1–25, unique questions, invalid limits and legacy room persistence passed.');
