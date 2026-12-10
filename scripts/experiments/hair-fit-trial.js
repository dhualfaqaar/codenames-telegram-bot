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
   let fringe=.10*Math.pow(Math.max(front,0),4)*(.5+.5*Math.cos(phi*5+.8));
   if(style==='short')fringe*=.8;
   const max=THREE.MathUtils.lerp(2.15,1.20,frontWeight)+fringe,theta=j/latitude*max;
   const ring=Math.sin(theta);positions.push(.492*ring*Math.sin(phi),2.64+.50*Math.cos(theta),-.05+.59*ring*Math.cos(phi));uv.push(i/longitude,j/latitude);
  }
  for(let j=0;j<latitude;j++)for(let i=0;i<longitude;i++){const a=j*(longitude+1)+i,b=a+longitude+1;indices.push(a,a+1,b,b,a+1,b+1)}
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geo.setIndex(indices);geo.computeVertexNormals();return geo;
 }
 function curtain(style){
  const cols=48,rows=20,pos=[],indices=[],uv=[],long=style==='long';
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
   const t=j/rows,phi=1.15+(Math.PI*2-2.30)*i/cols;
   const y=2.73-(long?.89:.46)*t + .035*Math.cos(phi*4)*t;
   const width=.49+(long?.035:.015)*t,depth=.56-(long?.035:.045)*t;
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
  // Fine curved locks add direction without using detached balls for fringe.
  for(let k=-3;k<=3;k++){
   const phi=k*.19,points=[];
   for(let j=0;j<=12;j++){const theta=.18+j*.077,angle=phi+.16*(1-j/12),s=Math.sin(theta);points.push(new THREE.Vector3(.496*s*Math.sin(angle),2.64+.504*Math.cos(theta),-.05+.594*s*Math.cos(angle)))}
   const strand=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points),24,.003,5,false),strandMaterial);strand.name='strand';group.add(strand);
  }
  if(style==='curly')for(let i=0;i<11;i++){const phi=i*Math.PI*2/11;const curl=new THREE.Mesh(new THREE.SphereGeometry(.075,18,12),hairMaterial);curl.name='curl';curl.position.set(Math.sin(phi)*.37,2.95+Math.cos(phi*3)*.02,Math.cos(phi)*.38);group.add(curl)}
 }
 update();return {group,update,dispose(){clear();hairMaterial.dispose();strandMaterial.dispose();parent.remove(group)}};
}
