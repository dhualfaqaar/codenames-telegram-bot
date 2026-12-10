// Replaceable 3D hairstyle study for the new reference models. Experimental:
// this is not integrated into the published avatar or production bundle.
import * as THREE from 'three';

export function createTrialHair(parent,{style='short',color='#523932'}={}){
 const group=new THREE.Group();group.name='hair-trial';parent.add(group);
 const base=new THREE.Color(color),hairMaterial=new THREE.MeshStandardMaterial({color:base,roughness:.9,side:THREE.DoubleSide}),strandMaterial=new THREE.MeshStandardMaterial({color:base.clone().multiplyScalar(.77),roughness:.96});
 function shell(style){
  const latitude=30,longitude=64,positions=[],uv=[],indices=[];
  // A rounded scalp follows the head instead of ending as a horizontal helmet.
  // At the front it stops above the eyebrows; it extends lower at the back.
  for(let j=0;j<=latitude;j++)for(let i=0;i<=longitude;i++){
   const phi=i/longitude*Math.PI*2,front=Math.cos(phi),frontWeight=THREE.MathUtils.smoothstep(front,-.55,.65);
   let fringe=.06*Math.pow(Math.max(front,0),4)*(.5+.5*Math.cos(phi*5+.8));
   if(style==='short')fringe*=.8;
   const swept=.26*Math.sin(phi*1.3+.5);const max=THREE.MathUtils.lerp(2.12,1.17+swept,frontWeight)+fringe,theta=j/latitude*max;
   const ring=Math.sin(theta);positions.push(.492*ring*Math.sin(phi),2.64+.50*Math.cos(theta),-.05+.59*ring*Math.cos(phi));uv.push(i/longitude,j/latitude);
  }
  for(let j=0;j<latitude;j++)for(let i=0;i<longitude;i++){const a=j*(longitude+1)+i,b=a+longitude+1;indices.push(a,a+1,b,b,a+1,b+1)}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();return geo;
 }
 function curtain(style){
  const cols=48,rows=20,pos=[],indices=[],uv=[],long=style==='long';
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
   const t=j/rows,phi=1.15+(Math.PI*2-2.30)*i/cols;
   const y=2.73-(long?.89:.46)*t + .06*Math.cos(phi*3+.7)*t;
   const width=.49+(long?.045:.028)*t+.022*Math.sin(t*8+phi*2)*t,depth=.56-(long?.035:.045)*t+.024*Math.sin(t*7+phi*2)*t;
   pos.push(width*Math.sin(phi),y,-.09+depth*Math.cos(phi));uv.push(i/cols,t);
  }
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){const a=j*(cols+1)+i,b=a+cols+1;indices.push(a,a+1,b,b,a+1,b+1)}
  const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();return geometry;
 }
 function clear(){for(const child of [...group.children]){group.remove(child);child.geometry?.dispose()}}
 function update(nextStyle=style,nextColor=color){
  style=nextStyle;color=nextColor;base.set(color);hairMaterial.color.copy(base);strandMaterial.color.copy(base).multiplyScalar(.77);clear();
  if(style==='none')return;
  const scalp=new THREE.Mesh(shell(style),hairMaterial);scalp.name='scalp';group.add(scalp);
  if(style==='long'||style==='bob'){const fall=new THREE.Mesh(curtain(style),hairMaterial);fall.name='hair-fall';group.add(fall)}
  // Broad swept locks interrupt the straight fringe and round the cheeks.
  const lock=(points,r,color=hairMaterial)=>{const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));const mesh=new THREE.Mesh(new THREE.TubeGeometry(curve,20,r,10),color);group.add(mesh)};
  for(const side of [-1,1]){lock([[side*.40,2.84,.25],[side*.48,2.66,.24],[side*.50,2.44,.23],[side*.47,style==='long'?2.20:2.33,.21]],.05);}
  lock([[-.35,2.95,.31],[-.16,2.85,.43],[.05,2.83,.45],[.25,2.86,.38]],.035);
  lock([[-.19,3.01,.28],[-.02,2.93,.35],[.17,2.90,.37],[.35,2.95,.28]],.024);
  if(style==='curly')for(let i=0;i<11;i++){const phi=i*Math.PI*2/11;const curl=new THREE.Mesh(new THREE.SphereGeometry(.075,18,12),hairMaterial);curl.name='curl';curl.position.set(Math.sin(phi)*.37,2.95+Math.cos(phi*3)*.02,Math.cos(phi)*.38);group.add(curl)}
 }
 update();return {group,update,dispose(){clear();hairMaterial.dispose();strandMaterial.dispose();parent.remove(group)}};
}
