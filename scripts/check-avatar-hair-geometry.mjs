// The editable hair must be a single continuous surface, not a scalp plus a curtain.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {createTrialHair} from './experiments/hair-fit-trial.js';
const parent=new THREE.Group(),hair=createTrialHair(parent,{style:'bob'});
function bounds(){assert.equal(hair.group.children.length,1,'only one hair shell');const mesh=hair.group.children[0];assert.equal(mesh.name,'hair-shell');mesh.geometry.computeBoundingBox();return mesh.geometry.boundingBox.clone()}
const bob=bounds();hair.update('long');const long=bounds();assert(long.min.y<bob.min.y-.25,'long hair extends the same surface down the back/sides');assert(long.max.y>=bob.max.y-.01);hair.update('short');bounds();hair.update('curly');bounds();hair.dispose();assert.equal(parent.children.length,0);
console.log('Hair geometry: four styles remain a single replaceable surface; long hair has no separate second layer.');
