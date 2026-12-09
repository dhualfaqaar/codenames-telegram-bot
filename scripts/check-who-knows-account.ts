import assert from 'node:assert/strict';
import {WhoKnowsProfiles,PROFILE_QUESTIONS,type ProfileStore} from '../src/services/whoKnowsProfiles';
import {WhoKnowsDuels} from '../src/services/whoKnowsDuels';
class Store implements ProfileStore {data=new Map<string,unknown>();q:Promise<unknown>=Promise.resolve();async get<T>(k:string){const x=this.data.get(k);return x===undefined?undefined:structuredClone(x) as T}async put(k:string,v:unknown){this.data.set(k,structuredClone(v))}transaction<T>(f:(t:Pick<ProfileStore,'get'|'put'>)=>Promise<T>){const p=this.q.then(()=>f(this));this.q=p.catch(()=>{});return p}}
const store=new Store(),p=new WhoKnowsProfiles(store),duel=new WhoKnowsDuels(store);
const profile=async(uid:string,action:string,body:any={})=>p.handle({id:uid},action,body) as Promise<any>;
const room=async(uid:string,action:string,body:any={})=>duel.handle({id:uid},action,body) as Promise<any>;
const draft={name:'قديم',title:'اختبار قديم',theme:'night',answers:PROFILE_QUESTIONS.slice(0,10).map(q=>({question:q.id,choice:0}))};
// Files created by the old app survive migration, including multiple links.
await profile('1','saveDraft',draft);const old=(await profile('1','publish')).data.profile;
await profile('1','saveDraft',draft);const old2=(await profile('1','publish')).data.profile;
assert.notEqual(old.id,old2.id);await profile('1','accountName',{name:'علي'});assert.equal((await profile('2','accountProfile',{id:old.id})).status,404);
assert.equal((await profile('1','accountProfile',{id:old.id})).status,200);assert.equal((await profile('1','accountProfile',{id:old2.id})).status,409);
assert.equal((await profile('1','publish')).status,409);assert.equal((await profile('2','view',{id:old2.id})).status,200);
await profile('2','accountName',{name:'ضيف'});let viewed=(await profile('2','view',{id:old.id})).data.profile;assert(!JSON.stringify(viewed).includes('correct'));
const answers=viewed.questions.map((q:any)=>({question:q.id,choice:0}));let first=await profile('2','submit',{id:old.id,revision:viewed.revision,name:'آخر',answers});assert.equal(first.data.score,10);
assert.equal((await profile('3','stats',{id:old.id})).status,404);assert.equal((await profile('3','accountEditAnswer',{id:old.id,index:0,choice:1})).status,404);
const stale=(await profile('3','view',{id:old.id})).data.profile;await profile('1','accountEditAnswer',{id:old.id,index:0,choice:1});
assert.equal((await profile('3','submit',{id:old.id,revision:stale.revision,name:'صديق',answers})).status,409);
viewed=(await profile('3','view',{id:old.id})).data.profile;assert.equal((await profile('3','submit',{id:old.id,revision:viewed.revision,name:'صديق',answers})).data.score,9);
const stats=await profile('1','stats',{id:old.id});assert.equal(stats.data.count,2);assert(stats.data.results.some((r:any)=>r.name==='ضيف'&&r.score===10));
await profile('1','accountName',{name:'اسم جديد'});assert.equal((await profile('3','view',{id:old.id})).data.profile.name,'اسم جديد');assert.equal((await profile('3','view',{id:old2.id})).data.profile.name,'قديم');
// Migration silently selects the newest active link once, including under concurrent entry.
for(let n=0;n<3;n++){await profile('8','saveDraft',{...draft,title:'قديم '+n});const created=await profile('8','publish');if(n===0)var firstOld=created.data.profile.id;if(n===1)var newestActive=created.data.profile.id;if(n===2)var newestStopped=created.data.profile.id;}
await profile('8','stop',{id:newestStopped});await profile('8','accountName',{name:'قديم'});
const linked=await Promise.all([profile('8','ensureAccountProfile'),profile('8','ensureAccountProfile')]);assert(linked.every(x=>x.data.account.profileId===newestActive));
assert.equal((await profile('9','view',{id:firstOld})).status,200);assert.equal((await profile('9','view',{id:newestActive})).status,200);assert.equal((await profile('9','view',{id:newestStopped})).status,404);
assert.equal((await profile('8','ownerDetails',{id:newestStopped})).data.profile.active,false);assert.equal((await profile('8','mine')).data.profiles.length,3);
await profile('11','saveDraft',draft);const stoppedOnly=(await profile('11','publish')).data.profile;await profile('11','stop',{id:stoppedOnly.id});await profile('11','accountName',{name:'واقف'});assert.equal((await profile('11','ensureAccountProfile')).data.account.profileId,stoppedOnly.id);assert.equal((await profile('11','ownerDetails',{id:stoppedOnly.id})).data.profile.active,false);
await profile('10','accountName',{name:'جديد'});assert.equal((await profile('10','ensureAccountProfile')).data.account.profileId,null);
// Standalone setup is persisted before a room exists, validates input, and is private to each user.
assert.equal((await room('123','setup',{mode:'rank'})).status,400);
await profile('12','accountName',{name:'أول'});await profile('13','accountName',{name:'ثاني'});
assert.equal((await room('12','saveSetup',{mode:'rank',index:0,value:[0,0,1,2]})).status,400);
assert.equal((await room('12','saveSetup',{mode:'rank',index:25,value:[0,1,2,3]})).status,400);
assert.equal((await room('12','saveSetup',{mode:'truth',value:{statements:['متكرر','متكرر','ثالث'],lie:0}})).status,400);
assert.equal((await room('12','saveSetup',{mode:'truth',value:{statements:['واحد','اثنين','ثلاثة'],lie:3}})).status,400);
assert.equal((await room('12','saveSetup',{mode:'rank',index:0,value:[2,0,3,1]})).status,200);
assert.equal((await room('12','saveSetup',{mode:'truth',value:{statements:['واحد','اثنين','ثلاثة'],lie:1}})).status,200);
assert.deepEqual((await room('12','setup',{mode:'rank'})).data.questions[0].saved,[2,0,3,1]);
assert.equal((await room('13','setup',{mode:'rank'})).data.questions[0].saved,null);assert.equal((await room('13','setup',{mode:'truth'})).data.saved,null);
assert.equal((await room('12','saveSetup',{mode:'truth',value:{statements:['جديد','ثاني','ثالث'],lie:0}})).status,200);
assert.equal((await room('12','setup',{mode:'truth'})).data.saved.statements[0],'جديد');
const prepared=(await room('12','create',{mode:'rank',name:'x',total:1})).data.room;await room('13','join',{id:prepared.id,name:'x'});assert.deepEqual((await room('12','view',{id:prepared.id})).data.room.mySaved,[2,0,3,1]);assert.equal((await room('13','view',{id:prepared.id})).data.room.mySaved,undefined);
// Test saved ranking and truth are private to their respective owners and stats increment only once.
for(const mode of ['rank','truth'] as const){const created=(await room('1','create',{mode,name:'قديم',total:1})).data.room;await room('2','join',{id:created.id,name:'قديم'});const value=mode==='rank'?[3,2,1,0]:{statements:['جملة ١','جملة ٢','جملة ٣'],lie:1};const second=mode==='rank'?[0,1,2,3]:{statements:['واحد','اثنين','ثلاثة'],lie:2};await room('1','own',{id:created.id,value});const other=(await room('2','view',{id:created.id})).data.room;assert(!JSON.stringify(other).includes('جملة ١'));assert(other.mySaved==null);await room('2','own',{id:created.id,value:second});const guess=mode==='rank'?[0,1,2,3]:2;await room('1','guess',{id:created.id,value:guess});await room('2','guess',{id:created.id,value:mode==='rank'?[3,2,1,0]:1});assert.equal((await room('2','guess',{id:created.id,value:1})).status,409);const again=(await room('1','create',{mode,name:'x',total:1})).data.room;await room('2','join',{id:again.id,name:'x'});assert.deepEqual((await room('1','view',{id:again.id})).data.room.mySaved,value);assert.deepEqual((await room('2','view',{id:again.id})).data.room.mySaved,second);}
const account=(await profile('1','account')).data.account;assert.equal(account.stats.rank.games,1);assert.equal(account.stats.truth.games,1);assert.equal(account.direct,undefined);assert.equal(account.truth,undefined);
console.log('Unified accounts: legacy links, ownership, revision-safe edits, private saved answers and atomic stats passed.');
