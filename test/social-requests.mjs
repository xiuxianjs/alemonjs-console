import assert from 'node:assert/strict';
import { listSocialRequests, decideSocialRequest } from 'alemonjs-console/client';
import { socialOps } from '../lib/features/contacts/social.js';
import {
  requestAccounts,
  observeRequest,
  pruneRequests,
  recoverRequests,
  decideRequest
} from '../lib/features/contacts/social-requests.js';
import { sql } from '../lib/infrastructure/sql.js';

export async function requestTests(t, { withAppContext, runtimeScope, core }) {
  await t.test('好友申请与邀请去重、撤权、并发审批、平台未确认及恢复隔离', async (t) => {
    const a = { platform: 'milky', botId: '4412' };
    const actor = 'example-admin';
    const original = socialOps.decideSocialRequest;
    const log = [];
    const scope = {
      resources: new Map(),
      now: Date.now,
      async action({ action, payload }) {
        if (action === 'connection.status')
          return [{ code: 2000, data: { Platform: 'milky', bots: [{ BotId: a.botId, state: 'ready' }] } }];
        log.push([action, payload.params]);
        return [{ code: 2000, data: action === 'request.friend' }];
      }
    };
    runtimeScope.run(scope, () => core.getConfigValue())['alemonjs-console'] = core.getConfigValue()['alemonjs-console'];
    t.mock.method(socialOps, 'decideSocialRequest', (...args) => runtimeScope.run(scope, () => original(...args)));
    const list = (q = {}, caller = actor) => withAppContext(caller, () => listSocialRequests({ ...a, ...q }));
    const decide = (id, q = {}, caller = actor) =>
      withAppContext(caller, () => decideSocialRequest({ ...a, id, approve: true, confirm: true, ...q }));
    const friend = {
      Platform: a.platform,
      BotId: a.botId,
      name: 'private.friend.add',
      UserId: '95',
      MessageId: 'private-flag',
      value: { data: { is_filtered: true } }
    };
    const invite = {
      ...friend,
      name: 'private.guild.add',
      tag: 'milky.group_invitation',
      MessageId: '987',
      value: { data: { group_id: 19 } }
    };
    await Promise.all([
      observeRequest(friend),
      observeRequest(friend),
      observeRequest(invite),
      observeRequest({ ...invite, tag: 'milky.group_invited_join_request' })
    ]);
    await assert.rejects(list({}, 'example-pusher'));
    assert.equal((await list({ botId: '4413' })).total, 0);
    assert.ok((await requestAccounts()).some((x) => x.botId === a.botId && x.platform === a.platform));
    const page = await list();
    assert.equal(page.total, 2);
    assert.doesNotMatch(JSON.stringify(page), /private-flag|filtered/);
    const f = page.items.find((x) => x.kind === 'friend').id;
    const g = page.items.find((x) => x.kind === 'invitation').id;
    await assert.rejects(decide(f, { confirm: false }));
    await assert.rejects(decide(f, {}, 'example-pusher'));
    await assert.rejects(decideRequest({ ...a, botId: '4413', id: f, confirm: true, approve: true }, () => {}, actor));
    let checked = 0;
    await assert.rejects(
      decideRequest(
        { ...a, id: f, confirm: true, approve: true },
        () => {
          if (++checked === 2) throw Error('撤权');
        },
        actor
      ),
      /撤权/
    );
    const pair = await Promise.allSettled([decide(f), decide(f)]);
    assert.equal(pair.filter((x) => x.status === 'fulfilled').length, 1, JSON.stringify(pair));
    assert.equal(log.length, 1);
    assert.equal(log[0][1].filtered, true);
    await observeRequest(friend);
    assert.equal((await list()).total, 1);
    await assert.rejects(decide(g, { approve: false }));
    await assert.rejects(decide(g));
    assert.equal(log.length, 2);
    assert.equal(log[1][0], 'request.guild.invitation');
    assert.equal(log[1][1].guildId, '19');
    assert.equal((await list()).items[0].state, 'unconfirmed');
    assert.equal((await list({ history: true, limit: 1 })).total, 2);
    const { socialRequests } = await sql();
    const row = await socialRequests.findOne({ where: { id: f } });
    assert.doesNotMatch(row.get('payload'), /private-flag/);
    await socialRequests.update({ state: 'processing' }, { where: { id: f } });
    await recoverRequests();
    await assert.rejects(decide(f));
    assert.equal((await list()).items.filter((x) => x.state === 'unconfirmed').length, 2);
    await socialRequests.update({ createdAt: 0 }, { where: { id: f } });
    await pruneRequests();
    assert.equal((await list({ history: true })).total, 1);
  });
}
