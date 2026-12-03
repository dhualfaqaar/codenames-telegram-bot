const conversation=document.querySelector('#conversation'),form=document.querySelector('#form'),input=document.querySelector('#query'),send=document.querySelector('#send'),notice=document.querySelector('#notice'),description=document.querySelector('#mode-description');
let mode='demo';
const el=(tag,text,className)=>{const node=document.createElement(tag);if(text!==undefined)node.textContent=text;if(className)node.className=className;return node};
function bubble(who){const wrap=el('div',undefined,`message-wrap ${who}`);if(who==='bot')wrap.append(el('span','♫','tiny-avatar'));const body=el('div',undefined,'bubble');wrap.append(body);conversation.append(wrap);conversation.scrollTop=conversation.scrollHeight;return body}
function line(text,error=false){const b=bubble('bot');b.append(el('p',text,error?'error':''));return b}
function loading(state){send.disabled=state;input.disabled=state;document.querySelectorAll('.mode').forEach(x=>x.disabled=state)}
document.querySelectorAll('.mode').forEach(button=>button.addEventListener('click',()=>{
 mode=button.dataset.mode;document.querySelectorAll('.mode').forEach(x=>x.classList.toggle('on',x===button));
 if(mode==='demo'){description.textContent='أمثلة وهمية للواجهة، مو نتائج حقيقية';notice.innerHTML='<span class="notice-icon">i</span><p><b>تجربة آمنة بدون نشر</b> · جرّب <strong>يوت انغام بالمختصر</strong> حتى تشوف ترتيب الأمثلة. الأسماء تجريبية، وماكو أغنية أو إرسال حقيقي.</p>'}
 else{description.textContent='يتصل بالمصادر، والشبكة هنا محدودة';notice.innerHTML='<span class="notice-icon">i</span><p><b>البحث الحقيقي تجريبي</b> · فحص الشبكة هنا فشل حالياً؛ يرسل البحث إلى مصادر البوت. وحتى لو جهّز صوت، ما يثبت إرساله على تيليگرام.</p>'}
}));
document.querySelector('#example').addEventListener('click',()=>{input.value='يوت انغام بالمختصر';form.requestSubmit()});
form.addEventListener('submit',async event=>{
 event.preventDefault();const query=input.value.trim();if(!query)return;input.value='';bubble('user').textContent=query;const pending=line('⏳ دا أبحث...');loading(true);
 try{const response=await fetch('/api/search',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query,mode})});const data=await response.json();pending.closest('.message-wrap').remove();if(data.error){line(data.error,true);return}
 const b=bubble('bot');b.append(el('div','🎶 نتائج البحث','result-title'),el('div',data.mode==='demo'?'أمثلة وهمية للتصميم فقط · اختار حتى تشوف تفاعل الزر':'اختار النسخة · المصدر موضح بكل نتيجة','result-sub'));
 data.results.forEach((result,i)=>{const button=el('button',undefined,'result-button');button.type='button';button.append(el('span',String(i+1),'result-number'),el('span',result.label,'result-text'),el('span',result.duration,'result-time'));button.onclick=()=>select(data.key,result.index,button);b.append(button)});
 b.append(el('div',data.mode==='demo'?'الأسماء والأغاني هنا غير حقيقية.':'النتائج من محرك البوت الحالي؛ توفرها يختلف عن الإنتاج.','note'));conversation.scrollTop=conversation.scrollHeight;
 }catch{pending.closest('.message-wrap').remove();line('تعذر الاتصال بخادم المعاينة.',true)}finally{loading(false);input.focus()}
});
async function select(key,index,button){button.disabled=true;const pending=line('⏳ دا أجهّز الاختيار...');loading(true);try{const response=await fetch('/api/select',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key,index})});const data=await response.json();pending.closest('.message-wrap').remove();const b=line(data.error||data.message,!!data.error);if(data.audio){const audio=document.createElement('audio');audio.controls=true;audio.src=data.audio;b.append(audio)}}catch{pending.closest('.message-wrap').remove();line('تعذر الاتصال بخادم المعاينة.',true)}finally{button.disabled=false;loading(false);conversation.scrollTop=conversation.scrollHeight}}
