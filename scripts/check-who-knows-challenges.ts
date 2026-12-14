import assert from 'node:assert/strict';
import {WhoKnowsProfiles,PROFILE_QUESTIONS,type ProfileStore} from '../src/services/whoKnowsProfiles';
import {WhoKnowsChallenges} from '../src/services/whoKnowsChallenges';
class Memory implements ProfileStore {data=new Map<string,unknown>();q:Promise<unknown>=Promise.resolve();async get<T>(key:string){const v=this.data.get(key);return v===undefined?undefined:structuredClone(v) as T}async put(key:string,v:unknown){this.data.set(key,structuredClone(v))}async delete(key:string){return this.data.delete(key)}transaction<T>(fn:(tx:Pick<ProfileStore,'get'|'put'>)=>Promise<T>){const p=this.q.then(()=>fn(this));this.q=p.catch(()=>{});return p}}
const storage=new Memory(),p=new WhoKnowsProfiles(storage),s=new WhoKnowsChallenges(storage);const owner={id:'111'},friend={id:'222'},stranger={id:'333'};
async function create(body:any){const d:any=await s.handle(owner,'prepare',body);return d.status===200?s.handle(owner,'create',{token:d.data.token}):d}
await p.handle(owner,'accountName',{name:'علي'});await p.handle(friend,'accountName',{name:'صديق'});
for(let i=0;i<12;i++)assert.equal((await s.handle(owner,'save',{mode:'personal',id:PROFILE_QUESTIONS[i].id,value:i%6})).status,200);
const lib:any=await s.handle(owner,'library',{mode:'personal'});assert.equal(lib.data.items.length,12);assert(lib.data.catalog.length>=100);
assert.equal((await s.handle(stranger,'library',{mode:'personal'})).status,400);
const ids=lib.data.items.slice(1,4).map((q:any)=>q.id);assert.equal((await create({mode:'personal',method:'manual',ids:[ids[0],ids[0]]})).status,400);
const made:any=await create({mode:'personal',method:'manual',ids,expected:lib.data.items.slice(1,4)});const id=made.data.id;assert.equal(made.data.count,3);
const before:any=await s.handle(friend,'view',{id});assert.deepEqual(before.data.challenge.questions.map((x:any)=>x.id),ids);assert(!JSON.stringify(before.data).includes('answer'));
await s.handle(owner,'save',{mode:'personal',id:ids[0],value:5});const after:any=await s.handle(friend,'view',{id});assert.deepEqual(after.data.challenge.questions,before.data.challenge.questions);
const result:any=await s.handle(friend,'submit',{id,name:'صديق',answers:[1,0,3]});assert.equal(result.data.score,2);assert.equal(result.data.total,3);assert(!JSON.stringify(result.data).includes('mistakes'));
const replay:any=await s.handle(friend,'submit',{id,name:'صديق',answers:[0,0,0]});assert.equal(replay.data.score,2);assert.equal(replay.data.alreadyCompleted,true);
const ownActivity:any=await s.handle(friend,'activity');assert.equal(ownActivity.data.completed,1);assert.equal(ownActivity.data.recent.length,1);assert(!JSON.stringify(ownActivity.data).includes('mistakes'));assert.equal((await s.handle(stranger,'activity') as any).data.completed,0);

