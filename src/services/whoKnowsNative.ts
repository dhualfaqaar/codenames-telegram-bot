import { PROFILE_QUESTIONS, WhoKnowsProfiles, type ProfileStore } from './whoKnowsProfiles';
import { WhoKnowsDuels } from './whoKnowsDuels';
import { guestKey } from './whoKnowsAccount';

type Btn = {text:string;callback_data?:string;switch_inline_query?:string;url?:string};
interface Transport { sendMessage(id:string,text:string,keyboard?:Btn[][],parseMode?:string):Promise<any>; answerCallbackQuery(id:string,text?:string,alert?:boolean):Promise<any>; editMessageText(id:string,messageId:number,text:string,keyboard?:Btn[][],parseMode?:string):Promise<any>; getBotUsername():Promise<string|undefined>; }
type Draft={name:string;title:string;theme:string;answers:Array<{question:string;choice:number}>};
type Session={rev:number;stage:string;guest:boolean;messageId?:number;draft?:Draft;index?:number;ids?:string[];profile?:any;answers?:number[];name?:string;mode?:string;total?:number;roomId?:string;roomRound?:number;roomPhase?:string;rank?:number[];truth?:string[];editOwn?:boolean};
const sk=(uid:string)=>`wknative:session:${uid}`;
const esc=(x:unknown)=>String(x??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const clean=(x:unknown,n:number)=>String(x??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
const modes:Record<string,string>={direct:'⚡ المواجهة المباشرة',rank:'🥇 رتّب أولوياتي',truth:'🕵️ حقيقتين وكذبة'};

/** Telegram-native UI over the same persisted profiles and rooms as the Mini App. */
export class WhoKnowsNative {
 private queues=new Map<string,Promise<unknown>>();
 private notifications=new Map<string,Set<string>>();
 constructor(private store:ProfileStore,private profiles:WhoKnowsProfiles,private duels:WhoKnowsDuels,private bot:Transport,private ownerId:string,private testMode:boolean){}
 private async call(uid:string,action:string,body:any={}){const r=await this.profiles.handle({id:uid},action,body);if(r.status!==200)throw new Error(String((r.data as any).error||'ما كدرت أنفّذ الطلب'));return r.data as any;}
 private async duel(uid:string,action:string,body:any={}){const r=await this.duels.handle({id:uid},action,body);if(r.status!==200)throw new Error(String((r.data as any).error||'ما كدرت أنفّذ الطلب'));return r.data as any;}
 private cb(rev:number,op:string,arg?:string|number):Btn{return {text:'',callback_data:`wn:${rev}:${op}${arg===undefined?'':':'+arg}`}}
 private button(rev:number,text:string,op:string,arg?:string|number):Btn{return {...this.cb(rev,op,arg),text}}
 private async screen(uid:string,s:Session,text:string,make:(v:number)=>Btn[][]){
  s.rev=(s.rev||0)+1;const keyboard=make(s.rev);
  if(s.messageId){const edited=await this.bot.editMessageText(uid,s.messageId,text,keyboard,'HTML');
   if(edited?.ok || /message is not modified/i.test(String(edited?.description||''))){await this.store.put(sk(uid),s);return;}
   // Only replace a message that Telegram confirms is gone or no longer editable.
   if(!/message to edit not found|message can't be edited|message cannot be edited/i.test(String(edited?.description||'')))throw Error('ما كدرت أحدّث الرسالة، جرّب مرة ثانية.');
  }
  const sent=await this.bot.sendMessage(uid,text,keyboard,'HTML');
  if(!sent?.ok || !sent?.result?.message_id)throw Error('ما كدرت أدز الرسالة، جرّب مرة ثانية.');
  s.messageId=sent.result.message_id;await this.store.put(sk(uid),s);
 }
 private async tell(uid:string,text:string,kb?:Btn[][]){await this.bot.sendMessage(uid,esc(text),kb,'HTML');}
 private async home(uid:string,guest:boolean,messageId?:number){const prev=await this.store.get<Session>(sk(uid));const s:Session={rev:prev?.rev||0,stage:'home',guest,messageId:messageId||prev?.messageId};if(guest){await this.screen(uid,s,'بوت التجربة خاص؛ افتح رابط الدعوة اللي وصلك.',()=>[]);return;}const account=(await this.call(uid,'account')).account;if(!account){await this.ask(uid,s,'accountName','👤 حتى نسوّي ملفك، اكتب الاسم اللي تريده:');return;}s.name=account.name;await this.screen(uid,s,`🤝 <b>منو يعرف الثاني أكثر؟</b>\nملفك: ${esc(account.name)}`,v=>[[this.button(v,'👤 منو يعرفني؟','personal')],[this.button(v,'⚡ المواجهة المباشرة','mode','direct')],[this.button(v,'🥇 رتّب أولوياتي','mode','rank')],[this.button(v,'🕵️ حقيقتين وكذبة','mode','truth')],[this.button(v,'📊 إحصائياتي','accountstats')],[{text:'🔙 رجوع',callback_data:'hub:duo'}]]);}
 private async personal(uid:string,s:Session){const account=(await this.call(uid,'account')).account;if(!account)throw Error('اكتب اسمك أول.');if(account.profileId){await this.ownerFile(uid,s,account.profileId);return;}const mine=await this.call(uid,'mine');if(mine.profiles.length){s.stage='legacy';s.ids=mine.profiles.map((p:any)=>p.id);await this.screen(uid,s,'عندك ملفات من قبل. اختار واحد تربطه بملفك؛ بقية الروابط تبقى شغّالة.',v=>[...mine.profiles.map((p:any,i:number)=>[this.button(v,`${i+1}. ${p.name} — ${p.title}`,'linkold',i)]),[this.button(v,'🔙 رجوع','cancel')]]);return;}s.draft=mine.draft||{name:account.name,title:`اختبار ${account.name}`,theme:'night',answers:[]};s.draft!.name=account.name;if(!s.draft!.title)s.draft!.title=`اختبار ${account.name}`;await this.call(uid,'saveDraft',s.draft);s.index=await this.store.get<number>(`wknative:draft-cursor:${uid}`)??0;if(s.draft!.answers.length===10)await this.review(uid,s);else await this.builder(uid,s);}
 private async accountStats(uid:string,s:Session){const a=(await this.call(uid,'account')).account;if(!a)throw Error('اكتب اسمك أول.');s.stage='accountstats';const lines=Object.entries(modes).map(([mode,label])=>{const stat=a.stats?.[mode]||{games:0,points:0};return `${esc(label)}: ${stat.games} لعبة · ${stat.points} نقطة`}).join('\n');await this.screen(uid,s,`📊 <b>إحصائياتي</b>\n${lines}`,v=>[...(a.profileId?[[this.button(v,'📊 نتائج اختبار ملفي','accountprofile')]]:[]),[this.button(v,'✏️ غيّر اسمي','changename')],[this.button(v,'🔙 رجوع','cancel')]]);}
 private async makeRoom(uid:string,s:Session){const a=(await this.call(uid,'account')).account;if(!a)throw Error('اكتب اسمك أول.');const result=await this.duel(uid,'create',{mode:s.mode,name:a.name,total:s.total});s.roomId=result.room.id;s.rank=[];s.truth=[];await this.showRoom(uid,s);}
 private async ask(uid:string,s:Session,stage:string,text:string){s.stage=stage;await this.screen(uid,s,text,v=>[[this.button(v,'❌ إلغاء','cancel')]]);}
 private async builder(uid:string,s:Session){
  const d=s.draft!;s.stage='build';const index=((s.index||0)+PROFILE_QUESTIONS.length)%PROFILE_QUESTIONS.length;s.index=index;await this.store.put(`wknative:draft-cursor:${uid}`,index);const q=PROFILE_QUESTIONS[index];const selected=d.answers.find(x=>x.question===q.id);
  await this.screen(uid,s,`📝 <b>اختار أسئلة ملفك</b>\nمختار ${d.answers.length}/10 · السؤال ${index+1}/${PROFILE_QUESTIONS.length}\n\n${esc(q.text)}${selected?'\n✅ جوابك هسه: '+esc(q.choices[selected.choice]):''}`,v=>[
   ...[0,2,4].map(i=>[this.button(v,q.choices[i],'pick',i),this.button(v,q.choices[i+1],'pick',i+1)]),
   [this.button(v,'↩️ اللي قبله','backq'),this.button(v,'⏭ تخطّاه','skipq')],
   [this.button(v,'👀 راجع اختياراتك','review')],[this.button(v,'❌ اطلع','cancel')]
  ]);
 }
 private async review(uid:string,s:Session){const d=s.draft!;s.stage='review';const rows=d.answers.map((a,i)=>{const q=PROFILE_QUESTIONS.find(x=>x.id===a.question)!;return `${i+1}. ${esc(q.text)} — <b>${esc(q.choices[a.choice])}</b>`}).join('\n');await this.screen(uid,s,`👀 <b>راجع ملفك</b>\n${d.answers.length}/10 أسئلة\n\n${rows||'بعدك ما اخترت أسئلة.'}\n\nدوس رقم السؤال حتى تعدّله أو تمسحه.`,v=>[
  ...Array.from({length:Math.ceil(d.answers.length/5)},(_,row)=>d.answers.slice(row*5,row*5+5).map((_,j)=>this.button(v,String(row*5+j+1),'editq',row*5+j))),
  ...(d.answers.length===10?[[this.button(v,'🚀 انشر الملف','publish')]]:[]),[this.button(v,'↩️ الأسئلة','build')],[this.button(v,'❌ اطلع','cancel')]
 ]);}
 private async settings(uid:string,s:Session){s.stage='settings';await this.screen(uid,s,'⚙️ <b>إعداداتي</b>',v=>[[this.button(v,'📂 ملفاتي','mine')],[this.button(v,'📊 إحصائياتي','statslist')],[this.button(v,'🔙 رجوع','cancel')]]);}
 private async profilesList(uid:string,s:Session,kind:'mine'|'statslist'='mine'){
  const d=await this.call(uid,'mine');s.stage=kind;s.ids=d.profiles.map((x:any)=>x.id);
  await this.screen(uid,s,kind==='mine'?'📂 <b>ملفاتي</b>':'📊 <b>إحصائياتي</b>',v=>[
   ...d.profiles.map((p:any,i:number)=>[this.button(v,`${i+1}. ${p.name}${p.active?'':' (موقوف)'}`,kind==='mine'?'profile':'statistics',i)]),
   [this.button(v,'🔙 رجوع',kind==='mine'?'personal':'accountstats')]
  ]);
 }
 private async profileLink(id:string){const username=await this.bot.getBotUsername();return username && /^[A-Za-z0-9_]{5,32}$/.test(username) ? `https://t.me/${username}?start=wknp_${id}` : '';}
 private shareLink(link:string,name:string):Btn {const text=`🤝 اختبار ${name} — شكد تعرفني؟`;return {text:'📤 دز الرابط',url:`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`};}
 private async ownerFile(uid:string,s:Session,id:string){const data=await this.call(uid,'ownerDetails',{id});s.stage='file';s.profile=data.profile;
  const link=await this.profileLink(id);const account=(await this.call(uid,'account')).account;const linked=account?.profileId===id;
  const answers=data.profile.items.map((x:any,i:number)=>`${i+1}. ${esc(x.text)}\n   ${esc(x.answer)}`).join('\n');
  await this.screen(uid,s,`📂 <b>${esc(data.profile.name)}</b>\n${link?`\nرابط الملف: <a href="${esc(link)}">${esc(link)}</a>\n`:'\nما كدرت أجهّز الرابط هسه، ارجع للملف وجرّب مرة ثانية.\n'}\n<b>الأسئلة والأجوبة:</b>\n${answers}${data.profile.active?'':'\n\nالرابط موقوف.'}`,v=>[
   ...(data.profile.active?[...(link?[[this.shareLink(link,data.profile.name)]]:[]),[{text:'📨 شارك ببطاقة',switch_inline_query:`wknshare_${id}`}],...(linked?[[this.button(v,'✏️ عدّل أجوبتي','editfile')]]:[]),[this.button(v,'⛔ وقّف الرابط','stop')]]:[[this.button(v,'▶️ رجّع الرابط','resume')],...(linked?[[this.button(v,'✏️ عدّل أجوبتي','editfile')]]:[])]),[this.button(v,'📂 روابط ملفاتي السابقة','mine')],[this.button(v,'🔙 رجوع','cancel')]
  ]);
 }
 private async ownerProfile(uid:string,s:Session,id:string){const data=await this.call(uid,'stats',{id});s.stage='profile';s.profile=data.profile;const list=data.results.slice(0,20).map((x:any)=>`• ${esc(x.name)} — ${x.score}/10`).join('\n')||'ماكو مشاركات بعد.';await this.screen(uid,s,`📊 <b>${esc(data.profile.name)}</b>\n👥 اللي جاوبوا: ${data.count}\n📈 المعدّل: ${data.average}/10\n✨ أعلى نتيجة: ${data.high??'—'}\n\n${list}`,v=>[[this.button(v,'🔙 إحصائياتي','accountstats')]]);}
 private async openProfile(uid:string,s:Session,id:string){const d=await this.call(uid,'view',{id});if(s.guest)await this.store.put(guestKey(uid),true);s.profile=d.profile;s.answers=[];s.index=0;if(d.isOwner){await this.ownerFile(uid,s,id);return;}if(d.alreadyCompleted){s.stage='done';await this.screen(uid,s,`✅ نتيجتك من قبل: <b>${d.result.score}/10</b>\nتنحسب أول محاولة بس، والأجوبة ما تنكشف.`,v=>[[this.button(v,'🏠 الرئيسية','cancel')]]);return;}const account=(await this.call(uid,'account')).account;if(account){s.name=account.name;await this.quiz(uid,s);return;}await this.ask(uid,s,'playerName',`🤝 <b>${esc(d.profile.title)}</b>\nجاوب عن ${esc(d.profile.name)}. اكتب اسمك حتى نسوّي ملفك:`);}
 private async quiz(uid:string,s:Session){s.stage='quiz';const p=s.profile!,i=s.index||0,q=p.questions[i];await this.screen(uid,s,`🤝 <b>اختبار ${esc(p.name)}</b>\nالسؤال ${i+1}/10\n\n${esc(q.text)}`,v=>[
  ...[0,2,4].map(j=>[this.button(v,q.choices[j],'answer',j),this.button(v,q.choices[j+1],'answer',j+1)]),
  ...(i>0?[[this.button(v,'↩️ اللي قبله','backplay')]]:[]),[this.button(v,'❌ اطلع','cancel')]
 ]);}
 private async quizConfirm(uid:string,s:Session){s.stage='quizConfirm';await this.screen(uid,s,'✅ جاهز تسلّم؟ تنحسب أول محاولة بس، والأجوبة ما تنكشف.',v=>[[this.button(v,'ثبّت أجوبتي','submit')],[this.button(v,'↩️ راجع آخر سؤال','backplay')],[this.button(v,'❌ إلغاء','cancel')]]);}
 private async noticeOthers(uid:string,id:string,_text:string){const pending=this.notifications.get(uid)||new Set<string>();pending.add(id);this.notifications.set(uid,pending);}
 private async flushNotices(uid:string){const pending=this.notifications.get(uid);this.notifications.delete(uid);if(!pending)return;
  for(const id of pending)for(const other of await this.duels.memberIds(id)){if(other===uid)continue;
   // Refresh after the current actor's queue has finished, and serialize with
   // the other player's updates without holding either player's queue hostage.
   const previous=this.queues.get(other)||Promise.resolve();
   const task=previous.catch(()=>{}).then(async()=>{const s=await this.store.get<Session>(sk(other));if(s?.roomId===id && s.messageId)await this.showRoom(other,s);});
   this.queues.set(other,task);try{await task}catch(e){console.error('Failed to refresh native opponent screen',e)}finally{if(this.queues.get(other)===task)this.queues.delete(other)}
  }
 }
 private async showRoom(uid:string,s:Session){const d=await this.duel(uid,'view',{id:s.roomId});const room=d.room;s.stage='room';if(s.roomRound!==room.round||s.roomPhase!==room.phase){s.rank=room.mode==='rank'&&Array.isArray(room.mySaved)?[...room.mySaved]:[];s.truth=[];s.editOwn=false;s.roomRound=room.round;s.roomPhase=room.phase;}
  const head=`🤝 <b>${esc(modes[room.mode])}</b>\n${room.players.map((p:any)=>`${esc(p.name)}: ${p.score}`).join(' · ')}\n`;
  if(room.phase==='lobby'){const bot=await this.bot.getBotUsername();const link=bot?`https://t.me/${bot}?start=wknd_${room.id}`:'';await this.screen(uid,s,head+'\nغرفتك جاهزة، شارك الدعوة ويا صديقك.',v=>[...(link?[[{text:'📤 ادعُ صديق',url:'https://t.me/share/url?url='+encodeURIComponent(link)}]]:[]),[{text:'🔄 تحديث',callback_data:'wn:refresh'}],[this.button(v,'❌ اطلع','cancel')]]);return;}
  if(room.phase==='done'){await this.screen(uid,s,head+'\nخلصت اللعبة.',v=>[[this.button(v,'🏠 الرئيسية','cancel')]]);return;}
  if(room.mineReady){await this.screen(uid,s,head+`\nالجولة ${room.round}/${room.total}\n✅ ثبتنا إجابتك، ننتظر الطرف الثاني.`,v=>[[{text:'🔄 تحديث',callback_data:'wn:refresh'}],[this.button(v,'❌ اطلع','cancel')]]);return;}
  const phase=room.phase==='own'?'جاوب عن نفسك':'توقّع جواب الطرف الثاني';
  if(room.phase==='own' && room.mySaved!==undefined && room.mySaved!==null && !s.editOwn && room.mode!=='rank'){
   const saved=room.mySaved;const content=room.mode==='truth'?saved.statements.map((x:string,i:number)=>`${i+1}. ${esc(x)}${i===saved.lie?' (الكذبة)':''}`).join('\n'):`${esc(room.question.text)}\nجوابك المحفوظ: <b>${esc(room.question.choices[saved])}</b>`;
   await this.screen(uid,s,head+`\nالجولة ${room.round}/${room.total}\n${content}`,v=>[[this.button(v,'✅ استخدم جوابي','usesaved')],[this.button(v,'✏️ أغيّر الجواب','editsaved')],[this.button(v,'❌ اطلع','cancel')]]);return;
  }
  if(room.mode==='truth' && room.phase==='own'){
   if((s.truth||[]).length<3){s.stage='truthText';await this.screen(uid,s,head+`\n📝 اكتب الجملة ${(s.truth||[]).length+1} من 3. اكتب حقيقتين وكذبة؛ يشوفها الطرف الثاني.`,v=>[[this.button(v,'❌ اطلع','cancel')]]);return;}
   await this.screen(uid,s,head+'\nأي جملة من اللي كتبتها هي الكذبة؟',v=>s.truth!.map((x,i)=>[this.button(v,`${i+1}. ${x}`,'lie',i)]));return;
  }
  const opts:string[]=room.mode==='truth'?room.truthStatements:room.question.choices;const title=room.mode==='truth'?'أي جملة كذبة؟':room.question.text;
  if(room.mode==='rank'){
   const rank=s.rank||[];await this.screen(uid,s,head+`\nالجولة ${room.round}/${room.total} · ${phase}\n<b>${esc(title)}</b>\nاختار الأربعة بالترتيب، من الأول للأخير.`,v=>[
    ...opts.map((x,i)=>[this.button(v,`${rank.includes(i)?(rank.indexOf(i)+1)+' · ':''}${x}`,'rank',i)]),
    [this.button(v,'🔄 مسح الترتيب','rankreset')],...(rank.length===4?[[this.button(v,'✅ تثبيت الترتيب','rankconfirm')]]:[]),[{text:'🔄 تحديث',callback_data:'wn:refresh'}],[this.button(v,'❌ اطلع','cancel')]
   ]);return;
  }
  await this.screen(uid,s,head+`\nالجولة ${room.round}/${room.total} · ${phase}\n<b>${esc(title)}</b>`,v=>[
   ...opts.map((x,i)=>[this.button(v,x,'roompick',i)]),[{text:'🔄 تحديث',callback_data:'wn:refresh'}],[this.button(v,'❌ اطلع','cancel')]
  ]);
 }
 private async roomSubmit(uid:string,s:Session,value:any){const before=(await this.duel(uid,'view',{id:s.roomId})).room;if(before.phase!==s.roomPhase||before.round!==s.roomRound||before.mineReady){await this.showRoom(uid,s);return;}
  const result=await this.duel(uid,before.phase==='own'?'own':'guess',{id:s.roomId,value});s.rank=[];s.truth=[];await this.showRoom(uid,s);if(result.room.phase!==before.phase||result.room.round!==before.round)await this.noticeOthers(uid,s.roomId!,'الطرف الثاني كمّل؛ اضغط تحديث حتى تكملون.');
 }
 private async textInput(uid:string,s:Session,value:string){
  const t=clean(value,s.stage==='title'?80:100);if(!t){await this.tell(uid,'اكتب شي أول.');return;}
  if(s.stage==='accountName'||s.stage==='changeName'){await this.call(uid,'accountName',{name:t});await this.home(uid,s.guest);return;}
  if(s.stage==='name'){s.draft=s.draft||{name:'',title:'',theme:'night',answers:[]};s.draft.name=t.slice(0,40);s.draft.title=`اختبار ${s.draft.name}`;await this.call(uid,'saveDraft',s.draft);s.index=0;await this.builder(uid,s);return;}
  if(s.stage==='title' && s.draft){s.draft.title=`اختبار ${s.draft.name}`;await this.call(uid,'saveDraft',s.draft);await this.builder(uid,s);return;}
  if(s.stage==='playerName'){s.name=t.slice(0,40);await this.call(uid,'accountName',{name:s.name});s.index=0;await this.quiz(uid,s);return;}
  if(s.stage==='customcount'){const n=Number(t.replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))));if(!Number.isInteger(n)||n<1||n>25)throw Error('اكتب عدد من ١ إلى ٢٥.');s.total=n;await this.makeRoom(uid,s);return;}
  if(s.stage==='duelName'){s.name=t.slice(0,40);const result=await this.duel(uid,'create',{mode:s.mode,name:s.name,total:s.total});s.roomId=result.room.id;s.stage='room';s.rank=[];s.truth=[];await this.showRoom(uid,s);return;}
  if(s.stage==='joinName'){s.name=t.slice(0,40);const result=await this.duel(uid,'join',{id:s.roomId,name:s.name});await this.call(uid,'accountName',{name:s.name});s.stage='room';s.rank=[];s.truth=[];await this.showRoom(uid,s);if(result.room.players.length===2)await this.noticeOthers(uid,s.roomId!,'صديقك دخل الغرفة! اضغط تحديث حتى تبدأ.');return;}
  if(s.stage==='truthText'){const entries=s.truth||[];if(entries.includes(t)){await this.tell(uid,'اكتب جملة مختلفة عن البقية.');return;}entries.push(t);s.truth=entries;await this.showRoom(uid,s);return;}
 }
 private async callback(uid:string,s:Session,op:string,arg:string){
  if(op==='cancel'){await this.home(uid,s.guest);return;}
  if(op==='personal' && !s.guest){await this.personal(uid,s);return;}
  if(op==='accountstats' && !s.guest){await this.accountStats(uid,s);return;}
  if(op==='accountprofile' && !s.guest){const a=(await this.call(uid,'account')).account;if(!a?.profileId)throw Error('بعدك ما مسوّي اختبار.');await this.ownerProfile(uid,s,a.profileId);return;}
  if(op==='changename' && !s.guest){await this.ask(uid,s,'changeName','👤 اكتب اسمك الجديد:');return;}
  if(op==='linkold' && s.stage==='legacy' && !s.guest){const id=s.ids?.[Number(arg)];if(!id)throw Error('ما لكيت الملف');await this.call(uid,'accountProfile',{id});await this.ownerFile(uid,s,id);return;}
  if(op==='editfile' && s.stage==='file' && s.profile && !s.guest){s.stage='editfile';const p=s.profile;await this.screen(uid,s,'✏️ اختار السؤال اللي تريد تغيّر جوابه. التعديل يأثر على المحاولات الجديدة بس.',v=>[...p.items.map((q:any,i:number)=>[this.button(v,`${i+1}. ${q.text}`,'editanswer',i)]),[this.button(v,'🔙 رجوع','myfile')]]);return;}
  if(op==='editanswer' && s.stage==='editfile' && s.profile && !s.guest){const i=Number(arg),q=s.profile.items[i];if(!q)throw Error('ما لكيت السؤال');s.index=i;s.stage='editanswer';await this.screen(uid,s,`${esc(q.text)}\nجوابك: <b>${esc(q.answer)}</b>`,v=>q.choices.map((choice:string,n:number)=>[this.button(v,choice,'saveanswer',n)]));return;}
  if(op==='saveanswer' && s.stage==='editanswer' && s.profile && !s.guest){await this.call(uid,'accountEditAnswer',{id:s.profile.id,index:s.index,choice:Number(arg)});await this.ownerFile(uid,s,s.profile.id);return;}
  if(op==='resume' && s.stage==='file' && s.profile && !s.guest){await this.call(uid,'resume',{id:s.profile.id});await this.ownerFile(uid,s,s.profile.id);return;}
  if(op==='usesaved' && s.stage==='room'){const room=(await this.duel(uid,'view',{id:s.roomId})).room;if(room.phase!=='own'||room.mySaved===undefined||room.mySaved===null){await this.showRoom(uid,s);return;}await this.roomSubmit(uid,s,room.mySaved);return;}
  if(op==='editsaved' && s.stage==='room'){s.editOwn=true;s.truth=[];await this.showRoom(uid,s);return;}
  if(op==='settings' && !s.guest){await this.settings(uid,s);return;}
  if((op==='mine'||op==='statslist') && !s.guest){await this.profilesList(uid,s,op);return;}
  if(op==='new' && !s.guest){const data=await this.call(uid,'mine');s.draft=data.draft||{name:'',title:'',theme:'night',answers:[]};s.index=data.draft ? (await this.store.get<number>(`wknative:draft-cursor:${uid}`) ?? 0) : 0;if(s.draft!.name){if(!s.draft!.title){s.draft!.title=`اختبار ${s.draft!.name}`;await this.call(uid,'saveDraft',s.draft);}if(s.draft!.answers.length===10)await this.review(uid,s);else await this.builder(uid,s);return;}await this.ask(uid,s,'name','👤 اكتب الاسم اللي تريده يطلع بملفك:');return;}
  if(op==='theme' && s.stage==='theme' && !s.guest && s.draft){if(!s.draft.title)s.draft.title=`اختبار ${s.draft.name}`;await this.call(uid,'saveDraft',s.draft);s.index=0;await this.builder(uid,s);return;}
  if(op==='build' && !s.guest && s.draft){await this.builder(uid,s);return;}
  if(op==='skipq' && s.stage==='build'){s.index=((s.index||0)+1)%PROFILE_QUESTIONS.length;await this.builder(uid,s);return;}
  if(op==='backq' && s.stage==='build'){s.index=((s.index||0)-1+PROFILE_QUESTIONS.length)%PROFILE_QUESTIONS.length;await this.builder(uid,s);return;}
  if(op==='pick' && s.stage==='build'){const choice=Number(arg),q=PROFILE_QUESTIONS[s.index||0],draft=s.draft!;if(!Number.isInteger(choice)||choice<0||choice>=q.choices.length)throw Error('هذا الاختيار مو صحيح');const found=draft.answers.find(x=>x.question===q.id);if(found)found.choice=choice;else {if(draft.answers.length>=10)throw Error('كملت ١٠ أسئلة؛ راجع اختيارك.');draft.answers.push({question:q.id,choice});}await this.call(uid,'saveDraft',draft);s.index=((s.index||0)+1)%PROFILE_QUESTIONS.length;if(draft.answers.length===10)await this.review(uid,s);else await this.builder(uid,s);return;}
  if(op==='review' && s.draft){await this.review(uid,s);return;}
  if(op==='editq' && s.stage==='review'){const item=s.draft!.answers[Number(arg)];if(!item)throw Error('ما لكيت السؤال');s.index=PROFILE_QUESTIONS.findIndex(q=>q.id===item.question);s.stage='editq';const q=PROFILE_QUESTIONS[s.index];await this.screen(uid,s,`📝 ${esc(q.text)}\nجوابك: ${esc(q.choices[item.choice])}`,v=>[[this.button(v,'✏️ تعديل الجواب','build')],[this.button(v,'🗑 امسح السؤال','deleteq')],[this.button(v,'↩️ رجوع','review')]]);return;}
  if(op==='deleteq' && s.stage==='editq'){const id=PROFILE_QUESTIONS[s.index||0].id;s.draft!.answers=s.draft!.answers.filter(a=>a.question!==id);await this.call(uid,'saveDraft',s.draft);await this.review(uid,s);return;}
  if(op==='publish' && s.stage==='review' && !s.guest){const data=await this.call(uid,'publish');s.profile=data.profile;s.draft=undefined;s.stage='published';const p=s.profile;const link=await this.profileLink(p.id);await this.screen(uid,s,`✅ ملف <b>${esc(p.name)}</b> صار جاهز!\nتگدر تشارك رابطه ويا الناس حتى يجاوبون على أسئلتك.\n${link?`\nرابط الملف: <a href="${esc(link)}">${esc(link)}</a>`:'\nما كدرت أجهّز الرابط هسه، افتح ملفك من إعداداتي وجرّب مرة ثانية.'}`,v=>[...(link?[[this.shareLink(link,p.name)]]:[]),[{text:'📨 شارك ببطاقة',switch_inline_query:`wknshare_${p.id}`}],[this.button(v,'📂 ملفي','myfile')],[this.button(v,'📊 إحصائياتي','mystats')],[this.button(v,'🏠 الرئيسية','cancel')]]);return;}
  if(op==='mystats' && s.profile && !s.guest){await this.ownerProfile(uid,s,s.profile.id);return;}
  if((op==='profile' && s.stage==='mine'||op==='statistics' && s.stage==='statslist') && !s.guest){const id=s.ids?.[Number(arg)];if(!id)throw Error('ما لكيت الملف');if(op==='profile')await this.ownerFile(uid,s,id);else await this.ownerProfile(uid,s,id);return;}
  if(op==='stop' && s.stage==='file' && !s.guest){s.stage='confirmStop';await this.screen(uid,s,'إذا توقف الرابط، محد يگدر يفتحه. متأكد؟',v=>[[this.button(v,'إي، وقّفه','stopconfirm')],[this.button(v,'رجوع','myfile')]]);return;}
  if(op==='stopconfirm' && s.stage==='confirmStop' && s.profile && !s.guest){await this.call(uid,'stop',{id:s.profile.id});await this.ownerFile(uid,s,s.profile.id);return;}
  if(op==='myfile' && s.profile && !s.guest){await this.ownerFile(uid,s,s.profile.id);return;}
  if(op==='answer' && s.stage==='quiz'){const i=s.index||0,n=Number(arg),q=s.profile.questions[i];if(!Number.isInteger(n)||n<0||n>=q.choices.length)throw Error('هذا الاختيار مو صحيح');s.answers![i]=n;if(i===9)await this.quizConfirm(uid,s);else{s.index=i+1;await this.quiz(uid,s);}return;}
  if(op==='backplay' && (s.stage==='quiz'||s.stage==='quizConfirm')){s.index=s.stage==='quizConfirm'?9:Math.max(0,(s.index||0)-1);await this.quiz(uid,s);return;}
  if(op==='submit' && s.stage==='quizConfirm'){const r=await this.call(uid,'submit',{id:s.profile.id,revision:s.profile.revision,name:s.name,answers:s.profile.questions.map((q:any,i:number)=>({question:q.id,choice:s.answers![i]}))});s.stage='done';await this.screen(uid,s,`🎉 <b>نتيجتك ${r.score}/10</b>\nالأجوبة الصحيحة ما تنكشف.`,v=>[[this.button(v,'🏠 الرئيسية','cancel')]]);return;}
  if(op==='mode' && s.stage==='home' && !s.guest && modes[arg]){s.mode=arg;s.stage='count';await this.screen(uid,s,`${esc(modes[arg])}\nاختار عدد ${arg==='direct'?'الأسئلة':'الجولات'}:`,v=>[[this.button(v,'5','count',5),this.button(v,'10','count',10),this.button(v,'15','count',15)],[this.button(v,'20','count',20),this.button(v,'25','count',25)],[this.button(v,'عدد آخر','customcount')],[this.button(v,'🔙 رجوع','cancel')]]);return;}
  if(op==='count' && s.stage==='count'){const n=Number(arg);if(!Number.isInteger(n)||n<1||n>25)throw Error('اختار عدد من ١ إلى ٢٥.');s.total=n;await this.makeRoom(uid,s);return;}
  if(op==='customcount' && s.stage==='count'){await this.ask(uid,s,'customcount','اكتب العدد من ١ إلى ٢٥:');return;}
  if(op==='rank' && s.stage==='room'){const i=Number(arg);if(!Number.isInteger(i)||i<0||i>3)throw Error('هذا الاختيار مو صحيح');s.rank=s.rank||[];if(!s.rank.includes(i))s.rank.push(i);await this.showRoom(uid,s);return;}
  if(op==='rankreset' && s.stage==='room'){s.rank=[];await this.showRoom(uid,s);return;}
  if(op==='rankconfirm' && s.stage==='room'){if(s.rank?.length!==4)throw Error('رتّب الخيارات الأربعة');await this.roomSubmit(uid,s,s.rank);return;}
  if(op==='roompick' && s.stage==='room'){const choice=Number(arg);if(!Number.isInteger(choice))throw Error('هذا الاختيار مو صحيح');await this.roomSubmit(uid,s,choice);return;}
  if(op==='lie' && s.stage==='room'){if(s.truth?.length!==3)throw Error('اكتب الجمل الثلاث');const lie=Number(arg);await this.roomSubmit(uid,s,{statements:s.truth,lie});return;}
  throw Error('هذا الزر قديم؛ دوس من آخر رسالة.');
 }

 /** Returns true only when the update belongs to this native UI. */
 async handle(update:any):Promise<boolean>{
  const cb=update?.callback_query,msg=update?.message;
  const id=cb?.from?.id??msg?.from?.id, chat=cb?.message?.chat??msg?.chat;
  if(!id || chat?.type!=='private' || String(chat.id)!==String(id))return false;
  const uid=String(id),guest=this.testMode&&uid!==this.ownerId;
  const value=String(msg?.text||'').trim(),payload=value.match(/^\/start(?:@\w+)?\s+wkn([pd])_([A-Z2-9]{16})$/i);
  const data=String(cb?.data||'');
  const session=await this.store.get<Session>(sk(uid));
  const isText=!!value && !!msg && !!session && ['accountName','changeName','name','title','playerName','duelName','customcount','joinName','truthText'].includes(session.stage) && !value.startsWith('/');
  const gameEntry=data==='hub:g:who_knows' && !guest;
  if(!payload && !data.startsWith('wn:') && !gameEntry && !isText)return false;
  const previous=this.queues.get(uid)||Promise.resolve();
  const run=previous.catch(()=>{}).then(async()=>{
   let s=await this.store.get<Session>(sk(uid));
   try{
    if(payload){s={rev:s?.rev||0,stage:'invite',guest,roomId:payload[1].toLowerCase()==='d'?payload[2].toUpperCase():undefined};if(payload[1].toLowerCase()==='p')await this.openProfile(uid,s,payload[2].toUpperCase());else {if(!await this.duels.inviteExists(s.roomId!))throw Error('ما لكيت الغرفة.');if(guest)await this.store.put(guestKey(uid),true);const account=(await this.call(uid,'account')).account;if(!account)await this.ask(uid,s,'joinName','🤝 وصلتك دعوة لعب! اكتب اسمك حتى نسوّي ملفك:');else{s.name=account.name;await this.duel(uid,'join',{id:s.roomId,name:s.name});await this.showRoom(uid,s);await this.noticeOthers(uid,s.roomId!,'');}}return;}
    if(cb){
     if(data==='wn:home'||gameEntry)await this.home(uid,guest,cb.message?.message_id);
     else if(!s)throw Error('انتهت الجلسة؛ افتح اللعبة من جديد.');
     else if(data==='wn:refresh'){if(s.roomId)await this.showRoom(uid,s);else throw Error('ما عندك غرفة نشطة.');}
     else {const match=data.match(/^wn:(\d+):([a-z]+)(?::([a-z0-9]+))?$/);if(!match||Number(match[1])!==s.rev)throw Error('هذا الزر قديم؛ دوس من آخر رسالة.');await this.callback(uid,s,match[2],match[3]||'');}
     await this.bot.answerCallbackQuery(String(cb.id));return;
    }
    if(s && isText)await this.textInput(uid,s,value);
   }catch(error){const message=error instanceof Error?error.message:'صار خطأ، حاول مرة ثانية.';if(cb)await this.bot.answerCallbackQuery(String(cb.id),message.slice(0,180),true);else await this.tell(uid,message);}
  });
  this.queues.set(uid,run);try{await run;}finally{if(this.queues.get(uid)===run)this.queues.delete(uid);}await this.flushNotices(uid);return true;
 }
}
