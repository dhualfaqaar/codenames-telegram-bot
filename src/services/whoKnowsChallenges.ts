import { accountKey, getAccount, type PersonalAccount } from './whoKnowsAccount';
import { PROFILE_QUESTIONS, noticeKey, type ProfileStore, type ProfileIdentity } from './whoKnowsProfiles';
import { RANK_QUESTIONS } from './whoKnowsDuels';

type Mode='personal'|'rank'|'truth';
type Snapshot={id:string;text:string;choices:string[];answer:number|number[]};
type Challenge={id:string;owner:string;name:string;mode:Mode;items:Snapshot[];createdAt:number};
type Result={name:string;score:number;total:number;mode:Mode;at:number;mistakes:Array<{question:string;guess:string;correct:string}>};
const key=(id:string)=>`wkchallenge:item:${id}`;
const resultKey=(id:string,uid:string)=>`wkchallenge:result:${id}:${uid}`;
const progressKey=(id:string,uid:string)=>`wkchallenge:progress:${id}:${uid}`;
const historyKey=(uid:string)=>`wkchallenge:history:${uid}`;
const activityKey=(uid:string)=>`wkchallenge:activity:${uid}`;
type Activity={completed:number;recent:Array<{mode:Mode;at:number;score:number;total:number}>};
// One bounded, owner-scoped draft; confirmation publishes exactly this snapshot.
const previewKey=(uid:string)=>`wkchallenge:preview:${uid}`;
const ok=(data:object)=>({status:200,data:{ok:true,...data}});
const err=(status:number,error:string)=>({status,data:{ok:false,error}});
const validId=(value:unknown)=>typeof value==='string'&&/^[A-Z2-9]{16}$/.test(value);
const clean=(x:unknown,n:number)=>String(x??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
const validRank=(v:unknown,count=4):v is number[]=>Array.isArray(v)&&v.length===4&&v.every(x=>Number.isInteger(x)&&x>=0&&x<count)&&new Set(v).size===4;
const validGuess=(mode:Mode,v:unknown,count:number):v is number|number[]=>mode==='rank'?validRank(v,count):Number.isInteger(v)&&Number(v)>=0&&Number(v)<count;
const validTruth=(v:any):v is {statements:string[];lie:number}=>!!v&&Array.isArray(v.statements)&&v.statements.length===3&&v.statements.every((x:unknown)=>typeof x==='string'&&clean(x,100)===x&&!!x)&&new Set(v.statements).size===3&&Number.isInteger(v.lie)&&v.lie>=0&&v.lie<3;
const caps:Record<Mode,number>={personal:30,rank:25,truth:10};
export const WHO_KNOWS_MINIMUM:Record<Mode,number>={personal:10,rank:5,truth:3};
function newId(){const bytes=new Uint8Array(16);crypto.getRandomValues(bytes);const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';return Array.from(bytes,b=>alphabet[b%alphabet.length]).join('');}
function shuffle<T>(values:T[]){const copy=values.slice();for(let i=copy.length-1;i>0;i--){const r=new Uint32Array(1);crypto.getRandomValues(r);const j=r[0]%(i+1);[copy[i],copy[j]]=[copy[j],copy[i]];}return copy;}
function source(account:PersonalAccount,mode:Mode):Snapshot[]{
 if(mode==='truth'){
  const saved=account.truthSets?.length?account.truthSets:(account.truth?[{id:'legacy',...account.truth}]:[]);
  return saved.filter(validTruth).map(x=>({id:x.id,text:x.text||'أي جملة كذبة؟',choices:[...x.statements],answer:x.lie}));
 }
 const bank=mode==='personal'?PROFILE_QUESTIONS:RANK_QUESTIONS, values=mode==='personal'?account.direct:account.rank;
 const builtIn=bank.flatMap(q=>{const saved=values?.[q.id];if(!saved||saved.text!==q.text||!Array.isArray(saved.choices))return [];const custom=saved.customOption;const matches=typeof custom==='string'&&custom.length>0&&clean(custom,60)===custom&&!q.choices.includes(custom)&&saved.choices.length===q.choices.length+1&&JSON.stringify([...saved.choices].sort())===JSON.stringify([...q.choices,custom].sort());if(!matches&&JSON.stringify(saved.choices)!==JSON.stringify(q.choices))return [];if(mode==='personal'&&(!Number.isInteger(saved.value)||Number(saved.value)<0||Number(saved.value)>=saved.choices.length))return [];if(mode==='rank'&&!validRank(saved.value,saved.choices.length))return [];return [{id:q.id,text:q.text,choices:[...saved.choices],answer:saved.value}];});
 const custom=mode==='personal'?account.customPersonal:account.customRank;
 for(const [id,q] of Object.entries(custom||{}))if(/^custom_[A-Z2-9]{16}$/.test(id)&&typeof q.text==='string'&&Array.isArray(q.choices)&&q.choices.length===4&&(mode==='rank'?validRank(q.value):Number.isInteger(q.value)&&Number(q.value)>=0&&Number(q.value)<4))builtIn.push({id,text:q.text,choices:[...q.choices],answer:q.value});
 return builtIn;
}
/** Independent immutable snapshots; old published links and in-flight attempts are never rewritten. */
export class WhoKnowsChallenges {
 constructor(private readonly storage:ProfileStore){}
 async handle(user:ProfileIdentity,action:string,body:any={}){
  const uid=String(user?.id||'');if(!/^\d{1,20}$/.test(uid))return err(401,'افتح اللعبة من تيليگرام.');
  if(!body||typeof body!=='object'||Array.isArray(body))return err(400,'الطلب مو صحيح.');
  if(action==='library'){
   const mode=body.mode as Mode;if(!Object.hasOwn(caps,mode))return err(400,'نوع اللعبة مو صحيح.');
   const account=await getAccount(this.storage,uid);if(!account)return err(400,'اكتب اسمك أول.');
   const items=source(account,mode),bank=mode==='personal'?PROFILE_QUESTIONS:mode==='rank'?RANK_QUESTIONS:[];
   return ok({mode,limit:caps[mode],items,catalog:bank.filter(q=>q.id!=='superpower'||items.some(item=>item.id===q.id)).map(q=>({id:q.id,text:q.text,choices:q.choices}))});
  }
  if(action==='save'){
   const mode=body.mode as Mode;if(!Object.hasOwn(caps,mode))return err(400,'نوع اللعبة مو صحيح.');
   return this.storage.transaction(async tx=>{
    const a=await getAccount(tx,uid);if(!a)return err(400,'اكتب اسمك أول.');const existing=source(a,mode);
    if(mode==='truth'){
     if(!validTruth(body.value))return err(400,'اكتب ثلاث جمل مختلفة وحدد الكذبة.');
     a.truthSets ||= a.truth?[{id:'legacy',...a.truth}]:[];
     const found=a.truthSets.find(x=>x.id===body.id);if(!found&&existing.length>=caps.truth)return err(400,'وصلت الحد الأعلى للجمل.');
     if(found){found.statements=[...body.value.statements];found.lie=body.value.lie;}else {a.truthSets.push({id:newId(),statements:[...body.value.statements],lie:body.value.lie});}
    }else{
     const bank=mode==='personal'?PROFILE_QUESTIONS:RANK_QUESTIONS,q=bank.find(x=>x.id===body.id);if(!q)return err(400,'ما لكيت السؤال.');
     if(mode==='rank'?!validRank(body.value):!Number.isInteger(body.value)||body.value<0||body.value>=q.choices.length)return err(400,'الجواب مو صحيح.');
     const bucket=mode==='personal'?(a.direct ||= {}):(a.rank ||= {});if(!existing.some(x=>x.id===q.id)&&existing.length>=caps[mode])return err(400,'وصلت الحد الأعلى.');
     bucket[q.id]={text:q.text,choices:[...q.choices],value:body.value};
    }
    await tx.put(accountKey(uid),a);return ok({saved:true});
   });
  }
  // Custom option is shuffled among the original choices so its position does not reveal the answer.
  if(action==='saveOption'){
   const mode=body.mode as Mode;if(mode!=='personal'&&mode!=='rank')return err(400,'نوع اللعبة مو صحيح.');
   const bank=mode==='personal'?PROFILE_QUESTIONS:RANK_QUESTIONS,q=bank.find(x=>x.id===body.id),option=body.option;
   if(!q||typeof option!=='string'||!option||clean(option,60)!==option)return err(400,'اكتب جواب واضح بحد ٦٠ حرف.');
   if(q.choices.includes(option))return err(400,'الجواب موجود بالخيارات؛ اختاره مباشرة.');
   const base=[...q.choices,option];if(mode==='rank'&&(!validRank(body.value,base.length)||!body.value.includes(base.length-1)))return err(400,'رتّب أربعة خيارات ويّا خيارك الخاص.');
   return this.storage.transaction(async tx=>{const a=await getAccount(tx,uid);if(!a)return err(400,'اكتب اسمك أول.');const existing=source(a,mode);if(!existing.some(x=>x.id===q.id)&&existing.length>=caps[mode])return err(400,'وصلت الحد الأعلى.');const order=shuffle(base.map((_,i)=>i)),choices=order.map(i=>base[i]);const value=mode==='personal'?order.indexOf(base.length-1):body.value.map((n:number)=>order.indexOf(n));const bucket=mode==='personal'?(a.direct ||= {}):(a.rank ||= {});bucket[q.id]={text:q.text,choices,value,customOption:option};await tx.put(accountKey(uid),a);return ok({saved:true});});
  }
  // Edits use the saved snapshot's choice indexes, not the original bank's indexes.
  if(action==='saveAnswer'){
   const mode=body.mode as Mode;if(mode!=='personal'&&mode!=='rank')return err(400,'نوع اللعبة مو صحيح.');
   return this.storage.transaction(async tx=>{const a=await getAccount(tx,uid);if(!a)return err(400,'اكتب اسمك أول.');const item=source(a,mode).find(x=>x.id===body.id);if(!item||String(body.id).startsWith('custom_'))return err(404,'ما لكيت السؤال.');if(!Array.isArray(body.expected)||JSON.stringify(body.expected)!==JSON.stringify(item.choices))return err(409,'تغيّرت خيارات السؤال؛ افتح التعديل من جديد.');if(mode==='rank'?!validRank(body.value,item.choices.length):!Number.isInteger(body.value)||body.value<0||body.value>=item.choices.length)return err(400,'الجواب مو صحيح.');const bucket=mode==='personal'?a.direct:a.rank;bucket[body.id].value=body.value;await tx.put(accountKey(uid),a);return ok({saved:true});});
  }
  if(action==='saveCustom'){
   const mode=body.mode as Mode;if(!Object.hasOwn(caps,mode))return err(400,'نوع اللعبة مو صحيح.');
   const text=body.text,choices=body.choices;
   if(typeof text!=='string'||!text||clean(text,100)!==text||!Array.isArray(choices)||choices.length!==(mode==='truth'?3:4)||choices.some((x:unknown)=>typeof x!=='string'||!x||clean(x,60)!==x)||new Set(choices).size!==choices.length)return err(400,'اكتب السؤال والخيارات المختلفة، كل خيار بحد ٦٠ حرف.');
   if(mode==='truth'&&(!Number.isInteger(body.lie)||body.lie<0||body.lie>2))return err(400,'حدد الجملة الكذبة.');
   return this.storage.transaction(async tx=>{
    const a=await getAccount(tx,uid);if(!a)return err(400,'اكتب اسمك أول.');const items=source(a,mode);const old=body.id?items.find(x=>x.id===body.id):undefined;
    if(body.id&&(!old||(mode!=='truth'&&!String(body.id).startsWith('custom_'))))return err(404,'ما لكيت السؤال المخصص.');
    if(!old&&items.length>=caps[mode])return err(400,'وصلت الحد الأعلى.');
    if(mode==='truth'){a.truthSets ||= a.truth?[{id:'legacy',...a.truth}]:[];const item=old?a.truthSets.find(x=>x.id===body.id):undefined;if(item){item.text=text;item.statements=[...choices];item.lie=body.lie;}else a.truthSets.push({id:newId(),text,statements:[...choices],lie:body.lie});}
    else {const order=shuffle([0,1,2,3]);const shuffled=order.map(i=>choices[i]);const value=mode==='personal'?order.indexOf(0):[0,1,2,3].map(i=>order.indexOf(i));const bucket=mode==='personal'?(a.customPersonal ||= {}):(a.customRank ||= {});let id=old?.id||'';if(!id){for(let i=0;i<5;i++){const candidate='custom_'+newId();if(!bucket[candidate]){id=candidate;break;}}if(!id)return err(503,'ما كدرت أحفظ السؤال.');}bucket[id]={text,choices:shuffled,value};}
    await tx.put(accountKey(uid),a);return ok({saved:true});
   });
  }
  if(action==='prepare'){
   const mode=body.mode as Mode;if(!Object.hasOwn(caps,mode))return err(400,'نوع اللعبة مو صحيح.');
   return this.storage.transaction(async tx=>{
    const a=await getAccount(tx,uid);if(!a)return err(400,'اكتب اسمك أول.');const items=source(a,mode);if(items.length<WHO_KNOWS_MINIMUM[mode])return err(400,`جاوب ${WHO_KNOWS_MINIMUM[mode]} أسئلة بالمكتبة أول.`);let selected:Snapshot[];
    if(body.method==='auto'){const n=body.count;if(!Number.isInteger(n)||n<1||n>caps[mode]||n>items.length)return err(400,'اختار عدد من الأسئلة المحفوظة.');selected=shuffle(items).slice(0,n);}
    else if(body.method==='manual'){if(!Array.isArray(body.ids)||!body.ids.length||body.ids.length>caps[mode]||new Set(body.ids).size!==body.ids.length)return err(400,'اختار أسئلة مختلفة من مكتبتك.');const byId=new Map(items.map(x=>[x.id,x]));selected=body.ids.map((id:string)=>byId.get(id));if(selected.some(x=>!x))return err(400,'السؤال مو موجود بمكتبتك.');}
    else return err(400,'اختار طريقة المشاركة.');
    let id='';for(let i=0;i<5;i++){const candidate=newId();if(!await tx.get(key(candidate))){id=candidate;break;}}if(!id)return err(503,'ما كدرت أسوي الرابط.');
    const challenge:Challenge={id,owner:uid,name:a.name,mode,items:selected,createdAt:Date.now()};await tx.put(previewKey(uid),challenge);return ok({token:id,mode,items:selected});
   });
  }
  if(action==='create'){
   if(!validId(body.token))return err(400,'راجع الأسئلة أول.');
   return this.storage.transaction(async tx=>{
    const draft=await tx.get<Challenge>(previewKey(uid));
    if(!draft||draft.owner!==uid||draft.id!==body.token||Date.now()-draft.createdAt>30*60*1000)return err(409,'انتهت المعاينة أو تغيّرت؛ سوّي معاينة جديدة.');
    const existing=await tx.get<Challenge>(key(draft.id));if(existing&&existing.owner!==uid)return err(409,'سوّي معاينة جديدة.');
    if(!existing)await tx.put(key(draft.id),draft);
    return ok({id:draft.id,count:draft.items.length,mode:draft.mode});
   });
  }
  if(action==='activity'){const a=await this.storage.get<Activity>(activityKey(uid));return ok({completed:a?.completed||0,recent:a?.recent||[]});}
  if(action==='history'){const refs=await this.storage.get<Array<{id:string;uid:string}>>(historyKey(uid))||[];const results:Result[]=[];for(const ref of refs.slice(-50).reverse()){const r=await this.storage.get<Result>(resultKey(ref.id,ref.uid));if(r)results.push(r);}return ok({results});}
  const id=body.id;if(!validId(id))return err(400,'رابط الاختبار مو صحيح.');
  if(action==='view'){
   const c=await this.storage.get<Challenge>(key(id));if(!c)return err(404,'ما لكيت الرابط.');const result=await this.storage.get<Result>(resultKey(id,uid));
   const stored=c.owner!==uid&&!result?await this.storage.get<Array<number|number[]|null>>(progressKey(id,uid)):undefined;
   const progress=c.items.map((item,i)=>stored&&validGuess(c.mode,stored[i],item.choices.length)?stored[i]:null);
   return ok({challenge:{id:c.id,name:c.name,mode:c.mode,questions:c.items.map(({id,text,choices})=>({id,text,choices}))},isOwner:c.owner===uid,alreadyCompleted:!!result,result:result?{score:result.score,total:result.total}:null,progress:c.owner!==uid&&!result?progress:undefined});
  }
  if(action==='answer')return this.storage.transaction(async tx=>{
   const c=await tx.get<Challenge>(key(id));if(!c)return err(404,'ما لكيت الرابط.');if(c.owner===uid)return err(403,'هذا رابطك.');if(await tx.get<Result>(resultKey(id,uid)))return err(409,'سلّمت أجوبتك من قبل.');
   const index=body.index;if(!Number.isInteger(index)||index<0||index>=c.items.length||!validGuess(c.mode,body.value,c.items[index].choices.length))return err(400,'الجواب مو صحيح.');
   const old=await tx.get<Array<number|number[]|null>>(progressKey(id,uid));const answers=c.items.map((item,i)=>old&&validGuess(c.mode,old[i],item.choices.length)?old[i]:null);answers[index]=body.value;await tx.put(progressKey(id,uid),answers);return ok({saved:true});
  });
  if(action==='submit')return this.storage.transaction(async tx=>{
   const c=await tx.get<Challenge>(key(id));if(!c)return err(404,'ما لكيت الرابط.');if(c.owner===uid)return err(403,'هذا رابطك.');
   const old=await tx.get<Result>(resultKey(id,uid));if(old)return ok({score:old.score,total:old.total,alreadyCompleted:true});
   const answers=body.answers;if(!Array.isArray(answers)||answers.length!==c.items.length)return err(400,'جاوب كل الأسئلة.');
   const mistakes:Result['mistakes']=[];let score=0;
   for(let i=0;i<c.items.length;i++) {const item=c.items[i],v=answers[i];if(!validGuess(c.mode,v,item.choices.length))return err(400,'الجواب مو صحيح.');const correct=JSON.stringify(v)===JSON.stringify(item.answer);if(correct)score++;else {const render=(x:number|number[])=>Array.isArray(x)?x.map(n=>item.choices[n]).join(' ← '):item.choices[x];mistakes.push({question:item.text,guess:render(v),correct:render(item.answer)});}}
   const a=await getAccount(tx,uid),name=a?.name||clean(body.name,40);if(!name)return err(400,'اكتب اسمك أول.');const result:Result={name,score,total:c.items.length,mode:c.mode,at:Date.now(),mistakes};
   const history=await tx.get<Array<{id:string;uid:string}>>(historyKey(c.owner))||[];if(history.length>=10000)return err(429,'وصلنا حد النتائج.');history.push({id,uid});
   const rows=mistakes.map((m,i)=>`${i+1}. ${m.question}\nاختار: ${m.guess}\nجوابك: ${m.correct}`).join('\n\n');const summary=`📊 ${name} جاوب على رابطك\nالنتيجة: ${score}/${c.items.length}\n\n${rows?`الأسئلة اللي غلط بيها:\n${rows}`:'جاوب كلهن صح.'}`;const message=summary.length>3800?summary.slice(0,3700)+'\n\nبقية التفاصيل بإحصائياتك.':summary;
   const activity=await tx.get<Activity>(activityKey(uid))||{completed:0,recent:[]};activity.completed++;activity.recent.unshift({mode:c.mode,at:result.at,score,total:c.items.length});activity.recent=activity.recent.slice(0,20);await tx.put(activityKey(uid),activity);
   await tx.put(resultKey(id,uid),result);await tx.put(progressKey(id,uid),null);await tx.put(historyKey(c.owner),history);await tx.put(noticeKey(id,uid),{owner:c.owner,message,attempts:0});return ok({score,total:c.items.length,alreadyCompleted:false});
  });
  return err(400,'ما عرفت الطلب.');
 }
}
