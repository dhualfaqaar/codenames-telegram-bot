// Uploaded avatars in the existing test profile. Clothes are replaceable trial
// overlays: the original garment and covered body are fused in the source GLB.
import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {createTrialHair} from '../experiments/hair-fit-trial.js';
import {makeTrialLooseSkirt} from '../experiments/loose-skirt-trial.js';
import {createTrialClothes} from '../experiments/clothes-overlay-trial.js';
import {createTrialFootwear} from '../experiments/footwear-trial.js';
import {createNewAccessories} from './new-avatar-accessories.js';

export function createQualityAvatar(holder,gender,wardrobe,state,unlocked=()=>true){
 const scene=new THREE.Scene(),camera=new THREE.OrthographicCamera(-2,2,2,-2,.1,30);
 camera.position.set(0,1.60,8);camera.lookAt(0,1.60,0);
 const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.25));renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;holder.append(renderer.domElement);
 scene.add(new THREE.HemisphereLight(0xffffff,0xa09a9a,2.1));const light=new THREE.DirectionalLight(0xffffff,2);light.position.set(-3,3,4);scene.add(light);
 const avatar=new THREE.Group();scene.add(avatar);let model=null,hair=null,skirt=null,clothes=null,footwear=null,accessories=null,frame=0,angle=0,drag=null,disposed=false,last={};
 const draw=()=>{if(!disposed&&!frame)frame=requestAnimationFrame(()=>{frame=0;avatar.rotation.y=angle;renderer.render(scene,camera)})};
 const resize=()=>{const w=holder.clientWidth,h=holder.clientHeight;if(!w||!h||disposed)return;renderer.setSize(w,h,false);const height=3.55,width=height*w/h;camera.left=-width/2;camera.right=width/2;camera.top=height/2;camera.bottom=-height/2;camera.updateProjectionMatrix();draw()};
 const observer=new ResizeObserver(resize);observer.observe(holder);resize();
 function clean(root){root.traverse(o=>{o.geometry?.dispose();for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m){for(const t of Object.values(m))if(t?.isTexture)t.dispose();m.dispose()}})}
 function update(){if(disposed||!model||!hair)return;
  if(last.hair!==wardrobe.hair)hair.update(wardrobe.hair,'#543b32');
  if(last.top!==wardrobe.top||last.bottom!==wardrobe.bottom||last.color!==wardrobe.color)clothes.update(wardrobe);
  if(last.foot!==wardrobe.foot)footwear.update(wardrobe.foot);
  if(last.bottom!==wardrobe.bottom){skirt?.dispose();skirt=wardrobe.bottom==='loose'?makeTrialLooseSkirt(avatar,{color:'#8b9eb1'}):null}
  accessories?.update(Object.fromEntries(Object.entries(state.accessories||{}).map(([key,value])=>[key,unlocked(value)?value:'none'])));
  last={...wardrobe};draw();
 }
 renderer.domElement.addEventListener('pointerdown',e=>{drag=e.clientX;renderer.domElement.setPointerCapture(e.pointerId)});
 renderer.domElement.addEventListener('pointermove',e=>{if(drag===null)return;angle+=(e.clientX-drag)*.012;drag=e.clientX;draw()});
 renderer.domElement.addEventListener('pointerup',()=>{drag=null});renderer.domElement.addEventListener('pointercancel',()=>{drag=null});
 renderer.domElement.addEventListener('webglcontextlost',event=>{event.preventDefault();if(!disposed){holder.dataset.modelStatus='error';holder.textContent='توقف عرض الشخصية. افتح ملفك مرة ثانية.'}});
 new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load('/assets/who-knows-avatar-test/quality/models/'+gender+'-fast.glb?v=157',gltf=>{
  if(disposed){clean(gltf.scene);return}
  try{
   model=gltf.scene;model.rotation.y=-Math.PI/2;model.updateMatrixWorld(true);
   const bounds=new THREE.Box3().setFromObject(model),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3()),scale=3.1/size.y;
   if(!Number.isFinite(scale)||scale<=0)throw new Error('Invalid avatar bounds');
   model.scale.setScalar(scale);model.position.set(-center.x*scale,-bounds.min.y*scale,-center.z*scale);avatar.add(model);avatar.updateMatrixWorld(true);
   let body;model.traverse(o=>{if(o.isMesh&&!body)body=o});if(!body)throw new Error('Avatar mesh missing');
   clothes=createTrialClothes(avatar,body,gender);footwear=createTrialFootwear(avatar,body,gender,wardrobe.foot);hair=createTrialHair(avatar,{style:wardrobe.hair,color:'#543b32'});accessories=createNewAccessories(avatar,gender);update();
   holder.dataset.modelStatus='ready';holder.removeAttribute('aria-busy');holder.querySelector('.model-loading')?.remove();resize();
  }catch(error){if(!disposed){holder.dataset.modelStatus='error';holder.removeAttribute('aria-busy');holder.querySelector('.model-loading')?.remove();const msg=document.createElement('div');msg.className='model-loading';msg.textContent='تعذّر عرض الشخصية. افتح ملفك مرة ثانية.';holder.append(msg);console.error(error)}}
 },undefined,error=>{if(disposed)return;holder.dataset.modelStatus='error';holder.removeAttribute('aria-busy');const msg=holder.querySelector('.model-loading');if(msg)msg.textContent='تعذّر تحميل الشخصية. افتح ملفك مرة ثانية.';console.error(error)});
 return {update,dispose(){if(disposed)return;disposed=true;cancelAnimationFrame(frame);observer.disconnect();hair?.dispose();accessories?.dispose();skirt?.dispose();clothes?.dispose();footwear?.dispose();if(model){avatar.remove(model);clean(model)}renderer.dispose();renderer.domElement.remove()}};
}
