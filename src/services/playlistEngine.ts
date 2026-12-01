/** Shared Telegram audio playlists. Duration is supplied by Telegram audio metadata,
 * never an estimate from a search result. Playback is a frozen snapshot. */
export interface PlaylistTrack { id:string; fileId:string; title:string; duration:number; }
export interface PlaylistMember { id:string; name:string; add:boolean; remove:boolean; reorder:boolean; }
export interface Playlist { id:string; name:string; owner:string; members:PlaylistMember[]; tracks:PlaylistTrack[]; blocked:string[]; }
export interface PlaylistPlayback { id:string; listId:string; owner:string; starter:string; chatId:string; tracks:PlaylistTrack[]; index:number; nextAt:number; status:'waiting'|'sending'|'stopped'|'done'; attempts:number; }
export type PlaylistPermission = 'add'|'remove'|'reorder';
export function playlistCode(): string { const chars='23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; const b=new Uint8Array(12); crypto.getRandomValues(b); return [...b].map(x=>chars[x%chars.length]).join(''); }
export function playlistAllowed(list:Playlist,user:string,permission?:PlaylistPermission):boolean { return user===list.owner || list.members.some(m=>m.id===user && (!permission||m[permission])); }
export function validTrack(fileId:unknown,duration:unknown): boolean {return typeof fileId==='string' && fileId.length>0 && fileId.length<=512 && Number.isInteger(duration) && Number(duration)>=1 && Number(duration)<=86400;}
export function nextPlaylistDeadline(runs:Iterable<PlaylistPlayback>):number|null { let n=Infinity; for(const p of runs) if(p.status==='waiting'||p.status==='sending') n=Math.min(n,p.nextAt); return Number.isFinite(n)?n:null; }