const ownerHistory:any=await s.handle(owner,'history');assert.equal(ownerHistory.data.results.length,1);assert.equal(ownerHistory.data.results[0].mistakes.length,1);assert.equal((await s.handle(stranger,'history') as any).data.results.length,0);
let delivered:any;await p.notifyResult(id,friend.id,async(o,m)=>{delivered={o,m};return true});assert.equal(delivered.o,owner.id);assert(delivered.m.includes('الأسئلة اللي غلط'));assert(delivered.m.includes('جوابك:'));let count=0;await p.notifyResult(id,friend.id,async()=>{count++;return true});assert.equal(count,0);
const random:any=await create({mode:'personal',method:'auto',count:10});assert.equal((await s.handle(friend,'view',{id:random.data.id}) as any).data.challenge.questions.length,10);
for(let i=0;i<5;i++)assert.equal((await s.handle(owner,'save',{mode:'rank',id:'rank'+i,value:[3,2,1,0]})).status,200);const rank:any=await create({mode:'rank',method:'auto',count:1});const rankView:any=await s.handle(friend,'view',{id:rank.data.id});assert(!JSON.stringify(rankView.data).includes('answer'));assert.equal((await s.handle(friend,'submit',{id:rank.data.id,answers:[[3,2,1,0]]}) as any).data.score,1);
for(let i=0;i<3;i++)assert.equal((await s.handle(owner,'save',{mode:'truth',value:{statements:[`أ ${i}`,`ب ${i}`,`ج ${i}`],lie:i}})).status,200);
const truths:any=await s.handle(owner,'library',{mode:'truth'});assert.equal(truths.data.items.length,3);const truth:any=await create({mode:'truth',method:'manual',ids:truths.data.items.map((x:any)=>x.id),expected:truths.data.items});const t:any=await s.handle(friend,'view',{id:truth.data.id});assert(!JSON.stringify(t.data).includes('answer'));assert.equal((await s.handle(friend,'submit',{id:truth.data.id,answers:[0,1,2]}) as any).data.score,3);
console.log('Challenge libraries: validated owner data, immutable selected snapshots, private scoring, notification and first attempt passed.');
// Limits and concurrent attempts preserve the first result and notify only once.
const third:any=await create({mode:'personal',method:'auto',count:5});
const concurrent:any[]=await Promise.all([s.handle(stranger,'submit',{id:third.data.id,name:'ثالث',answers:[0,0,0,0,0]}),s.handle(stranger,'submit',{id:third.data.id,name:'ثالث',answers:[1,1,1,1,1]})]);
assert.equal(concurrent.filter(x=>x.data.alreadyCompleted===false).length,1);assert.equal(concurrent[0].data.score,concurrent[1].data.score);
let sends=0;await Promise.all([p.notifyResult(third.data.id,stranger.id,async()=>{sends++;await new Promise(r=>setTimeout(r,5));return true}),p.notifyResult(third.data.id,stranger.id,async()=>{sends++;return true})]);assert.equal(sends,1);
assert.equal((await create({mode:'personal',method:'auto',count:31})).status,400);assert.equal((await create({mode:'truth',method:'auto',count:11})).status,400);
for(let i=12;i<30;i++)assert.equal((await s.handle(owner,'save',{mode:'personal',id:PROFILE_QUESTIONS[i].id,value:0})).status,200);assert.equal((await s.handle(owner,'save',{mode:'personal',id:PROFILE_QUESTIONS[30].id,value:0})).status,400);
assert.equal((await s.handle(owner,'save',{mode:'personal',id:PROFILE_QUESTIONS[0].id,value:2})).status,200,'editing stays possible at the limit');

// Both draft types are private, immutable after preparation, and publish once under races.
for(const method of ['manual','auto']){const libNow:any=await s.handle(owner,'library',{mode:'truth'});const selected=libNow.data.items.slice(0,1);const draft:any=await s.handle(owner,'prepare',method==='manual'?{mode:'truth',method,ids:[selected[0].id]}:{mode:'truth',method,count:1});const item=draft.data.items[0];assert.equal((await s.handle(friend,'create',{token:draft.data.token})).status,409);assert.equal((await s.handle(friend,'view',{id:draft.data.token})).status,404);await s.handle(owner,'save',{mode:'truth',id:item.id,value:{statements:['تعديل '+method,'ثاني','ثالث'],lie:1}});const [a,b]:any[]=await Promise.all([s.handle(owner,'create',{token:draft.data.token}),s.handle(owner,'create',{token:draft.data.token})]);assert.equal(a.data.id,b.data.id);const view:any=await s.handle(friend,'view',{id:a.data.id});assert.deepEqual(view.data.challenge.questions[0].choices,item.choices);const scored:any=await s.handle(friend,'submit',{id:a.data.id,answers:[item.answer]});assert.equal(scored.data.score,1);}
const stale:any=await s.handle(owner,'prepare',{mode:'truth',method:'auto',count:1});await s.handle(owner,'prepare',{mode:'truth',method:'auto',count:1});assert.equal((await s.handle(owner,'create',{token:stale.data.token})).status,409);
// Failed notifications remain queued, with the result still available, and can be retried.
const pending:any=await create({mode:'personal',method:'auto',count:1});await s.handle({id:'444'},'submit',{id:pending.data.id,name:'صديق',answers:[0]});let tries=0;await p.notifyResult(pending.data.id,'444',async()=>{tries++;return false});await p.notifyResult(pending.data.id,'444',async()=>{tries++;return true});assert.equal(tries,1);const jobKey=`wkprofile:notice:${pending.data.id}:444`;const job:any=await storage.get(jobKey);job.nextAt=0;await storage.put(jobKey,job);await p.notifyResult(pending.data.id,'444',async()=>{tries++;return true});assert.equal(tries,2);assert.equal(await storage.get(jobKey),undefined);

