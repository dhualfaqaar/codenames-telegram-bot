/** AudD enterprise accepts short audio/video files and public page URLs. `limit=1`
 * caps recognition to one 12-second segment; no secret or media is logged. */
export const MUSIC_MAX_BYTES = 10_000_000;
export function musicSocialUrl(value:string):string|null {
  try {const u=new URL(value.trim());const host=u.hostname.toLowerCase();if(u.protocol!=='https:'||u.username||u.password||u.port||!(host==='tiktok.com'||host.endsWith('.tiktok.com')||host==='instagram.com'||host.endsWith('.instagram.com')))return null;if(value.length>2048)return null;u.hash='';return u.toString();}catch{return null;}
}
export async function recognizeMusic(token:string,input:{url:string}|{bytes:Uint8Array;filename:string},fetcher:typeof fetch=fetch):Promise<{title:string;artist:string}|null> {
  const form=new FormData();form.set('api_token',token);form.set('limit','1');
  if('url' in input)form.set('url',input.url);
  else {if(!input.bytes.length||input.bytes.length>MUSIC_MAX_BYTES)throw new Error('invalid size');form.set('file',new Blob([input.bytes as unknown as ArrayBuffer]),input.filename);}
  const r=await fetcher('https://enterprise.audd.io/',{method:'POST',body:form,signal:AbortSignal.timeout(45000)});
  if(!r.ok)throw new Error('recognition unavailable');const result:any=await r.json();if(result?.status!=='success')throw new Error('recognition unavailable');
  if(!Array.isArray(result.result))return null;
  for(const chunk of result.result){if(!Array.isArray(chunk?.songs))continue;for(const song of chunk.songs){const title=String(song?.title||'').trim().slice(0,120),artist=String(song?.artist||'').trim().slice(0,120);if(title&&artist)return{title,artist};}}
  return null;
}
