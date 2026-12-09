/** Two-player, simultaneous, cooperative «منو يعرف الثاني؟» rooms. */
import { PROFILE_QUESTIONS, type ProfileStore, type ProfileIdentity } from './whoKnowsProfiles';
import {accountKey,getAccount} from './whoKnowsAccount';
type Mode = 'direct' | 'rank' | 'truth';
type Player = { id:string; name:string; own?:number | number[] | {statements:string[];lie:number}; guess?:number | number[]; score:number };
type Room = {id:string; mode:Mode; owner:string; players:Player[]; questionSets:Array<{id:string;text:string;choices:string[]}>; round:number; phase:'lobby'|'own'|'guess'|'done'; total?:number; createdAt:number};
const choices=[
 {text:'رتّب طلعاتك المفضلة',choices:['كافيه','سينما','سفرة','قعدة بالبيت']},
 {text:'رتّب أوقات يومك المفضلة',choices:['الصبح','الظهر','الغروب','الليل']},
 {text:'رتّب طرق قضاء الوقت',choices:['اللعب','المشاهدة','القراءة','الطلعة']},
 {text:'رتّب الهدايا اللي تفرحك',choices:['كتاب','حلوى','رسالة','طلعة']},
 {text:'رتّب مشروباتك المفضلة',choices:['شاي','قهوة','عصير','مشروب غازي']},
 {text:'رتّب فصول السنة',choices:['الربيع','الصيف','الخريف','الشتاء']},
 {text:'رتّب أماكن السفر',choices:['البحر','الجبل','المدينة','الريف']},
 {text:'رتّب أنواع الأفلام',choices:['كوميدي','أكشن','غموض','دراما']},
 {text:'رتّب وجبات اليوم',choices:['الفطور','الغداء','العشاء','وجبة خفيفة']},
 {text:'رتّب أجواء الطقس',choices:['مطر','شمس','غيم','نسمة باردة']},
 {text:'رتّب الحلويات',choices:['كعك','آيس كريم','شوكولاتة','بقلاوة']},
 {text:'رتّب وسائل التواصل',choices:['مكالمة','رسائل','لقاء','رسالة صوتية']},
 {text:'رتّب أنواع الموسيقى',choices:['هادئة','شعبية','طربية','سريعة']},
 {text:'رتّب أماكن القعدة',choices:['حديقة','سطح','كافيه','غرفة']},
 {text:'رتّب نشاطات العطلة',choices:['نوم','زيارة','طلعة','لعب']},
 {text:'رتّب الروائح المفضلة',choices:['قهوة','مطر','ورد','عطر']},
 {text:'رتّب أنواع الكتب',choices:['روايات','تاريخ','خيال','علم']},
 {text:'رتّب الأشياء اللي تحب تتعلمها',choices:['لغة','طبخ','رسم','تصوير']},
 {text:'رتّب الوجبات السريعة',choices:['بيتزا','برگر','شاورما','فلافل']},
 {text:'رتّب الألعاب',choices:['ورق','ألغاز','ألعاب فيديو','ألعاب طاولة']},
 {text:'رتّب وسائل السفر',choices:['سيارة','قطار','طائرة','سفينة']},
 {text:'رتّب أنواع الصور',choices:['طبيعة','أشخاص','أماكن','ذكريات']},
 {text:'رتّب ألوانك المفضلة',choices:['أزرق','أخضر','أحمر','أسود']},
 {text:'رتّب الأشياء اللي تريحك',choices:['هدوء','موسيقى','مشي','قعدة مع الأصدقاء']},
 {text:'رتّب أوقات اللقاء',choices:['الصبح','العصر','المساء','آخر الليل']},
 {text:"رتّب وجبات المطاعم",choices:["مشويات", "أكل عراقي", "مأكولات بحر", "وجبات سريعة"]},
 {text:"رتّب فواكه الصيف",choices:["رقي", "بطيخ", "عنب", "خوخ"]},
 {text:"رتّب أنواع الفطور",choices:["بيض", "جبن", "قيمر", "فلافل"]},
 {text:"رتّب أماكن الفطور",choices:["البيت", "مطعم", "كافيه", "بالسفر"]},
 {text:"رتّب حشوات البيتزا",choices:["جبن", "دجاج", "لحم", "خضار"]},
 {text:"رتّب مشروبات البرد",choices:["چاي", "قهوة", "كاكاو", "حليب"]},
 {text:"رتّب وجبات السناك",choices:["فواكه", "مكسرات", "چبس", "بسكويت"]},
 {text:"رتّب أنواع الخبز",choices:["تنور", "صمون", "توست", "رقاق"]},
 {text:"رتّب طرق تحضير البطاطا",choices:["مقلية", "بالفرن", "مهروسة", "مسلوقة"]},
 {text:"رتّب نكهات الآيس كريم",choices:["فانيلا", "شوكولاتة", "فراولة", "فستق"]},
 {text:"رتّب ألعاب اللمة",choices:["ورق", "دومينو", "شطرنج", "أسئلة"]},
 {text:"رتّب طرق متابعة المباريات",choices:["بالملعب", "بالتلفزيون", "بالموبايل", "بالكافيه"]},
 {text:"رتّب أماكن مشاهدة الأفلام",choices:["السينما", "البيت", "عند صديق", "بالسفر"]},
 {text:"رتّب أنواع المقاطع",choices:["كوميديا", "رياضة", "طبخ", "معلومات"]},
 {text:"رتّب محتوى القراءة",choices:["روايات", "أخبار", "قصص قصيرة", "مقالات"]},
 {text:"رتّب وسائل التعلم",choices:["فيديو", "قراءة", "تجربة", "شرح مباشر"]},
 {text:"رتّب طرق ترتيب يومك",choices:["جدول", "قائمة", "مواعيد", "حسب الظروف"]},
 {text:"رتّب تجهيزات السفرة",choices:["الملابس", "الحجز", "الأكل", "الأغراض الشخصية"]},
 {text:"رتّب طرق التنقل",choices:["سيارة", "باص", "قطار", "مشي"]},
 {text:"رتّب أماكن التمشية",choices:["حديقة", "كورنيش", "سوق", "شارع هادئ"]},
 {text:"رتّب أوقات ممارسة الرياضة",choices:["الصبح", "الظهر", "العصر", "المساء"]},
 {text:"رتّب وجبات اللمة",choices:["عشاء", "فطور", "شاي وحلو", "سناك"]},
 {text:"رتّب الأشياء المهمة بالمطعم",choices:["الطعم", "السعر", "النظافة", "الخدمة"]},
 {text:"رتّب الأشياء المهمة بالسكن",choices:["الموقع", "النظافة", "السعر", "الهدوء"]},
 {text:"رتّب وسائل الاستراحة",choices:["قيلولة", "مشي", "چاي", "مشاهدة"]},

];
export const RANK_QUESTIONS = choices.map((q,i)=>({id:'rank'+i,text:q.text,choices:q.choices}));
const key=(id:string)=>`wkduel:room:${id}`;
const clean=(v:unknown,n:number)=>String(v??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,n);
const ok=(data:object)=>({status:200,data:{ok:true,...data}});
const err=(status:number,error:string)=>({status,data:{ok:false,error}});
const validCode=(v:unknown)=>typeof v==='string' && /^[A-Z2-9]{16}$/.test(v);
function makeId(){const chars='23456789ABCDEFGHJKLMNPQRSTUVWXYZ',b=new Uint8Array(16);crypto.getRandomValues(b);return Array.from(b,x=>chars[x%chars.length]).join('');}
const validRank=(x:unknown):x is number[]=>Array.isArray(x)&&x.length===4&&x.every(n=>Number.isInteger(n)&&n>=0&&n<4)&&new Set(x).size===4;
const canOwn=(mode:Mode,v:any)=>mode==='direct'?Number.isInteger(v)&&v>=0&&v<6:mode==='rank'?validRank(v):!!v&&typeof v==='object'&&Array.isArray(v.statements)&&v.statements.length===3&&v.statements.every((x:unknown)=>typeof x==='string'&&clean(x,100).length>0&&clean(x,100)===x)&&new Set(v.statements).size===3&&Number.isInteger(v.lie)&&v.lie>=0&&v.lie<3;
const canGuess=(mode:Mode,v:unknown)=>mode==='rank'?validRank(v):Number.isInteger(v)&&Number(v)>=0&&Number(v)<(mode==='truth'?3:6);
const roomTotal=(r:Room)=>r.total??(r.mode==='direct'?10:r.mode==='rank'?4:3);
const question=(r:Room)=>r.mode==='truth'?{id:'truth',text:'اكتب حقيقتين وكذبة',choices:[] as string[]}:r.questionSets[r.round];
function view(r:Room,uid:string){
 const me=r.players.find(p=>p.id===uid),other=r.players.find(p=>p.id!==uid);
 if(!me) return null;
 const q=r.phase==='done'?null:question(r);
 return {id:r.id,mode:r.mode,phase:r.phase,round:r.round+1,total:roomTotal(r),
  players:r.players.map(p=>({name:p.name,score:p.score,ready:r.phase==='own'?p.own!==undefined:r.phase==='guess'?p.guess!==undefined:false})),
  mineReady:r.phase==='own'?me.own!==undefined:r.phase==='guess'?me.guess!==undefined:false,
  question:q,truthStatements:r.mode==='truth'&&r.phase==='guess'&&other&&typeof other.own==='object'&&!Array.isArray(other.own)?other.own?.statements:undefined};
}
async function privateView(r:Room,uid:string,store:Pick<ProfileStore,'get'>){
 const result=view(r,uid);if(!result)return null;
 if(r.phase==='own' && !result.mineReady){const a=await getAccount(store,uid);if(a){
  if(r.mode==='truth')return {...result,mySaved:a.truth||null};
  const q=question(r),saved=(r.mode==='direct'?a.direct:a.rank)?.[q.id];
  if(saved && saved.text===q.text && JSON.stringify(saved.choices)===JSON.stringify(q.choices))return {...result,mySaved:saved.value};
 }}
 return result;
}
export class WhoKnowsDuels {
 constructor(private storage:ProfileStore){}
 async inviteExists(id:string):Promise<boolean>{return validCode(id) && !!await this.storage.get<Room>(key(id));}
 async memberIds(id:string):Promise<string[]> {if(!validCode(id))return [];const room=await this.storage.get<Room>(key(id));return room?.players.map(p=>p.id) || [];}
 async handle(user:ProfileIdentity,action:string,body:any={}){
  const uid=String(user?.id||'');if(!/^\d{1,20}$/.test(uid))return err(401,'افتح اللعبة من تيليگرام.');
  if(!body||typeof body!=='object'||Array.isArray(body))return err(400,'الطلب مو صحيح.');
  // Account setup belongs to the authenticated user, never to a room opponent.
  if(action==='setup'){
   const account=await getAccount(this.storage,uid);if(!account)return err(400,'اكتب اسمك أول.');
   if(body.mode==='truth')return ok({mode:'truth',saved:account.truth||null});
   if(body.mode==='rank')return ok({mode:'rank',questions:choices.map((q,i)=>{const id='rank'+i,saved=account.rank?.[id];return {id,text:q.text,choices:[...q.choices],saved:saved&&saved.text===q.text&&JSON.stringify(saved.choices)===JSON.stringify(q.choices)?saved.value:null};})});
   return err(400,'نوع اللعبة مو صحيح.');
  }
  if(action==='saveSetup'){
   if(!['rank','truth'].includes(body.mode)||!canOwn(body.mode,body.value))return err(400,'البيانات مو صحيحة.');
   if(body.mode==='rank' && (!Number.isInteger(body.index)||body.index<0||body.index>=choices.length))return err(400,'السؤال مو صحيح.');
   return this.storage.transaction(async tx=>{const account=await getAccount(tx,uid);if(!account)return err(400,'اكتب اسمك أول.');
    if(body.mode==='truth')account.truth=body.value;
    else {const q=choices[body.index];account.rank ||= {};if(!account.rank['rank'+body.index]?.customOption)account.rank['rank'+body.index]={text:q.text,choices:[...q.choices],value:body.value};}
    await tx.put(accountKey(uid),account);return ok({saved:true});});
  }
  if(action==='create'){
   const name=clean(body.name,40),mode=body.mode as Mode;if(!name||!['direct','rank','truth'].includes(mode))return err(400,'اكتب اسمك واختار القسم.');
   const total=body.total===undefined?(mode==='direct'?10:mode==='rank'?4:3):body.total;if(!Number.isInteger(total)||total<1||total>25)return err(400,'اختار عدد من ١ إلى ٢٥.');
   return this.storage.transaction(async tx=>{
    let id='';for(let i=0;i<5;i++){const x=makeId();if(!await tx.get(key(x))){id=x;break;}}if(!id)return err(503,'ما كدرت أسوّي الغرفة.');
    // Random order, stored in room so both players always see identical questions.
    const ids=PROFILE_QUESTIONS.map(q=>q.id);for(let i=ids.length-1;i>0;i--){const b=new Uint32Array(1);crypto.getRandomValues(b);const j=b[0]%(i+1);[ids[i],ids[j]]=[ids[j],ids[i]];}
    const account=await getAccount(tx,uid);
    const available=account?ids.filter(id=>{const q=PROFILE_QUESTIONS.find(x=>x.id===id)!,saved=account.direct?.[id];return saved&&saved.text===q.text&&JSON.stringify(saved.choices)===JSON.stringify(q.choices)&&Number.isInteger(saved.value)&&Number(saved.value)>=0&&Number(saved.value)<q.choices.length;}):ids;
    if(mode==='direct'&&account&&available.length<total)return err(400,'اختار عدد من أسئلتك المحفوظة.');
    const questionSets=mode==='direct'?available.slice(0,total).map(id=>{const q=PROFILE_QUESTIONS.find(x=>x.id===id)!;return {id:q.id,text:q.text,choices:[...q.choices]};}):mode==='rank'?choices.slice(0,total).map((q,i)=>({id:'rank'+i,text:q.text,choices:[...q.choices]})):[];
    const room:Room={id,mode,owner:uid,players:[{id:uid,name:account?.name||name,score:0}],questionSets,total,round:0,phase:'lobby',createdAt:Date.now()};
    await tx.put(key(id),room);return ok({room:await privateView(room,uid,tx)});
   });
  }
  const id=body.id;if(!validCode(id))return err(400,'رابط الغرفة مو صحيح.');
  return this.storage.transaction(async tx=>{
   const r=await tx.get<Room>(key(id));if(!r)return err(404,'ما لكيت الغرفة.');
   if(action==='invite')return ok({available:!!r.players.find(p=>p.id===uid)||(r.phase==='lobby'&&r.players.length<2)});
   if(action==='join'){
    const name=clean(body.name,40);if(!name)return err(400,'اكتب اسمك أولاً.');
    let p=r.players.find(x=>x.id===uid);
    if(!p){if(r.phase!=='lobby'||r.players.length>=2)return err(409,'الغرفة مليانة.');const account=await getAccount(tx,uid);p={id:uid,name:account?.name||name,score:0};r.players.push(p);r.phase='own';await tx.put(key(id),r);}
    return ok({room:await privateView(r,uid,tx)});
   }
   const me=r.players.find(p=>p.id===uid);if(!me)return err(403,'لازم تنضم للغرفة أولاً.');
   if(action==='view')return ok({room:await privateView(r,uid,tx)});
   if(action==='own'){
    if(r.phase!=='own'||me.own!==undefined)return err(409,'جوابك متثبّت أو الجولة خلصت.');
    if(!canOwn(r.mode,body.value))return err(400,'الجواب مو صحيح.');me.own=body.value;
    const account=await getAccount(tx,uid);if(account){
     if(r.mode==='truth'){account.truth=body.value;const old=account.truthSets?.find(x=>x.id==='legacy');if(old){old.statements=[...body.value.statements];old.lie=body.value.lie;}}
     else {const q=question(r);const bucket=r.mode==='direct'?(account.direct ||= {}):(account.rank ||= {});if(!bucket[q.id]?.customOption)bucket[q.id]={text:q.text,choices:[...q.choices],value:body.value};}
     await tx.put(accountKey(uid),account);
    }
    if(r.players.length===2&&r.players.every(p=>p.own!==undefined))r.phase='guess';
    await tx.put(key(id),r);return ok({room:await privateView(r,uid,tx)});
   }
   if(action==='guess'){
    if(r.phase!=='guess'||me.guess!==undefined)return err(409,'توقّعك متثبّت أو الجولة خلصت.');
    if(!canGuess(r.mode,body.value))return err(400,'التوقّع مو صحيح.');me.guess=body.value;
    if(r.players.every(p=>p.guess!==undefined)){
     for(const p of r.players){const other=r.players.find(x=>x.id!==p.id)!;
      if(r.mode==='rank'){const own=other.own as number[],guess=p.guess as number[];p.score+=own.filter((v,i)=>v===guess[i]).length;}
      else if(r.mode==='truth'){if(p.guess===(other.own as {lie:number}).lie)p.score++;}
      else if(p.guess===other.own)p.score++;
     }
     r.round++;const total=roomTotal(r);
     if(r.round>=total){r.phase='done';for(const p of r.players){const account=await getAccount(tx,p.id);if(account){account.stats ||= {};const stat=account.stats[r.mode]||{games:0,points:0};stat.games++;stat.points+=p.score;account.stats[r.mode]=stat;await tx.put(accountKey(p.id),account);}}}else {r.phase='own';for(const p of r.players){delete p.own;delete p.guess;}}
    }
    await tx.put(key(id),r);return ok({room:await privateView(r,uid,tx)});
   }
   return err(400,'ما عرفت الطلب.');
  });
 }
}
