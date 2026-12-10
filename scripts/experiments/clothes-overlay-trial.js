// Replaceable *overlay meshes* for static uploaded avatars, not a recovered
// body mesh. The original vest and shorts remain fused under these patches.
import * as THREE from 'three';

export function createTrialClothes(avatar, source, gender) {
  avatar.updateMatrixWorld(true);
  const group=new THREE.Group();group.name='clothes-overlays';avatar.add(group);
  const input=source.geometry, pos=input.getAttribute('position'), normal=input.getAttribute('normal'), uv=input.getAttribute('uv'), index=input.index;
  const transform=new THREE.Matrix4().copy(avatar.matrixWorld).invert().multiply(source.matrixWorld), nm=new THREE.Matrix3().getNormalMatrix(transform), p=new THREE.Vector3(),n=new THREE.Vector3();
  const positions=new Float32Array(pos.count*3),normals=new Float32Array(pos.count*3),uvs=new Float32Array(pos.count*2),pale=new Uint8Array(pos.count);
  const original=Array.isArray(source.material)?source.material[0]:source.material,image=original.map?.image;let pixels,w=0,h=0;
  if(image){try{const canvas=document.createElement('canvas');w=image.width;h=image.height;canvas.width=w;canvas.height=h;const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(image,0,0);pixels=ctx.getImageData(0,0,w,h).data}catch{}}
  for(let i=0;i<pos.count;i++){
    p.fromBufferAttribute(pos,i).applyMatrix4(transform);n.fromBufferAttribute(normal,i).applyMatrix3(nm).normalize();
    positions.set([p.x+n.x*.009,p.y+n.y*.009,p.z+n.z*.009],i*3);normals.set([n.x,n.y,n.z],i*3);
    if(uv){const u=uv.getX(i),v=uv.getY(i);uvs.set([u,v],i*2);if(pixels){const x=Math.min(w-1,Math.max(0,Math.floor((u-Math.floor(u))*w))),y=Math.min(h-1,Math.max(0,Math.floor((v-Math.floor(v))*h))),j=(y*w+x)*4,r=pixels[j],g=pixels[j+1],b=pixels[j+2];pale[i]=r>65&&(r-g)<42&&(g-b)<43?1:0}}
  }
  const indices={top:[],shortSleeves:[],longSleeves:[],bottom:[],legs:[]};
  const at=i=>index?index.getX(i):i,count=index?index.count:pos.count;
  for(let i=0;i+2<count;i+=3){const a=at(i),b=at(i+1),c=at(i+2),x=(positions[a*3]+positions[b*3]+positions[c*3])/3,y=(positions[a*3+1]+positions[b*3+1]+positions[c*3+1])/3,ax=Math.abs(x),light=pale[a]+pale[b]+pale[c]>=2;let key;
    if(y>=1.15&&y<=1.99&&ax<(y>=1.78?.44:.36))key='top';
    else if(y>=.72&&y<1.17&&ax<.44&&(light||(y>=.76&&ax<.37)))key='bottom';
    else if(y>=1.55&&y<1.98&&ax>=.32&&ax<.60)key='shortSleeves';
    else if(y>=1.13&&y<1.55&&ax>=.36&&ax<.72)key='longSleeves';
    else if(y>=.23&&y<.77&&ax<.43)key='legs';
    if(key)indices[key].push(a,b,c);
  }
  const sharedPos=new THREE.BufferAttribute(positions,3),sharedNormal=new THREE.BufferAttribute(normals,3),sharedUv=new THREE.BufferAttribute(uvs,2),geometries={};
  for(const [name,values] of Object.entries(indices)){const g=new THREE.BufferGeometry();g.setAttribute('position',sharedPos);g.setAttribute('normal',sharedNormal);g.setAttribute('uv',sharedUv);g.setIndex(values);geometries[name]=g}
  const colors={blue:'#83aeca',rose:'#ce91aa',sage:'#94b09a',dark:'#65718d'};
  function clear(){while(group.children.length){const o=group.children[0];group.remove(o);if(o.userData.decor)o.geometry.dispose();o.material.dispose()}}
  function patch(name,color){if(!geometries[name].index.count)return;const m=new THREE.Mesh(geometries[name],new THREE.MeshStandardMaterial({color,roughness:.9,side:THREE.DoubleSide}));m.name=name;group.add(m)}
  function seam(points,color,width=.009){const geo=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),Math.max(28,points.length*3),width,6);const m=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,roughness:.88}));m.userData.decor=true;group.add(m)}
  function oval(y,rx,rz,color,width=.009){const points=[];for(let i=0;i<=40;i++){const a=2*Math.PI*i/40;points.push([rx*Math.cos(a),y,rz*Math.sin(a)])}seam(points,color,width)}
  let disposed=false;
  function update({top='original',bottom='original',color='blue'}={}){
    if(disposed)return;clear();const c=colors[color]||colors.blue;
    if(top!=='original'){
      patch('top',c);patch('shortSleeves',c);if(top==='long')patch('longSleeves',c);
      // Cloth edges belong to the garment, not to the face or bare hands.
      const trim=new THREE.Color(c).multiplyScalar(.78);
      oval(1.995,.18,.18,trim,.008);oval(1.19,.34,.25,trim,.009);
      if(top==='long')for(const side of [-1,1]){
       const x=side*(gender==='girl'?.56:.60);
       seam([[x-.09,1.15,.14],[x,1.13,.20],[x+.09,1.15,.14]],trim,.008);
      }
    }
    if(bottom==='trousers'){patch('bottom','#687b98');patch('legs','#687b98')}
  }
  return {group,update,dispose(){if(disposed)return;disposed=true;clear();for(const g of Object.values(geometries))g.dispose();avatar.remove(group)}};
}
