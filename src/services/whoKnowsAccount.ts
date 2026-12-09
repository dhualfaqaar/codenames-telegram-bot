/** A single private identity for all who-knows modes, shared by both UIs. */
import type {ProfileStore} from './whoKnowsProfiles';
export type SavedQuestion = {text:string;choices:string[];value:number|number[];customOption?:string};
export type PersonalAccount = {
 name:string;
 profileId?:string;
 direct:Record<string,SavedQuestion>;
 rank:Record<string,SavedQuestion>;
 truth?:{statements:string[];lie:number};
 truthSets?:Array<{id:string;statements:string[];lie:number;text?:string}>;
 customPersonal?:Record<string,SavedQuestion>;
 customRank?:Record<string,SavedQuestion>;
 stats:Record<string,{games:number;points:number}>;
};
export const accountKey=(uid:string)=>`wkaccount:${uid}`;
export const guestKey=(uid:string)=>`wkaccount:invited:${uid}`;
export const normalizeName=(value:unknown)=>String(value??'').replace(/[\u0000-\u001f\u007f]/g,' ').replace(/\s+/g,' ').trim().slice(0,40);
export async function getAccount(store:Pick<ProfileStore,'get'>,uid:string){return store.get<PersonalAccount>(accountKey(uid));}
export function publicAccount(account:PersonalAccount|undefined){return account?{name:account.name,profileId:account.profileId||null,stats:account.stats||{}}:null;}
