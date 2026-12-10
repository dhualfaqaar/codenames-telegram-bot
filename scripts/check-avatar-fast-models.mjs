// Guard the mobile-sized avatars against loss of source textures or accidental
// reintroduction of the full-resolution meshes into the test profile.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
function details(data){
 assert.equal(data.toString('ascii',0,4),'glTF');const len=data.readUInt32LE(12),json=JSON.parse(data.subarray(20,20+len).toString()),offset=20+len+8;
 const imageHashes=json.images.map(image=>{const view=json.bufferViews[image.bufferView];return createHash('sha256').update(data.subarray(offset+(view.byteOffset||0),offset+(view.byteOffset||0)+view.byteLength)).digest('hex')});
 const primitive=json.meshes[0].primitives[0];return {imageHashes,vertices:json.accessors[primitive.attributes.POSITION].count,triangles:json.accessors[primitive.indices].count/3};
}
for(const gender of ['boy','girl']){
 const root=`public/assets/who-knows-avatar-test/quality/models/${gender}`;
 const full=await readFile(root+'.glb'),fast=await readFile(root+'-fast.glb');
 const a=details(full),b=details(fast);
 assert.deepEqual(b.imageHashes,a.imageHashes,`${gender}: face textures must remain byte-for-byte identical`);
 assert(fast.length<full.length*.42,`${gender}: not enough bandwidth saved`);
 assert(b.triangles<a.triangles*.23&&b.triangles>a.triangles*.17,`${gender}: unexpected mesh reduction`);
 console.log(`${gender}: ${(full.length/1048576).toFixed(2)} → ${(fast.length/1048576).toFixed(2)} MiB; ${a.triangles} → ${b.triangles} triangles; original texture images preserved.`);
}
