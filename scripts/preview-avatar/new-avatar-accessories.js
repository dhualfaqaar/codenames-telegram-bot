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
   for(const x of [-.205,.205]){
    if(a.glasses==='square'){
     line(color,[[x-.14,2.56,.49],[x+.14,2.56,.49],[x+.14,2.37,.49],[x-.14,2.37,.49],[x-.14,2.56,.49]],.014);
    }else put(new THREE.TorusGeometry(1,.014,8,36),color,x,2.47,.482,.16,.124,1);
    if(a.glasses==='sun')ball('#5d5059',x,2.47,.467,.14,.105,.009);
   }
   line(color,[[-.045,2.49,.49],[0,2.51,.5],[.045,2.49,.49]],.012);
  }
  const hat=a.hat;if(hat&&hat!=='none'){
   if(hat==='headphones'){
    line('#6f5d7e',[[-.52,2.55,-.03],[-.50,2.95,-.03],[-.35,3.26,-.03],[0,3.35,-.03],[.35,3.26,-.03],[.50,2.95,-.03],[.52,2.55,-.03]],.025);
    for(const x of [-.55,.55])ball('#b09ab3',x,2.55,-.03,.055,.14,.13);
   }else if(hat==='crown'){
    const base=put(new THREE.CylinderGeometry(.38,.39,.10,40,1,true),'#dab96c',0,3.18,-.05);base.scale.z=.93;
    for(const x of [-.3,-.15,0,.15,.3])ball('#e8c874',x,3.31,.19,.045,.11,.045);
   }else{
    const color=hat==='beanie'?'#b68094':hat==='cap'?'#826f87':'#c1aa91';
    const dome=put(new THREE.SphereGeometry(1,48,24,0,Math.PI*2,0,Math.PI/2),color,0,2.90,-.05,.54,.42,.51);dome.name='hat-dome';
    const band=put(new THREE.CylinderGeometry(.52,.52,.075,48),color,0,2.91,-.05);band.scale.z=.94;
    if(hat==='cap')ball('#826f87',0,2.90,.49,.36,.024,.22);
    else if(hat==='bucket'){const brim=put(new THREE.CylinderGeometry(.65,.65,.033,48),'#d2b799',0,2.91,-.05);brim.scale.z=.93;}
    else ball('#d8b4c3',0,3.34,-.05,.05,.05,.05);
   }
  }
  if(a.hairpin&&a.hairpin!=='none'){
   const x=-.36,y=2.93,z=.43;
   if(a.hairpin==='bow'){for(const dx of [-.07,.07]){const lobe=ball('#ce91aa',x+dx,y,z,.07,.045,.025);lobe.rotation.z=dx<0?-.35:.35}ball('#e4bdc7',x,y,z+.019,.028,.032,.022)}
   else if(a.hairpin==='clip')line('#dbb076',[[x-.11,y-.02,z],[x,y+.03,z+.01],[x+.11,y+.06,z]],.016);
   else {const shape=new THREE.Shape();for(let i=0;i<10;i++){const t=Math.PI/2+i*Math.PI/5,r=i%2?.03:.077;const px=Math.cos(t)*r,py=Math.sin(t)*r;i?shape.lineTo(px,py):shape.moveTo(px,py)}shape.closePath();put(new THREE.ExtrudeGeometry(shape,{depth:.012,bevelEnabled:true,bevelSize:.003,bevelThickness:.003}), '#e8cb72',x,y,z)}
  }
  if(a.neck&&a.neck!=='none'){
   if(a.neck==='scarf'){
    const neck=put(new THREE.TorusGeometry(1,.055,10,40),'#b97c90',0,1.92,.08,.25,.18,1);neck.rotation.x=Math.PI/2;
    const tail=put(new THREE.BoxGeometry(.13,.34,.035),'#b97c90',.16,1.71,.32);tail.rotation.z=-.09;
    for(let i=0;i<4;i++)line('#d3a6b7',[[.10+i*.035,1.54,.35],[.10+i*.035,1.50,.35]],.003);
   }
   else if(a.neck==='bowtie'){for(const x of [-.07,.07])ball('#80617f',x,1.91,.28,.075,.045,.023)}
   else {line('#d3b16c',[[-.20,1.96,.28],[-.10,1.78,.35],[0,1.72,.37],[.10,1.78,.35],[.20,1.96,.28]],.008);ball('#e0c785',0,1.72,.39,.025,.035,.014)}
  }
  if(a.wrist&&a.wrist!=='none'){const x=-.51,y=1.21;const band=put(new THREE.TorusGeometry(.074,.012,8,32),a.wrist==='watch'?'#806c80':'#d1b173',x,y,.05);band.rotation.x=Math.PI/2;if(a.wrist==='watch'){ball('#8a7788',x,y,.135,.051,.051,.018);ball('#f6ece5',x,y,.152,.041,.041,.012)}}
  if(a.bag&&a.bag!=='none'){
   const backpack=a.bag==='backpack',x=backpack?0:.34,y=backpack?1.48:1.10,z=backpack?-.40:.34;
   const shape=new THREE.Shape();shape.moveTo(-.19,-.23);shape.lineTo(.19,-.23);shape.quadraticCurveTo(.25,-.23,.25,-.17);shape.lineTo(.25,.18);shape.quadraticCurveTo(.25,.25,.18,.25);shape.lineTo(-.18,.25);shape.quadraticCurveTo(-.25,.25,-.25,.18);shape.lineTo(-.25,-.17);shape.quadraticCurveTo(-.25,-.23,-.19,-.23);
   const bag=put(new THREE.ExtrudeGeometry(shape,{depth:.10,bevelEnabled:true,bevelSize:.025,bevelThickness:.016,bevelSegments:2,curveSegments:8}),backpack?'#ad849f':'#bd9479',x,y,z);
   bag.name=backpack?'backpack':'crossbody';
   if(backpack){for(const side of [-1,1])line('#8e718f',[[side*.22,1.93,.21],[side*.27,1.75,.30],[side*.26,1.46,.28]],.019)}
   else {line('#a67d70',[[-.29,1.91,.25],[0,1.59,.33],[.34,1.30,.35]],.019);ball('#e2c198',x,y+.035,z+.14,.023,.021,.010)}
  }
 }
 return {update,dispose(){clear();parent.remove(group)}};
}
