import assert from 'node:assert/strict';
import {WhoKnowsNative} from '../src/services/whoKnowsNative';
import {WhoKnowsProfiles,type ProfileStore} from '../src/services/whoKnowsProfiles';
import {WhoKnowsDuels} from '../src/services/whoKnowsDuels';
class Memory implements ProfileStore {data=new Map<string,unknown>();queue:Promise<unknown>=Promise.resolve();async get<T>(k:string){const x=this.data.get(k);return x===undefined?undefined:structuredClone(x) as T}async put(k:string,v:unknown){this.data.set(k,structuredClone(v))}transaction<T>(f:(t:Pick<ProfileStore,'get'|'put'>)=>Promise<T>){const p=this.queue.then(()=>f(this));this.queue=p.catch(()=>{});return p}}
const store=new Memory(),profiles=new WhoKnowsProfiles(store),duels=new WhoKnowsDuels(store);
type Out={uid:string,text:string,kb:any[][]};const out:Out[]=[];
const bot={async sendMessage(uid:string,text:string,kb:any[][]=[]){out.push({uid,text,kb});},async answerCallbackQuery(){},async getBotUsername(){return 'test_bot'}};
let ui=new WhoKnowsNative(store,profiles,duels,bot,'111',true);
const last=(uid:string)=>out.filter(o=>o.uid===uid).at(-1)!;
const msg=async(uid:string,text:string)=>{assert(await ui.handle({message:{from:{id:+uid},chat:{id:+uid,type:'private'},text}}))};
const cb=async(uid:string,data:string)=>{assert(await ui.handle({callback_query:{id:'abc',from:{id:+uid},message:{chat:{id:+uid,type:'private'}},data}}))};
const press=async(uid:string,op:string,arg?:string|number)=>{const btn=last(uid).kb.flat().find((b:any)=>b.callback_data?.match(new RegExp(`^wn:\\d+:${op}${arg===undefined?'$':':'+arg+'$'}`)));assert(btn,`${uid} missing ${op}:${arg} on ${last(uid).text}`);await cb(uid,btn.callback_data)};
await cb('111','wn:home');await press('111','new');await msg('111','أحمد');await msg('111','من يعرفني؟');await press('111','theme',0);
for(let i=0;i<10;i++)await press('111','pick',i%6);
assert.match(last('111').text,/مراجعة/);await press('111','publish');const share=last('111').kb.flat().find((b:any)=>b.switch_inline_query).switch_inline_query;const id=share.slice('wknshare_'.length);assert.equal(id.length,16);
await msg('222',`/start wknp_${id}`);await msg('222','علي');for(let i=0;i<10;i++)await press('222','answer',(i+1)%6);await press('222','submit');assert.match(last('222').text,/نتيجتك 0\/10/);assert(!last('222').text.includes('جوابك الصحيح'));
await press('111','mystats');assert.match(last('111').text,/علي/);assert.equal((await profiles.handle({id:'222'},'stats',{id})).status,404);
// Reconstruct the UI to check persisted sessions and exercise every cooperative mode.
ui=new WhoKnowsNative(store,profiles,duels,bot,'111',true);
for(const mode of ['direct','rank','truth']){
 await cb('111','wn:home');await press('111','mode',mode);await msg('111','أحمد');const url=last('111').kb.flat().find((b:any)=>b.url)?.url;const room=/wknd_([A-Z2-9]{16})/.exec(decodeURIComponent(url))![1];
 await msg('222',`/start wknd_${room}`);await msg('222','علي');await cb('111','wn:refresh');
 const rounds=mode==='direct'?10:mode==='rank'?4:3;
 for(let i=0;i<rounds;i++){
  for(const uid of ['111','222']){
   if(mode==='direct')await press(uid,'roompick',0);
   else if(mode==='rank'){for(let n=0;n<4;n++)await press(uid,'rank',n);await press(uid,'rankconfirm');}
   else {for(let n=0;n<3;n++)await msg(uid,`${uid} statement ${n}`);await press(uid,'lie',1);}
  }
  await cb('111','wn:refresh');
  for(const uid of ['111','222']){if(mode==='rank'){for(let n=0;n<4;n++)await press(uid,'rank',n);await press(uid,'rankconfirm');}else await press(uid,'roompick',mode==='truth'?1:0);}
  await cb('111','wn:refresh');if(i<rounds-1)await cb('222','wn:refresh');
 }
 assert.match(last('111').text,/خلصت اللعبة/);assert(!last('111').text.includes('فائز:'));
}
await cb('222','wn:home');assert.match(last('222').text,/خاص/);
console.log('Native Telegram: profile privacy and persistence, simulated guest, all game modes and no winner passed.');
