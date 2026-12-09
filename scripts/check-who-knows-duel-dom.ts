import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
// @ts-expect-error jsdom has no bundled declarations in this project.
import { JSDOM } from 'jsdom';
import { WhoKnowsProfiles, type ProfileStore } from '../src/services/whoKnowsProfiles';
import { WhoKnowsDuels } from '../src/services/whoKnowsDuels';
class Store implements ProfileStore {data=new Map<string,unknown>();q:Promise<unknown>=Promise.resolve();async get<T>(k:string):Promise<T|undefined>{const v=this.data.get(k);return v===undefined?undefined:structuredClone(v) as T;}async put(k:string,v:unknown){this.data.set(k,structuredClone(v))}transaction<T>(f:(t:Pick<ProfileStore,'get'|'put'>)=>Promise<T>):Promise<T>{const p=this.q.then(()=>f(this));this.q=p.catch(()=>{});return p;}}
const store=new Store(),profiles=new WhoKnowsProfiles(store),duels=new WhoKnowsDuels(store),html=readFileSync('public/who-knows-app.html','utf8');let lastId='';
const tick=()=>new Promise(r=>setTimeout(r,8));
function makeBrowser(uid:string,url:string){let timer:(()=>void)|undefined;const dom=new JSDOM(html,{url:'https://example.test/who-knows'+url,runScripts:'dangerously',beforeParse(w:any){w.Telegram={WebApp:{initData:'signed',ready(){},expand(){}}};w.scrollTo=()=>{};w.setInterval=(f:()=>void)=>{timer=f;return 1};w.clearInterval=()=>{timer=undefined};w.fetch=async(_url:string,opts:any)=>{const x=JSON.parse(opts.body),res=await(x.kind==='profile'?profiles:duels).handle({id:uid},x.action,x.body);if(x.kind==='duel'&&x.action==='create'&&res.status===200)lastId=(res.data as any).room.id;return {ok:res.status===200,status:res.status,json:async()=>res.data}};}});const w:any=dom.window;return {dom,w,async poll(){timer?.();await tick()},async click(label:string){const button=Array.from(w.document.querySelectorAll('button')).find((x:any)=>x.textContent.includes(label)) as any;assert(button,`missing ${label}: ${w.document.body.textContent.slice(0,200)}`);button.click();await tick()},async choose(i:number){const b=w.document.querySelectorAll('button.choice')[i];assert(b);b.click();await tick()}}}
for(const [mode,label,rounds] of [['direct','المواجهة المباشرة',10],['rank','رتّب أولوياتي',4],['truth','حقيقتين وكذبة',3]] as const){
 const a=makeBrowser('123456','');await tick();if(a.w.document.querySelector('input')){a.w.document.querySelector('input').value='أحمد';await a.click('حفظ')}await a.click(label);if(mode==='rank'){assert(!a.w.document.querySelector('input'));for(let n=0;n<4;n++)await a.choose(n);await a.click('احفظ الترتيب');const setup:any=await duels.handle({id:'123456'},'setup',{mode:'rank'});assert.deepEqual(setup.data.questions[0].saved,[0,1,2,3]);await a.click('العب');}else if(mode==='truth'){assert.equal(a.w.document.querySelectorAll('input').length,3);a.w.document.querySelectorAll('input').forEach((x:any,i:number)=>x.value='setup '+i);await a.click('احفظ جُملي');assert(a.w.document.getElementById('app').textContent.includes('جملك المحفوظة'));await a.click('غيّر الجمل');a.w.document.querySelectorAll('input')[0].value='جملة معدلة';await a.click('احفظ جُملي');const saved:any=await duels.handle({id:'123456'},'setup',{mode:'truth'});assert.equal(saved.data.saved.statements[0],'جملة معدلة');await a.click('العب');}a.w.document.querySelector('input').value=String(rounds);await a.click('سوّي غرفة');assert(lastId);
 const b=makeBrowser('123457','?duel='+lastId);await tick();if(b.w.document.querySelector('input'))b.w.document.querySelector('input').value='علي';await b.click('ادخل الغرفة');await a.poll();
 for(let i=0;i<rounds;i++){
  if(mode==='truth'){
   for(const browser of [a,b]){if(Array.from(browser.w.document.querySelectorAll('button')).some((b:any)=>b.textContent.includes('استخدم جوابي')))await browser.click('استخدم جوابي');else {const inputs=browser.w.document.querySelectorAll('input');inputs.forEach((x:any,j:number)=>x.value='جملة '+j);await browser.click('ثبّت')}}
  }else if(mode==='rank'){
   for(const browser of [a,b]){if(!browser.w.document.querySelector('.choice.selected'))for(let j=0;j<4;j++)await browser.choose(j);await browser.click('ثبّت الترتيب')}
  }else{for(const [browser,n] of [[a,0],[b,1]] as const){if(Array.from(browser.w.document.querySelectorAll('button')).some((b:any)=>b.textContent.includes('استخدم جوابي')))await browser.click('استخدم جوابي');else await browser.choose(n)}}
  await a.poll();
  if(mode==='rank'){for(const browser of [a,b]){for(let j=0;j<4;j++)await browser.choose(j);await browser.click('ثبّت الترتيب')}}else{await a.choose(0);await b.choose(0)}
  await a.poll();
 }
 assert(a.w.document.body.textContent.includes('خلصت اللعبة'));assert(b.w.document.body.textContent.includes('خلصت اللعبة'));
 assert(!a.w.document.body.textContent.includes('الفائز'));a.dom.window.close();b.dom.window.close();
}
console.log('Who-knows DOM: two simulated Telegram users complete all three modes without a winner.');
const c=makeBrowser('123458','');await tick();c.w.document.querySelector('input').value='كرار';await c.click('حفظ');
assert(!c.w.document.body.textContent.includes('بدون فائز'));assert(!c.w.document.body.textContent.includes('وقت حلو'));
await c.click('المواجهة المباشرة');assert(c.w.document.body.textContent.includes('رجوع'));
const fields=c.w.document.querySelectorAll('input');fields[0].value='26';await c.click('سوّي غرفة');assert(c.w.document.body.textContent.includes('من ١ إلى ٢٥'));
fields[0].value='٢٥';await c.click('سوّي غرفة');assert(lastId);const selected:any=await duels.handle({id:'123458'},'view',{id:lastId});assert.equal(selected.data.room.total,25);
c.dom.window.close();
console.log('Interactive setup: concise home, back navigation and Arabic-number 25 limit passed.');
const writer=makeBrowser('123450','');await tick();writer.w.document.querySelector('input').value='كرار';await writer.click('حفظ');await writer.click('حقيقتين وكذبة');writer.w.document.querySelectorAll('input').forEach((x:any,i:number)=>x.value='حقيقة '+i);await writer.click('احفظ جُملي');await writer.click('العب');writer.w.document.querySelector('input').value='5';await writer.click('سوّي غرفة');const writingRoom=lastId;
const partner=makeBrowser('123451','?duel='+writingRoom);await tick();partner.w.document.querySelector('input').value='صديق';await partner.click('ادخل الغرفة');await writer.poll();await writer.click('أغيّر الجواب');writer.w.document.querySelectorAll('input')[0].value='جملة لم تنتهِ';partner.w.document.querySelectorAll('input').forEach((x:any,i:number)=>x.value='جملة '+i);await partner.click('ثبّت');await writer.poll();assert.equal(writer.w.document.querySelectorAll('input')[0].value,'جملة لم تنتهِ','other player readiness must not erase an in-progress answer');writer.dom.window.close();partner.dom.window.close();
