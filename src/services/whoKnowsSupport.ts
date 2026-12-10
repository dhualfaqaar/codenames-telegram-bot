import type {ProfileStore} from './whoKnowsProfiles';

type Sender={id:string;name:string;username:string};
// Plain text only. Identity comes solely from verified Telegram init data.
export async function sendWhoKnowsSupport(store:ProfileStore,user:Sender,body:unknown,send:(text:string)=>Promise<boolean>,demo:boolean){
 const message=(body && typeof body==='object' && typeof (body as any).message==='string')?(body as any).message.trim():'';
 if(!message||message.length>1200||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(message))return {status:400,data:{ok:false,error:'اكتب رسالة بين ١ و١٢٠٠ حرف.'}};
 if(demo)return {status:200,data:{ok:true,demo:true,delivered:false}};
 const key=`wksupport:rate:${user.id}`,now=Date.now();
 const allowed=await store.transaction(async tx=>{const previous=await tx.get<number>(key)||0;if(now-previous<60000)return false;await tx.put(key,now);return true});
 if(!allowed)return {status:429,data:{ok:false,error:'انتظر دقيقة قبل إرسال رسالة ثانية.'}};
 const name=user.name.replace(/[\r\n\u0000-\u001f\u007f]/g,' ').trim().slice(0,120)||'مستخدم تيليگرام';
 const username=/^[A-Za-z0-9_]{5,32}$/.test(user.username)?'@'+user.username:'ما عنده يوزر';
 const text=`📩 رسالة من مساعدة لعبة منو يعرفني أكثر\n\nالاسم: ${name}\nاليوزر: ${username}\nمعرّف تيليگرام: ${user.id}\n\nالرسالة:\n${message}`;
 try{if(await send(text))return {status:200,data:{ok:true,delivered:true}};}catch{/* A timeout may mean Telegram received it; don't automatically resend. */}
 return {status:503,data:{ok:false,error:'ما كدرنا نتأكد من وصول الرسالة. حاول بعد دقيقة.'}};
}
