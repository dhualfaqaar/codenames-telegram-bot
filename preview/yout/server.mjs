// Local-only preview. Never imports the Telegram manager or reads credentials.
import express from 'express';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { parseYoutQuery, youtVideoHit, searchYoutChoices, rankYoutCandidates, youtChoiceLabel, deliverExactYouTubeAudio, resolveSelectedLegacySong } from '../../src/services/mediaServicesEngine.ts';

const app=express();
const directory=dirname(fileURLToPath(import.meta.url));
const port=Number(process.env.PORT)||4173;
app.use(express.json({limit:'8kb'}));
app.use(express.static(directory, {index:'index.html'}));
const searches=new Map(), files=new Map();
let busy=false;
const expire=()=>{
 const now=Date.now();
 for(const [id,v] of searches) if(v.until<now) searches.delete(id);
 for(const [id,v] of files) if(v.until<now) files.delete(id);
};
const id=()=>randomBytes(18).toString('hex');
const exampleHits=[
 {videoId:'yt:EXAMPLE0001',title:'نسمة فوق الغيم',artist:'فنان تجريبي',duration:'3:20',thumbnail:''},
 {videoId:'yt:EXAMPLE0002',title:'نسمة الليل',artist:'فرقة تجريبية',duration:'4:10',thumbnail:''},
 {videoId:'sc:1000',title:'نسمة فوق الغيم — نسخة ثانية',artist:'ناشر تجريبي',duration:'3:22',thumbnail:''},
 // Fictional candidates, inspired only by the supplied screenshot.
 {videoId:'yt:demoSlow001',title:'أنغام - بالمختصر (بطيء)',artist:'أنغام',duration:'',thumbnail:''},
 {videoId:'yt:demoOrig001',title:'أنغام - بالمختصر',artist:'أنغام',duration:'',thumbnail:''},
 {videoId:'yt:demoRmix001',title:'أنغام - بالمختصر (ريمكس)',artist:'أنغام',duration:'',thumbnail:''}
];
app.post('/api/search',async(req,res)=>{
 expire();
 const text=String(req.body?.query||'').trim().replace(/^\/?(?:يوت|yout)\s+/i,'').trim();
 const mode=req.body?.mode==='live'?'live':'demo';
 if(!text||text.length>300) return res.status(400).json({error:'اكتب اسم أو كلمات الأغنية، بحد أقصى 300 حرف.'});
 if(busy) return res.status(429).json({error:'فحص جاري حالياً، انتظر شوية.'});
 busy=true;
 try {
  let hits=[];
  const query=parseYoutQuery(text);
  if(query.kind==='invalid-link') return res.json({error:'الرابط مو رابط فيديو يوتيوب صالح.'});
  if(mode==='demo') {
   if(query.kind==='video') return res.json({error:'الروابط الحقيقية تنفحص بوضع البحث الحقيقي، مو وضع الأمثلة.'});
   hits=rankYoutCandidates(query.text,exampleHits,5);
  } else {
   hits=query.kind==='video'?[await youtVideoHit(query.id)]:await searchYoutChoices(query.text,5);
  }
  if(!hits.length) return res.json({error:mode==='demo'?'ماكو مثال مطابق. اكتب «نسمة» أو «انغام بالمختصر» حتى تشوف المثال التوضيحي.':'ما ظهرت نتائج هنا. ممكن مصادر البحث محجوبة عن بيئة المعاينة؛ هذا مو إثبات إن الأغنية غير موجودة.'});
  const key=id();searches.set(key,{hits,mode,until:Date.now()+300000});
  if(searches.size>30) searches.delete(searches.keys().next().value);
  res.json({key,mode,results:hits.map((h,i)=>({index:i,label:youtChoiceLabel(h),duration:h.duration||'',source:h.videoId.split(':')[0]}))});
 } catch {res.status(502).json({error:'تعذر الاتصال بمصادر البحث من بيئة المعاينة.'});} finally {busy=false;}
});
app.post('/api/select',async(req,res)=>{
 expire(); const search=searches.get(String(req.body?.key||'')); const index=Number(req.body?.index);
 if(!search||!Number.isInteger(index)||index<0||index>=search.hits.length) return res.status(404).json({error:'انتهت صلاحية النتيجة؛ ابحث من جديد.'});
 if(search.mode==='demo') return res.json({demo:true,message:'هذا مثال محاكاة للواجهة فقط؛ ماكو ملف أغنية، وما انرسل شي بتيليگرام.'});
 if(busy) return res.status(429).json({error:'فحص جاري حالياً، انتظر شوية.'});
 busy=true;
 try {
  const hit=search.hits[index];let payload=null;
  if(hit.videoId.startsWith('yt:')) await deliverExactYouTubeAudio(hit,async p=>{payload=p;return 'sent';});
  else payload=await resolveSelectedLegacySong(hit);
  if(!payload?.bytes) return res.json({error:'ما تجهّز صوت صالح من بيئة المعاينة. مصادر الإنترنت هنا محدودة؛ وهذا الاختبار مو اتصال البوت المنشور.'});
  const key=id();files.clear();files.set(key,{bytes:payload.bytes,ext:payload.ext,until:Date.now()+120000});
  return res.json({audio:`/api/audio/${key}`,message:'ملف معاينة مؤقت من المصدر المختار؛ ما انرسل إلى تيليگرام.'});
 } catch {return res.status(502).json({error:'تعذر تجهيز الصوت في بيئة المعاينة.'});} finally {busy=false;}
});
app.get('/api/audio/:id',(req,res)=>{
 expire();const file=files.get(req.params.id);
 if(!file)return res.status(404).send('انتهت صلاحية الملف');
 res.set('Cache-Control','no-store').type(file.ext==='mp3'?'audio/mpeg':'audio/mp4').send(Buffer.from(file.bytes));
});
app.listen(port,'0.0.0.0',()=>console.log(`Isolated Yout preview on ${port}; no Telegram integration`));
