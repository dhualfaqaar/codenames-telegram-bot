import assert from 'node:assert/strict';
import { WhoKnowsProfiles, PROFILE_QUESTIONS, type ProfileStore } from '../src/services/whoKnowsProfiles';
class Memory implements ProfileStore {
 data=new Map<string,unknown>(); private pending:Promise<unknown>=Promise.resolve();
 async get<T>(key:string):Promise<T|undefined>{const value=this.data.get(key);return value===undefined?undefined:structuredClone(value) as T;}
 async put(key:string,value:unknown){this.data.set(key,structuredClone(value));}
 async transaction<T>(fn:(tx:Pick<ProfileStore,'get'|'put'>)=>Promise<T>):Promise<T>{const next=this.pending.then(()=>fn(this));this.pending=next.catch(()=>{});return next;}
}
const store=new Memory(), service=new WhoKnowsProfiles(store), owner={id:'111'}, friend={id:'222'}, stranger={id:'333'};
const ask=PROFILE_QUESTIONS.slice(0,10).map((q,i)=>({question:q.id,choice:i%6}));
assert(PROFILE_QUESTIONS.length>=30 && PROFILE_QUESTIONS.every(q=>q.choices.length===6 && new Set(q.choices).size===6));
assert.equal((await service.handle(owner,'saveDraft',{name:'أحمد',title:'اختبار أحمد',theme:'blue',answers:ask.slice(0,9)})).status,200);
assert.equal((await service.handle(owner,'publish')).status,400);
await service.handle(owner,'saveDraft',{name:'أحمد',title:'اختبار أحمد',theme:'blue',answers:ask});
const created:any=await service.handle(owner,'publish');assert.equal(created.status,200);const id=created.data.profile.id;
assert(!JSON.stringify(created.data.profile).includes('"choice"'));
const savedText=PROFILE_QUESTIONS[0].text, savedChoice=PROFILE_QUESTIONS[0].choices[0];
PROFILE_QUESTIONS[0].text='تغيير لاحق في بنك الأسئلة';PROFILE_QUESTIONS[0].choices[0]='خيار مختلف';
const view:any=await service.handle(friend,'view',{id});assert.equal(view.status,200);assert(!JSON.stringify(view.data).includes('\"choice\"'));assert.equal(view.data.profile.questions.length,10);
assert.equal(view.data.profile.questions[0].text,savedText,'published text is immutable');assert.equal(view.data.profile.questions[0].choices[0],savedChoice,'published options are immutable');
PROFILE_QUESTIONS[0].text=savedText;PROFILE_QUESTIONS[0].choices[0]=savedChoice;
assert.equal((await service.handle(stranger,'stats',{id})).status,404);
assert.equal((await service.handle(stranger,'ownerDetails',{id})).status,404);const details:any=await service.handle(owner,'ownerDetails',{id});assert.equal(details.data.profile.items.length,10);assert.equal(details.data.profile.items[0].answer,savedChoice);
assert.equal((await service.handle(stranger,'stop',{id})).status,404);
assert.equal((await service.handle(owner,'submit',{id,name:'أحمد',answers:ask})).status,403);
assert.equal((await service.handle(friend,'submit',{id,name:'',answers:ask})).status,400);
assert.equal((await service.handle(friend,'submit',{id,name:'صديق',answers:ask.slice(1)})).status,400);
const wrong=ask.map(a=>({...a,choice:(a.choice+1)%6}));
const [first,again]:any[]=await Promise.all([service.handle(friend,'submit',{id,name:'صديق',answers:wrong}),service.handle(friend,'submit',{id,name:'صديق',answers:ask})]);
assert.equal(first.data.score,0);assert.equal(again.data.score,0);assert.equal(again.data.alreadyCompleted,true);
assert(!JSON.stringify(first.data).includes('choice'));assert(!JSON.stringify(first.data).includes('answers'));
const stats:any=await service.handle(owner,'stats',{id});assert.equal(stats.data.count,1);assert.equal(stats.data.results[0].name,'صديق');assert(!JSON.stringify(stats.data).includes('222'));
await service.handle(owner,'saveDraft',{name:'أحمد',title:'نسخة ثانية',theme:'rose',answers:ask.map(a=>({...a,choice:(a.choice+2)%6}))});
const second:any=await service.handle(owner,'publish');assert.notEqual(second.data.profile.id,id);
const original:any=await service.handle(stranger,'view',{id});assert.equal(original.data.profile.title,'اختبار أحمد');
assert.equal((await service.handle(owner,'stop',{id})).status,200);assert.equal((await service.handle(stranger,'view',{id})).status,404);
const restart=new WhoKnowsProfiles(store);assert.equal((await restart.handle(owner,'stats',{id})).status,200);
console.log('Profile quiz: 40 six-choice questions, private immutable profiles, no answer leaks, owner-only stats, atomic first attempts and stop passed.');
