import { BotState } from '../../worker/index';
export class TestBotState extends BotState {
  async fetch(request) {
    const p = new URL(request.url).pathname;
    if(p==='/setup-playlist'){
      const bot=await this.getBot();bot.avatarDeliveredV2=true;bot.commandsSyncVer=3;
      const list={id:'ABCDEF234567',owner:'111111',name:'test',members:[],blocked:[],tracks:[{id:'ABCDEFGH2345',fileId:'track-A',title:'A',duration:3},{id:'BCDEFGHJ2345',fileId:'track-B',title:'B',duration:3}]};
      bot.playlists.set(list.id,list);await this.state.storage.put('books:seed:next-at',Date.now()+3600000);
      await bot.startPlaylist('111111',list,'111111');await this.syncAlarm(bot);return Response.json({runs:[...bot.playlistRuns.values()],alarm:await this.state.storage.getAlarm()});
    }
    if(p==='/playlist-snapshot') { const bot=await this.getBot();return Response.json({runs:[...bot.playlistRuns.values()],alarm:await this.state.storage.getAlarm()}); }
    return super.fetch(request);
  }
}
export default {async fetch(request,env){return env.TEST_BOT.get(env.TEST_BOT.idFromName('main')).fetch(request)}};
