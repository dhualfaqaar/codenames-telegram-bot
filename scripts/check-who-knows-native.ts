import assert from 'node:assert/strict';
import {WhoKnowsNative} from '../src/services/whoKnowsNative';
import {WhoKnowsProfiles,PROFILE_QUESTIONS,type ProfileStore} from '../src/services/whoKnowsProfiles';
import {WhoKnowsDuels} from '../src/services/whoKnowsDuels';
class Memory implements ProfileStore {data=new Map<string,unknown>();queue:Promise<unknown>=Promise.resolve();async get<T>(k:string){const x=this.data.get(k);return x===undefined?undefined:structuredClone(x) as T}async put(k:string,v:unknown){this.data.set(k,structuredClone(v))}transaction<T>(f:(t:Pick<ProfileStore,'get'|'put'>)=>Promise<T>){const p=this.queue.then(()=>f(this));this.queue=p.catch(()=>{});return p}}
const store=new Memory(),profiles=new WhoKnowsProfiles(store),duels=new WhoKnowsDuels(store);
type Out={uid:string,text:string,kb:any[][],messageId:number,method:'send'|'edit'};const out:Out[]=[];let nextId=10;let missingMessage=false;
const bot={async sendMessage(uid:string,text:string,kb:any[][]=[]){const messageId=nextId++;out.push({uid,text,kb,messageId,method:'send'});return {ok:true,result:{message_id:messageId}};},async editMessageText(uid:string,messageId:number,text:string,kb:any[][]=[]){if(missingMessage){missingMessage=false;return {ok:false,description:'Bad Request: message to edit not found'};}out.push({uid,text,kb,messageId,method:'edit'});return {ok:true,result:{message_id:messageId}};},async answerCallbackQuery(){},async getBotUsername(){return 'test_bot'}};
let ui=new WhoKnowsNative(store,profiles,duels,bot,'111',true);
const last=(uid:string)=>out.filter(o=>o.uid===uid).at(-1)!;
const msg=async(uid:string,text:string)=>{assert(await ui.handle({message:{from:{id:+uid},chat:{id:+uid,type:'private'},text}}))};
const cb=async(uid:string,data:string)=>{assert(await ui.handle({callback_query:{id:'abc',from:{id:+uid},message:{message_id:last(uid)?.messageId||5,chat:{id:+uid,type:'private'}},data}}))};
const press=async(uid:string,op:string,arg?:string|number)=>{const btn=last(uid).kb.flat().find((b:any)=>b.callback_data?.match(new RegExp(`^wn:\\d+:${op}${arg===undefined?'$':':'+arg+'$'}`)));assert(btn,`${uid} missing ${op}:${arg} on ${last(uid).text}`);await cb(uid,btn.callback_data)};
await cb('111','hub:g:who_knows');assert.equal(last('111').method,'edit');await msg('111','أحمد');assert(!last('111').kb.flat().some((b:any)=>b.text.includes('سوّي اختبار')));assert(last('111').kb.flat().some((b:any)=>b.callback_data==='hub:duo'));await press('111','personal');assert.match(last('111').text,/اختار أسئلة ملفك/);const before=out.length;await press('111','skipq');assert.equal(out.length,before+1);assert.equal(last('111').method,'edit');await press('111','cancel');await press('111','personal');assert.match(last('111').text,/السؤال 2\//);missingMessage=true;await press('111','skipq');assert.equal(last('111').method,'send','deleted message gets one replacement');await press('111','backq');await press('111','backq');
for(let i=0;i<10;i++)await press('111','pick',i%6);
assert.match(last('111').text,/راجع ملفك/);await press('111','publish');assert(last('111').text.includes('ملف <b>أحمد</b> صار جاهز'));const direct=last('111').kb.flat().find((b:any)=>b.url?.startsWith('https://t.me/share/url?'));assert(direct);const target=new URL(direct.url).searchParams.get('url');const id=/wknp_([A-Z2-9]{16})/.exec(target!)?.[1];assert(id);assert.equal(target,`https://t.me/test_bot?start=wknp_${id}`);assert(last('111').text.includes(target!));const view:any=await profiles.handle({id:'222'},'view',{id});assert.equal(view.data.profile.title,'اختبار أحمد');assert.equal(view.data.profile.theme,'night');
await msg('222',`/start ${new URL(target!).searchParams.get('start')}`);await msg('222','علي');for(let i=0;i<10;i++)await press('222','answer',(i+1)%6);await press('222','submit');assert.match(last('222').text,/نتيجتك 0\/10/);assert(!last('222').text.includes('جوابك الصحيح'));
await cb('111','wn:home');await press('111','accountstats');await press('111','accountprofile');assert.match(last('111').text,/علي/);await cb('111','wn:home');await press('111','personal');assert.match(last('111').text,/رابطك:/);assert(last('111').text.includes('wknp_'+id));assert(!last('111').text.includes('الأسئلة والأجوبة'));assert(!last('111').kb.flat().some((b:any)=>/ملفاتي|وقّف|بطاقة/.test(b.text)));await press('111','editfile');assert.match(last('111').text,/اختار السؤال/);await press('111','editanswer',0);await press('111','saveanswer',2);assert(last('111').text.includes('wknp_'+id));assert.equal((await profiles.handle({id:'222'},'stats',{id})).status,404);assert.equal((await profiles.handle({id:'222'},'ownerDetails',{id})).status,404);
// Old multiple links are migrated without displaying a file list; earlier links still work.
const legacyDraft={name:'اسم قديم',title:'قديم',theme:'night',answers:PROFILE_QUESTIONS.slice(0,10).map(q=>({question:q.id,choice:0}))};
await profiles.handle({id:'333'},'saveDraft',legacyDraft);const old:any=await profiles.handle({id:'333'},'publish');await profiles.handle({id:'333'},'saveDraft',legacyDraft);const latest:any=await profiles.handle({id:'333'},'publish');await profiles.handle({id:'333'},'accountName',{name:'كرار'});
const prior=ui;ui=new WhoKnowsNative(store,profiles,duels,bot,'111',false);await cb('333','hub:g:who_knows');await press('333','personal');assert(last('333').text.includes('wknp_'+latest.data.profile.id));assert(!last('333').text.includes('اختار ملف'));assert(!last('333').kb.flat().some((b:any)=>b.text.includes('ملفاتي')));assert.equal((await profiles.handle({id:'444'},'view',{id:old.data.profile.id})).status,200);ui=prior;
// Reconstruct the UI to check persisted sessions and exercise every cooperative mode.
ui=new WhoKnowsNative(store,profiles,duels,bot,'111',true);
for(const mode of ['direct','rank','truth']){
 await cb('111','wn:home');await press('111','mode',mode);if(mode==='direct')await press('111','count',10);else {
  assert(!last('111').kb.flat().some((b:any)=>b.callback_data?.includes(':count:')));
  if(mode==='rank'){assert.match(last('111').text,/رتّب طلعاتك/);for(let n=0;n<4;n++)await press('111','srpick',n);await press('111','srsave');const saved:any=await duels.handle({id:'111'},'setup',{mode:'rank'});assert.deepEqual(saved.data.questions[0].saved,[0,1,2,3]);}
  else {assert.match(last('111').text,/اكتب الجملة 1/);for(let n=0;n<3;n++)await msg('111',`جملة محفوظة ${n}`);await press('111','setuplie',1);assert.match(last('111').text,/جملك المحفوظة/);await press('111','truthedit');for(let n=0;n<3;n++)await msg('111',`جملة جديدة ${n}`);await press('111','setuplie',2);const saved:any=await duels.handle({id:'111'},'setup',{mode:'truth'});assert.equal(saved.data.saved.statements[0],'جملة جديدة 0');assert.equal(saved.data.saved.lie,2);}
  await press('111','setupplay');await press('111','customcount');await msg('111',mode==='rank'?'٤':'٣');}const url=last('111').kb.flat().find((b:any)=>b.url)?.url;const room=/wknd_([A-Z2-9]{16})/.exec(decodeURIComponent(url))![1];
 await msg('222',`/start wknd_${room}`);await cb('111','wn:refresh');
 const rounds=mode==='direct'?10:mode==='rank'?4:3;
 for(let i=0;i<rounds;i++){
  for(const uid of ['111','222']){
   if(mode==='direct'){const has=last(uid).kb.flat().some((b:any)=>b.callback_data?.endsWith(':usesaved'));if(has)await press(uid,'usesaved');else await press(uid,'roompick',0);}
   else if(mode==='rank'){if(!last(uid).kb.flat().some((b:any)=>b.callback_data?.endsWith(':rankconfirm')))for(let n=0;n<4;n++)await press(uid,'rank',n);await press(uid,'rankconfirm');}
   else {if(last(uid).kb.flat().some((b:any)=>b.callback_data?.endsWith(':usesaved')))await press(uid,'usesaved');else {for(let n=0;n<3;n++)await msg(uid,`${uid} statement ${n}`);await press(uid,'lie',1);}}
  }
  await cb('111','wn:refresh');
  for(const uid of ['111','222']){if(mode==='rank'){for(let n=0;n<4;n++)await press(uid,'rank',n);await press(uid,'rankconfirm');}else await press(uid,'roompick',mode==='truth'?1:0);}
  await cb('111','wn:refresh');if(i<rounds-1)await cb('222','wn:refresh');
 }
 assert.match(last('111').text,/خلصت اللعبة/);assert(!last('111').text.includes('فائز:'));
}
await cb('222','wn:home');assert.match(last('222').text,/خاص/);
console.log('Native Telegram: profile privacy and persistence, simulated guest, all game modes and no winner passed.');
