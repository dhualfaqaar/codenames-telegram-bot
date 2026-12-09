// Integration-only transport to the same DO used by the signed public API.
import app,{BotState} from '../../worker/index';
export {BotState};
export default {async fetch(request,env,ctx){if(new URL(request.url).pathname==='/__test/update')return env.BOT_STATE.get(env.BOT_STATE.idFromName('main')).fetch('https://bot.internal/update',{method:'POST',body:await request.text()});return app.fetch(request,env,ctx)}};
