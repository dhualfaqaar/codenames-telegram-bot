// Removable loose covering over the original model's fused trousers.
import * as THREE from 'three';
export function makeLooseCover(parent){
 const group=new THREE.Group(),pos=[],indices=[],segments=96,rows=16;
 for(let j=0;j<=rows;j++)for(let i=0;i<=segments;i++){
  const t=j/rows,a=i/segments*Math.PI*2,pleat=Math.sin(a*8)*(.003+.008*t),x=.44+.18*t+pleat,z=.42+.16*t+pleat;
  pos.push(Math.sin(a)*x,1.32-1.08*t+Math.cos(a*8)*.006*t,Math.cos(a)*z-.015);
 }
 for(let j=0;j<rows;j++)for(let i=0;i<segments;i++){const a=j*(segments+1)+i,b=a+segments+1;indices.push(a,b,a+1,b,b+1,a+1)}
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));geometry.setIndex(indices);geometry.computeVertexNormals();
 const material=new THREE.MeshStandardMaterial({color:'#778fa2',roughness:.92,side:THREE.DoubleSide});group.add(new THREE.Mesh(geometry,material));parent.add(group);
 return {dispose(){parent.remove(group);geometry.dispose();material.dispose()}};
}
