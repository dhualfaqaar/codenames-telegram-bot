// Experimental separately removable skirt for static, normalized uploaded GLBs.
// A shell around the baked-on shorts, not recovery of the hidden base body.
import * as THREE from 'three';

export function makeTrialLooseSkirt(avatar,{color='#738da4'}={}) {
 const group=new THREE.Group();group.name='loose-skirt-trial';avatar.add(group);
 const material=new THREE.MeshStandardMaterial({color,roughness:.92,side:THREE.DoubleSide});
 const positions=[],uv=[],indices=[],sides=80,rows=16;
 for(let j=0;j<=rows;j++)for(let i=0;i<=sides;i++){
  const t=j/rows,angle=i/sides*Math.PI*2;
  const pleat=Math.sin(angle*12+0.2)*(.005+.025*t),spread=t*t*(3-2*t);
  const xRadius=.40+.22*spread+pleat,zRadius=.38+.19*spread+pleat;
  positions.push(Math.sin(angle)*xRadius,1.30-.75*t+.013*Math.cos(angle*12)*t,Math.cos(angle)*zRadius-.005);
  uv.push(i/sides,t);
 }
 for(let j=0;j<rows;j++)for(let i=0;i<sides;i++){
  const a=j*(sides+1)+i,b=a+sides+1;indices.push(a,b,a+1,b,b+1,a+1);
 }
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
 group.add(new THREE.Mesh(geometry,material));
 return {group,setColor(value){material.color.set(value)},dispose(){avatar.remove(group);geometry.dispose();material.dispose()}};
}
