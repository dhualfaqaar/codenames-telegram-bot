// One continuous, replaceable hair shell for the uploaded static avatars.
// The same surface extends from crown to the back and sides: no second
// curtain mesh intersecting the scalp when switching to long hair.
import * as THREE from 'three';

export function createTrialHair(parent,{style='short',color='#523932'}={}){
 const group=new THREE.Group();group.name='hair';parent.add(group);
 const material=new THREE.MeshStandardMaterial({color,roughness:.75,side:THREE.DoubleSide});
 let mesh=null;
 function geometry(style){
  const columns=128,rows=48,points=[],indices=[];
  const long=style==='long',bob=style==='bob',curly=style==='curly';
  for(let j=0;j<=rows;j++)for(let i=0;i<=columns;i++){
   const t=j/rows,phi=i/columns*Math.PI*2,front=Math.cos(phi),side=Math.abs(Math.sin(phi));
   // No bangs cover the eyes. The hairline sweeps to the left, following the
   // forehead; the lower outline is made on this same mesh.
   const hairline=1.17+.115*Math.sin(phi)+.04*Math.cos(2*phi);
   const rear=THREE.MathUtils.smoothstep(-front,-.4,-.12);
   const maxTheta=THREE.MathUtils.lerp(hairline,curly?2.15:long?2.45:bob?2.24:1.93,rear);
   const theta=t*maxTheta;
   const flow=(long?.53:bob?.11:0)*Math.pow(t,4)*rear;
   const waves=(curly?.026:long?.015:.009)*Math.sin(phi*(curly?18:10)+t*13)*Math.sin(Math.PI*t);
   const radius=1+waves;
   const ring=Math.sin(Math.min(theta,1.56));
   const x=.505*ring*Math.sin(phi)*radius;
   const y=2.64+.515*Math.cos(theta)-flow+.014*Math.sin(phi*6)*t*t*rear;
   const z=-.055+.595*ring*Math.cos(phi)*radius;
   points.push(x,y,z);
  }
  for(let j=0;j<rows;j++)for(let i=0;i<columns;i++){
   const a=j*(columns+1)+i,b=a+columns+1;indices.push(a,a+1,b,b,a+1,b+1);
  }
  const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));geo.setIndex(indices);geo.computeVertexNormals();return geo;
 }
 function update(nextStyle=style,nextColor=color){
  style=nextStyle;color=nextColor;material.color.set(color);
  if(mesh){group.remove(mesh);mesh.geometry.dispose();mesh=null}
  if(style==='none')return;
  mesh=new THREE.Mesh(geometry(style),material);mesh.name='hair-shell';group.add(mesh);
 }
 update();return {group,update,dispose(){if(mesh)mesh.geometry.dispose();material.dispose();parent.remove(group)}};
}
