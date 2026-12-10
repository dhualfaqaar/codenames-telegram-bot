// Static, replaceable footwear prototypes for the two uploaded avatar meshes.
// Feet are temporarily masked under closed shoes and restored for sandals;
// this does not separate the vest/shorts fused into the original body.
import * as THREE from 'three';

export function createTrialFootwear(avatar, source, gender, initial = 'sandals') {
  avatar.updateMatrixWorld(true);
  const group = new THREE.Group(); group.name = 'trial-footwear'; avatar.add(group);
  const geometry = source.geometry, originalIndex = geometry.index;
  const pos = geometry.getAttribute('position'), toAvatar = new THREE.Matrix4().copy(avatar.matrixWorld).invert().multiply(source.matrixWorld);
  const p = new THREE.Vector3(), coordinates = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { p.fromBufferAttribute(pos, i).applyMatrix4(toAvatar); coordinates.set([p.x, p.y, p.z], i * 3); }
  const count = originalIndex ? originalIndex.count : pos.count, keep = [];
  const indexAt = i => originalIndex ? originalIndex.getX(i) : i;
  // The footwear covers the foot below the ankle; do not hide legs or hands.
  for (let i = 0; i + 2 < count; i += 3) {
    const a = indexAt(i), b = indexAt(i + 1), c = indexAt(i + 2);
    const y = (coordinates[3*a+1] + coordinates[3*b+1] + coordinates[3*c+1]) / 3;
    if (y > .205) keep.push(a, b, c);
  }
  const maskedIndex = new THREE.BufferAttribute(new Uint32Array(keep), 1);
  const material = color => new THREE.MeshStandardMaterial({color, roughness:.86, side:THREE.DoubleSide});
  function clear() { while (group.children.length) { const c=group.children[0]; group.remove(c); c.traverse(o=>{o.geometry?.dispose();if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose()}) } }
  function surface(name,x,z0,z1,bottom,widths,heights,color) {
    const points=[],indices=[], cols=24, rows=24;
    function sample(a,t) {const n=t*(a.length-1),i=Math.min(a.length-2,Math.floor(n));return THREE.MathUtils.lerp(a[i],a[i+1],n-i)}
    for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
      const t=j/rows,theta=Math.PI*i/cols,w=sample(widths,t),h=sample(heights,t);
      points.push(x+Math.cos(theta)*w,bottom+Math.sin(theta)*h,THREE.MathUtils.lerp(z0,z1,t));
    }
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){const a=j*(cols+1)+i,b=a+cols+1;indices.push(a,a+1,b,b,a+1,b+1)}
    // Close the heel and toe instead of leaving visible hollow half-domes.
    for(const j of [0,rows]){const k=points.length/3;points.push(x,bottom,j===0?z0:z1);for(let i=0;i<cols;i++){const a=j*(cols+1)+i;indices.push(k,a,a+1)}}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));g.setIndex(indices);g.computeVertexNormals();
    const mesh=new THREE.Mesh(g,material(color));mesh.name=name;group.add(mesh);return mesh;
  }
  function sole(x,color) {
    const outline=[],widths=[.015,.105,.14,.17,.17,.145,.085,.008],z0=-.245,z1=.36;
    for(let i=0;i<widths.length;i++)outline.push([x-widths[i],THREE.MathUtils.lerp(z0,z1,i/(widths.length-1))]);
    for(let i=widths.length-1;i>=0;i--)outline.push([x+widths[i],THREE.MathUtils.lerp(z0,z1,i/(widths.length-1))]);
    const p=[],idx=[],n=outline.length;for(const y of [-.018,.022])for(const [px,z] of outline)p.push(px,y,z);
    for(let i=1;i<n-1;i++)idx.push(0,i+1,i,n,n+i,n+i+1);
    for(let i=0;i<n;i++){const j=(i+1)%n;idx.push(i,j,n+i,j,n+j,n+i)}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));g.setIndex(idx);g.computeVertexNormals();const m=new THREE.Mesh(g,material(color));m.name='sole';group.add(m);return m;
  }
  function strap(x,z,color) {
    // A shallow arched band with a visible front edge, not a floating plane.
    const vertices=[],indices=[],segments=20;
    for(let i=0;i<=segments;i++){const t=i/segments,xx=(2*t-1)*.155,y=.115+.075*Math.sqrt(Math.max(0,1-(xx/.16)**2));vertices.push(x+xx,y,z-.045,x+xx,y,z+.045,x+xx,y-.04,z+.045)}
    for(let i=0;i<segments;i++){const a=i*3,b=a+3;indices.push(a,a+1,b,a+1,b+1,b,a+1,a+2,b+1,a+2,b+2,b+1)}
    const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));g.setIndex(indices);g.computeVertexNormals();const mesh=new THREE.Mesh(g,material(color));mesh.name='sandal-strap';group.add(mesh);
  }
  let disposed=false;
  function update(style=initial) {
    if(disposed)return;clear();geometry.setIndex(style==='sandals'||style==='bare'?originalIndex:maskedIndex);
    if(style==='bare')return;
    for(const side of [-1,1]){
      const x=side*(gender==='girl'?.25:.28);
      if(style==='sandals'){sole(x,'#b59780');strap(x,.06,'#c68884');strap(x,.19,'#c68884')}
      else {
        sole(x,'#f1eae4');
        surface('shoe-upper',x,-.22,.34,.053,[.075,.14,.17,.175,.14,.025],[.10,.18,.205,.14,.105,.02],style==='boots'?'#8b695c':'#b9cad8');
        if(style==='boots'){
          const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.14,.15,.28,32,1,true),material('#8b695c'));shaft.position.set(x,.29,-.075);shaft.scale.z=1.1;shaft.name='boot-shaft';group.add(shaft);
        } else {
          for(const z of [.015,.07,.125])strap(x,z,'#e9eef2');
        }
      }
    }
  }
  update();return {group,update,dispose(){if(disposed)return;disposed=true;clear();geometry.setIndex(originalIndex);avatar.remove(group)}};
}
