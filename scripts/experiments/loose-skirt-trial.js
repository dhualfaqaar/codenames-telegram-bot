// Experimental separately removable skirt for static, normalized uploaded GLBs.
// A shell around the baked-on shorts, not recovery of the hidden base body.
import * as THREE from 'three';

export function makeTrialLooseSkirt(avatar,{color='#738da4'}={}) {
 const group=new THREE.Group();group.name='loose-skirt-trial';avatar.add(group);
 const material=new THREE.MeshStandardMaterial({color,roughness:.92,side:THREE.DoubleSide});
 const positions=[],uv=[],indices=[],sides=80,rows=16;
 for(let j=0;j<=rows;j++)for(let i=0;i<=sides;i++){
  const t=j/rows,angle=i/sides*Math.PI*2;
  const pleat=Math.sin(angle*8+0.2)*(.004+.012*t),spread=t*t*(3-2*t);
  const xRadius=.405+.085*spread+pleat,zRadius=.39+.02*spread+pleat;
  positions.push(Math.sin(angle)*xRadius,1.245-.52*t+.008*Math.cos(angle*8)*t,Math.cos(angle)*zRadius-.005);
  uv.push(i/sides,t);
 }
 for(let j=0;j<rows;j++)for(let i=0;i<sides;i++){
  const a=j*(sides+1)+i,b=a+sides+1;indices.push(a,b,a+1,b,b+1,a+1);
 }
 const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(indices);geometry.computeVertexNormals();
 group.add(new THREE.Mesh(geometry,material));
 return {group,setColor(value){material.color.set(value)},dispose(){avatar.remove(group);geometry.dispose();material.dispose()}};
}
