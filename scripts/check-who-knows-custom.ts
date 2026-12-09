import assert from 'node:assert/strict';
import {WhoKnowsProfiles,type ProfileStore} from '../src/services/whoKnowsProfiles';
import {WhoKnowsChallenges} from '../src/services/whoKnowsChallenges';
class Store implements ProfileStore {data=new Map<string,unknown>();queue:Promise<unknown>=Promise.resolve();async get<T>(key:string){const x=this.data.get(key);return x===undefined?undefined:structuredClone(x) as T}async put(key:string,x:unknown){this.data.set(key,structuredClone(x))}transaction<T>(f:(tx:Pick<ProfileStore,'get'|'put'>)=>Promise<T>){const p=this.queue.then(()=>f(this));this.queue=p.catch(()=>{});return p}}
const store=new Store(),p=new WhoKnowsProfiles(store),s=new WhoKnowsChallenges(store),owner={id:'111'},other={id:'222'};await p.handle(owner,'accountName',{name:'المالك'});await p.handle(other,'accountName',{name:'الضيف'});
for(const mode of ['personal','rank','truth']){
 const opts=mode==='truth'?['أ','ب','ج']:['أ','ب','ج','د'];const body={mode,text:'سؤال '+mode,choices:opts,lie:1};
 assert.equal((await s.handle(owner,'saveCustom',{...body,choices:opts.map(()=> 'مكرر')})).status,400);assert.equal((await s.handle(owner,'saveCustom',{...body,text:' '.repeat(5)})).status,400);
 assert.equal((await s.handle(owner,'saveCustom',body)).status,200);const library:any=await s.handle(owner,'library',{mode});assert.equal(library.data.items.length,1);const item=library.data.items[0];assert.equal(item.text,body.text);
 if(mode==='personal')assert.equal(item.choices[item.answer],'أ');if(mode==='rank')assert.deepEqual(item.answer.map((i:number)=>item.choices[i]),opts);if(mode==='truth')assert.equal(item.choices[item.answer],'ب');
 const draft:any=await s.handle(owner,'prepare',{mode,method:'manual',ids:[item.id]});const made:any=await s.handle(owner,'create',{token:draft.data.token});const guest:any=await s.handle(other,'view',{id:made.data.id});assert.equal(guest.data.challenge.questions[0].text,body.text);assert(!JSON.stringify(guest.data).includes('answer'));
 assert.equal((await s.handle(other,'saveCustom',{...body,id:item.id})).status,404,'cannot edit another owner’s custom question');
 assert.equal((await s.handle(owner,'saveCustom',{...body,id:item.id,text:'تعديل '+mode})).status,200);const after:any=await s.handle(other,'view',{id:made.data.id});assert.deepEqual(after.data.challenge.questions,guest.data.challenge.questions,'published snapshot stays immutable');
 const submitted:any=await s.handle(other,'submit',{id:made.data.id,answers:[item.answer]});assert.equal(submitted.data.score,1);
}
const l:any=await s.handle(owner,'library',{mode:'personal'});assert.equal(l.data.items.length,1);assert.equal((await s.handle(owner,'saveCustom',{mode:'personal',id:'custom_BAD',text:'س',choices:['1','2','3','4']})).status,404);
// Mixed built-in/custom questions share each category's cap even under concurrency.
const full={id:'333'};await p.handle(full,'accountName',{name:'ممتلئ'});for(const [mode,limit] of [['personal',30],['rank',25],['truth',10]] as const){for(let i=0;i<limit-1;i++)assert.equal((await s.handle(full,'saveCustom',{mode,text:`سؤال ${i}`,choices:mode==='truth'?['أ','ب','ج']:['أ','ب','ج','د'],lie:0})).status,200);const request={mode,text:'آخر سؤال',choices:mode==='truth'?['أ','ب','ج']:['أ','ب','ج','د'],lie:0};const results=await Promise.all([s.handle(full,'saveCustom',request),s.handle(full,'saveCustom',request)]);assert.deepEqual(results.map(r=>r.status).sort(),[200,400]);const library:any=await s.handle(full,'library',{mode});assert.equal(library.data.items.length,limit);assert.equal((await s.handle(full,'saveCustom',{...request,id:library.data.items[0].id})).status,200);}
console.log('Custom questions: validation, isolated libraries, rank order, hidden answers and immutable links passed.');
