import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
// jsdom is only a development test dependency and has no bundled declarations.
// @ts-expect-error Missing @types/jsdom in this repository.
import {JSDOM} from 'jsdom';
import {WhoKnowsProfiles,type ProfileStore} from '../src/services/whoKnowsProfiles';
import {WhoKnowsDuels} from '../src/services/whoKnowsDuels';
class Store implements ProfileStore {data=new Map<string,unknown>();q:Promise<unknown>=Promise.resolve();async get<T>(k:string):Promise<T|undefined>{const v=this.data.get(k);return v===undefined?undefined:structuredClone(v) as T;}async put(k:string,v:unknown){this.data.set(k,structuredClone(v))}transaction<T>(f:(t:Pick<ProfileStore,'get'|'put'>)=>Promise<T>):Promise<T>{const p=this.q.then(()=>f(this));this.q=p.catch(()=>{});return p;}}
const store=new Store(),profiles=new WhoKnowsProfiles(store),duels=new WhoKnowsDuels(store);let shared='';
const dom=new JSDOM(readFileSync('public/who-knows-app.html','utf8'),{url:'https://example.test/who-knows',runScripts:'dangerously',beforeParse(w:any){w.Telegram={WebApp:{initData:'signed',ready(){},expand(){},openTelegramLink(q:string){shared=q}}};w.scrollTo=()=>{};w.fetch=async(_url:string,opts:any)=>{if(_url==='/api/interactive/config')return {ok:true,json:async()=>({botUsername:'test_bot'})};const request=JSON.parse(opts.body),app=request.kind==='profile'?profiles:duels;const res=await app.handle({id:'123456'},request.action,request.body);return {ok:res.status===200,status:res.status,json:async()=>res.data}};}});
const w:any=dom.window;const tick=()=>new Promise(r=>setTimeout(r,10));
async function click(label:string){for(let i=0;i<40;i++){const b=Array.from(w.document.querySelectorAll('button')).find((x:any)=>x.textContent.includes(label)) as any;if(b){b.click();await tick();return;}await tick();}throw Error('Missing button '+label+' on '+w.document.body.textContent.slice(0,300))}
try{
 await tick();w.document.querySelector('input').value='أحمد';await click('حفظ');assert(w.document.body.textContent.includes('رتّب أولوياتي'));assert(w.document.body.textContent.includes('حقيقتين وكذبة'));
 await click('منو يعرفني؟');
 await click('تخطّاه');assert(w.document.body.textContent.includes('مختار 0 من ١٠'));
 await click('اللي قبله');
 for(let i=0;i<10;i++){const choice=w.document.querySelector('button.choice');assert(choice);choice.click();await tick();}
 assert(w.document.body.textContent.includes('راجع اختبارك'));await click('انشر الاختبار');const link=w.document.querySelector('a.profile-link');assert(link && /^https:\/\/t.me\/test_bot\?start=wkp_[A-Z2-9]{16}$/.test(link.href));
 const app=w.document.getElementById('app');assert(!app.textContent.includes('ملفاتي'));assert(!Array.from(app.querySelectorAll('button')).some((b:any)=>/وقّف|بطاقة|ملفاتي/.test(b.textContent)));assert(!app.textContent.includes('الأسئلة والأجوبة'));await click('دز الرابط');assert.equal(new URL(shared).searchParams.get('url'),link.href);
 await click('عدّل أجوبتي');assert(app.textContent.includes('التعديل يأثر'));await click('✏️ تعديل');const option=w.document.querySelectorAll('button.choice')[1];option.click();await tick();assert.equal(w.document.querySelector('a.profile-link').href,link.href);
 await click('رجوع');await click('إحصائياتي');await click('نتائج اختباري');assert(app.textContent.includes('إحصائيات ملفك'));
 console.log('Who-knows DOM: modes menu, manual name, skipping/back, 10 choices, single link, answer editing and owner stats passed.');
}finally{dom.window.close()}
// An old account with multiple profiles goes straight to the latest active link.
const oldDraft={name:'قديم',title:'قديم',theme:'night',answers:((await profiles.handle({id:'99'},'questions')).data as any).questions.slice(0,10).map((q:any)=>({question:q.id,choice:0}))};
await profiles.handle({id:'99'},'saveDraft',oldDraft);const first:any=await profiles.handle({id:'99'},'publish');
await profiles.handle({id:'99'},'saveDraft',oldDraft);const newest:any=await profiles.handle({id:'99'},'publish');await profiles.handle({id:'99'},'accountName',{name:'كرار'});
const migrated=new JSDOM(readFileSync('public/who-knows-app.html','utf8'),{url:'https://example.test/who-knows',runScripts:'dangerously',beforeParse(w:any){w.Telegram={WebApp:{initData:'signed',ready(){},expand(){}}};w.scrollTo=()=>{};w.fetch=async(url:string,opts:any)=>{if(url==='/api/interactive/config')return {ok:true,json:async()=>({botUsername:'test_bot'})};const req=JSON.parse(opts.body),service=req.kind==='profile'?profiles:duels,res=await service.handle({id:'99'},req.action,req.body);return {ok:res.status===200,json:async()=>res.data}};}});
try{await tick();const w:any=migrated.window;const button=Array.from(w.document.querySelectorAll('button')).find((x:any)=>x.textContent.includes('منو يعرفني؟')) as any;assert(button);button.click();await tick();assert(w.document.querySelector('a.profile-link').href.endsWith('wkp_'+newest.data.profile.id));assert(!w.document.getElementById('app').textContent.includes('ملفاتي'));assert.equal((await profiles.handle({id:'88'},'view',{id:first.data.profile.id})).status,200);}finally{migrated.window.close()}
