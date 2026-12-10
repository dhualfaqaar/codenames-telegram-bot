import * as THREE from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshBVH, acceleratedRaycast} from 'three-mesh-bvh';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import {makeLooseCover} from './old-avatar-skirt.js';

export function createAvatar(holder,state,unlocked){
 const scene=new THREE.Scene(), camera=new THREE.OrthographicCamera(-2,2,2,-2,.1,100);camera.position.set(0,2.5,8);camera.lookAt(0,1.55,0);
 const renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance'});renderer.localClippingEnabled=true;renderer.setPixelRatio(Math.min(devicePixelRatio||1,1.5));renderer.setClearColor(0,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;holder.append(renderer.domElement);renderer.domElement.style.touchAction='none';
 scene.add(new THREE.HemisphereLight(0xfff8ef,0x947b79,1.65));const sun=new THREE.DirectionalLight(0xfff4e3,2);sun.position.set(-3,6,5);scene.add(sun);const fill=new THREE.DirectionalLight(0xece8ff,.8);fill.position.set(3,3,3);scene.add(fill);
 const avatar=new THREE.Group(),accessories=new THREE.Group();scene.add(avatar);avatar.add(accessories);let angle=-.10,dragging=false,lastX=0,disposed=false,frame=0,bodyModel=null,maskedHat=null,fitReady=false,fitWorker=null,fitTimer=0,skirt=null,skirtStyle=null;const bodyMaterials=[],shirtColors={rose:'#cf8caa',blue:'#7fa9c5',sage:'#8fae91',lilac:'#a896c6',cream:'#dfc59a',charcoal:'#535763'},shirtTint={value:new THREE.Color()},shirtStrength={value:0},hairTint={value:new THREE.Color()},hairStrength={value:0},hatClip=new THREE.Plane(new THREE.Vector3(0,-1,0),2.83);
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
  const tint=shirtColors[state.topColor];shirtStrength.value=tint?1:0;if(tint)shirtTint.value.set(tint);
  const shades={chestnut:'#794d39',dark:'#2e2524'};hairStrength.value=shades[state.hairShade]?1:0;if(hairStrength.value)hairTint.value.set(shades[state.hairShade]);
  if(bodyModel&&skirtStyle!==state.bottomCover){skirt?.dispose();skirt=state.bottomCover==='loose'?makeLooseCover(avatar):null;skirtStyle=state.bottomCover}
  while(accessories.children.length){const c=accessories.children[0];accessories.remove(c);disposeTree(c)}
  if(!bodyModel||!fitReady){requestRender();return}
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
   // Front chain rests on the garment; both ends pass over the shoulders and
   // continue around the back rather than ending as a floating front-only arc.
   const endY=female?1.96:1.88,points=[];for(let i=0;i<=20;i++){const x=-.17+i*.34/20,y=endY-.21*(1-Math.pow(x/.17,2));points.push([x,y])}fittedLine(points,'#d2ad6e',.006,.65,.015);
   for(const side of [-1,1]){const x=side*.17,f=frontSurface(x,endY)??.30,b=backSurface(x,endY)??-.25;line([[x,endY,f+.015],[x,endY+.008,f*.55],[x,endY+.01,0],[x,endY+.008,b*.55],[x,endY,b-.015]],'#d2ad6e',.006,.65)}
   const rear=[];for(let i=0;i<=16;i++){const x=-.17+i*.34/16,y=endY-.02*(1-Math.pow(x/.17,2));rear.push([x,y,(backSurface(x,y)??-.25)-.015])}line(rear,'#d2ad6e',.006,.65);
   const y=endY-.21,z=(frontSurface(0,y)??.33)+.025;sphere('#e6c98c',0,y,z,.028,.039,.012,.26,.65);
  }
  if(a.neck==='bowtie'){
   const y=female?1.95:1.84,z=(frontSurface(0,y)??.32)+.04;
   const left=sphere('#86687f',-.066,y,z,.077,.048,.025,.7);left.rotation.z=.2;const right=sphere('#86687f',.066,y,z,.077,.048,.025,.7);right.rotation.z=-.2;sphere('#bf9bab',0,y,z+.022,.026,.03,.017,.6);
  }
  if(a.wrist&&a.wrist!=='none'){
   const x=female?-.55:-.52,y=female?1.18:1.00,front=frontSurface(x,y),back=backSurface(x,y);
   // Back rays can hit the torso behind the arm: constrain the loop to the
   // wrist, using the front hit as anchor instead of spanning the whole body.
   const depth=front!==null&&back!==null?THREE.MathUtils.clamp((front-back)/2+.008,.065,.105):.085,z=front!==null?front-depth+.008:0;
   const ring=mesh(new THREE.TorusGeometry(1,.12,12,48),mat(a.wrist==='watch'?'#786071':'#d3ac70',.45,.35),x,y,z);ring.rotation.x=Math.PI/2;ring.scale.set(.085,depth,.055);
   if(a.wrist==='watch'){const faceZ=(front??.1)+(female?.012:-.028);sphere('#a88796',x,y,faceZ,.062,.065,.018,.4,.3);sphere('#f2e6de',x,y,faceZ+.014,.047,.05,.01,.45);line([[x,y,faceZ+.026],[x,y+.025,faceZ+.026]],'#6b5860',.003);line([[x,y,faceZ+.026],[x+.02,y-.009,faceZ+.026]],'#6b5860',.003)}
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
 holder.dataset.modelStatus='loading';new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).load('/assets/who-knows-avatar-test/'+state.gender+'.glb?v=149',gltf=>{
  const model=gltf.scene;if(disposed){disposeTree(model);return}const bounds=new THREE.Box3().setFromObject(model),size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());if(!Number.isFinite(size.y)||size.y<=0){holder.dataset.modelStatus='error';return}
  // The source includes a flat generated plinth. Omit its bottom triangles in this preview.
  model.traverse(o=>{if(!o.isMesh||!o.geometry.index||!o.geometry.attributes.position)return;const g=o.geometry,pos=g.attributes.position,idx=g.index,keep=[],cut=bounds.min.y+size.y*(state.gender==='boy'?.010:.055),e=o.matrixWorld.elements,y=k=>e[1]*pos.getX(k)+e[5]*pos.getY(k)+e[9]*pos.getZ(k)+e[13];for(let i=0;i<idx.count;i+=3){const ai=idx.getX(i),bi=idx.getX(i+1),ci=idx.getX(i+2),mid=(y(ai)+y(bi)+y(ci))/3;if(mid>=cut)keep.push(ai,bi,ci)}g.setIndex(keep);for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m)bodyMaterials.push(m)});
  // The garment is baked into the single mesh. Tint only the sweater's light
  // fabric in avatar-local coordinates; preserve the original texture/details.
  const scale=3.1/size.y;
  model.traverse(o=>{if(!o.isMesh||!o.geometry.attributes.position)return;
   const pos=o.geometry.attributes.position,coordinates=new Float32Array(pos.count*3),point=new THREE.Vector3();
   for(let i=0;i<pos.count;i++){point.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld);coordinates[i*3]=(point.x-center.x)*scale;coordinates[i*3+1]=(point.y-bounds.min.y)*scale+.04;coordinates[i*3+2]=(point.z-center.z)*scale}
   o.geometry.setAttribute('avatarCoord',new THREE.BufferAttribute(coordinates,3));
   for(const material of (Array.isArray(o.material)?o.material:[o.material]))if(material){material.onBeforeCompile=shader=>{
    shader.uniforms.shirtTint=shirtTint;shader.uniforms.shirtStrength=shirtStrength;shader.uniforms.hairTint=hairTint;shader.uniforms.hairStrength=hairStrength;
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nattribute vec3 avatarCoord; varying vec3 vAvatarCoord;').replace('#include <begin_vertex>','#include <begin_vertex>\nvAvatarCoord = avatarCoord;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vAvatarCoord; uniform vec3 shirtTint; uniform float shirtStrength; uniform vec3 hairTint; uniform float hairStrength;').replace('#include <map_fragment>',`#include <map_fragment>
float fabricLight = min(min(diffuseColor.r,diffuseColor.g),diffuseColor.b);
float shirtRegion = step(${state.gender==='girl'?'1.24':'1.13'},vAvatarCoord.y) * step(vAvatarCoord.y,${state.gender==='girl'?'1.99':'1.94'});
float whiteFabric = smoothstep(0.17,0.28,fabricLight);
float brightness = dot(diffuseColor.rgb,vec3(0.299,0.587,0.114));
diffuseColor.rgb = mix(diffuseColor.rgb, shirtTint * brightness * 1.2, shirtStrength * shirtRegion * whiteFabric);
float hairRegion = smoothstep(2.69,2.77,vAvatarCoord.y) * (1.0-smoothstep(0.46,0.57,brightness));
diffuseColor.rgb = mix(diffuseColor.rgb,hairTint * brightness * 2.4,hairStrength * hairRegion * .85);`);
   };material.customProgramCacheKey=()=>`avatar-shirt-${state.gender}`;material.needsUpdate=true}
  });
  model.scale.setScalar(scale);model.position.set(-center.x*scale,-bounds.min.y*scale+.04,-center.z*scale);avatar.add(model);bodyModel=model;
  if(state.gender==='girl'){
   // The generated plinth intersects the original soles. Add small rounded soles
   // beneath the retained shoe uppers rather than cutting off more of the feet.
   const shoes=new THREE.Group();for(const x of [-.22,.22]){const sole=new THREE.Mesh(new THREE.SphereGeometry(1,40,24),new THREE.MeshStandardMaterial({color:'#d4cec5',roughness:.82}));sole.position.set(x,.193,.135);sole.scale.set(.142,.033,.245);shoes.add(sole);const seam=new THREE.Mesh(new THREE.TorusGeometry(1,.012,8,48),new THREE.MeshStandardMaterial({color:'#d7d3ce',roughness:.85}));seam.position.set(x,.218,.135);seam.rotation.x=Math.PI/2;seam.scale.set(.14,.239,1);shoes.add(seam)}avatar.add(shoes);
  }
  // Paint the character before the heavier accessory fitting index is ready.
  holder.dataset.modelStatus='ready';holder.dataset.fitStatus='loading';renderAccessories();holder.removeAttribute('aria-busy');holder.querySelector('.model-loading')?.remove();requestRender();
  requestAnimationFrame(()=>{if(disposed)return;setTimeout(()=>{if(disposed)return;
  const targets=[];model.traverse(o=>{if(o.isMesh&&o.geometry.index&&o.geometry.attributes.position)targets.push(o)});
  const done=()=>{if(disposed)return;fitReady=true;holder.dataset.fitStatus='ready';renderAccessories();holder.dispatchEvent(new Event('avatar-fit-ready'))};
  const fallback=()=>{if(disposed)return;holder.dataset.fitMethod='fallback';for(const o of targets)if(!o.geometry.boundsTree){o.geometry.boundsTree=new MeshBVH(o.geometry);o.raycast=acceleratedRaycast}done()};
  // A worker keeps the main thread responsive while preparing raycasting.
  if(targets.length!==1||typeof Worker==='undefined'){fitTimer=setTimeout(fallback,0);return}
  const target=targets[0],geometry=target.geometry,pos=geometry.attributes.position;
  try{
   fitWorker=new Worker('/assets/who-knows-avatar-test/bvh-worker.js?v=149');
   const values=new Float32Array(pos.count*3);for(let i=0;i<pos.count;i++){values[i*3]=pos.getX(i);values[i*3+1]=pos.getY(i);values[i*3+2]=pos.getZ(i)}
   const indices=geometry.index.array.slice();
   const fail=()=>{if(fitWorker){fitWorker.terminate();fitWorker=null}clearTimeout(fitTimer);fitTimer=setTimeout(fallback,0)};
   fitWorker.onmessage=event=>{if(disposed)return;if(!event.data?.ok){fail();return}try{geometry.boundsTree=MeshBVH.deserialize(event.data.data,geometry,{setIndex:false});holder.dataset.fitMethod='worker';target.raycast=acceleratedRaycast;fitWorker.terminate();fitWorker=null;clearTimeout(fitTimer);done()}catch{fail()}};
   fitWorker.onerror=event=>{event.preventDefault();fail()};fitTimer=setTimeout(fail,15000);
   fitWorker.postMessage({positions:values,indices},[values.buffer,indices.buffer]);
  }catch{if(fitWorker){fitWorker.terminate();fitWorker=null}fitTimer=setTimeout(fallback,0)}
  },0)});
 },undefined,err=>{if(disposed)return;holder.dataset.modelStatus='error';holder.removeAttribute('aria-busy');holder.querySelector('.model-loading')?.remove();const note=document.createElement('p');note.textContent='تعذّر تحميل المجسّم، حدّث الصفحة وحاول مرة ثانية.';holder.append(note);console.error('Preview model failed to load',err)});
 const resize=()=>{const w=holder.clientWidth||320,h=holder.clientHeight||500;renderer.setSize(w,h,false);const a=w/h;camera.left=-2.0*a;camera.right=2.0*a;camera.top=2.0;camera.bottom=-2.0;camera.updateProjectionMatrix();requestRender()};const observer=new ResizeObserver(resize);observer.observe(holder);resize();
 const down=e=>{dragging=true;lastX=e.clientX;renderer.domElement.setPointerCapture(e.pointerId)};const move=e=>{if(dragging){angle+=(e.clientX-lastX)*.012;lastX=e.clientX;requestRender()}};const up=()=>dragging=false;renderer.domElement.addEventListener('pointerdown',down);renderer.domElement.addEventListener('pointermove',move);renderer.domElement.addEventListener('pointerup',up);renderer.domElement.addEventListener('pointercancel',up);
 requestRender();return {update:renderAccessories,turn(d){angle+=d;requestRender()},dispose(){disposed=true;clearTimeout(fitTimer);if(fitWorker)fitWorker.terminate();cancelAnimationFrame(frame);observer.disconnect();skirt?.dispose();disposeTree(avatar);renderer.dispose();renderer.domElement.remove()}};
}

export {createQualityAvatar} from './quality-avatar-engine.js';
