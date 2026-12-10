// Builds the surface sampling index off the UI thread. Original GLB is untouched.
import {BufferGeometry,BufferAttribute} from 'three';
import {MeshBVH} from 'three-mesh-bvh';
self.onmessage=event=>{
 try{
  const {positions,indices}=event.data,g=new BufferGeometry();
  g.setAttribute('position',new BufferAttribute(positions,3));g.setIndex(new BufferAttribute(indices,1));
  const data=MeshBVH.serialize(new MeshBVH(g,{indirect:true}),{cloneBuffers:false});
  const transfers=[...data.roots,data.indirectBuffer.buffer,data.index.buffer];
  self.postMessage({ok:true,data},transfers);
 }catch{self.postMessage({ok:false})}
};
