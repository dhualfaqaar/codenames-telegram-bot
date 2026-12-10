import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshBVH, acceleratedRaycast} from 'three-mesh-bvh';

// Injected into the isolated preview and the separate test bot only.
const api = window.__whoPreview;
const app = document.getElementById('app');
// Telegram identity namespaces browser-local appearance only; it is not used for authorization.
const telegramId=String(window.Telegram?.WebApp?.initDataUnsafe?.user?.id||'');
const key = /^\d{1,20}$/.test(telegramId)?'who-knows-avatar-test-v2:'+telegramId:'who-knows-avatar-preview-v2';
const defaults = {name:'',gender:'',hair:'short',face:'smile',outfit:'sweater',hat:'none',glasses:'none',skin:'#c99670',hairColor:'#553932',clothingColor:'#e8dfca'};
let state = {...defaults};
try { Object.assign(state,JSON.parse(localStorage.getItem(key)||'{}')); } catch (_) {}
let selectedCategory='hair', cleanup=()=>{}, activityCount=null;
const rewards={crown:1,star:3,backpack:5};
const unlocked=value=>!rewards[value]||(activityCount!==null&&activityCount>=rewards[value]);
const save=()=>{try{localStorage.setItem(key,JSON.stringify(state))}catch(_){}};
const categories=[['hair','الشعر','✂'],['face','الوجه','☺'],['outfit','الملابس','♧'],['hat','القبعات','♢'],['glasses','النظارات','◎'],['colors','الألوان','◉']];
const choices={hair:[['short','قصير','◒'],['straight','ستريت','◠'],['curly','كيرلي','✿'],['wolf','وولف كت','✦']],face:[['smile','ابتسامة','☺'],['happy','فرحان','◡'],['calm','هادئ','•ᴗ•']],outfit:[['sweater','كنزة','♧'],['hoodie','هودي','♧'],['winter','شتوي','❄'],['shirt','تيشيرت','◫']],hat:[['none','بدون','—'],['cap','كاب','⌒'],['beanie','طاقية','◓']],glasses:[['none','بدون','—'],['round','دائرية','◎'],['square','مربعة','▣']]};
const icons={home:'<path d="M3 10.5 12 3l9 7.5v8a2 2 0 0 1-2 2h-5v-6h-4v6H5a2 2 0 0 1-2-2z"/>',profile:'<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',settings:'<circle cx="12" cy="12" r="3"/><path d="m19 13 2-1-1-3-2 .1-1-1.5.5-2.1-3-1-1.2 1.6H11L9.8 4.5l-3 1 .5 2.1-1 1.5L4 9l-1 3 2 1 .2 2-1 1.5 2.4 2 1.8-1 1.6.6.8 2h3.1l.8-2 1.6-.6 1.8 1 2.4-2-1-1.5z"/>'};
const icon=n=>`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${icons[n]}</svg>`;
const nav=document.createElement('nav');nav.className='preview-nav';nav.setAttribute('aria-label','التنقل الرئيسي');nav.innerHTML=[['home','الرئيسية'],['profile','ملفي'],['settings','الإعدادات']].map(([k,v])=>`<button type="button" data-nav="${k}">${icon(k)}<span>${v}</span></button>`).join('');document.body.append(nav);
function active(name){for(const b of nav.children){b.classList.toggle('active',b.dataset.nav===name);b.setAttribute('aria-current',b.dataset.nav===name?'page':'false')}}
nav.onclick=async e=>{const b=e.target.closest('[data-nav]');if(!b)return;cleanup();cleanup=()=>{};api.stopPoll?.();active(b.dataset.nav);if(b.dataset.nav==='home')await api.home();else if(b.dataset.nav==='profile')profile();else settings();};
active('home');
new MutationObserver(()=>{if(document.body.classList.contains('home-screen'))active('home')}).observe(document.body,{attributes:true,attributeFilter:['class']});
// Telegram's native back control must navigate within the Mini App, not close it
// while the player is in a game, settings, onboarding or the avatar room.
const telegramBack=window.Telegram?.WebApp?.BackButton;
if(telegramBack&&typeof telegramBack.show==='function'&&typeof telegramBack.hide==='function'){
 let shown=false;
 const syncBack=()=>{if(shown)return;shown=true;try{telegramBack.show()}catch(_){shown=false}};
 const handleBack=()=>{const drawer=app.querySelector('.room-drawer');if(drawer&&!drawer.hidden){app.querySelector('.drawer-close')?.click();return}const backLink=app.querySelector('button.back-link');if(backLink){backLink.click();return}if(document.body.classList.contains('home-screen')){window.Telegram.WebApp.close?.();return}nav.querySelector('[data-nav=home]')?.click()};
 if(typeof telegramBack.onClick==='function')telegramBack.onClick(handleBack);else window.Telegram.WebApp.onEvent?.('backButtonClicked',handleBack);
 new MutationObserver(syncBack).observe(app,{childList:true,subtree:true});new MutationObserver(syncBack).observe(document.body,{attributes:true,attributeFilter:['class']});syncBack();
}

