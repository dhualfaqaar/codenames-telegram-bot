import { accountKey, getAccount, normalizeName, publicAccount, type PersonalAccount } from './whoKnowsAccount';
/** Private profile quizzes for «منو يعرف الثاني؟». No Telegram names are stored. */
export interface ProfileStore {
  get<T = unknown>(key: string): Promise<T | undefined>;
  put(key: string, value: unknown): Promise<void>;
  transaction<T>(fn: (tx: Pick<ProfileStore, 'get' | 'put'>) => Promise<T>): Promise<T>;
}
export type ProfileIdentity = { id: string; guest?: boolean };
type Question = { id: string; text: string; choices: string[] };
type Answer = { question: string; choice: number };
type Draft = { name: string; title: string; theme: string; answers: Answer[] };
type Profile = { id: string; owner: string; name: string; title: string; theme: string; items: Array<Question & {correct:number}>; createdAt: number; active: boolean; count: number; total: number; high: number; perQuestion: number[]; revision?:number };
type Result = { name: string; score: number; at: number };
type UserData = { draft?: Draft; profiles: string[] };

// Fixed options are shared by creation and play. Answers never appear in the question bank.
const entries: Array<[string, string, string[]]> = [
 ['food','شنو أكلتي المفضلة؟',['دولمة','برياني','كباب','بيتزا','شاورما','مسگوف']],
 ['drink','شنو مشروبي المفضل؟',['چاي','قهوة','عصير','بيبسي','ماء','حليب']],
 ['time','أي وقت أحبه أكثر؟',['الفجر','الصبح','الظهر','العصر','الغروب','الليل']],
 ['place','وين أفضل أقضي يوم فاضي؟',['البيت','كافيه','الحديقة','السينما','السوق','عند صديق']],
 ['season','شنو الفصل الأقرب إلي؟',['الشتاء','الربيع','الصيف','الخريف','كلها','ما عندي مفضل']],
 ['trip','أي سفرة أختار؟',['البحر','الجبل','مدينة جديدة','قرية هادئة','سفرة برية','أبقى بالبيت']],
 ['movies','شنو نوع الفيلم اللي يعجبني؟',['كوميدي','رعب','مغامرات','خيال','دراما','غموض']],
 ['gift','أي هدية تفرحني أكثر؟',['كتاب','عطر','حلوى','رسالة','لعبة','طلعة']],
 ['weather','شنو الجو اللي يريحني؟',['مطر','برد','شمس','غيم','نسمة هوا','ثلج']],
 ['weekend','الويكند المثالي عندي شنو؟',['نومة طويلة','طلعة','لعب','طبخ','زيارة','مشاهدة']],
 ['breakfast','شنو أفطر إذا عندي وقت؟',['بيض','جبن','قيمر','فلافل','فواكه','ما أفطر']],
 ['music','متى أسمع موسيقى أكثر؟',['بالطريق','وقت اللعب','وقت الدراسة','قبل النوم','بالطلعة','نادراً']],
 ['phone','أول شي أسويه بالموبايل؟',['الرسائل','الألعاب','الفيديوهات','الأخبار','الموسيقى','الكاميرا']],
 ['hobby','أي هواية أختار أجرب؟',['الرسم','الطبخ','التصوير','القراءة','الرياضة','العزف']],
 ['surprise','شلون أتعامل ويا مفاجأة؟',['أتحمس','أتوتر','أضحك','أسأل هواي','أسكت','أخطط فوراً']],
 ['freefood','إذا أحد عزمني أختار؟',['مشويات','أكل بيت','مأكولات بحر','وجبة سريعة','حلويات','أختار حسب المزاج']],
 ['animal','أي حيوان أحبه أكثر؟',['قطة','كلب','عصفور','حصان','سمكة','ما عندي مفضل']],
 ['color','شنو اللون اللي أحبه؟',['أسود','أبيض','أزرق','أخضر','أحمر','بنفسجي']],
 ['sleep','إذا ضجت شنو أسوي؟',['أنام','ألعب','أطلع','أحچي ويا شخص','أتابع شي','أسمع موسيقى']],
 ['meeting','إذا عندي موعد أكون؟',['قبل الوقت','بنفس الوقت','متأخر شوي','متأخر هواي','حسب الموعد','أنسى']],
 ['party','بلمة الأصدقاء شنو أسوي؟',['أحچي هواي','أسمع','أقترح لعبة','أصور','أجهز الأكل','أبقى هادي']],
 ['learn','أي مهارة أتعلم؟',['لغة','طبخ','تصميم','برمجة','رياضة','موسيقى']],
 ['snack','شنو أختار سناك؟',['چبس','شوكولاتة','فواكه','مكسرات','بسكويت','آيس كريم']],
 ['call','أفضل أحچي شلون؟',['رسالة','مكالمة','وجه لوجه','رسالة صوتية','فيديو','حسب الشخص']],
 ['game','أي نوع لعبة أفضّل؟',['ألغاز','منافسة','قصة','رياضة','رعب','ألعاب جماعية']],
 ['photo','شنو أحب أصور؟',['مناظر','أصدقاء','أكل','حيوانات','تفاصيل','ما أصور']],
 ['rain','إذا نزل مطر أختار؟',['أطلع','أشرب چاي','أنام','أصور','أسمع موسيقى','أتابع فيلم']],
 ['shopping','شلون أتسوق؟',['أخطط','أقارن','أشتري بسرعة','أتمشى أول','أطلب أونلاين','أأجل']],
 ['dessert','شنو الحلو اللي أختاره؟',['كنافة','كيك','آيس كريم','بقلاوة','كليچة','شوكولاتة']],
 ['travelmate','بالسفرة أحب؟',['أخطط','أكتشف بعفوية','أصور','أرتاح','أجرب أكل','أتسوق']],
 ['study','وقت التركيز أفضل؟',['هدوء','موسيقى','كافيه','البيت','ويا صديق','حسب المزاج']],
 ['sport','أي نشاط أختار؟',['مشي','كرة','سباحة','دراجة','تمارين','استراحة']],
 ['birthday','شنو أحب بعيد ميلادي؟',['لمة صغيرة','حفلة','هدية','رسالة','طلعة','يوم هادي']],
 ['vacation','إذا عندي إجازة طويلة؟',['أسافر','أرتاح','أتعلم','ألعب','أزور أهلي','أشتغل على هواية']],
 ['superpower','أي قوة خيالية أختار؟',['الطيران','الاختفاء','السرعة','قراءة الأفكار','الانتقال','إيقاف الوقت']],
 ['morning','من أصحى أول شي؟',['أشرب ماء','أشيك الموبايل','أرجع أنام','أفطر','أتمشى','أشرب چاي']],
 ['restaurant','أحب بالمطعم؟',['أجرب جديد','أطلب المعتاد','أشارك الأكل','أسأل عن الأفضل','أطلب حلو','حسب الجوع']],
 ['holiday','أي عطلة تعجبني؟',['بحر','جبال','مدينة','مزرعة','بيت','رحلة برية']],
 ['plans','إذا تغيرت الخطة فجأة؟',['أرتجل','أزعل شوي','أدور بديل','أرتاح بالبيت','أسأل الأصدقاء','أأجل']],
 ['decisions','شلون أتخذ قرار؟',['بسرعة','أفكر كثير','أسأل شخص','أكتب الخيارات','حسب الشعور','أأجل']],
];
export const PROFILE_QUESTIONS: ReadonlyArray<Question> = entries.map(([id,text,choices]) => ({id,text,choices}));
const questions = new Map(PROFILE_QUESTIONS.map(q => [q.id,q]));
const themes = new Set(['night','blue','rose','fire','mint']);
const validId = (value: unknown) => typeof value === 'string' && /^[A-Z2-9]{16}$/.test(value);
const text = (value: unknown, max: number) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,max);
const userKey = (id: string) => `wkprofile:user:${id}`;
const profileKey = (id: string) => `wkprofile:profile:${id}`;
const resultKey = (id: string, uid: string) => `wkprofile:result:${id}:${uid}`;
const indexKey = (id: string) => `wkprofile:results:${id}`;
const blank = (): UserData => ({profiles:[]});
const err = (status: number, error: string) => ({status, data:{ok:false,error}});
const ok = (data: object) => ({status:200,data:{ok:true,...data}});
function makeId(): string { const bytes = new Uint8Array(16); crypto.getRandomValues(bytes); const chars = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; return Array.from(bytes, b=>chars[b % chars.length]).join(''); }
function validAnswers(raw: unknown, exact: boolean): Answer[] | null {
  if (!Array.isArray(raw) || raw.length > 10 || (exact && raw.length !== 10)) return null;
  const ids = new Set<string>(); const out: Answer[] = [];
  for (const item of raw) {
    const id = typeof item?.question === 'string' ? item.question : '';
    if (!questions.has(id) || ids.has(id) || !Number.isInteger(item.choice) || item.choice < 0 || item.choice >= 6) return null;
    ids.add(id); out.push({question:id,choice:item.choice});
  }
  return out;
}
function publicProfile(p: Profile) {
  return {id:p.id,name:p.name,title:p.title,theme:p.theme,questions:p.items.map(({id,text,choices})=>({id,text,choices})),createdAt:p.createdAt,revision:p.revision||0};
}

