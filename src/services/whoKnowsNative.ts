import { PROFILE_QUESTIONS, WhoKnowsProfiles, type ProfileStore } from './whoKnowsProfiles';
import { WhoKnowsDuels } from './whoKnowsDuels';
import { guestKey } from './whoKnowsAccount';
import { WhoKnowsChallenges, WHO_KNOWS_MINIMUM } from './whoKnowsChallenges';

type Btn = {text:string;callback_data?:string;switch_inline_query?:string;url?:string};
interface Transport { sendMessage(id:string,text:string,keyboard?:Btn[][],parseMode?:string,timeoutMs?:number):Promise<any>; answerCallbackQuery(id:string,text?:string,alert?:boolean):Promise<any>; editMessageText(id:string,messageId:number,text:string,keyboard?:Btn[][],parseMode?:string):Promise<any>; getBotUsername():Promise<string|undefined>; }
type Draft={name:string;title:string;theme:string;answers:Array<{question:string;choice:number}>};
type Session={rev:number;stage:string;guest:boolean;messageId?:number;draft?:Draft;index?:number;ids?:string[];profile?:any;answers?:number[];name?:string;mode?:string;total?:number;roomId?:string;roomRound?:number;roomPhase?:string;rank?:number[];truth?:string[];editOwn?:boolean;setupIndex?:number;libMode?:string;libTarget?:string;libIndex?:number;libPage?:number;libQuestion?:any;libEditing?:boolean;selectedIds?:string[];challengeAnswers?:Array<number|number[]|null>;detailIndex?:number;detailPage?:number;availableDirect?:number;previewItems?:any[];previewToken?:string;previewMethod?:string;customText?:string;customChoices?:string[];customId?:string};
const sk=(uid:string)=>`wknative:session:${uid}`;
const esc=(x:unknown)=>String(x??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
const clean=(x:unknown,n:number)=>String(x??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
const modes:Record<string,string>={direct:'⚡ المواجهة المباشرة',rank:'🥇 رتّب أولوياتي',truth:'🕵️ حقيقتين وكذبة'};

/** Telegram-native UI over the same persisted profiles and rooms as the Mini App. */
export class WhoKnowsNative {
 private challenges:WhoKnowsChallenges;
 private queues=new Map<string,Promise<unknown>>();
 private notifications=new Map<string,Set<string>>();
 constructor(private store:ProfileStore,private profiles:WhoKnowsProfiles,private duels:WhoKnowsDuels,private bot:Transport,private ownerId:string,private testMode:boolean,private isTester:(uid:string)=>Promise<boolean>=async()=>false){this.challenges=new WhoKnowsChallenges(store);}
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
 private async home(uid:string,guest:boolean,messageId?:number){const prev=await this.store.get<Session>(sk(uid));const s:Session={rev:prev?.rev||0,stage:'home',guest,messageId:messageId||prev?.messageId};if(guest){await this.screen(uid,s,'بوت التجربة خاص؛ افتح رابط الدعوة اللي وصلك.',()=>[]);return;}const account=(await this.call(uid,'account')).account;if(!account){await this.ask(uid,s,'accountName','👤 حتى نسوّي ملفك، اكتب الاسم اللي تريده:');return;}s.name=account.name;await this.screen(uid,s,`🤝 <b>منو يعرف الثاني أكثر؟</b>\nملفك: ${esc(account.name)}`,v=>[[this.button(v,'👤 منو يعرفني؟','personal')],[this.button(v,'🥇 رتّب أولوياتي','mode','rank')],[this.button(v,'🕵️ حقيقتين وكذبة','mode','truth')],[this.button(v,'📊 إحصائياتي','accountstats')],[{text:'🔙 رجوع',callback_data:'hub:duo'}]]);}
 private async challenge(uid:string,action:string,body:any={}){const r=await this.challenges.handle({id:uid},action,body);if(r.status!==200)throw Error(String((r.data as any).error||'ما كدرت أنفّذ الطلب'));return r.data as any;}
 private async enterLibrary(uid:string,s:Session,mode:string,target=mode){s.libMode=mode;s.libTarget=target;if(mode==='personal')await this.call(uid,'ensureAccountProfile');s.libIndex=0;await this.libraryMenu(uid,s);}
 private libMin(mode:string){return WHO_KNOWS_MINIMUM[mode as keyof typeof WHO_KNOWS_MINIMUM]||3;}
 private async libraryMenu(uid:string,s:Session){const d=await this.challenge(uid,'library',{mode:s.libMode});if(d.items.length<this.libMin(s.libMode!)){s.libIndex=0;await this.libraryQuestion(uid,s);return;}s.stage='libmenu';const title=s.libMode==='personal'?'منو يعرفني؟':modes[s.libMode!];await this.screen(uid,s,`📚 <b>${esc(title)}</b>\nبمكتبتك ${d.items.length} · الحد ${d.limit}\n${d.items.length<this.libMin(s.libMode!)?`حتى تصنع رابط، كمّل ${this.libMin(s.libMode!)} بالمكتبة.`:''}`,v=>[[this.button(v,'🎲 صنع رابط بأسئلة تلقائية','libauto')],[this.button(v,'☑️ صنع رابط بأسئلة معينة','libmanual')],[this.button(v,'✏️ عدّل مكتبتي','libedit')],[this.button(v,'➕ زيادة مكتبتي','libadd')],[this.button(v,'🔙 رجوع','cancel')]]);}
 private async libraryAddMenu(uid:string,s:Session){const d=await this.challenge(uid,'library',{mode:s.libMode});if(d.items.length>=d.limit)throw Error('مكتبتك وصلت الحد الأعلى؛ تگدر تعدّل المحفوظ.');s.stage='libaddmenu';await this.screen(uid,s,'➕ <b>زيادة مكتبتي</b>\nاختار شلون تضيف:',v=>[[this.button(v,'📚 أضيف من الأسئلة الجاهزة','libbuiltin')],[this.button(v,'✍️ أضيف سؤال خاص بيّ','libcustomstart')],[this.button(v,'🔙 رجوع','libmenu')]]);}
 private async customPrompt(uid:string,s:Session){s.stage='libcustomtext';await this.screen(uid,s,'✍️ <b>سؤال خاص بيّ</b>\nاكتب السؤال المخصص (حد ١٠٠ حرف):',v=>[[this.button(v,'🔙 رجوع','libaddback')]]);}
 private async customChoicePrompt(uid:string,s:Session){const i=(s.customChoices||[]).length;s.stage='libcustomchoice';const label=s.libMode==='personal'?(i===0?'اكتب جوابك الصحيح:':`اكتب الإجابة الأخرى ${i} من ٣:`):s.libMode==='rank'?`اكتب الخيار ${i+1} من ٤، حسب ترتيبك المفضل:`:`اكتب الجملة ${i+1} من ٣:`;await this.screen(uid,s,`✍️ ${label}\nحد كل إجابة ٦٠ حرف.`,v=>[[this.button(v,'🔙 رجوع','libaddback')]]);}
 private async libraryQuestion(uid:string,s:Session){const d=await this.challenge(uid,'library',{mode:s.libMode});if(d.items.length>=d.limit){await this.libraryMenu(uid,s);return;}s.libEditing=false;if(s.libMode==='truth'){s.truth=[];await this.libraryTruthText(uid,s);return;}const used=new Set(d.items.map((q:any)=>q.id)),available=d.catalog.filter((q:any)=>!used.has(q.id));if(!available.length){await this.libraryMenu(uid,s);return;}s.libIndex=Math.max(0,Math.min(s.libIndex||0,available.length-1));s.libEditing=false;s.rank=[];await this.libraryQuestionScreen(uid,s,available[s.libIndex],d.items.length,available.length);}
 private async libraryQuestionScreen(uid:string,s:Session,q:any,count:number,total:number){s.libQuestion=q;s.stage='libquestion';const rank=s.rank||[];await this.screen(uid,s,`📝 <b>${esc(q.text)}</b>\nالمحفوظ ${count}${count<this.libMin(s.libMode!)?' · كمّل '+this.libMin(s.libMode!)+' حتى تبدي':''}`,v=>[
 ...q.choices.map((x:string,i:number)=>[this.button(v,`${s.libMode==='rank'&&rank.includes(i)?(rank.indexOf(i)+1)+' · ':''}${x}`,'libpick',i)]),
 ...(s.libMode==='rank'?[[this.button(v,'🔄 مسح الترتيب','libclear')],...(rank.length===4?[[this.button(v,'💾 احفظ الترتيب','libsave')]]:[])]:[]),
 ...(!s.libEditing?[[this.button(v,'↩️ السابق','libprev'),this.button(v,'تخطّاه ↪️','libnext')]]:[]),[this.button(v,'🔙 رجوع',count>=this.libMin(s.libMode!)?'libmenu':'cancel')]]);}
 private async libraryAfterSave(uid:string,s:Session){const d=await this.challenge(uid,'library',{mode:s.libMode});if(s.libEditing){await this.libraryEdit(uid,s);return;}if(d.items.length<this.libMin(s.libMode!)){s.libIndex=0;await this.libraryQuestion(uid,s);return;}if(s.libTarget==='direct'){s.mode='direct';s.availableDirect=d.items.length;await this.countScreen(uid,s);return;}await this.libraryMenu(uid,s);}
 private async libraryTruthText(uid:string,s:Session){const d=await this.challenge(uid,'library',{mode:'truth'});s.stage='libtruthtext';await this.screen(uid,s,`🕵️ <b>حقيقتين وكذبة</b>\nالمحفوظ ${d.items.length}${d.items.length<this.libMin('truth')?' · كمّل 3 حتى تبدي':''}\nاكتب الجملة ${(s.truth||[]).length+1} من 3.`,v=>[[this.button(v,'🔙 رجوع','cancel')]]);}
 private async libraryEdit(uid:string,s:Session){const d=await this.challenge(uid,'library',{mode:s.libMode});s.stage='libedit';s.ids=d.items.map((x:any)=>x.id);const size=s.libMode==='truth'?2:5;const page=Math.max(0,Math.min(s.libPage||0,Math.ceil(d.items.length/size)-1));s.libPage=page;const items=d.items.slice(page*size,page*size+size);await this.screen(uid,s,`✏️ <b>عدّل مكتبتي</b>\n${items.map((q:any,i:number)=>`${page*size+i+1}. ${esc(q.text)}${s.libMode==='truth'?' — '+q.choices.map(esc).join(' · '):''}`).join('\n\n')}`,v=>[...items.map((q:any,i:number)=>[this.button(v,`${page*size+i+1}. ${q.text}`,'libedititem',page*size+i)]),[this.button(v,'↩️ السابق','libpageprev'),this.button(v,'التالي ↪️','libpagenext')],[this.button(v,'🔙 رجوع','libmenu')]]);}
 private async libraryAuto(uid:string,s:Session){const d=await this.challenge(uid,'library',{mode:s.libMode});s.stage='libauto';const counts=[1,3,5,10,15,20,25,30].filter(n=>n<=d.items.length&&n<=d.limit);await this.screen(uid,s,`🎲 <b>مشاركة تلقائية</b>\nاختار عدد من ${d.items.length} سؤال محفوظ.`,v=>[...Array.from({length:Math.ceil(counts.length/3)},(_,i)=>counts.slice(i*3,i*3+3).map(n=>this.button(v,String(n),'libcount',n))),[this.button(v,'عدد آخر','libcustom')],[this.button(v,'🔙 رجوع','libmenu')]]);}
 private async libraryManual(uid:string,s:Session){const d=await this.challenge(uid,'library',{mode:s.libMode});s.stage='libmanual';s.ids=d.items.map((x:any)=>x.id);const size=s.libMode==='truth'?2:5;const page=Math.max(0,Math.min(s.libPage||0,Math.ceil(d.items.length/size)-1));s.libPage=page;const items=d.items.slice(page*size,page*size+size);s.selectedIds ||= [];await this.screen(uid,s,`☑️ <b>اختار أسئلتك</b>\n${items.map((q:any,i:number)=>`${page*size+i+1}. ${esc(q.text)}${s.libMode==='truth'?' — '+q.choices.map(esc).join(' · '):''}`).join('\n\n')}\n\nمختار: ${s.selectedIds.length}`,v=>[items.map((q:any,i:number)=>this.button(v,`${page*size+i+1}${s.selectedIds!.includes(q.id)?' ✅':''}`,'libtoggle',page*size+i)),[this.button(v,'↩️ السابق','libpageprev'),this.button(v,'التالي ↪️','libpagenext')],...(s.selectedIds!.length?[[this.button(v,'👀 راجع المختارات','libpreview')]]:[]),[this.button(v,'🔙 رجوع','libmenu')]]);}
 private async preparePreview(uid:string,s:Session,body:object,method:string){const d=await this.challenge(uid,'prepare',body);s.previewItems=d.items;s.previewToken=d.token;s.previewMethod=method;s.libPage=0;await this.libraryPreview(uid,s);}
 private async libraryPreview(uid:string,s:Session){const items=s.previewItems||[],size=s.libMode==='truth'?2:5,total=Math.max(1,Math.ceil(items.length/size));s.libPage=Math.max(0,Math.min(s.libPage||0,total-1));const page=s.libPage,visible=items.slice(page*size,page*size+size);s.stage='libpreview';await this.screen(uid,s,`👀 <b>الأسئلة المختارة</b> (${page+1}/${total})\n${visible.map((q:any,i:number)=>`${page*size+i+1}. ${esc(q.text)}${s.libMode==='truth'?' — '+q.choices.map(esc).join(' · '):''}`).join('\n\n')}`,v=>[...(page>0?[[this.button(v,'↩️ السابق','libpreviewprev')]]:[]),...(page+1<total?[[this.button(v,'التالي ↪️','libpreviewnext')]]:[[this.button(v,'🔗 جهّز الرابط','libcreate')]]),[this.button(v,'🔙 رجوع',s.previewMethod==='auto'?'libautoback':'libmanualback')]]);}
 private async challengeLink(uid:string,s:Session,d:any){const username=await this.bot.getBotUsername();const link=username&&/^[A-Za-z0-9_]{5,32}$/.test(username)?`https://t.me/${username}?start=wknq_${d.id}`:'';s.stage='libpublished';await this.screen(uid,s,`✅ <b>رابطك جاهز</b>\n${d.count} سؤال · الشخص يجاوب بوقته${link?`\n\n<a href="${esc(link)}">${esc(link)}</a>`:'\nما كدرت أجهّز الرابط.'}`,v=>[...(link?[[{text:'📤 دز الرابط',url:'https://t.me/share/url?url='+encodeURIComponent(link)+'&text='+encodeURIComponent('🤝 تعال جاوب على أسئلتي')}]]:[]),[this.button(v,'🔙 رجوع','libmenu')]]);}
 private async challengeDetail(uid:string,s:Session){const r=s.profile?.results?.[s.detailIndex||0];if(!r)throw Error('ما لكيت النتيجة.');const total=Math.max(1,Math.ceil(r.mistakes.length/2));s.detailPage=Math.max(0,Math.min(s.detailPage||0,total-1));const rows=r.mistakes.slice(s.detailPage*2,s.detailPage*2+2).map((m:any,i:number)=>`${s.detailPage!*2+i+1}. ${esc(m.question)}\nاختار: ${esc(m.guess)}\nجوابك: ${esc(m.correct)}`).join('\n\n');s.stage='challengedetail';await this.screen(uid,s,`📊 <b>${esc(r.name)} — ${r.score}/${r.total}</b>\n\n${rows||'جاوب كلهن صح.'}`,v=>[...(total>1?[[this.button(v,'↩️ السابق','detailprev'),this.button(v,'التالي ↪️','detailnext')]]:[]),[this.button(v,'🔙 رجوع','challengestats')]]);}
 private async openChallenge(uid:string,s:Session,id:string){const d=await this.challenge(uid,'view',{id});if(s.guest)await this.store.put(guestKey(uid),true);s.profile=d.challenge;s.challengeAnswers=Array(d.challenge.questions.length).fill(null);s.index=0;s.rank=[];if(d.isOwner){s.stage='done';await this.screen(uid,s,'هذا رابطك، دزّه للشخص حتى يجاوب.',v=>[[this.button(v,'🏠 الرئيسية','cancel')]]);return;}if(d.alreadyCompleted){s.stage='done';await this.screen(uid,s,`✅ نتيجتك السابقة: <b>${d.result.score}/${d.result.total}</b>`,v=>[[this.button(v,'🏠 الرئيسية','cancel')]]);return;}const a=(await this.call(uid,'account')).account;if(a){s.name=a.name;await this.challengeQuestion(uid,s);return;}await this.ask(uid,s,'challengeName',`🤝 اختبار ${esc(d.challenge.name)}\nاكتب اسمك حتى نسوّي ملفك:`);}
 private async challengeQuestion(uid:string,s:Session){s.stage='challenge';const p=s.profile,q=p.questions[s.index||0],rank=s.rank||[];await this.screen(uid,s,`🤝 <b>اختبار ${esc(p.name)}</b>\nالسؤال ${(s.index||0)+1}/${p.questions.length}\n\n${esc(q.text)}`,v=>[...q.choices.map((x:string,i:number)=>[this.button(v,`${p.mode==='rank'&&rank.includes(i)?(rank.indexOf(i)+1)+' · ':''}${x}`,'cqpick',i)]),...(p.mode==='rank'?[[this.button(v,'🔄 مسح الترتيب','cqreset')],...(rank.length===4?[[this.button(v,'✅ ثبّت الترتيب','cqrank')]]:[])]:[]),...((s.index||0)>0?[[this.button(v,'↩️ السابق','cqback')]]:[]),[this.button(v,'❌ اطلع','cancel')]]);}
 private async challengeAdvance(uid:string,s:Session,value:number|number[]){s.challengeAnswers![s.index||0]=value;s.rank=[];if((s.index||0)+1<s.profile.questions.length){s.index=(s.index||0)+1;await this.challengeQuestion(uid,s);}else{s.stage='challengeconfirm';await this.screen(uid,s,'✅ جاهز تسلّم؟',v=>[[this.button(v,'ثبّت أجوبتي','cqsubmit')],[this.button(v,'↩️ السابق','cqback')]]);}}
 private async personal(uid:string,s:Session){const account=(await this.call(uid,'ensureAccountProfile')).account;if(!account)throw Error('اكتب اسمك أول.');if(account.profileId){await this.ownerFile(uid,s,account.profileId);return;}const mine=await this.call(uid,'mine');s.draft=mine.draft||{name:account.name,title:`اختبار ${account.name}`,theme:'night',answers:[]};s.draft!.name=account.name;if(!s.draft!.title)s.draft!.title=`اختبار ${account.name}`;await this.call(uid,'saveDraft',s.draft);s.index=await this.store.get<number>(`wknative:draft-cursor:${uid}`)??0;if(s.draft!.answers.length===10)await this.review(uid,s);else await this.builder(uid,s);}
 private async accountStats(uid:string,s:Session){const a=(await this.call(uid,'account')).account;if(!a)throw Error('اكتب اسمك أول.');s.stage='accountstats';const lines=Object.entries(modes).map(([mode,label])=>{const stat=a.stats?.[mode]||{games:0,points:0};return `${esc(label)}: ${stat.games} لعبة · ${stat.points} نقطة`}).join('\n');await this.screen(uid,s,`📊 <b>إحصائياتي</b>\n${lines}`,v=>[[this.button(v,'📊 نتائج روابط اللعب','challengestats')],...(a.profileId?[[this.button(v,'📊 نتائج اختباري القديم','accountprofile')]]:[]),[this.button(v,'✏️ غيّر اسمي','changename')],[this.button(v,'🔙 رجوع','cancel')]]);}
 private async countScreen(uid:string,s:Session){s.stage='count';const max=s.mode==='direct'?Math.min(25,s.availableDirect??25):25;const counts=[1,5,10,15,20,25].filter(n=>n<=max);await this.screen(uid,s,`${esc(modes[s.mode!])}\nاختار عدد ${s.mode==='direct'?'الأسئلة':'الجولات'}${s.mode==='direct'?` من ${s.availableDirect} سؤال محفوظ`:''}:`,v=>[...Array.from({length:Math.ceil(counts.length/3)},(_,i)=>counts.slice(i*3,i*3+3).map(n=>this.button(v,String(n),'count',n))),[this.button(v,'عدد آخر','customcount')],[this.button(v,'🔙 رجوع','cancel')]]);}
 private async rankSetup(uid:string,s:Session,load=false){const data=await this.duel(uid,'setup',{mode:'rank'});const qs=data.questions;s.setupIndex=Math.max(0,Math.min(s.setupIndex||0,qs.length-1));const q=qs[s.setupIndex];if(load)s.rank=Array.isArray(q.saved)?[...q.saved]:[];const rank=s.rank||[],count=qs.filter((x:any)=>Array.isArray(x.saved)).length;s.stage='ranksetup';await this.screen(uid,s,`🥇 <b>رتّب أولوياتي</b>\n${esc(q.text)} (${s.setupIndex+1}/${qs.length})\nاختار الأربعة بالترتيب حتى نحفظها بملفك.\nمحفوظ: ${count}`,v=>[
  ...q.choices.map((x:string,i:number)=>[this.button(v,`${rank.includes(i)?(rank.indexOf(i)+1)+' · ':''}${x}`,'srpick',i)]),[this.button(v,'🔄 مسح الترتيب','srclear')],...(rank.length===4?[[this.button(v,'💾 احفظ الترتيب','srsave')]]:[]),
  [this.button(v,'↩️ السابق','srprev'),this.button(v,'التالي ↪️','srnext')],...(count?[[this.button(v,'🎮 العب','setupplay')]]:[]),[this.button(v,'🔙 رجوع','cancel')]]);}
 private async truthSetupText(uid:string,s:Session){s.stage='setuptruthtext';const n=(s.truth||[]).length;await this.screen(uid,s,`🕵️ <b>حقيقتين وكذبة</b>\nاكتب الجملة ${n+1} من 3.`,v=>[[this.button(v,'🔙 رجوع','cancel')]]);}
 private async truthSetup(uid:string,s:Session){const data=await this.duel(uid,'setup',{mode:'truth'});if(!data.saved){s.truth=[];await this.truthSetupText(uid,s);return;}s.stage='setuptruthready';const saved=data.saved;await this.screen(uid,s,`🕵️ <b>حقيقتين وكذبة</b>\nجملك المحفوظة:\n${saved.statements.map((x:string,i:number)=>`${i+1}. ${esc(x)}${i===saved.lie?' (الكذبة)':''}`).join('\n')}`,v=>[[this.button(v,'🎮 العب','setupplay')],[this.button(v,'✏️ غيّر الجمل','truthedit')],[this.button(v,'🔙 رجوع','cancel')]]);}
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
 private async profileLink(id:string){const username=await this.bot.getBotUsername();return username && /^[A-Za-z0-9_]{5,32}$/.test(username) ? `https://t.me/${username}?start=wknp_${id}` : '';}
 private shareLink(link:string,name:string):Btn {const text=`🤝 اختبار ${name} — شكد تعرفني؟`;return {text:'📤 دز الرابط',url:`https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`};}
 private async ownerFile(uid:string,s:Session,id:string){const data=await this.call(uid,'ownerDetails',{id});s.stage='file';s.profile=data.profile;
  const link=await this.profileLink(id);const account=(await this.call(uid,'account')).account;const linked=account?.profileId===id;
  await this.screen(uid,s,`👤 <b>منو يعرفني؟</b>\nاختبار ${esc(data.profile.name)}${data.profile.active?(link?`\n\nرابطك: <a href="${esc(link)}">${esc(link)}</a>\nدزّه للشخص اللي تريد يجاوب بوقته.`:'\n\nما كدرت أجهّز الرابط هسه، جرّب مرة ثانية.'):'\n\nالرابط موقوف.'}`,v=>[
   ...(data.profile.active?(link?[[this.shareLink(link,data.profile.name)]]:[]):[[this.button(v,'▶️ رجّع الرابط','resume')]]),
   ...(linked?[[this.button(v,'✏️ عدّل أجوبتي','editfile')]]:[]),
   [this.button(v,'🔙 رجوع','cancel')]
  ]);
 }
 private async ownerProfile(uid:string,s:Session,id:string){const data=await this.call(uid,'stats',{id});s.stage='profile';s.profile={...data.profile,results:data.results.slice(0,20)};const list=s.profile.results.map((x:any,i:number)=>`${i+1}. ${esc(x.name)} — ${x.score}/10`).join('\n')||'ماكو مشاركات بعد.';await this.screen(uid,s,`📊 <b>${esc(data.profile.name)}</b>\n👥 اللي جاوبوا: ${data.count}\n📈 المعدّل: ${data.average}/10\n✨ أعلى نتيجة: ${data.high??'—'}\n\n${list}`,v=>[...Array.from({length:Math.ceil(s.profile.results.length/5)},(_,row)=>s.profile.results.slice(row*5,row*5+5).map((_:any,i:number)=>this.button(v,String(row*5+i+1),'resultdetail',row*5+i))),[this.button(v,'🔙 إحصائياتي','accountstats')]]);}
 private async openProfile(uid:string,s:Session,id:string){const d=await this.call(uid,'view',{id});if(s.guest)await this.store.put(guestKey(uid),true);s.profile=d.profile;s.answers=[];s.index=0;if(d.isOwner){await this.ownerFile(uid,s,id);return;}if(d.alreadyCompleted){s.stage='done';await this.screen(uid,s,`✅ نتيجتك من قبل: <b>${d.result.score}/10</b>\nتنحسب أول محاولة بس.`,v=>[[this.button(v,'🏠 الرئيسية','cancel')]]);return;}const account=(await this.call(uid,'account')).account;if(account){s.name=account.name;await this.quiz(uid,s);return;}await this.ask(uid,s,'playerName',`🤝 <b>${esc(d.profile.title)}</b>\nجاوب عن ${esc(d.profile.name)}. اكتب اسمك حتى نسوّي ملفك:`);}
 private async quiz(uid:string,s:Session){s.stage='quiz';const p=s.profile!,i=s.index||0,q=p.questions[i];await this.screen(uid,s,`🤝 <b>اختبار ${esc(p.name)}</b>\nالسؤال ${i+1}/10\n\n${esc(q.text)}`,v=>[
  ...[0,2,4].map(j=>[this.button(v,q.choices[j],'answer',j),this.button(v,q.choices[j+1],'answer',j+1)]),
  ...(i>0?[[this.button(v,'↩️ اللي قبله','backplay')]]:[]),[this.button(v,'❌ اطلع','cancel')]
 ]);}
 private async quizConfirm(uid:string,s:Session){s.stage='quizConfirm';await this.screen(uid,s,'✅ جاهز تسلّم؟ تنحسب أول محاولة بس.',v=>[[this.button(v,'ثبّت أجوبتي','submit')],[this.button(v,'↩️ راجع آخر سؤال','backplay')],[this.button(v,'❌ إلغاء','cancel')]]);}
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
  if(s.guest && !['playerName','joinName','truthText','challengeName'].includes(s.stage))throw Error('هذا القسم خاص بصاحب بوت التجربة.');
  const t=clean(value,s.stage==='title'?80:100);if(!t){await this.tell(uid,'اكتب شي أول.');return;}
  if(s.stage==='accountName'||s.stage==='changeName'){await this.call(uid,'accountName',{name:t});await this.home(uid,s.guest);return;}
  if(s.stage==='name'){s.draft=s.draft||{name:'',title:'',theme:'night',answers:[]};s.draft.name=t.slice(0,40);s.draft.title=`اختبار ${s.draft.name}`;await this.call(uid,'saveDraft',s.draft);s.index=0;await this.builder(uid,s);return;}
  if(s.stage==='title' && s.draft){s.draft.title=`اختبار ${s.draft.name}`;await this.call(uid,'saveDraft',s.draft);await this.builder(uid,s);return;}
  if(s.stage==='playerName'){s.name=t.slice(0,40);await this.call(uid,'accountName',{name:s.name});s.index=0;await this.quiz(uid,s);return;}
  if(s.stage==='customcount'){const n=Number(t.replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))));if(!Number.isInteger(n)||n<1||n>25||(s.mode==='direct'&&s.availableDirect!==undefined&&n>s.availableDirect))throw Error('اختار عدد من أسئلتك المحفوظة، بحد ٢٥.');s.total=n;await this.makeRoom(uid,s);return;}
  if(s.stage==='duelName'){s.name=t.slice(0,40);const result=await this.duel(uid,'create',{mode:s.mode,name:s.name,total:s.total});s.roomId=result.room.id;s.stage='room';s.rank=[];s.truth=[];await this.showRoom(uid,s);return;}
  if(s.stage==='joinName'){s.name=t.slice(0,40);const result=await this.duel(uid,'join',{id:s.roomId,name:s.name});await this.call(uid,'accountName',{name:s.name});s.stage='room';s.rank=[];s.truth=[];await this.showRoom(uid,s);if(result.room.players.length===2)await this.noticeOthers(uid,s.roomId!,'صديقك دخل الغرفة! اضغط تحديث حتى تبدأ.');return;}
  if(s.stage==='challengeName'){s.name=t.slice(0,40);await this.call(uid,'accountName',{name:s.name});await this.challengeQuestion(uid,s);return;}
  if(s.stage==='libcustomtext'){if(value.trim().length>100)throw Error('السؤال طويل؛ الحد ١٠٠ حرف.');s.customText=t;s.customChoices=[];await this.customChoicePrompt(uid,s);return;}
  if(s.stage==='libcustomchoice'){if(value.trim().length>60)throw Error('الإجابة طويلة؛ الحد ٦٠ حرف.');const values=s.customChoices||[];if(values.includes(t))throw Error('اكتب إجابة مختلفة عن البقية.');values.push(t);s.customChoices=values;const count=s.libMode==='truth'?3:4;if(values.length<count){await this.customChoicePrompt(uid,s);return;}if(s.libMode==='truth'){s.stage='libcustomlie';await this.screen(uid,s,'أي جملة من الثلاث هي الكذبة؟',v=>[...values.map((x,i)=>[this.button(v,`${i+1}. ${x}`,'libcustomlie',i)]),[this.button(v,'🔙 رجوع','libaddback')]]);return;}await this.challenge(uid,'saveCustom',{mode:s.libMode,id:s.customId,text:s.customText,choices:values});const editing=!!s.customId;s.customId=undefined;if(editing)await this.libraryEdit(uid,s);else await this.libraryMenu(uid,s);return;}
  if(s.stage==='libcustom'){const n=Number(t.replace(/[٠-٩]/g,c=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(c))).replace(/[۰-۹]/g,c=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c))));await this.preparePreview(uid,s,{mode:s.libMode,method:'auto',count:n},'auto');return;}
  if(s.stage==='libtruthtext'){const entries=s.truth||[];if(entries.includes(t)){await this.tell(uid,'اكتب جملة مختلفة عن البقية.');return;}entries.push(t);s.truth=entries;if(entries.length<3)await this.libraryTruthText(uid,s);else{s.stage='libtruthlie';await this.screen(uid,s,'أي جملة من الثلاث هي الكذبة؟',v=>[...entries.map((x,i)=>[this.button(v,`${i+1}. ${x}`,'liblie',i)]),[this.button(v,'🔙 رجوع','cancel')]]);}return;}
  if(s.stage==='setuptruthtext'){const entries=s.truth||[];if(entries.includes(t)){await this.tell(uid,'اكتب جملة مختلفة عن البقية.');return;}entries.push(t);s.truth=entries;if(entries.length<3)await this.truthSetupText(uid,s);else{s.stage='setuptruthlie';await this.screen(uid,s,'أي جملة من الثلاث هي الكذبة؟',v=>[...entries.map((x,i)=>[this.button(v,`${i+1}. ${x}`,'setuplie',i)]),[this.button(v,'🔙 رجوع','truthedit')]]);}return;}
  if(s.stage==='truthText'){const entries=s.truth||[];if(entries.includes(t)){await this.tell(uid,'اكتب جملة مختلفة عن البقية.');return;}entries.push(t);s.truth=entries;await this.showRoom(uid,s);return;}
 }
 private async callback(uid:string,s:Session,op:string,arg:string){
  if(s.guest && (op.startsWith('lib') || ['challengestats','challengedetail','detailprev','detailnext'].includes(op)))throw Error('هذا القسم خاص بصاحب بوت التجربة.');
  if(op==='cancel'){await this.home(uid,s.guest);return;}
  if(op==='personal' && !s.guest){await this.enterLibrary(uid,s,'personal');return;}
  if(op==='libmenu' && !s.guest){await this.libraryMenu(uid,s);return;}
  if(op==='libadd' && s.stage==='libmenu' && !s.guest){await this.libraryAddMenu(uid,s);return;}
  if(op==='libbuiltin' && s.stage==='libaddmenu'){s.libIndex=0;await this.libraryQuestion(uid,s);return;}
  if(op==='libcustomstart' && s.stage==='libaddmenu'){s.customId=undefined;await this.customPrompt(uid,s);return;}
  if(op==='libaddback' && ['libcustomtext','libcustomchoice','libcustomlie'].includes(s.stage)){if(s.customId){s.customId=undefined;await this.libraryEdit(uid,s);}else await this.libraryAddMenu(uid,s);return;}
  if(op==='libcustomlie' && s.stage==='libcustomlie'){await this.challenge(uid,'saveCustom',{mode:s.libMode,id:s.customId,text:s.customText,choices:s.customChoices,lie:Number(arg)});const editing=!!s.customId;s.customId=undefined;if(editing)await this.libraryEdit(uid,s);else await this.libraryMenu(uid,s);return;}
  if(op==='libpick' && s.stage==='libquestion' && !s.guest){const n=Number(arg),q=s.libQuestion;if(!Number.isInteger(n)||n<0||n>=q.choices.length)throw Error('اختيار مو صحيح.');if(s.libMode==='personal'){await this.challenge(uid,'save',{mode:s.libMode,id:q.id,value:n});await this.libraryAfterSave(uid,s);}else{s.rank ||= [];if(!s.rank.includes(n))s.rank.push(n);const d=await this.challenge(uid,'library',{mode:s.libMode});await this.libraryQuestionScreen(uid,s,q,d.items.length,d.catalog.length);}return;}
  if(op==='libclear' && s.stage==='libquestion'){s.rank=[];const d=await this.challenge(uid,'library',{mode:s.libMode});await this.libraryQuestionScreen(uid,s,s.libQuestion,d.items.length,d.catalog.length);return;}
  if(op==='libsave' && s.stage==='libquestion'){if(s.rank?.length!==4)throw Error('رتّب الخيارات الأربعة.');await this.challenge(uid,'save',{mode:s.libMode,id:s.libQuestion.id,value:s.rank});await this.libraryAfterSave(uid,s);return;}
  if((op==='libnext'||op==='libprev') && s.stage==='libquestion'){s.libIndex=(s.libIndex||0)+(op==='libnext'?1:-1);await this.libraryQuestion(uid,s);return;}
  if(op==='liblie' && s.stage==='libtruthlie'){await this.challenge(uid,'save',{mode:'truth',id:s.libEditing?s.libQuestion?.id:undefined,value:{statements:s.truth,lie:Number(arg)}});await this.libraryAfterSave(uid,s);return;}
  if(op==='libedit' && s.stage==='libmenu'){const d=await this.challenge(uid,'library',{mode:s.libMode});if(!d.items.length)throw Error('مكتبتك فارغة؛ زيد أسئلة أول.');s.libPage=0;await this.libraryEdit(uid,s);return;}
  if(op==='libedititem' && s.stage==='libedit'){const id=s.ids?.[Number(arg)],d=await this.challenge(uid,'library',{mode:s.libMode}),q=d.items.find((x:any)=>x.id===id);if(!q)throw Error('ما لكيت السؤال.');s.libEditing=true;s.libQuestion=q;if((s.libMode!=='truth'&&q.id.startsWith('custom_'))||(s.libMode==='truth'&&q.text!=='أي جملة كذبة؟')){s.customId=q.id;await this.customPrompt(uid,s);return;}if(s.libMode==='truth'){s.truth=[];await this.libraryTruthText(uid,s);}else{s.rank=s.libMode==='rank'?[...q.answer]:[];await this.libraryQuestionScreen(uid,s,q,d.items.length,d.catalog.length);}return;}
  if((op==='libpageprev'||op==='libpagenext') && (s.stage==='libedit'||s.stage==='libmanual')){const stage=s.stage;s.libPage=(s.libPage||0)+(op==='libpagenext'?1:-1);if(stage==='libedit')await this.libraryEdit(uid,s);else await this.libraryManual(uid,s);return;}
  if(op==='libauto' && s.stage==='libmenu'){const d=await this.challenge(uid,'library',{mode:s.libMode});if(d.items.length<this.libMin(s.libMode!)){await this.libraryQuestion(uid,s);return;}await this.libraryAuto(uid,s);return;}
  if(op==='libcount' && s.stage==='libauto'){await this.preparePreview(uid,s,{mode:s.libMode,method:'auto',count:Number(arg)},'auto');return;}
  if(op==='libcustom' && s.stage==='libauto'){await this.ask(uid,s,'libcustom','اكتب عدد الأسئلة المحفوظة اللي تريد تشاركها:');return;}
  if(op==='libmanual' && s.stage==='libmenu'){const d=await this.challenge(uid,'library',{mode:s.libMode});if(d.items.length<this.libMin(s.libMode!)){await this.libraryQuestion(uid,s);return;}s.selectedIds=[];s.libPage=0;await this.libraryManual(uid,s);return;}
  if(op==='libmanualback' && s.stage==='libpreview'){await this.libraryManual(uid,s);return;}
  if(op==='libautoback' && s.stage==='libpreview'){await this.libraryAuto(uid,s);return;}
  if(op==='libtoggle' && s.stage==='libmanual'){const id=s.ids?.[Number(arg)];if(!id)throw Error('ما لكيت السؤال.');s.selectedIds ||= [];const i=s.selectedIds.indexOf(id);if(i<0)s.selectedIds.push(id);else s.selectedIds.splice(i,1);await this.libraryManual(uid,s);return;}
  if(op==='libpreview' && s.stage==='libmanual' && s.selectedIds?.length){await this.preparePreview(uid,s,{mode:s.libMode,method:'manual',ids:s.selectedIds},'manual');return;}
  if((op==='libpreviewprev'||op==='libpreviewnext') && s.stage==='libpreview'){s.libPage=(s.libPage||0)+(op==='libpreviewnext'?1:-1);await this.libraryPreview(uid,s);return;}
  if(op==='libcreate' && s.stage==='libpreview' && s.previewToken && s.previewItems?.length){const pageSize=s.libMode==='truth'?2:5;if((s.libPage||0)<Math.ceil(s.previewItems.length/pageSize)-1)throw Error('راجع بقية الأسئلة أول.');const d=await this.challenge(uid,'create',{token:s.previewToken});await this.challengeLink(uid,s,d);return;}
  if(op==='cqpick' && s.stage==='challenge'){const n=Number(arg),q=s.profile.questions[s.index||0];if(!Number.isInteger(n)||n<0||n>=q.choices.length)throw Error('اختيار مو صحيح.');if(s.profile.mode==='rank'){s.rank ||= [];if(!s.rank.includes(n))s.rank.push(n);await this.challengeQuestion(uid,s);}else await this.challengeAdvance(uid,s,n);return;}
  if(op==='cqreset' && s.stage==='challenge'){s.rank=[];await this.challengeQuestion(uid,s);return;}
  if(op==='cqrank' && s.stage==='challenge' && s.rank?.length===4){await this.challengeAdvance(uid,s,[...s.rank]);return;}
  if(op==='cqback' && (s.stage==='challenge'||s.stage==='challengeconfirm')){s.index=s.stage==='challengeconfirm'?s.profile.questions.length-1:Math.max(0,(s.index||0)-1);const old=s.challengeAnswers?.[s.index!];s.rank=Array.isArray(old)?[...old]:[];await this.challengeQuestion(uid,s);return;}
  if(op==='cqsubmit' && s.stage==='challengeconfirm'){const r=await this.challenge(uid,'submit',{id:s.profile.id,name:s.name,answers:s.challengeAnswers});await this.profiles.notifyResult(s.profile.id,uid,async(owner,message)=>!!(await this.bot.sendMessage(owner,message,undefined,'',6000))?.ok).catch(()=>{});s.stage='done';await this.screen(uid,s,`🎉 <b>نتيجتك ${r.score}/${r.total}</b>`,v=>[[this.button(v,'🏠 الرئيسية','cancel')]]);return;}
  if(op==='accountstats' && !s.guest){await this.accountStats(uid,s);return;}
  if(op==='challengestats' && !s.guest){const d=await this.challenge(uid,'history');s.profile={results:d.results};s.stage='challengestats';await this.screen(uid,s,`📊 <b>نتائج روابطك</b>\n${d.results.slice(0,20).map((r:any,i:number)=>`${i+1}. ${esc(r.name)} — ${r.score}/${r.total}`).join('\n')||'ماكو مشاركات بعد.'}`,v=>[...Array.from({length:Math.ceil(Math.min(20,d.results.length)/5)},(_,row)=>d.results.slice(row*5,row*5+5).map((_:any,i:number)=>this.button(v,String(row*5+i+1),'challengedetail',row*5+i))),[this.button(v,'🔙 إحصائياتي','accountstats')]]);return;}
  if(op==='challengedetail' && s.stage==='challengestats' && !s.guest){s.detailIndex=Number(arg);s.detailPage=0;await this.challengeDetail(uid,s);return;}
  if((op==='detailprev'||op==='detailnext') && s.stage==='challengedetail' && !s.guest){s.detailPage=(s.detailPage||0)+(op==='detailnext'?1:-1);await this.challengeDetail(uid,s);return;}
  if(op==='accountprofile' && !s.guest){const a=(await this.call(uid,'account')).account;if(!a?.profileId)throw Error('بعدك ما مسوّي اختبار.');await this.ownerProfile(uid,s,a.profileId);return;}
  if(op==='resultdetail' && s.stage==='profile' && s.profile && !s.guest){const r=s.profile.results?.[Number(arg)];if(!r)throw Error('ما لكيت النتيجة.');s.stage='resultdetail';const mistakes=r.mistakes?.length?r.mistakes.map((m:any,i:number)=>`${i+1}. ${esc(m.question)}\nاختار: ${esc(m.guess)}\nجوابك: ${esc(m.correct)}`).join('\n\n'):r.mistakes?'جاوب كلهن صح.':'ماكو تفاصيل محفوظة لهذي المحاولة.';await this.screen(uid,s,`📊 <b>${esc(r.name)} — ${r.score}/10</b>\n\n${mistakes}`,v=>[[this.button(v,'🔙 رجوع','mystats')]]);return;}
  if(op==='changename' && !s.guest){await this.ask(uid,s,'changeName','👤 اكتب اسمك الجديد:');return;}
  if(op==='linkold' && !s.guest){await this.enterLibrary(uid,s,'personal');return;}
  if(op==='editfile' && (s.stage==='file'||s.stage==='published'||s.stage==='editanswer') && s.profile && !s.guest){const details=await this.call(uid,'ownerDetails',{id:s.profile.id});s.profile=details.profile;s.stage='editfile';const p=s.profile;await this.screen(uid,s,'✏️ اختار السؤال اللي تريد تغيّر جوابه. التعديل يأثر على المحاولات الجديدة بس.',v=>[...p.items.map((q:any,i:number)=>[this.button(v,`${i+1}. ${q.text}`,'editanswer',i)]),[this.button(v,'🔙 رجوع','myfile')]]);return;}
  if(op==='editanswer' && s.stage==='editfile' && s.profile && !s.guest){const i=Number(arg),q=s.profile.items[i];if(!q)throw Error('ما لكيت السؤال');s.index=i;s.stage='editanswer';await this.screen(uid,s,`${esc(q.text)}\nجوابك: <b>${esc(q.answer)}</b>`,v=>[...q.choices.map((choice:string,n:number)=>[this.button(v,choice,'saveanswer',n)]),[this.button(v,'🔙 رجوع','editfile')]]);return;}
  if(op==='saveanswer' && s.stage==='editanswer' && s.profile && !s.guest){await this.call(uid,'accountEditAnswer',{id:s.profile.id,index:s.index,choice:Number(arg)});await this.ownerFile(uid,s,s.profile.id);return;}
  if(op==='resume' && s.stage==='file' && s.profile && !s.guest){await this.call(uid,'resume',{id:s.profile.id});await this.ownerFile(uid,s,s.profile.id);return;}
  if(op==='srpick' && s.stage==='ranksetup'){const i=Number(arg);if(!Number.isInteger(i)||i<0||i>3)throw Error('هذا الاختيار مو صحيح');s.rank ||= [];if(!s.rank.includes(i))s.rank.push(i);await this.rankSetup(uid,s);return;}
  if(op==='srclear' && s.stage==='ranksetup'){s.rank=[];await this.rankSetup(uid,s);return;}
  if(op==='srsave' && s.stage==='ranksetup'){if(s.rank?.length!==4)throw Error('رتّب الخيارات الأربعة.');await this.duel(uid,'saveSetup',{mode:'rank',index:s.setupIndex,value:s.rank});s.setupIndex=Math.min((s.setupIndex||0)+1,49);await this.rankSetup(uid,s,true);return;}
  if((op==='srnext'||op==='srprev') && s.stage==='ranksetup'){if(s.rank && s.rank.length>0 && s.rank.length<4)throw Error('كمّل الترتيب أو امسحه قبل ما تنتقل.');s.setupIndex=Math.max(0,Math.min(49,(s.setupIndex||0)+(op==='srnext'?1:-1)));await this.rankSetup(uid,s,true);return;}
  if(op==='truthedit' && ['setuptruthready','setuptruthlie'].includes(s.stage)){s.truth=[];await this.truthSetupText(uid,s);return;}
  if(op==='setuplie' && s.stage==='setuptruthlie'){const lie=Number(arg);await this.duel(uid,'saveSetup',{mode:'truth',value:{statements:s.truth,lie}});await this.truthSetup(uid,s);return;}
  if(op==='setupplay' && ['ranksetup','setuptruthready'].includes(s.stage)){await this.countScreen(uid,s);return;}
  if(op==='usesaved' && s.stage==='room'){const room=(await this.duel(uid,'view',{id:s.roomId})).room;if(room.phase!=='own'||room.mySaved===undefined||room.mySaved===null){await this.showRoom(uid,s);return;}await this.roomSubmit(uid,s,room.mySaved);return;}
  if(op==='editsaved' && s.stage==='room'){s.editOwn=true;s.truth=[];await this.showRoom(uid,s);return;}
  // Redirect buttons from older messages to the unified interface.
  if(['settings','statslist','statistics'].includes(op) && !s.guest){await this.accountStats(uid,s);return;}
  if(['mine','new','profile'].includes(op) && !s.guest){await this.enterLibrary(uid,s,'personal');return;}
  if(op==='theme' && s.stage==='theme' && !s.guest && s.draft){if(!s.draft.title)s.draft.title=`اختبار ${s.draft.name}`;await this.call(uid,'saveDraft',s.draft);s.index=0;await this.builder(uid,s);return;}
  if(op==='build' && !s.guest && s.draft){await this.builder(uid,s);return;}
  if(op==='skipq' && s.stage==='build'){s.index=((s.index||0)+1)%PROFILE_QUESTIONS.length;await this.builder(uid,s);return;}
  if(op==='backq' && s.stage==='build'){s.index=((s.index||0)-1+PROFILE_QUESTIONS.length)%PROFILE_QUESTIONS.length;await this.builder(uid,s);return;}
  if(op==='pick' && s.stage==='build'){const choice=Number(arg),q=PROFILE_QUESTIONS[s.index||0],draft=s.draft!;if(!Number.isInteger(choice)||choice<0||choice>=q.choices.length)throw Error('هذا الاختيار مو صحيح');const found=draft.answers.find(x=>x.question===q.id);if(found)found.choice=choice;else {if(draft.answers.length>=10)throw Error('كملت ١٠ أسئلة؛ راجع اختيارك.');draft.answers.push({question:q.id,choice});}await this.call(uid,'saveDraft',draft);s.index=((s.index||0)+1)%PROFILE_QUESTIONS.length;if(draft.answers.length===10)await this.review(uid,s);else await this.builder(uid,s);return;}
  if(op==='review' && s.draft){await this.review(uid,s);return;}
  if(op==='editq' && s.stage==='review'){const item=s.draft!.answers[Number(arg)];if(!item)throw Error('ما لكيت السؤال');s.index=PROFILE_QUESTIONS.findIndex(q=>q.id===item.question);s.stage='editq';const q=PROFILE_QUESTIONS[s.index];await this.screen(uid,s,`📝 ${esc(q.text)}\nجوابك: ${esc(q.choices[item.choice])}`,v=>[[this.button(v,'✏️ تعديل الجواب','build')],[this.button(v,'🗑 امسح السؤال','deleteq')],[this.button(v,'↩️ رجوع','review')]]);return;}
  if(op==='deleteq' && s.stage==='editq'){const id=PROFILE_QUESTIONS[s.index||0].id;s.draft!.answers=s.draft!.answers.filter(a=>a.question!==id);await this.call(uid,'saveDraft',s.draft);await this.review(uid,s);return;}
  if(op==='publish' && s.stage==='review' && !s.guest){const data=await this.call(uid,'publish');s.profile=data.profile;s.draft=undefined;s.stage='published';const p=s.profile;const link=await this.profileLink(p.id);await this.screen(uid,s,`✅ ملف <b>${esc(p.name)}</b> صار جاهز!\nتگدر تشارك رابطه ويا الناس حتى يجاوبون على أسئلتك.\n${link?`\nرابط الملف: <a href="${esc(link)}">${esc(link)}</a>`:'\nما كدرت أجهّز الرابط هسه، افتح منو يعرفني وجرّب مرة ثانية.'}`,v=>[...(link?[[this.shareLink(link,p.name)]]:[]),[this.button(v,'✏️ عدّل أجوبتي','editfile')],[this.button(v,'🏠 الرئيسية','cancel')]]);return;}
  if(op==='mystats' && s.profile && !s.guest){await this.ownerProfile(uid,s,s.profile.id);return;}
  if((op==='stop'||op==='stopconfirm') && !s.guest){await this.enterLibrary(uid,s,'personal');return;}
  if(op==='myfile' && s.profile && !s.guest){await this.ownerFile(uid,s,s.profile.id);return;}
  if(op==='answer' && s.stage==='quiz'){const i=s.index||0,n=Number(arg),q=s.profile.questions[i];if(!Number.isInteger(n)||n<0||n>=q.choices.length)throw Error('هذا الاختيار مو صحيح');s.answers![i]=n;if(i===9)await this.quizConfirm(uid,s);else{s.index=i+1;await this.quiz(uid,s);}return;}
  if(op==='backplay' && (s.stage==='quiz'||s.stage==='quizConfirm')){s.index=s.stage==='quizConfirm'?9:Math.max(0,(s.index||0)-1);await this.quiz(uid,s);return;}
  if(op==='submit' && s.stage==='quizConfirm'){const r=await this.call(uid,'submit',{id:s.profile.id,revision:s.profile.revision,name:s.name,answers:s.profile.questions.map((q:any,i:number)=>({question:q.id,choice:s.answers![i]}))});await this.profiles.notifyResult(s.profile.id,uid,async(owner,message)=>!!(await this.bot.sendMessage(owner,message,undefined,'',6000))?.ok).catch(()=>{});s.stage='done';await this.screen(uid,s,`🎉 <b>نتيجتك ${r.score}/10</b>`,v=>[[this.button(v,'🏠 الرئيسية','cancel')]]);return;}
  if(op==='mode' && s.stage==='home' && !s.guest && (arg==='rank'||arg==='truth')){await this.enterLibrary(uid,s,arg);return;}
  if(op==='count' && s.stage==='count'){const n=Number(arg);if(!Number.isInteger(n)||n<1||n>25||(s.mode==='direct'&&s.availableDirect!==undefined&&n>s.availableDirect))throw Error('اختار عدد من أسئلتك المحفوظة، بحد ٢٥.');s.total=n;await this.makeRoom(uid,s);return;}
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
  const uid=String(id),guest=this.testMode&&uid!==this.ownerId&&!await this.isTester(uid);
  const value=String(msg?.text||'').trim(),payload=value.match(/^\/start(?:@\w+)?\s+wkn([pdq])_([A-Z2-9]{16})$/i);
  const data=String(cb?.data||'');
  const session=await this.store.get<Session>(sk(uid));
  const isText=!!value && !!msg && !!session && ['accountName','changeName','name','title','playerName','duelName','customcount','joinName','truthText','setuptruthtext','libtruthtext','libcustom','libcustomtext','libcustomchoice','challengeName'].includes(session.stage) && !value.startsWith('/');
  const gameEntry=data==='hub:g:who_knows' && !guest;
  if(!payload && !data.startsWith('wn:') && !gameEntry && !isText)return false;
  const previous=this.queues.get(uid)||Promise.resolve();
  const run=previous.catch(()=>{}).then(async()=>{
   let s=await this.store.get<Session>(sk(uid));
   if(s)s.guest=guest; // Re-evaluate access for persisted sessions after revocation.
   try{
    if(payload){s={rev:s?.rev||0,stage:'invite',guest,roomId:payload[1].toLowerCase()==='d'?payload[2].toUpperCase():undefined};if(payload[1].toLowerCase()==='p')await this.openProfile(uid,s,payload[2].toUpperCase());else if(payload[1].toLowerCase()==='q')await this.openChallenge(uid,s,payload[2].toUpperCase());else {if(!await this.duels.inviteExists(s.roomId!))throw Error('ما لكيت الغرفة.');if(guest)await this.store.put(guestKey(uid),true);const account=(await this.call(uid,'account')).account;if(!account)await this.ask(uid,s,'joinName','🤝 وصلتك دعوة لعب! اكتب اسمك حتى نسوّي ملفك:');else{s.name=account.name;await this.duel(uid,'join',{id:s.roomId,name:s.name});await this.showRoom(uid,s);await this.noticeOthers(uid,s.roomId!,'');}}return;}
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