const exp:any=await s.handle(owner,'prepare',{mode:'personal',method:'auto',count:1});const record:any=await storage.get('wkchallenge:preview:111');record.createdAt=Date.now()-31*60*1000;await storage.put('wkchallenge:preview:111',record);assert.equal((await s.handle(owner,'create',{token:exp.data.token})).status,409);assert.equal((await s.handle(owner,'create',{mode:'personal',method:'auto',count:1})).status,400);

// Added answers are private, survive edits/re-entry, and remain in old snapshots.
for(const mode of ['personal','rank'] as const){
 const lib0:any=await s.handle(owner,'library',{mode});const q=lib0.data.catalog[0];const option='خيار جديد '+mode;
 assert.equal((await s.handle(owner,'saveOption',{mode,id:q.id,option:' '.repeat(3)})).status,400);
 assert.equal((await s.handle(owner,'saveOption',{mode,id:q.id,option:q.choices[0]})).status,400);
 assert.equal((await s.handle(owner,'saveOption',{mode,id:q.id,option,...(mode==='rank'?{value:[4,0,1,2]}:{})})).status,200);
 const lib1:any=await s.handle(owner,'library',{mode});const item=lib1.data.items.find((x:any)=>x.id===q.id);assert.equal(item.choices.length,q.choices.length+1);assert(mode==='rank'?item.answer.map((n:number)=>item.choices[n]).join('|')===[option,...q.choices.slice(0,3)].join('|'):item.choices[item.answer]===option);
 const draft:any=await s.handle(owner,'prepare',{mode,method:'manual',ids:[q.id],expected:[item]});const made2:any=await s.handle(owner,'create',{token:draft.data.token});const id2=made2.data.id;
 const visible:any=await s.handle(friend,'view',{id:id2});assert(!JSON.stringify(visible.data).includes('answer'));assert(!JSON.stringify(visible.data).includes('customOption'));
 assert.equal((await s.handle(owner,'saveAnswer',{mode,id:q.id,value:item.answer,expected:[]})).status,409);
 const revised=mode==='rank'?[0,1,2,3]:0;assert.equal((await s.handle(owner,'saveAnswer',{mode,id:q.id,value:revised,expected:item.choices})).status,200);
 const restart=new WhoKnowsChallenges(storage);const reopened:any=await restart.handle(owner,'library',{mode});assert.deepEqual(reopened.data.items.find((x:any)=>x.id===q.id).answer,revised);
 assert.deepEqual((await s.handle(friend,'view',{id:id2}) as any).data.challenge.questions,visible.data.challenge.questions);
 assert.equal((await s.handle(friend,'submit',{id:id2,answers:[item.answer]}) as any).data.score,1);
}
// The same player can resume, while other people never see their answers.
const resumeChallenge:any=await create({mode:'personal',method:'auto',count:3});const resumeId=resumeChallenge.data.id;
assert.equal((await s.handle(owner,'answer',{id:resumeId,index:0,value:1})).status,403);
assert.equal((await s.handle(friend,'answer',{id:resumeId,index:3,value:1})).status,400);
assert.equal((await s.handle(friend,'answer',{id:resumeId,index:0,value:99})).status,400);
await Promise.all([s.handle(friend,'answer',{id:resumeId,index:0,value:2}),s.handle(friend,'answer',{id:resumeId,index:2,value:3})]);
assert.deepEqual((await new WhoKnowsChallenges(storage).handle(friend,'view',{id:resumeId}) as any).data.progress,[2,null,3]);
assert.deepEqual((await s.handle(stranger,'view',{id:resumeId}) as any).data.progress,[null,null,null]);
assert.equal((await s.handle(owner,'view',{id:resumeId}) as any).data.progress,undefined);
assert.equal((await s.handle(friend,'submit',{id:resumeId,answers:[2,0,3]})).status,200);
assert.equal((await s.handle(friend,'answer',{id:resumeId,index:0,value:1})).status,409);