export async function syncProfileAnswer(tx:Pick<ProfileStore,'get'|'put'>,uid:string,profileId:string|undefined,q:{id:string;text:string;choices:string[]},value:number){
 if(!profileId)return;const p=await tx.get<Profile>(profileKey(profileId));if(!p||p.owner!==uid)return;const item=p.items.find(x=>x.id===q.id && x.text===q.text && JSON.stringify(x.choices)===JSON.stringify(q.choices));if(!item||item.correct===value)return;item.correct=value;p.revision=(p.revision||0)+1;await tx.put(profileKey(profileId),p);
}

// Linking is transactional so two interfaces cannot select different legacy links.
async function linkProfile(tx:Pick<ProfileStore,'get'|'put'>,account:PersonalAccount,p:Profile){
 if(p.title===`اختبار ${p.name}`)p.title=`اختبار ${account.name}`;
 p.name=account.name;account.profileId=p.id;account.direct ||= {};
 for(const q of p.items)account.direct[q.id]={text:q.text,choices:[...q.choices],value:q.correct};
 await tx.put(profileKey(p.id),p);await tx.put(accountKey(p.owner),account);
}

export class WhoKnowsProfiles {
  constructor(private readonly storage: ProfileStore) {}
  async shareInfo(uid:string, id:string): Promise<{name:string;title:string}|null> {
    if (!/^\d{1,20}$/.test(uid) || !validId(id)) return null;
    const p=await this.storage.get<Profile>(profileKey(id));
    return p && p.active && p.owner===uid ? {name:p.name,title:p.title} : null;
  }
  async handle(user: ProfileIdentity, action: string, body: any = {}) {
    const uid = String(user?.id || '');
    if (!/^\d{1,20}$/.test(uid)) return err(401,'افتح اللعبة من تيليگرام.');
    if (!body || typeof body !== 'object' || Array.isArray(body)) return err(400,'الطلب مو صحيح.');
    if (action === 'account') return ok({account:publicAccount(await getAccount(this.storage,uid))});
    if (action === 'accountName') {const name=normalizeName(body.name);if(!name)return err(400,'اكتب اسمك أول.');return this.storage.transaction(async tx=>{const account=await getAccount(tx,uid)||{name,direct:{},rank:{},stats:{}};const old=account.name;account.name=name;if(account.profileId){const p=await tx.get<Profile>(profileKey(account.profileId));if(p?.owner===uid){p.name=name;if(p.title===`اختبار ${old}`)p.title=`اختبار ${name}`;await tx.put(profileKey(p.id),p);}}await tx.put(accountKey(uid),account);return ok({account:publicAccount(account)});});}
    if (action === 'accountProfile') {
      const id=body.id;if(!validId(id))return err(400,'رابط الاختبار مو صحيح.');
      return this.storage.transaction(async tx=>{const p=await tx.get<Profile>(profileKey(id));const a=await getAccount(tx,uid);if(!p||p.owner!==uid||!a)return err(404,'ما لكيت الملف.');if(a.profileId&&a.profileId!==id)return err(409,'عندك ملف مرتبط بحسابك.');if(!a.profileId)await linkProfile(tx,a,p);return ok({account:publicAccount(a)});});
    }
    if (action === 'ensureAccountProfile') {
      return this.storage.transaction(async tx=>{
        const a=await getAccount(tx,uid);if(!a)return err(400,'اكتب اسمك أول.');
        if(a.profileId)return ok({account:publicAccount(a)});
        const data=await tx.get<UserData>(userKey(uid))||blank();let latest:Profile|undefined,active:Profile|undefined;
        for(const id of data.profiles.slice(-50).reverse()) {const p=await tx.get<Profile>(profileKey(id));if(p?.owner!==uid)continue;latest ||= p;if(p.active){active=p;break;}}
        const chosen=active||latest;if(chosen)await linkProfile(tx,a,chosen);
        return ok({account:publicAccount(a)});
      });
    }
    if (action === 'questions') return ok({questions:PROFILE_QUESTIONS,guestOnly:!!user.guest});
    if (action === 'mine') {
      const data = await this.storage.get<UserData>(userKey(uid)) || blank();
      const list: Array<{id:string;name:string;title:string;theme:string;active:boolean;createdAt:number;count:number}> = [];
      for (const id of data.profiles.slice(-50)) { const p = await this.storage.get<Profile>(profileKey(id)); if (p && p.owner===uid) list.push({id:p.id,name:p.name,title:p.title,theme:p.theme,active:p.active,createdAt:p.createdAt,count:p.count}); }
      return ok({draft:data.draft || null, profiles:list.reverse()});
    }
    if (action === 'saveDraft') {
      const answers=validAnswers(body.answers,false), name=text(body.name,40), title=text(body.title,80), theme=String(body.theme || 'night');
      if (!answers || !themes.has(theme)) return err(400,'بيانات المسودة مو صحيحة.');
      return this.storage.transaction(async tx=>{const data=await tx.get<UserData>(userKey(uid)) || blank();data.draft={name,title,theme,answers};await tx.put(userKey(uid),data);return ok({draft:data.draft});});
    }
    if (action === 'publish') {
      return this.storage.transaction(async tx=>{
        const data=await tx.get<UserData>(userKey(uid)) || blank(), draft=data.draft;
        const account=await getAccount(tx,uid);if(account?.profileId)return err(409,'عندك ملف منشور، افتحه من اللعبة.');
        if (!draft || !draft.name || !draft.title || !validAnswers(draft.answers,true) || !themes.has(draft.theme)) return err(400,'اكتب الاسم والعنوان واختار ١٠ أسئلة.');
        if (data.profiles.length >= 50) return err(429,'وصلت حد الملفات.');
        let id=''; for(let i=0;i<5;i++){const candidate=makeId();if(!await tx.get(profileKey(candidate))){id=candidate;break;}}
        if(!id) return err(503,'ما كدرت أسوّي الرابط، جرّب مرة ثانية.');
        const p:Profile={id,owner:uid,name:account?.name||draft.name,title:draft.title,theme:draft.theme,items:draft.answers.map(a=>{const q=questions.get(a.question)!;return {id:q.id,text:q.text,choices:[...q.choices],correct:a.choice};}),createdAt:Date.now(),active:true,count:0,total:0,high:0,perQuestion:Array(10).fill(0)};
        data.profiles.push(id);delete data.draft;await tx.put(profileKey(id),p);await tx.put(userKey(uid),data);if(account){account.profileId=id;account.direct ||= {};for(const q of p.items){account.direct[q.id]={text:q.text,choices:[...q.choices],value:q.correct};}await tx.put(accountKey(uid),account);}return ok({profile:publicProfile(p)});
      });
    }
    const id=body.id;
    if (!validId(id)) return err(400,'رابط الاختبار مو صحيح.');
    if (action === 'view') {
      const p=await this.storage.get<Profile>(profileKey(id));
      if(!p || !p.active) return err(404,'الاختبار مو موجود أو رابطه موقوف.');
      const previous=await this.storage.get<Result>(resultKey(id,uid));
      return ok({profile:publicProfile(p),alreadyCompleted:!!previous, result:previous ? {score:previous.score} : null, isOwner:p.owner===uid});
    }
    if (action === 'submit') {
      const name=text(body.name,40);if(!name) return err(400,'اكتب اسمك أولاً.');
      return this.storage.transaction(async tx=>{
        const p=await tx.get<Profile>(profileKey(id));if(!p || !p.active) return err(404,'الاختبار مو موجود أو رابطه موقوف.');
        if(p.owner===uid) return err(403,'هذا اختبارك؛ شاركه حتى غيرك يجاوب عليه.');
        const previous=await tx.get<Result>(resultKey(id,uid));if(previous) return ok({score:previous.score,alreadyCompleted:true});
        if((p.revision||0)!==(body.revision??0))return err(409,'تغيّرت أجوبة الاختبار؛ افتح الرابط وابدأ من جديد.');
        const submitted=body.answers;
        if(!Array.isArray(submitted) || submitted.length!==10 || p.items.length!==10 || p.items.some((a,i)=>submitted[i]?.question!==a.id || !Number.isInteger(submitted[i]?.choice) || submitted[i].choice<0 || submitted[i].choice>=a.choices.length)) return err(400,'جاوب الأسئلة العشرة بالترتيب.');
        const hits=p.items.map((a,i)=>a.correct===submitted[i].choice);
        const score=hits.filter(Boolean).length; const account=await getAccount(tx,uid);const result:Result={name:account?.name||name,score,at:Date.now()};
        const results=await tx.get<Result[]>(indexKey(id)) || [];
        if(results.length>=10000) return err(429,'وصل الاختبار لأعلى عدد مشاركات.');
        results.push(result);p.count++;p.total+=score;p.high=Math.max(p.high,score);p.perQuestion=p.perQuestion.map((v,i)=>v+(hits[i]?1:0));
        await tx.put(resultKey(id,uid),result);await tx.put(indexKey(id),results);await tx.put(profileKey(id),p);
        // Never return the correct answer, even for an incorrect response.
        return ok({score,alreadyCompleted:false});
      });
    }
    if (action === 'ownerDetails') {
      const p=await this.storage.get<Profile>(profileKey(id));
      if(!p || p.owner!==uid) return err(404,'ما لكيت الملف.');
      return ok({profile:{id:p.id,name:p.name,title:p.title,active:p.active,items:p.items.map(({id,text,choices,correct})=>({id,text,choices:[...choices],choice:correct,answer:choices[correct]}))}});
    }
    if (action === 'accountEditAnswer') {
      const index=body.index,choice=body.choice;
      return this.storage.transaction(async tx=>{const p=await tx.get<Profile>(profileKey(id));const a=await getAccount(tx,uid);if(!p||p.owner!==uid||!a||a.profileId!==id)return err(404,'ما لكيت الملف.');if(!Number.isInteger(index)||index<0||index>=p.items.length||!Number.isInteger(choice)||choice<0||choice>=p.items[index].choices.length)return err(400,'الاختيار مو صحيح.');if(p.items[index].correct!==choice){p.items[index].correct=choice;p.revision=(p.revision||0)+1;}const q=p.items[index];a.direct ||= {};a.direct[q.id]={text:q.text,choices:[...q.choices],value:choice};await tx.put(accountKey(uid),a);await tx.put(profileKey(id),p);return ok({updated:true});});
    }
    if (action === 'resume') {
      return this.storage.transaction(async tx=>{const p=await tx.get<Profile>(profileKey(id));if(!p||p.owner!==uid)return err(404,'ما لكيت الملف.');p.active=true;await tx.put(profileKey(id),p);return ok({active:true});});
    }
    if (action === 'stats') {
      const p=await this.storage.get<Profile>(profileKey(id));if(!p || p.owner!==uid) return err(404,'ما لكيت الملف.');
      const results=await this.storage.get<Result[]>(indexKey(id)) || [];
      return ok({profile:{id:p.id,name:p.name,title:p.title,theme:p.theme,active:p.active},count:p.count,average:p.count ? Math.round(p.total/p.count*10)/10 : 0,high:p.count?p.high:null,perQuestion:p.perQuestion,results:results.slice(-100).reverse()});
    }
    if (action === 'stop') {
      return this.storage.transaction(async tx=>{const p=await tx.get<Profile>(profileKey(id));if(!p || p.owner!==uid) return err(404,'ما لكيت الملف.');p.active=false;await tx.put(profileKey(id),p);return ok({active:false});});
    }
    return err(400,'ما عرفت الطلب.');
  }
}