function start(){api.clear();document.body.classList.add('avatar-page');app.innerHTML=`<section class="setup-card"><label for="avatar-name">اسمك</label><input id="avatar-name" maxlength="40" placeholder="اكتب اسمك هنا" autocomplete="nickname"><label>اختار شخصيتك</label><div class="gender-grid"><button type="button" data-gender="boy"><img data-avatar-art="boy" alt=""><b>ولد</b></button><button type="button" data-gender="girl"><img data-avatar-art="girl" alt=""><b>بنت</b></button></div><button class="setup-next" type="button">يلا نبدأ &nbsp; ←</button><div class="setup-error" role="alert"></div></section>`;
app.querySelectorAll('[data-avatar-art]').forEach(img=>{img.src=window.__previewAvatarArt[img.dataset.avatarArt]});const inp=app.querySelector('#avatar-name');inp.value=state.name;let gender=state.gender;const buttons=app.querySelectorAll('[data-gender]');for(const b of buttons){b.classList.toggle('chosen',b.dataset.gender===gender);b.onclick=()=>{gender=b.dataset.gender;buttons.forEach(x=>x.classList.toggle('chosen',x===b))}}app.querySelector('.setup-next').onclick=async()=>{const name=inp.value.trim();if(!name||!gender){app.querySelector('.setup-error').textContent='اكتب اسمك واختار شخصيتك أول 🤍';return}const next=app.querySelector('.setup-next');next.disabled=true;try{await api.api('profile','accountName',{name});state.name=name;if(state.gender!==gender)state.hair=gender==='girl'?'straight':'short';state.gender=gender;save();profile()}catch(err){app.querySelector('.setup-error').textContent=err?.message||'تعذّر حفظ الاسم، جرّب مرة ثانية.';next.disabled=false}};}
function profile(){
 cleanup();cleanup=()=>{};
 if(!state.name||!state.gender){start();return}
 api.clear();document.body.classList.add('avatar-page');
 app.innerHTML=`<section class="room-screen" aria-label="غرفة شخصيتك"><div class="room-background-fill"></div><div class="room-background"></div><div class="room-vignette"></div><div class="room-shadow" aria-hidden="true"></div><div class="room-character avatar-canvas" role="img" aria-label="شخصيتك داخل الغرفة، اسحب لتدويرها"></div><div class="room-tools"><button type="button" class="room-tool customize" aria-label="تخصيص الشخصية" aria-expanded="false"><span>✦</span><small>تخصيص</small></button></div><section class="room-drawer" aria-label="إكسسوارات الشخصية" hidden><div class="drawer-heading"><div><small>لمستك الخاصة</small><h2>إكسسواراتي</h2></div><button type="button" class="drawer-close" aria-label="إغلاق">×</button></div><div class="drawer-tabs" role="tablist"></div><div class="drawer-options"></div><div class="drawer-note">الإكسسوارات تضاف فوق الشخصية · تنحفظ بهالمتصفح فقط</div></section></section>`;
 const roomArt=(state.room||state.gender)==='girl'?window.__previewAvatarArt.roomGirl:window.__previewAvatarArt.roomBoy;app.querySelectorAll('.room-background,.room-background-fill').forEach(el=>{el.style.backgroundImage=`url("${roomArt}")`});
 const panel=app.querySelector('.room-drawer'), toggle=app.querySelector('.customize');
 const setPanel=show=>{panel.hidden=!show;toggle.setAttribute('aria-expanded',String(show));};
 toggle.onclick=()=>setPanel(panel.hidden);app.querySelector('.drawer-close').onclick=()=>setPanel(false);
 let model;try{model=createAvatar(app.querySelector('.room-character'));cleanup=model.dispose;}catch(err){app.querySelector('.room-character').textContent='تعذّر عرض الشخصية بهذا المتصفح.';console.error(err);model={update(){}}}
 const accessoryChoices={
  glasses:[['none','بدون','—'],['round','دائرية','◎'],['square','مربعة','▣'],['sun','شمسية','◉']],
  hat:[['none','بدون','—'],['beanie','طاقية','◒'],['cap','كاب','⌒'],['bucket','قبعة','◠'],['headphones','سماعات','♫'],['crown','تاج','♕']],
  hairpin:[['none','بدون','—'],['bow','ربطة','🎀'],['clip','مشبك','✿'],['star','نجمة','★']],
  neck:[['none','بدون','—'],['scarf','وشاح','〰'],['necklace','قلادة','♧'],['bowtie','بابيون','⋈']],
  wrist:[['none','بدون','—'],['watch','ساعة','◷'],['bracelet','سوار','◌']],
  bag:[['none','بدون','—'],['crossbody','حقيبة','▣'],['backpack','حقيبة ظهر','▤']]
 };
 const tabs=[['glasses','نظارات','◎'],['hat','قبعات','♧'],['hairpin','زينة','✿'],['neck','الرقبة','♡'],['wrist','اليد','◷'],['bag','حقائب','▣']];let current='glasses';
 if(!state.accessories||typeof state.accessories!=='object')state.accessories={};
 function draw(){if(!panel.isConnected)return;const tabHost=app.querySelector('.drawer-tabs');tabHost.innerHTML='';for(const [id,label,ico] of tabs){const b=document.createElement('button');b.type='button';b.className='drawer-tab'+(id===current?' selected':'');b.setAttribute('role','tab');b.setAttribute('aria-selected',String(id===current));b.innerHTML=`<span>${ico}</span><small>${label}</small>`;b.onclick=()=>{current=id;draw()};tabHost.append(b)}const options=app.querySelector('.drawer-options');options.innerHTML='';const priority=state.gender==='girl'?['bow','clip','necklace','bracelet','crossbody','beanie']:['cap','headphones','bowtie','watch','backpack'];const sorted=[...accessoryChoices[current]].sort((a,b)=>a[0]==='none'?-1:b[0]==='none'?1:Number(priority.includes(b[0]))-Number(priority.includes(a[0])));for(const [value,label,ico] of sorted){const locked=!unlocked(value),b=document.createElement('button');b.type='button';b.className='drawer-option'+((state.accessories[current]||'none')===value&&!locked?' selected':'');b.setAttribute('aria-pressed',String((state.accessories[current]||'none')===value&&!locked));b.innerHTML=`<span>${ico}</span><small>${label}</small>${locked?`<em>🔒 ${rewards[value]} ألعاب</em>`:''}`;b.onclick=()=>{if(locked){app.querySelector('.drawer-note').textContent=activityCount===null?'المكافآت تحتاج اتصال حتى نتحقق من نشاطك.':`كمّل ${rewards[value]} تحديات لفتح ${label} · تقدّمك ${activityCount}/${rewards[value]}`;return}state.accessories[current]=value;save();model.update();draw()};options.append(b)}}draw();
 api.api('challenge','activity').then(data=>{if(!panel.isConnected)return;activityCount=data.completed;model.update();draw()}).catch(()=>{activityCount=null;draw()});
}
function settings(){cleanup();cleanup=()=>{};api.clear();document.body.classList.add('avatar-page');app.innerHTML=`<section class="avatar-intro"><div class="section-label">✦ &nbsp; مساحتك</div><h1>الإعدادات</h1><p>كل شي يخصّ حسابك بمكان واحد.</p></section><section class="settings-card"><div class="settings-head">حسابك وتجربتك <span>✧</span></div><button class="settings-row" data-action="room"><span class="setting-icon">⌂</span><span><b>خلفية غرفتي</b><small>اختار الغرفة اللي تعجبك</small></span><i>←</i></button><button class="settings-row" data-action="activity"><span class="setting-icon">✦</span><span><b>نشاطي ومكافآتي</b><small>تحدياتك وتقدّمك</small></span><i>←</i></button><button class="settings-row" data-action="stats"><span class="setting-icon">▥</span><span><b>إحصائياتي</b><small>نتائج روابطك ومشاركاتك</small></span><i>←</i></button><button class="settings-row" data-action="profile"><span class="setting-icon">☺</span><span><b>اسمي وشخصيتي</b><small>غيّر تفاصيل ملفك</small></span><i>←</i></button><button class="settings-row" data-action="help"><span class="setting-icon">؟</span><span><b>المساعدة</b><small>اكتب رسالة لصاحب البوت</small></span><i>←</i></button><div class="setting-info"><span>♡</span><p><b>خصوصيتك تهمّنا</b><br>تفاصيل نتائج روابطك تبقى إلك وحدك.</p></div></section>`;app.querySelector('[data-action=stats]').onclick=async()=>{try{await api.accountStats()}catch(err){alert(err?.message||'تعذّر فتح الإحصائيات.')}};app.querySelector('[data-action=profile]').onclick=()=>{active('profile');start()};app.querySelector('[data-action=room]').onclick=roomSettings;app.querySelector('[data-action=activity]').onclick=activitySettings;app.querySelector('[data-action=help]').onclick=helpSettings;}
function settingsPage(title,desc){api.clear();document.body.classList.add('avatar-page');app.innerHTML=`<section class="avatar-intro"><button class="back-link" type="button">← الإعدادات</button><h1></h1><p></p></section><section class="settings-card sub-settings"></section>`;app.querySelector('h1').textContent=title;app.querySelector('.avatar-intro p').textContent=desc;app.querySelector('.back-link').onclick=settings;return app.querySelector('.sub-settings');}
function roomSettings(){const card=settingsPage('خلفية غرفتي','اختار أي غرفة، بغض النظر عن شخصيتك.');const grid=document.createElement('div');grid.className='room-picker';for(const [id,label,art] of [['boy','الغرفة الرياضية',window.__previewAvatarArt.roomBoy],['girl','الغرفة الهادئة',window.__previewAvatarArt.roomGirl]]){const b=document.createElement('button');b.type='button';b.className='room-choice'+((state.room||state.gender||'boy')===id?' chosen':'');b.setAttribute('aria-pressed',String((state.room||state.gender||'boy')===id));const img=document.createElement('img');img.src=art;img.alt='';const text=document.createElement('b');text.textContent=label;b.append(img,text);b.onclick=()=>{state.room=id;save();roomSettings()};grid.append(b)}card.append(grid);const note=document.createElement('p');note.className='settings-hint';note.textContent='الاختيار ينحفظ بهذا المتصفح فقط.';card.append(note)}
async function activitySettings(){const card=settingsPage('نشاطي ومكافآتي','تقدّمك بتحديات منو يعرفني أكثر.');card.textContent='دا نحمّل نشاطك...';try{const data=await api.api('challenge','activity');if(!card.isConnected)return;activityCount=data.completed;card.innerHTML=`<div class="activity-total"><b></b><span>تحديات مكتملة</span></div><p class="settings-hint">نحسب التحديات المكتملة من تفعيل هالميزة؛ المحاولات القديمة ما تنضاف تلقائياً.</p><h2>مكافآتي</h2><div class="reward-list"></div><h2>آخر نشاط</h2><div class="activity-list"></div>`;card.querySelector('.activity-total b').textContent=String(data.completed);const list=card.querySelector('.reward-list');for(const [label,count] of [['تاج',1],['نجمة',3],['حقيبة ظهر',5]]){const row=document.createElement('p');row.textContent=(data.completed>=count?'✦ مفتوحة':'🔒 مقفولة')+' · '+label+' — '+Math.min(data.completed,count)+' / '+count;list.append(row)}const recent=card.querySelector('.activity-list');if(!data.recent.length)recent.textContent='بعد ماكو تحديات مكتملة.';else for(const item of data.recent){const row=document.createElement('p');const modes={personal:'منو يعرفني',rank:'رتّب',truth:'صدق وكذبة'};row.textContent=`${modes[item.mode]||'تحدي'} · ${item.score}/${item.total} · ${new Date(item.at).toLocaleDateString('ar-IQ')}`;recent.append(row)}}catch(e){if(card.isConnected)card.textContent=e?.message||'تعذّر تحميل النشاط.'}}
function helpSettings(){const card=settingsPage('المساعدة','رسالتك خاصة وتوصل لصاحب البوت فقط.');card.innerHTML=`<p class="settings-hint">راح نرسل اسمك ويوزرك من تيليگرام مع الرسالة. في بوت التيست الإرسال محاكاة فقط.</p><label for="support-message">شنو تحب تكول؟</label><textarea id="support-message" maxlength="1200" rows="6" placeholder="اكتب رسالتك هنا..."></textarea><button class="support-send" type="button">إرسال الرسالة</button><p class="support-status" role="status"></p>`;const button=card.querySelector('.support-send'),input=card.querySelector('textarea'),status=card.querySelector('.support-status');button.onclick=async()=>{const message=input.value.trim();if(!message){status.textContent='اكتب رسالتك أول.';return}button.disabled=true;status.textContent='دا نرسل...';try{const result=await api.api('support','send',{message});status.textContent=result.demo?'هاي تجربة فقط؛ ما انرسلت أي رسالة.':'تم إرسال رسالتك لصاحب البوت.';if(!result.demo)input.value=''}catch(e){status.textContent=e?.message||'تعذّر إرسال الرسالة.'}finally{button.disabled=false}}}

