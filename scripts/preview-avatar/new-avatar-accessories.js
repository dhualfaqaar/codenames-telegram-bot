// Lightweight removable accessories for the uploaded, front-facing models.
import * as THREE from 'three';
export function createNewAccessories(parent,gender){
 const group=new THREE.Group();parent.add(group);
 const mat=(color,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness:.56,metalness});
 const put=(geo,color,x,y,z,sx=1,sy=1,sz=1)=>{const o=new THREE.Mesh(geo,mat(color));o.position.set(x,y,z);o.scale.set(sx,sy,sz);group.add(o);return o};
 const ball=(color,x,y,z,sx,sy,sz)=>put(new THREE.SphereGeometry(1,20,12),color,x,y,z,sx,sy,sz);
 const line=(color,points,r=.012)=>{const geo=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),30,r,8);put(geo,color,0,0,0)};
 function clear(){while(group.children.length){const o=group.children[0];group.remove(o);o.geometry.dispose();o.material.dispose()}}
 function update(selected={}){
  clear();const a=selected||{};
  if(a.glasses&&a.glasses!=='none'){
   const color=a.glasses==='sun'?'#51474e':'#8b664f';
   for(const x of [-.205,.205]){const ring=put(new THREE.TorusGeometry(1,.014,8,36),color,x,2.47,.482,.16,.124,1);if(a.glasses==='square')ring.scale.set(.17,.11,1);if(a.glasses==='sun')ball('#5d5059',x,2.47,.467,.14,.105,.009)}
   line(color,[[-.045,2.49,.49],[0,2.51,.5],[.045,2.49,.49]],.012);
  }
  const hat=a.hat;if(hat&&hat!=='none'){
   if(hat==='headphones'){line('#6f5d7e',[[-.50,2.54,0],[-.51,3.02,0],[0,3.34,0],[.51,3.02,0],[.50,2.54,0]],.032);for(const x of [-.54,.54])ball('#b09ab3',x,2.55,.02,.083,.13,.13)}
   else if(hat==='crown'){put(new THREE.CylinderGeometry(.34,.42,.23,32), '#dab96c',0,3.20,0);for(const x of [-.28,0,.28])ball('#f3d888',x,3.35,.2,.06,.10,.06)}
   else {const crown=ball(hat==='beanie'?'#b68094':'#c1aa91',0,3.10,-.06,.48,.20,.43);if(hat==='cap')ball('#b69aa8',0,2.99,.40,.36,.035,.27);else if(hat==='bucket')put(new THREE.CylinderGeometry(.59,.59,.045,32),'#c1aa91',0,2.97,-.05);else ball('#dec6ce',0,3.27,-.06,.06,.06,.06)}
  }
  if(a.hairpin&&a.hairpin!=='none')ball(a.hairpin==='star'?'#e8cb72':'#ce91aa',-.38,2.90,.39,.07,.045,.025);
  if(a.neck&&a.neck!=='none'){
   if(a.neck==='scarf'){ball('#b97c90',0,1.91,.23,.29,.075,.17);ball('#b97c90',.18,1.66,.32,.075,.21,.03)}
   else if(a.neck==='bowtie'){for(const x of [-.07,.07])ball('#80617f',x,1.91,.28,.075,.045,.023)}
   else {line('#d3b16c',[[-.20,1.96,.28],[-.10,1.78,.35],[0,1.72,.37],[.10,1.78,.35],[.20,1.96,.28]],.008);ball('#e0c785',0,1.72,.39,.025,.035,.014)}
  }
  if(a.wrist&&a.wrist!=='none'){const x=-.51,y=1.21;const band=put(new THREE.TorusGeometry(.062,.013,8,24),a.wrist==='watch'?'#806c80':'#d1b173',x,y,.11);band.rotation.x=.20;if(a.wrist==='watch')ball('#f6ece5',x,y,.14,.045,.045,.013)}
  if(a.bag&&a.bag!=='none'){const back=a.bag==='backpack';ball(back?'#ad849f':'#bd9479',back?0:.36,back?1.46:1.13,back?-.43:.30,back?.31:.18,back?.42:.16,.12);if(!back)line('#a67d70',[[-.31,1.92,.25],[0,1.60,.36],[.36,1.21,.34]],.019)}
 }
 return {update,dispose(){clear();parent.remove(group)}};
}
