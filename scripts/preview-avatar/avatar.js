import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';

// Injected into the isolated preview and the separate test bot only.
const api = window.__whoPreview;
const app = document.getElementById('app');
// Telegram identity namespaces browser-local appearance only; it is not used for authorization.
const telegramId=String(window.Telegram?.WebApp?.initDataUnsafe?.user?.id||'');
const key = /^\d{1,20}$/.test(telegramId)?'who-knows-avatar-test-v2:'+telegramId:'who-knows-avatar-preview-v2';
const defaults = {name:'',gender:'',hair:'short',face:'smile',outfit:'sweater',hat:'none',glasses:'none',skin:'#c99670',hairColor:'#553932',clothingColor:'#e8dfca'};
let state = {...defaults};
try { Object.assign(state,JSON.parse(localStorage.getItem(key)||'{}')); } catch (_) {}
let selectedCategory='hair', cleanup=()=>{};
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
 const roomArt=state.gender==='girl'?window.__previewAvatarArt.roomGirl:window.__previewAvatarArt.roomBoy;app.querySelectorAll('.room-background,.room-background-fill').forEach(el=>{el.style.backgroundImage=`url("${roomArt}")`});
 const panel=app.querySelector('.room-drawer'), toggle=app.querySelector('.customize');
 const setPanel=show=>{panel.hidden=!show;toggle.setAttribute('aria-expanded',String(show));};
 toggle.onclick=()=>setPanel(panel.hidden);app.querySelector('.drawer-close').onclick=()=>setPanel(false);
 let model;try{model=createAvatar(app.querySelector('.room-character'));cleanup=model.dispose;}catch(err){app.querySelector('.room-character').textContent='تعذّر عرض الشخصية بهذا المتصفح.';console.error(err);model={update(){}}}
 const accessoryChoices={glasses:[['none','بدون','—'],['round','دائرية','◎'],['square','مربعة','▣'],['sun','شمسية','◉']],hat:[['none','بدون','—'],['beanie','طاقية','◒'],['cap','كاب','⌒'],['bucket','قبعة','◠']],neck:[['none','بدون','—'],['scarf','وشاح','〰'],['necklace','قلادة','♧']],bag:[['none','بدون','—'],['crossbody','حقيبة','▣']]};
 const tabs=[['glasses','نظارات','◎'],['hat','قبعات','♧'],['neck','الرقبة','♡'],['bag','حقائب','▣']];let current='glasses';
 if(!state.accessories||typeof state.accessories!=='object')state.accessories={};
 function draw(){const tabHost=app.querySelector('.drawer-tabs');tabHost.innerHTML='';for(const [id,label,ico] of tabs){const b=document.createElement('button');b.type='button';b.className='drawer-tab'+(id===current?' selected':'');b.setAttribute('role','tab');b.setAttribute('aria-selected',String(id===current));b.innerHTML=`<span>${ico}</span><small>${label}</small>`;b.onclick=()=>{current=id;draw()};tabHost.append(b)}const options=app.querySelector('.drawer-options');options.innerHTML='';for(const [value,label,ico] of accessoryChoices[current]){const b=document.createElement('button');b.type='button';b.className='drawer-option'+((state.accessories[current]||'none')===value?' selected':'');b.setAttribute('aria-pressed',String((state.accessories[current]||'none')===value));b.innerHTML=`<span>${ico}</span><small>${label}</small>`;b.onclick=()=>{state.accessories[current]=value;save();model.update();draw()};options.append(b)}}draw();
}
function settings(){cleanup();cleanup=()=>{};api.clear();document.body.classList.add('avatar-page');app.innerHTML=`<section class="avatar-intro"><div class="section-label">✦ &nbsp; مساحتك</div><h1>الإعدادات</h1><p>كل شي يخصّ حسابك بمكان واحد.</p></section><section class="settings-card"><div class="settings-head">حسابك وتجربتك <span>✧</span></div><button class="settings-row" data-action="stats"><span class="setting-icon">▥</span><span><b>إحصائياتي</b><small>نتائج روابطك ومشاركاتك</small></span><i>←</i></button><button class="settings-row" data-action="profile"><span class="setting-icon">☺</span><span><b>اسمي وشخصيتي</b><small>غيّر تفاصيل ملفك</small></span><i>←</i></button><div class="setting-info"><span>♡</span><p><b>خصوصيتك تهمّنا</b><br>تفاصيل نتائج روابطك تبقى إلك وحدك.</p></div></section><div class="preview-note bottom-note">نسخة معاينة · إعدادات إضافية نختارها سوا لاحقاً</div>`;app.querySelector('[data-action=stats]').onclick=async()=>{try{await api.accountStats()}catch(err){alert(err?.message||'تعذّر فتح الإحصائيات.')}};app.querySelector('[data-action=profile]').onclick=()=>{active('profile');start()};}
function createAvatar(holder){
 const scene=new THREE.Scene(), camera=new THREE.OrthographicCamera(-2,2,2,-2,.1,100);camera.position.set(0,2.5,8);camera.lookAt(0,1.55,0);
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;holder.append(renderer.domElement);renderer.domElement.style.touchAction='none';
 scene.add(new THREE.HemisphereLight(0xfff8ef,0x947b79,1.65));const sun=new THREE.DirectionalLight(0xfff4e3,2);sun.position.set(-3,6,5);scene.add(sun);const fill=new THREE.DirectionalLight(0xece8ff,.8);fill.position.set(3,3,3);scene.add(fill);
 const avatar=new THREE.Group(),accessories=new THREE.Group();scene.add(avatar);avatar.add(accessories);let angle=-.10,dragging=false,lastX=0,disposed=false,frame=0;
 const requestRender=()=>{if(!disposed&&!frame)frame=requestAnimationFrame(()=>{frame=0;avatar.rotation.y=angle;renderer.render(scene,camera)})};
 const disposeTree=root=>root.traverse(o=>{if(o.geometry)o.geometry.dispose();if(o.material)for(const m of (Array.isArray(o.material)?o.material:[o.material])){for(const v of Object.values(m))if(v?.isTexture)v.dispose();m.dispose()}});
 function renderAccessories(){
  while(accessories.children.length){const c=accessories.children[0];accessories.remove(c);disposeTree(c)}
  const a=state.accessories||{};const female=state.gender==='girl';
  const mat=(color,roughness=.45,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness});
  const mesh=(geo,material,x,y,z)=>{const m=new THREE.Mesh(geo,material);m.position.set(x,y,z);accessories.add(m);return m};
  const sphere=(color,x,y,z,sx,sy,sz,rough=.45,metal=0)=>{const m=mesh(new THREE.SphereGeometry(1,40,24),mat(color,rough,metal),x,y,z);m.scale.set(sx,sy,sz);return m};
  const line=(points,color,r=.018,metal=0)=>{const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));return mesh(new THREE.TubeGeometry(curve,36,r,10,false),mat(color,.4,metal),0,0,0)};
  const eyeY=state.gender==='girl'?2.50:2.40,front=state.gender==='girl'?.49:.50;
  if(a.glasses&&a.glasses!=='none'){
   const sun=a.glasses==='sun',frameColor=sun?'#63483d':a.glasses==='square'?'#6c4e6c':'#b3854d';
   for(const x of [-.225,.225]){
    if(a.glasses==='square')line([[x-.17,eyeY-.12,front],[x+.17,eyeY-.12,front],[x+.17,eyeY+.12,front],[x-.17,eyeY+.12,front],[x-.17,eyeY-.12,front]],frameColor,.021,.25);
    else {const ring=mesh(new THREE.TorusGeometry(.16,.019,12,48),mat(frameColor,.3,.4),x,eyeY,front);ring.scale.set(1, .9,1)}
    if(sun){const lens=mesh(new THREE.CircleGeometry(.145,40),new THREE.MeshPhysicalMaterial({color:'#5c4241',transparent:true,opacity:.82,roughness:.22,metalness:.1}),x,eyeY,front-.009);lens.scale.y=.88}
   }
   line([[-.06,eyeY,front+.01],[0,eyeY+.025,front+.025],[.06,eyeY,front+.01]],frameColor,.016,.3);
   for(const side of [-1,1])line([[side*.39,eyeY,front],[side*.53,eyeY,.32],[side*.55,eyeY,.08]],frameColor,.013,.2);
  }
  if(a.hat&&a.hat!=='none'){
   const capY=3.00;
   if(a.hat==='beanie'){
    const dome=mesh(new THREE.SphereGeometry(.49,48,24,0,Math.PI*2,0,Math.PI*.54),mat('#bd859c',.78),0,capY-.08,0);dome.scale.set(1,.72,.9);
    const band=mesh(new THREE.CylinderGeometry(.49,.49,.13,48),mat('#d8a9ba',.85),0,capY-.10,0);band.scale.z=.90;
    sphere('#f3e7dc',0,capY+.27,0,.095,.095,.095,.85);
   }else if(a.hat==='cap'){
    const dome=mesh(new THREE.SphereGeometry(.49,48,24,0,Math.PI*2,0,Math.PI*.52),mat('#86759a',.67),0,capY-.10,0);dome.scale.set(1,.66,.93);
    const brim=sphere('#6f6182',0,capY-.13,.42,.35,.035,.29,.7);brim.rotation.x=-.12;
    sphere('#cbb8d0',0,capY+.22,0,.035,.025,.035,.8);
   }else if(a.hat==='bucket'){
    const crown=mesh(new THREE.CylinderGeometry(.38,.46,.27,48,1),mat('#ddc1a1',.85),0,capY+.02,0);crown.scale.z=.88;
    const brim=mesh(new THREE.CylinderGeometry(.60,.59,.045,48),mat('#ceb093',.82),0,capY-.12,0);brim.scale.z=.87;
    const band=mesh(new THREE.CylinderGeometry(.465,.465,.055,48),mat('#a98278',.8),0,capY-.085,0);band.scale.z=.88;
   }
  }
  if(a.neck==='scarf'){
   const scarf=mesh(new THREE.TorusGeometry(.27,.10,16,48),mat('#c18c9b',.9),0,female?1.98:1.85,female?.20:.02);scarf.rotation.x=Math.PI/2;scarf.scale.set(1,.78,1);
   const end=sphere('#c18c9b',.17,female?1.70:1.57,female?.52:.29,.105,.30,.055,.9);end.rotation.z=.12;
   sphere('#dfb9c1',.17,female?1.48:1.35,female?.53:.30,.11,.065,.058,.9);
  }else if(a.neck==='necklace'){
   line([[-.28,1.95,.35],[-.25,1.75,.52],[0,1.58,.57],[.25,1.75,.52],[.28,1.95,.35]],'#d5ae65',.015,.65);
   sphere('#eccb81',0,1.57,.58,.055,.065,.02,.25,.7);
  }
  if(a.bag==='crossbody'){
   line([[-.30,1.92,.36],[-.18,1.68,.54],[.08,1.38,.57],[.37,1.05,.48]],'#aa765e',.025);
   const bag=sphere('#c99171',.39,1.00,.43,.23,.22,.10,.75);bag.rotation.z=.12;
   const flap=sphere('#e0b596',.39,1.06,.52,.22,.105,.035,.7);flap.rotation.z=.12;
   sphere('#d3ae70',.40,1.04,.56,.029,.029,.012,.25,.7);
  }
  requestRender();
 }
 holder.dataset.modelStatus='loading';new GLTFLoader().load('/assets/who-knows-avatar-test/'+state.gender+'.glb',gltf=>{
  const model=gltf.scene;if(disposed){disposeTree(model);return}const bounds=new THREE.Box3().setFromObject(model),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());if(!Number.isFinite(size.y)||size.y<=0){holder.dataset.modelStatus='error';return}
  // The source includes a flat generated plinth. Omit its bottom triangles in this preview.
  model.traverse(o=>{if(!o.isMesh||!o.geometry.index||!o.geometry.attributes.position)return;const g=o.geometry,pos=g.attributes.position,idx=g.index,keep=[],cut=bounds.min.y+size.y*(state.gender==='boy'?.010:.065);for(let i=0;i<idx.count;i+=3){const ai=idx.getX(i),bi=idx.getX(i+1),ci=idx.getX(i+2);if((pos.getY(ai)+pos.getY(bi)+pos.getY(ci))/3>=cut)keep.push(ai,bi,ci)}g.setIndex(keep)});
  const scale=3.1/size.y;model.scale.setScalar(scale);model.position.set(-center.x*scale,-bounds.min.y*scale+.04,-center.z*scale);avatar.add(model);holder.dataset.modelStatus='ready';renderAccessories();requestRender();
 },undefined,err=>{holder.dataset.modelStatus='error';const note=document.createElement('p');note.textContent='تعذّر تحميل المجسّم، حدّث الصفحة وحاول مرة ثانية.';holder.append(note);console.error('Preview model failed to load',err)});
 const resize=()=>{const w=holder.clientWidth||320,h=holder.clientHeight||500;renderer.setSize(w,h,false);const a=w/h;camera.left=-2.0*a;camera.right=2.0*a;camera.top=2.0;camera.bottom=-2.0;camera.updateProjectionMatrix();requestRender()};const observer=new ResizeObserver(resize);observer.observe(holder);resize();
 const down=e=>{dragging=true;lastX=e.clientX;renderer.domElement.setPointerCapture(e.pointerId)};const move=e=>{if(dragging){angle+=(e.clientX-lastX)*.012;lastX=e.clientX;requestRender()}};const up=()=>dragging=false;renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointermove',move);renderer.domElement.addEventListener('pointerup',up);renderer.domElement.addEventListener('pointercancel',up);
 requestRender();return {update:renderAccessories,turn(d){angle+=d;requestRender()},dispose(){disposed=true;cancelAnimationFrame(frame);observer.disconnect();disposeTree(avatar);renderer.dispose();renderer.domElement.remove()}};
}