function createAvatar(holder){
 const scene=new THREE.Scene(), camera=new THREE.OrthographicCamera(-2,2,2,-2,.1,100);camera.position.set(0,2.5,8);camera.lookAt(0,1.55,0);
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});renderer.localClippingEnabled=true;renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;holder.append(renderer.domElement);renderer.domElement.style.touchAction='none';
 scene.add(new THREE.HemisphereLight(0xfff8ef,0x947b79,1.65));const sun=new THREE.DirectionalLight(0xfff4e3,2);sun.position.set(-3,6,5);scene.add(sun);const fill=new THREE.DirectionalLight(0xece8ff,.8);fill.position.set(3,3,3);scene.add(fill);
 const avatar=new THREE.Group(),accessories=new THREE.Group();scene.add(avatar);avatar.add(accessories);let angle=-.10,dragging=false,lastX=0,disposed=false,frame=0,bodyModel=null,maskedHat=null;const bodyMaterials=[],hatClip=new THREE.Plane(new THREE.Vector3(0,-1,0),2.83);
 const requestRender=()=>{if(!disposed&&!frame)frame=requestAnimationFrame(()=>{frame=0;avatar.rotation.y=angle;renderer.render(scene,camera)})};
 const disposeTree=root=>root.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)for(const m of (Array.isArray(o.material)?o.material:[o.material])){for(const v of Object.values(m))if(v?.isTexture)v.dispose();m.dispose()}});
 // The base avatars are single meshes. Sample their actual surface so additions
 // follow each model instead of being placed at an assumed fixed distance.
 const raycaster=new THREE.Raycaster(),surfaceCache=new Map(),backCache=new Map(),sideCache=new Map();raycaster.firstHitOnly=true;
 function frontSurface(x,y){
  const key=`${x.toFixed(3)},${y.toFixed(3)}`;if(surfaceCache.has(key))return surfaceCache.get(key);
  raycaster.set(new THREE.Vector3(x,y,4),new THREE.Vector3(0,0,-1));
  const hit=bodyModel?raycaster.intersectObject(bodyModel,true)[0]:null;
  const z=hit?hit.point.z:null;surfaceCache.set(key,z);return z;
 }
 function backSurface(x,y){
  const key=`${x.toFixed(3)},${y.toFixed(3)}`;if(backCache.has(key))return backCache.get(key);
  raycaster.set(new THREE.Vector3(x,y,-4),new THREE.Vector3(0,0,1));
  const hit=bodyModel?raycaster.intersectObject(bodyModel,true)[0]:null;
  const z=hit?hit.point.z:null;backCache.set(key,z);return z;
 }
 function sideSurface(side,y,z){
  const key=`${side},${y.toFixed(3)},${z.toFixed(3)}`;if(sideCache.has(key))return sideCache.get(key);
  raycaster.set(new THREE.Vector3(side*4,y,z),new THREE.Vector3(-side,0,0));
  const hit=bodyModel?raycaster.intersectObject(bodyModel,true)[0]:null;
  const x=hit?hit.point.x:null;sideCache.set(key,x);return x;
 }
 function renderAccessories(){
  while(accessories.children.length){const c=accessories.children[0];accessories.remove(c);disposeTree(c)}
  if(!bodyModel){requestRender();return}
  const previousRotation=avatar.rotation.y;avatar.rotation.y=0;avatar.updateMatrixWorld(true);
  const saved=state.accessories||{},a=Object.fromEntries(Object.entries(saved).map(([key,value])=>[key,unlocked(value)?value:'none'])),female=state.gender==='girl';
  const wearingHat=['beanie','cap','bucket'].includes(a.hat);if(wearingHat!==maskedHat){for(const material of bodyMaterials){material.clippingPlanes=wearingHat?[hatClip]:[];material.needsUpdate=true}maskedHat=wearingHat;}
  const mat=(color,roughness=.5,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
  const mesh=(geo,material,x,y,z)=>{const m=new THREE.Mesh(geo,material);m.position.set(x,y,z);accessories.add(m);return m};
  const sphere=(color,x,y,z,sx,sy,sz,rough=.45,metal=0)=>{const m=mesh(new THREE.SphereGeometry(1,40,24),mat(color,rough,metal),x,y,z);m.scale.set(sx,sy,sz);return m};
  const line=(points,color,r=.012,metal=0,closed=false)=>{const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)),closed,'centripetal');return mesh(new THREE.TubeGeometry(curve,Math.max(36,points.length*2),r,10,closed),mat(color,.46,metal),0,0,0)};
  const surface=(x,y,offset=.018,fallback=.33)=>[x,y,(frontSurface(x,y)??fallback)+offset];
  const fittedLine=(xy,color,r=.012,metal=0,offset=.018)=>line(xy.map(([x,y])=>surface(x,y,offset)),color,r,metal);
  // Eyewear follows the face. Each rim uses its own sampled depth and a bridge.
  const eyeY=female?2.50:2.40;
  if(a.glasses&&a.glasses!=='none'){
   const sunglasses=a.glasses==='sun',square=a.glasses==='square',frameColor=sunglasses?'#55423d':square?'#70525e':'#ad8553',eyeX=.218,rx=.155,ry=.132;
   for(const x of [-eyeX,eyeX]){
    const outline=[];for(let i=0;i<32;i++){const t=i*Math.PI*2/32;let dx=Math.cos(t),dy=Math.sin(t);if(square){const power=.62;dx=Math.sign(dx)*Math.pow(Math.abs(dx),power);dy=Math.sign(dy)*Math.pow(Math.abs(dy),power)}outline.push(surface(x+dx*rx,eyeY+dy*ry,.027,.46));}
    line(outline,frameColor,.016,sunglasses?.12:.34,true);
    if(sunglasses){const lensZ=(frontSurface(x,eyeY)??.45)+.032;const lens=mesh(new THREE.CircleGeometry(.145,48),new THREE.MeshPhysicalMaterial({color:'#514143',transparent:true,opacity:.88,roughness:.18,metalness:.05}),x,eyeY,lensZ);lens.scale.y=.82;}
    const hingeX=x+(x<0?-rx:rx),side=x<0?-1:1;const hz=frontSurface(hingeX,eyeY)??.43;
    sphere(frameColor,hingeX,eyeY,hz+.03,.024,.024,.018,.3,.3);
    if(!female){const arm=[[hingeX,eyeY,hz+.02]];for(let i=1;i<=6;i++){const t=i/6,z=hz*(1-t)+.02*t,y=eyeY-.055*t,x=sideSurface(side,y,z);arm.push([x===null?side*.50:x+side*.015,y,z])}line(arm,frameColor,.010,.22);}
   }
   fittedLine([[-.063,eyeY],[-.035,eyeY+.018],[0,eyeY+.028],[.035,eyeY+.018],[.063,eyeY]],frameColor,.012,.3,.035);
  }
  // A continuous cloth crown and stitched rims follow the head silhouette.
  if(['beanie','cap','bucket'].includes(a.hat)){
   const headZ=female?.03:0,rx=female?.57:.54,rz=female?.55:.52,baseY=2.82;
   const fabricCanvas=document.createElement('canvas');fabricCanvas.width=fabricCanvas.height=128;const fc=fabricCanvas.getContext('2d');fc.fillStyle='#eeeeee';fc.fillRect(0,0,128,128);for(let i=0;i<128;i+=3){fc.strokeStyle=i%2?'#e1e1e1':'#fafafa';fc.lineWidth=1;fc.beginPath();fc.moveTo(i,0);fc.lineTo(i,128);fc.stroke();}for(let i=0;i<128;i+=4){fc.strokeStyle='#e4e4e4';fc.beginPath();fc.moveTo(0,i);fc.lineTo(128,i);fc.stroke();}const fabric=new THREE.CanvasTexture(fabricCanvas);fabric.wrapS=fabric.wrapT=THREE.RepeatWrapping;fabric.repeat.set(3,2);fabric.colorSpace=THREE.SRGBColorSpace;
   const cloth=color=>new THREE.MeshStandardMaterial({color,map:fabric,bumpMap:fabric,bumpScale:.004,roughness:.96});
   if(a.hat==='beanie'||a.hat==='cap'){
    const beanie=a.hat==='beanie',color=beanie?'#a67589':'#776b87',band=beanie?'#c494a4':'#685e79';
    const crown=mesh(new THREE.SphereGeometry(1,64,32,0,Math.PI*2,0,Math.PI/2),cloth(color),0,baseY,headZ);crown.scale.set(rx,.40,rz);
    const rim=mesh(new THREE.CylinderGeometry(1,1,.105,64),cloth(band),0,baseY+.005,headZ);rim.scale.set(rx,1,rz);
    for(let i=0;i<64;i++){const t=i*Math.PI*2/64;const x=Math.cos(t)*rx*1.006,z=headZ+Math.sin(t)*rz*1.006;line([[x,baseY-.036,z],[x,baseY+.043,z]],beanie?'#d8aaba':'#9589a0',.0025)}
    const seam=(theta)=>{const pts=[];for(let i=2;i<15;i++){let t=(Math.PI/2)*i/15;pts.push([Math.sin(t)*Math.cos(theta)*rx*1.005,baseY+Math.cos(t)*.402,headZ+Math.sin(t)*Math.sin(theta)*rz*1.005])}line(pts,beanie?'#c18c9e':'#94889f',.004)};for(const t of [0,Math.PI/2,Math.PI,Math.PI*1.5])seam(t);
    if(beanie){sphere('#e9d8d1',0,baseY+.405,headZ,.075,.075,.075,.95);}
    else{const brim=sphere('#685e79',0,baseY-.055,headZ+rz*1.15,rx*.72,.05,rz*.55,.85);brim.rotation.x=-.10;line([[-rx*.55,baseY-.012,headZ+rz*.9],[-rx*.35,baseY+.015,headZ+rz*1.2],[0,baseY+.02,headZ+rz*1.28],[rx*.35,baseY+.015,headZ+rz*1.2],[rx*.55,baseY-.012,headZ+rz*.9]],'#a99aad',.004);}
   }else if(a.hat==='bucket'){
    const crown=mesh(new THREE.CylinderGeometry(.43,.51,.36,64,1),cloth('#cbb292'),0,2.99,headZ);crown.scale.z=rz/rx;
    const lid=mesh(new THREE.CircleGeometry(.43,64),cloth('#d5bea0'),0,3.17,headZ);lid.rotation.x=-Math.PI/2;lid.scale.y=rz/rx;
    const brim=mesh(new THREE.CylinderGeometry(.60,.62,.045,64),cloth('#c4a887'),0,2.82,headZ);brim.scale.z=rz/rx;
    const band=mesh(new THREE.CylinderGeometry(.505,.505,.052,64),cloth('#a88479'),0,2.85,headZ);band.scale.z=rz/rx;
    const stitch=[];for(let i=0;i<64;i++){const t=i*Math.PI*2/64;stitch.push([Math.cos(t)*.56,2.85,headZ+Math.sin(t)*.56*rz/rx])}line(stitch,'#e3cfb0',.003,0,true);
   }
  }
  if(a.hat==='headphones'){
   // Cushioned ear cups sample each side of the actual head/hair.
   const y=female?2.53:2.43,earZ=female?.04:.03,rx=female?.58:.54;
   const arch=[];for(let i=0;i<=20;i++){const t=Math.PI*i/20;arch.push([Math.cos(t)*rx,y+Math.sin(t)*(female?.68:.73),earZ])}line(arch,'#6e5c78',.035);
   for(const side of [-1,1]){const x=(sideSurface(side,y,earZ)??side*rx)+side*.025;const pad=sphere('#50475a',x,y,earZ,.075,.145,.13,.8);const cup=sphere('#b9a0b6',x+side*.035,y,earZ,.06,.125,.11,.55);cup.rotation.z=side*.06;}
  }else if(a.hat==='crown'){
   const y=3.08,ring=mesh(new THREE.CylinderGeometry(.27,.29,.09,48,1,true),mat('#d7b773',.35,.55),0,y,0);ring.scale.z=.94;
   const vertices=[],indices=[];for(let i=0;i<=28;i++){const t=i*Math.PI*2/28,x=Math.sin(t)*.27,z=Math.cos(t)*.255,top=i%4===2?y+.20:y+.045;vertices.push(x,y+.025,z,x,top,z);if(i<28){const n=i*2;indices.push(n,n+1,n+2,n+1,n+3,n+2)}}const teeth=new THREE.BufferGeometry();teeth.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));teeth.setIndex(indices);teeth.computeVertexNormals();const gold=mat('#e5c883',.3,.55);gold.side=THREE.DoubleSide;mesh(teeth,gold,0,0,0);
   for(let i=0;i<7;i++){const t=(i*4+2)*Math.PI*2/28;sphere('#d39bae',Math.sin(t)*.27,y+.20,Math.cos(t)*.255,.017,.017,.017,.3,.2)}
  }
  if(a.hairpin&&a.hairpin!=='none'){
   const x=female?-.35:-.30,y=female?2.80:2.75,z=(frontSurface(x,y)??.4)+.045;
   if(a.hairpin==='bow'){
    const l=sphere('#cc8e9f',x-.07,y,z,.075,.052,.023,.75);l.rotation.z=-.35;const r=sphere('#cc8e9f',x+.07,y,z,.075,.052,.023,.75);r.rotation.z=.35;sphere('#e1b1bc',x,y,z+.02,.028,.032,.018,.7);
   }else if(a.hairpin==='clip'){const clip=mesh(new THREE.CapsuleGeometry(.021,.14,6,16),mat('#d5ae6c',.3,.6),x,y,z);clip.rotation.z=-1.05;}
   else if(a.hairpin==='star'){const shape=new THREE.Shape();for(let i=0;i<10;i++){const t=Math.PI/2+i*Math.PI/5,r=i%2?.035:.075,px=Math.cos(t)*r,py=Math.sin(t)*r;i?shape.lineTo(px,py):shape.moveTo(px,py)}shape.closePath();mesh(new THREE.ExtrudeGeometry(shape,{depth:.014,bevelEnabled:true,bevelSize:.004,bevelThickness:.004,bevelSegments:2}),mat('#e6c778',.32,.5),x,y,z)}
  }
  if(a.neck==='scarf'){
   const color='#a97081',trim='#d5adba',y=female?1.96:1.84;
   const collar=[];for(let i=0;i<48;i++){const t=i*Math.PI*2/48,x=Math.cos(t)*(female?.25:.30),z=Math.sin(t)*(female?.18:.22);collar.push([x,y,z])}line(collar,color,.055,0,true);
   const tail=[],vertices=[],indices=[];for(let i=0;i<=16;i++){const t=i/16,cx=.12+.035*Math.sin(t*Math.PI),cy=y-.055-t*.38;tail.push([cx,cy]);for(const side of [-1,1]){const x=cx+side*.052;vertices.push(...surface(x,cy,.035))}if(i<16){const n=i*2;indices.push(n,n+2,n+1,n+1,n+2,n+3)}}
   const ribbon=new THREE.BufferGeometry();ribbon.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));ribbon.setIndex(indices);ribbon.computeVertexNormals();const ribbonMat=mat(color,.94);ribbonMat.side=THREE.DoubleSide;mesh(ribbon,ribbonMat,0,0,0);
   for(const side of [-1,1])fittedLine(tail.map(([x,yy])=>[x+side*.048,yy]),trim,.0025,0,.04);
   const yEnd=y-.435;for(let i=0;i<6;i++){const x=.075+i*.018;fittedLine([[x,yEnd],[x+.002,yEnd-.045]],trim,.003,0,.045)}
  }else if(a.neck==='necklace'){
   const points=[];for(let i=0;i<=16;i++){const x=-.25+i*.5/16,y=1.86-.25*(1-Math.pow(x/.25,2));points.push([x,y])}fittedLine(points,'#d2ad6e',.008,.65,.022);
   const z=(frontSurface(0,1.59)??.33)+.035;sphere('#e6c98c',0,1.59,z,.032,.045,.014,.26,.65);
  }
  if(a.neck==='bowtie'){
   const y=female?1.95:1.84,z=(frontSurface(0,y)??.32)+.04;
   const left=sphere('#86687f',-.066,y,z,.077,.048,.025,.7);left.rotation.z=.2;const right=sphere('#86687f',.066,y,z,.077,.048,.025,.7);right.rotation.z=-.2;sphere('#bf9bab',0,y,z+.022,.026,.03,.017,.6);
  }
  if(a.wrist&&a.wrist!=='none'){
   const x=female?-.55:-.52,y=female?1.18:1.00,front=frontSurface(x,y),back=backSurface(x,y),z=front!==null&&back!==null?(front+back)/2:0,depth=front!==null&&back!==null?Math.max(.08,(front-back)/2+.018):.10;
   const ring=mesh(new THREE.TorusGeometry(1,.16,12,48),mat(a.wrist==='watch'?'#786071':'#d3ac70',.45,.35),x,y,z);ring.rotation.x=Math.PI/2;ring.scale.set(.09,depth,.08);
   if(a.wrist==='watch'){const faceZ=(front??.1)+.03;sphere('#a88796',x,y,faceZ,.062,.065,.018,.4,.3);sphere('#f2e6de',x,y,faceZ+.014,.047,.05,.01,.45);line([[x,y,faceZ+.026],[x,y+.025,faceZ+.026]],'#6b5860',.003);line([[x,y,faceZ+.026],[x+.02,y-.009,faceZ+.026]],'#6b5860',.003)}
  }
  if(a.bag==='backpack'){
   const x=0,y=1.35,z=(backSurface(0,y)??-.3)-.14;
   const shape=new THREE.Shape();shape.moveTo(-.22,-.32);shape.quadraticCurveTo(-.28,-.32,-.28,-.25);shape.lineTo(-.28,.22);shape.quadraticCurveTo(-.28,.34,-.15,.34);shape.lineTo(.15,.34);shape.quadraticCurveTo(.28,.34,.28,.22);shape.lineTo(.28,-.25);shape.quadraticCurveTo(.28,-.32,.22,-.32);shape.closePath();mesh(new THREE.ExtrudeGeometry(shape,{depth:.16,bevelEnabled:true,bevelSize:.025,bevelThickness:.015,bevelSegments:3,curveSegments:8}),mat('#a98194',.83),x,y,z);
   const pocket=sphere('#c5a2ad',x,y-.12,z-.025,.21,.14,.035,.8);line([[-.17,y-.09,z-.06],[0,y-.11,z-.065],[.17,y-.09,z-.06]],'#e6d2cf',.005);
   for(const side of [-1,1]){const pts=[];for(let i=0;i<=12;i++){const t=i/12,xx=side*(.25+.02*t),yy=1.83-t*.53;pts.push([xx,yy,(frontSurface(xx,yy)??.28)+.014])}line(pts,'#8c6c80',.020);const topX=side*.25,front=frontSurface(topX,1.83)??.28,back=backSurface(topX,1.83)??-.25;line([[topX,1.83,front+.015],[topX,1.85,front*.5],[topX,1.86,0],[topX,1.85,back*.5],[topX,1.83,back-.015],[side*.22,1.65,z+.08]],'#8c6c80',.020);}
  }
  if(a.bag==='crossbody'){
   const start=[-.29,1.83],end=[.32,1.10],points=[];for(let i=0;i<=20;i++){const t=i/20;points.push([start[0]+(end[0]-start[0])*t,start[1]+(end[1]-start[1])*t])}fittedLine(points,'#9a6d59',.020,0,.031);
   // Continue the crossbody strap behind the torso, not just across the front.
   line(points.map(([x,y])=>[x,y,(backSurface(x,y)??-.33)-.031]),'#9a6d59',.020);
   const shoulderZ=frontSurface(start[0],start[1])??.33,shoulderBack=backSurface(start[0],start[1])??-.33;
   line([[start[0],start[1],shoulderZ+.03],[start[0],start[1]+.015,shoulderZ*.5],[start[0],start[1]+.02,0],[start[0],start[1]+.015,shoulderBack*.5],[start[0],start[1],shoulderBack-.03]],'#9a6d59',.020);
   const x=.34,y=1.01,z=(frontSurface(x,y)??.28)+.07;
   const shape=new THREE.Shape(),w=.34,h=.26,r=.055;shape.moveTo(-w/2+r,-h/2);shape.lineTo(w/2-r,-h/2);shape.quadraticCurveTo(w/2,-h/2,w/2,-h/2+r);shape.lineTo(w/2,h/2-r);shape.quadraticCurveTo(w/2,h/2,w/2-r,h/2);shape.lineTo(-w/2+r,h/2);shape.quadraticCurveTo(-w/2,h/2,-w/2,h/2-r);shape.lineTo(-w/2,-h/2+r);shape.quadraticCurveTo(-w/2,-h/2,-w/2+r,-h/2);
   const bag=mesh(new THREE.ExtrudeGeometry(shape,{depth:.08,bevelEnabled:true,bevelSize:.018,bevelThickness:.012,bevelSegments:3,curveSegments:8}),mat('#b9866d',.8),x,y,z-.04);bag.rotation.z=.08;
   const flap=mesh(new THREE.ExtrudeGeometry(shape,{depth:.009,bevelEnabled:true,bevelSize:.008,bevelThickness:.004,bevelSegments:2,curveSegments:8}),mat('#d0a48d',.85),x,y+.055,z+.043);flap.scale.set(.95,.48,1);flap.rotation.z=.08;
   sphere('#d7b577',x,y+.035,z+.065,.018,.018,.009,.25,.7);
   line([[x-.14,y-.07,z+.052],[x-.08,y-.095,z+.055],[x,y-.098,z+.055],[x+.08,y-.088,z+.055],[x+.14,y-.06,z+.052]],'#e3c4a9',.003);
  }
  avatar.rotation.y=previousRotation;avatar.updateMatrixWorld(true);requestRender();
 }
 holder.dataset.modelStatus='loading';new GLTFLoader().load('/assets/who-knows-avatar-test/'+state.gender+'.glb',gltf=>{
  const model=gltf.scene;if(disposed){disposeTree(model);return}const bounds=new THREE.Box3().setFromObject(model),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());if(!Number.isFinite(size.y)||size.y<=0){holder.dataset.modelStatus='error';return}
  // The source includes a flat generated plinth. Omit its bottom triangles in this preview.
  model.traverse(o=>{if(!o.isMesh||!o.geometry.index||!o.geometry.attributes.position)return;const g=o.geometry,pos=g.attributes.position,idx=g.index,keep=[],cut=bounds.min.y+size.y*(state.gender==='boy'?.010:.055);for(let i=0;i<idx.count;i+=3){const ai=idx.getX(i),bi=idx.getX(i+1),ci=idx.getX(i+2),mid=(pos.getY(ai)+pos.getY(bi)+pos.getY(ci))/3;if(mid>=cut)keep.push(ai,bi,ci)}g.setIndex(keep);g.boundsTree=new MeshBVH(g);o.raycast=acceleratedRaycast;for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m)bodyMaterials.push(m)});
  const scale=3.1/size.y;model.scale.setScalar(scale);model.position.set(-center.x*scale,-bounds.min.y*scale+.04,-center.z*scale);avatar.add(model);bodyModel=model;
  if(state.gender==='girl'){
   // The generated plinth intersects the original soles. Add small rounded soles
   // beneath the retained shoe uppers rather than cutting off more of the feet.
   const shoes=new THREE.Group();for(const x of [-.22,.22]){const sole=new THREE.Mesh(new THREE.SphereGeometry(1,40,24),new THREE.MeshStandardMaterial({color:'#d4cec5',roughness:.82}));sole.position.set(x,.193,.135);sole.scale.set(.142,.033,.245);shoes.add(sole);const seam=new THREE.Mesh(new THREE.TorusGeometry(1,.012,8,48),new THREE.MeshStandardMaterial({color:'#d7d3ce',roughness:.85}));seam.position.set(x,.218,.135);seam.rotation.x=Math.PI/2;seam.scale.set(.14,.239,1);shoes.add(seam)}avatar.add(shoes);
  }
  holder.dataset.modelStatus='ready';renderAccessories();requestRender();
 },undefined,err=>{holder.dataset.modelStatus='error';const note=document.createElement('p');note.textContent='تعذّر تحميل المجسّم، حدّث الصفحة وحاول مرة ثانية.';holder.append(note);console.error('Preview model failed to load',err)});
 const resize=()=>{const w=holder.clientWidth||320,h=holder.clientHeight||500;renderer.setSize(w,h,false);const a=w/h;camera.left=-2.0*a;camera.right=2.0*a;camera.top=2.0;camera.bottom=-2.0;camera.updateProjectionMatrix();requestRender()};const observer=new ResizeObserver(resize);observer.observe(holder);resize();
 const down=e=>{dragging=true;lastX=e.clientX;renderer.domElement.setPointerCapture(e.pointerId)};const move=e=>{if(dragging){angle+=(e.clientX-lastX)*.012;lastX=e.clientX;requestRender()}};const up=()=>dragging=false;renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointermove',move);renderer.domElement.addEventListener('pointerup',up);renderer.domElement.addEventListener('pointercancel',up);
 requestRender();return {update:renderAccessories,turn(d){angle+=d;requestRender()},dispose(){disposed=true;cancelAnimationFrame(frame);observer.disconnect();disposeTree(avatar);renderer.dispose();renderer.domElement.remove()}};
}
