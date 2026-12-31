import { useRuntimeStatus } from 'alemonjs';
import { connectionSnapshot } from 'alemonjs/panel';
import { config } from '../app/config.js';
import { runtimeToday } from './statistics/messages.js';

async function bounded<T>(request: Promise<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      request,
      new Promise<null>(resolve => {
        timer = setTimeout(() => resolve(null), 3000);
      })
    ]);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function collect() {
  const enabled = config().statistics === true;
  const [accounts, today] = await Promise.all([
    bounded(connectionSnapshot(true).then(rows => rows.map(({ Platform, BotId, state }) => ({ platform: Platform, botId: BotId, state })))),
    enabled ? bounded(runtimeToday()) : null
  ]);
  const runtime = useRuntimeStatus();
  return {
    ...runtime,
    at: Date.now(),
    enabled,
    today,
    accounts,
    online: accounts?.filter(a => ['ready', 'online', 'connected'].includes(a.state)).length ?? null,
    loaded: runtime.apps.filter(a => a.status === 'ready').length
  };
}
export type RobotStatus = Awaited<ReturnType<typeof collect>>;
let pending: Promise<RobotStatus> | undefined;
export function robotStatus() {
  return (pending ??= collect().finally(() => {
    pending = undefined;
  }));
}
