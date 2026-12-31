import { randomUUID } from 'node:crypto';
import { Op, type Model } from 'sequelize';
import { ResultCode, socialCapabilities, socialRequestDetails, useRequest } from 'alemonjs';
import { check } from 'alemonjs/panel';
import { account, hash, owner, validId, type Account } from '../../infrastructure/storage.js';
import { sql, write } from '../../infrastructure/sql.js';

type Details = NonNullable<ReturnType<typeof socialRequestDetails>>;
type Payload = Omit<Details, 'flag'> & { flag?: string; actor?: string; approved?: boolean };
type State = 'pending' | 'processing' | 'accepted' | 'rejected' | 'unconfirmed';
export type SocialRequest = Pick<Details, 'kind' | 'userId' | 'groupId'> & { id: string; time: number; state: State };
export type RequestQuery = Account & { history?: boolean; offset?: number; limit?: number };
export type RequestDecision = Account & { id: string; approve: boolean; confirm: boolean };
const ttl = 86400000;
const decode = (row: Model): Payload => JSON.parse(String(row.get('payload')));
function view(row: Model): SocialRequest {
  const { kind, userId, groupId } = decode(row);
  return { id: String(row.get('id')), time: Number(row.get('createdAt')), state: row.get('state') as State, kind, userId, groupId };
}

export async function observeRequest(event: Record<string, unknown>) {
  if (!event.Platform || !event.BotId || !socialCapabilities(String(event.Platform)).features.includes('requests')) return;
  const details = socialRequestDetails(event);
  if (!details) return;
  const a = account({ platform: String(event.Platform), botId: String(event.BotId) });
  const key = owner(a);
  const fingerprint = hash(key, details.kind, details.groupId, details.flag);
  await write(async () => {
    const { socialRequests } = await sql();
    const now = Date.now();
    const prior = await socialRequests.findByPk(fingerprint);
    if (prior && Number(prior.get('createdAt')) > now - ttl) return;
    const data = { ...a, fingerprint, owner: key, id: randomUUID(), createdAt: now, state: 'pending', payload: JSON.stringify(details) };
    if (prior) await socialRequests.update(data, { where: { fingerprint, id: prior.get('id') } });
    else await socialRequests.create(data);
  });
}
export async function pruneRequests() {
  await write(async () => {
    await (await sql()).socialRequests.destroy({ where: { createdAt: { [Op.lte]: Date.now() - ttl } } });
  });
}
export async function recoverRequests() {
  await pruneRequests();
  await write(async () => {
    const { socialRequests } = await sql();
    for (const row of await socialRequests.findAll({ where: { state: 'processing' } })) {
      const { flag, ...safe } = decode(row);
      await socialRequests.update(
        { state: 'unconfirmed', payload: JSON.stringify(safe) },
        { where: { id: row.get('id'), state: 'processing' } }
      );
    }
  });
}
export async function requestAccounts() {
  const rows = await (
    await sql()
  ).socialRequests.findAll({
    where: { createdAt: { [Op.gt]: Date.now() - ttl } },
    attributes: ['platform', 'botId'],
    group: ['platform', 'botId']
  });
  return rows.map((row) => account(row.get()));
}

export async function listSocialRequests(q: RequestQuery) {
  const { offset = 0, limit = 50, history = false } = q;
  check(
    Number.isSafeInteger(offset) && offset >= 0 && Number.isInteger(limit) && limit > 0 && limit <= 200 && typeof history === 'boolean',
    '申请查询范围无效'
  );
  const { rows, count } = await (
    await sql()
  ).socialRequests.findAndCountAll({
    where: {
      owner: owner(account(q)),
      createdAt: { [Op.gt]: Date.now() - ttl },
      ...(history ? {} : { state: { [Op.in]: ['pending', 'processing', 'unconfirmed'] } })
    },
    order: [
      ['createdAt', 'DESC'],
      ['id', 'DESC']
    ],
    offset,
    limit
  });
  return { total: count, items: rows.map(view) };
}
export async function decideRequest(q: RequestDecision, authorize: () => void, actor: string) {
  check(validId(q.id) && typeof q.approve === 'boolean' && q.confirm === true, '请确认申请和操作');
  const a = account(q);
  const { socialRequests } = await sql();
  const where = { id: q.id, owner: owner(a) };
  const details = await write(async () => {
    const row = await socialRequests.findOne({ where: { ...where, state: 'pending', createdAt: { [Op.gt]: Date.now() - ttl } } });
    check(row, '申请已过期或已处理');
    const payload = decode(row);
    check(payload.flag, '申请已失效');
    authorize();
    const [n] = await socialRequests.update(
      { state: 'processing', payload: JSON.stringify({ ...payload, actor, approved: q.approve }) },
      { where: { ...where, state: 'pending' } }
    );
    check(n === 1, '申请已被处理', 409);
    return { ...payload, flag: payload.flag };
  });
  let attempted = false;
  let state: State = 'pending';
  try {
    const api = useRequest({ Platform: a.platform, BotId: a.botId })[0];
    authorize();
    attempted = true;
    state = 'unconfirmed';
    const result =
      details.kind === 'friend'
        ? await api.friend({ flag: details.flag, approve: q.approve, filtered: details.filtered })
        : await api.invitation({ flag: details.flag, guildId: details.groupId, approve: q.approve });
    if (result.code === ResultCode.Ok && result.data !== false) state = q.approve ? 'accepted' : 'rejected';
  } finally {
    const { flag, ...safe } = details;
    const payload = attempted ? { ...safe, actor, approved: q.approve } : details;
    await write(async () => {
      const [n] = await socialRequests.update({ state, payload: JSON.stringify(payload) }, { where: { ...where, state: 'processing' } });
      check(n === 1, '申请回执无法保存，请核对平台状态', 409);
    });
  }
  check(state !== 'unconfirmed', '平台未确认审批结果，请在平台核对，勿重复审批', 502);
  return { id: q.id, state };
}
