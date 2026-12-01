// Isolated integration harness: never included in the production Worker entrypoint.
import { BotState } from '../../worker/index';
import * as GG from '../../src/services/groupGamesEngine';

export class TestBotState extends BotState {
  async alarm(info) {
    this.alarmAttempts = (this.alarmAttempts || 0) + 1;
    if (this.failNextAlarmSave) {
      this.failNextAlarmSave = false;
      const store = this.stateStore;
      const save = store.save.bind(store);
      store.save = async () => { store.save = save; throw new Error('simulated alarm save failure'); };
    }
    return super.alarm(info);
  }
  async fetch(request) {
    const url = new URL(request.url);
    const self = this;
    if (url.pathname === '/setup' || url.pathname === '/setup-inline') {
      if (url.searchParams.get('handoff') === '1') delete self.scheduleQuizResultHandoff;
      else self.scheduleQuizResultHandoff = () => {};
      const bot = await self.getBot();
      bot.avatarDeliveredV2 = true; bot.commandsSyncVer = 3;
      const isInline = url.pathname === '/setup-inline';
      const g = GG.createQuiz(isInline ? 'gq_i_test123' : '-1001234', 'قناة', 'dialects', false, '111');
      if (isInline) g.inlineMessageId = 'inline-message-test'; else g.messageId = 77;
      GG.quizJoin(g, '111', 'واحد'); GG.quizJoin(g, '222', 'اثنين');
      GG.quizStart(g); bot.gqGames.set(g.chatId, g);
      await self.state.storage.put('books:seed:next-at', Date.now() + 3600000);
      await self.saveBotState(bot); await self.syncAlarm(bot);
      return Response.json({ correctIdx: g.correctIdx });
    }
    if (url.pathname === '/favorites-setup-old') {
      const bot=await self.getBot();
      bot.avatarDeliveredV2=true; bot.commandsSyncVer=3;
      const u=bot.ensureUser(111,'قديم'); u.started=true;
      bot.reminders.set('keep', {id:'keep',owner:'111',title:'دراسة',description:'',zone:'Asia/Baghdad',dueAt:Date.now()+86400000,days:[],hour:12,minute:0,repeatMinutes:0,important:false,paused:false,done:false});
      await self.state.storage.put('books:seed:next-at', Date.now()+3600000);
      await self.saveBotState(bot);
      return Response.json({ok:true});
    }
    if (url.pathname === '/favorites-press') {
      const bot=await self.getBot();
      const user=Number(url.searchParams.get('user')||'111'), section=url.searchParams.get('section')||'favorites';
      await bot.handleGamesMenu({id:'favorite-callback',from:{id:user,first_name:'مستخدم'},message:{message_id:7,chat:{id:user,type:'private'}}},section);
      return Response.json({ok:true});
    }
    if (url.pathname === '/favorites-snapshot') {
      const bot=await self.getBot();
      return Response.json({first:bot.users.get('111'),second:bot.users.get('222'),reminder:bot.reminders.get('keep')});
    }
    if (url.pathname === '/setup-legacy-summaries') {
      const bot = await self.getBot(); const old = bot.exportState();
      old.reminderSettings = Array.from({length:500}, (_,i) => [String(i+1000), {zone:'Asia/Baghdad',summary:true,summaryAt:Date.now()-1000}]);
      await self.state.storage.put('books:seed:next-at', Date.now() + 3600000);
      await self.stateStore.save(old);
      await self.state.storage.setAlarm(Date.now() + 500);
      return Response.json({ok:true});
    }
    if (url.pathname === '/check-legacy-summaries') {
      const bot=await self.getBot(); await bot.processReminders(); await self.saveBotState(bot); await self.syncAlarm(bot);
      return Response.json({settings:bot.reminderSettings.size,first:bot.reminderSettings.get('1000'),deadline:bot.getNextReminderDeadline()});
    }
    if (url.pathname === '/setup-reminder') {
      const bot = await self.getBot();
      bot.reminders.set('testreminder', { id: 'testreminder', owner: '111', title: 'دراسة', description: '', zone: 'Asia/Baghdad', dueAt: Date.now() + 2500, days: [], hour: 12, minute: 0, repeatMinutes: 0, important: false, paused: false, done: false });
      await self.state.storage.put('books:seed:next-at', Date.now() + 3600000);
      await self.saveBotState(bot); await self.syncAlarm(bot);
      return Response.json({ ok: true, alarm: await self.state.storage.getAlarm() });
    }
    if (url.pathname === '/reminder-snapshot') {
      const bot = await self.getBot(); return Response.json({ reminder: bot.reminders.get('testreminder'), alarm: await self.state.storage.getAlarm() });
    }
    if (url.pathname === '/fail-next-alarm-save') {
      self.failNextAlarmSave = true;
      return Response.json({ ok: true });
    }
    if (url.pathname === '/forget-alarm') {
      await self.state.storage.deleteAlarm();
      return Response.json({ ok: true });
    }
    if (url.pathname === '/snapshot') {
      const bot = await self.getBot(); const game = bot.gqGames.get(url.searchParams.get('chat') || '-1001234');
      return Response.json({ game, alarm: await self.state.storage.getAlarm(), alarmAttempts: self.alarmAttempts || 0 });
    }
    return super.fetch(request);
  }
}
export default {
  async fetch(request, env) {
    return env.TEST_BOT.get(env.TEST_BOT.idFromName('main')).fetch(request);
  }
};
