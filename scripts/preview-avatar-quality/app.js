// Isolated test-bot prototype. Original vest and shorts remain fused to the body.
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {createTrialHair} from '../experiments/hair-fit-trial.js';
import {makeTrialLooseSkirt} from '../experiments/loose-skirt-trial.js';
import {createTrialFootwear} from '../experiments/footwear-trial.js';
import {createTrialClothes} from '../experiments/clothes-overlay-trial.js';

const root=new URL('.',location.href).pathname.replace(/\/$/,'');
const view=document.querySelector('#view'),room=document.querySelector('#room'),drawer=document.querySelector('#drawer'),loading=document.querySelector('#loading');
let renderer;try{renderer=new THREE.WebGLRenderer({alpha:true,antialias:true})}catch(error){loading.textContent='تعذّر عرض الشخصية على جهازك. أغلقها وحاول من جديد.';throw error}renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.25));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;view.append(renderer.domElement);renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();loading.hidden=false;loading.textContent='توقف عرض الشخصية. أغلقها وافتحها من جديد.'});
const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-2,2,2,-2,.1,30);camera.position.set(0,1.60,8);camera.lookAt(0,1.60,0);scene.add(new THREE.HemisphereLight(0xffffff,0xa09a9a,2.1));const light=new THREE.DirectionalLight(0xffffff,2);light.position.set(-3,3,4);scene.add(light);
const avatar=new THREE.Group();scene.add(avatar);
const allowed={hair:['short','bob','long','none'],top:['original','short','long'],bottom:['original','loose','trousers'],foot:['sandals','shoes','boots'],color:['blue','rose','sage','dark']};
let model=null,hair=null,skirt=null,clothes=null,footwear=null,gender='girl',state={},request=0,angle=0,drag=null,frame=0;
const draw=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;avatar.rotation.y=angle;renderer.render(scene,camera)})};
function resize(){const w=view.clientWidth,h=view.clientHeight;if(!w||!h)return;renderer.setSize(w,h,false);const height=3.55,width=height*w/h;camera.left=-width/2;camera.right=width/2;camera.top=height/2;camera.bottom=-height/2;camera.updateProjectionMatrix();draw()}
new ResizeObserver(resize).observe(view);
function cleanTree(rootNode){rootNode.traverse(o=>{o.geometry?.dispose();for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m){for(const t of Object.values(m))if(t?.isTexture)t.dispose();m.dispose()}})}
const key=name=>'who-quality-wardrobe-v2:'+name;
function readState(name){
 const defaults={hair:name==='girl'?'long':'short',top:'original',bottom:name==='girl'?'loose':'original',foot:'sandals',color:'blue'};let saved={};try{const current=localStorage.getItem(key(name));saved=JSON.parse(current||localStorage.getItem('who-quality-wardrobe-v1:'+name)||'{}')||{};if(!current&&name==='girl'&&saved.bottom==='original')saved.bottom='loose'}catch{}
 for(const slot of Object.keys(allowed))if(allowed[slot].includes(saved[slot]))defaults[slot]=saved[slot];return defaults;
}
function saveState(){try{localStorage.setItem(key(gender),JSON.stringify(state))}catch{}}
function apply(){
 if(!model)return;
 hair.update(state.hair,'#543b32');clothes.update({top:state.top,bottom:state.bottom,color:state.color});footwear.update(state.foot);
 skirt?.dispose();skirt=state.bottom==='loose'?makeTrialLooseSkirt(avatar,{color:'#8b9eb1'}):null;
 for(const slot of Object.keys(allowed))for(const b of document.querySelectorAll(`[data-${slot}]`))b.setAttribute('aria-pressed',String(b.dataset[slot]===state[slot]));
 saveState();draw();
}
function roomImages(){const normal=document.querySelector('#normal'),wide=document.querySelector('#wide');normal.style.backgroundImage=`url('${root}/assets/room-${gender}.webp')`;wide.classList.remove('ready');wide.style.backgroundImage='';const selected=gender,img=new Image();img.onload=()=>{if(gender!==selected)return;wide.style.backgroundImage=`url('${img.src}')`;wide.classList.add('ready')};img.src=`${root}/assets/room-${gender}-wide.webp`}
function release(){hair?.dispose();hair=null;skirt?.dispose();skirt=null;clothes?.dispose();clothes=null;footwear?.dispose();footwear=null;if(model){avatar.remove(model);cleanTree(model);model=null}}
async function load(next){
 const token=++request;release();gender=next;state=readState(next);angle=0;draw();loading.hidden=false;loading.textContent='دا نحمّل الشخصية…';
 for(const b of document.querySelectorAll('[data-gender]'))b.classList.toggle('active',b.dataset.gender===gender);roomImages();
 try{
  const gltf=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).loadAsync(root+'/models/'+next+'.glb');
  if(token!==request){cleanTree(gltf.scene);return}model=gltf.scene;model.rotation.y=-Math.PI/2;model.updateMatrixWorld(true);
  const box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3()),scale=3.1/size.y;
  if(!Number.isFinite(scale)||scale<=0)throw new Error('Invalid model bounds');
  model.scale.setScalar(scale);model.position.set(-center.x*scale,-box.min.y*scale,-center.z*scale);avatar.add(model);avatar.updateMatrixWorld(true);
  let body;model.traverse(o=>{if(o.isMesh&&!body)body=o});if(!body)throw new Error('Avatar mesh missing');
  clothes=createTrialClothes(avatar,body,gender);footwear=createTrialFootwear(avatar,body,gender,state.foot);hair=createTrialHair(avatar,{style:state.hair,color:'#543b32'});
  loading.hidden=true;apply();resize();
 }catch(e){if(token===request){release();draw();loading.hidden=false;loading.textContent='تعذّر تحميل المجسم. حدّث المعاينة وحاول مرة ثانية.';console.error(e)}}
}
function selectTab(name){for(const tab of document.querySelectorAll('[data-tab]'))tab.setAttribute('aria-selected',String(tab.dataset.tab===name));for(const panel of document.querySelectorAll('[data-panel]'))panel.hidden=panel.dataset.panel!==name}
document.querySelectorAll('[data-tab]').forEach(tab=>tab.onclick=()=>selectTab(tab.dataset.tab));selectTab('top');
const previous=document.querySelector('#previous');if(window.parent!==window){previous.hidden=false;previous.onclick=()=>window.parent.postMessage({type:'avatar-return-previous'},location.origin)}
function setOpen(open){drawer.hidden=!open;room.classList.toggle('editing',open);document.querySelector('#customize').setAttribute('aria-expanded',String(open));if(window.parent!==window)window.parent.postMessage({type:'avatar-drawer-state',open},location.origin);requestAnimationFrame(resize)}
window.addEventListener('message',event=>{if(event.origin===location.origin&&event.source===window.parent&&event.data?.type==='avatar-close-drawer')setOpen(false)});
document.querySelector('#customize').onclick=()=>setOpen(drawer.hidden);document.querySelector('#close').onclick=()=>setOpen(false);
document.querySelectorAll('[data-gender]').forEach(b=>b.onclick=()=>load(b.dataset.gender));
for(const slot of Object.keys(allowed))document.querySelectorAll(`[data-${slot}]`).forEach(b=>b.onclick=()=>{if(allowed[slot].includes(b.dataset[slot])){state[slot]=b.dataset[slot];apply()}});
view.addEventListener('pointerdown',e=>{drag=e.clientX;view.setPointerCapture(e.pointerId)});view.addEventListener('pointermove',e=>{if(drag===null)return;angle+=(e.clientX-drag)*.012;drag=e.clientX;draw()});view.addEventListener('pointerup',()=>{drag=null});view.addEventListener('pointercancel',()=>{drag=null});
setOpen(true);load(new URLSearchParams(location.search).get('gender')==='boy'?'boy':'girl');
