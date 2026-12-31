// Compile in an isolated installation, never against this repository's source files.
import {
  testGroupReport, listGroupReportRuns, retryGroupReport, resendGroupReport, type GroupReportRun,
  getGroupReport, sendGroupReport, renderGroupReport, type GroupReportQuery,
  getGroupAnnualReport,getGroupAnnualCard,renderGroupAnnualCard,type GroupAnnualQuery,
  getGroupActivityRanking, getGroupMemberProfile, getGroupInteractionMenu, type GroupMemberProfileQuery,
  getGroupInteraction, getInteractionCard, renderInteractionCard, type InteractionQuery,
  type AlertTarget,
  type HistoryQuery,
  getWorkflowHistory,
  getMessageStatistics,
  listStatisticsAccounts,
  listConsoleCatalog,
  listRecent,
  previewLegacyGroup,
  getPushCapabilities
} from 'alemonjs-console/client';
import type { SocialDestination } from 'alemonjs';

const account = { platform: 'qq-bot', botId: 'example' };
const endpoint: AlertTarget = { scope: 'direct', id: 'session' };
const archived: HistoryQuery = { all: true, status: 'success' };
// @ts-expect-error an unscoped history request is invalid
const unscoped: HistoryQuery = {};
// @ts-expect-error selecting all and a single workflow is ambiguous
const mixed: HistoryQuery = { all: true, flowId: 'example' };
async function consumer() {
  const accounts: typeof account[] = await listStatisticsAccounts();
  const history = await getWorkflowHistory(archived);
  const workflow: string | undefined = history.records[0]?.id;
  const report = await previewLegacyGroup({ ...account, groupId: 'group' });
  const actor: string = report.actor;
  const recent = await listRecent(account);
  const destination: SocialDestination | undefined = recent.items[0]?.destination;
  await getPushCapabilities({ ...account, scope: endpoint.scope });
  await getMessageStatistics({ ...account, from: 0, until: 86400000 });
  await listConsoleCatalog({ kind: 'workflows' });
  return { actor, destination, workflow };
}

const interactionQuery: InteractionQuery = { platform: 'onebot', botId: '42', groupId: '901', period: 'week', userId: '701' };
async function interactionExample() {
  const { mine, days, items } = await getGroupInteraction(interactionQuery);
  const { buttons } = await getInteractionCard({ ...interactionQuery, view: 'ranking' });
  const image = await renderInteractionCard({ ...interactionQuery, view: 'personal' });
  return { mine, days, items, buttons, image };
}
void interactionExample;

async function reportExample(query: GroupReportQuery) {
  const {revision, card} = await getGroupReport(query);
  const png = await renderGroupReport(query);
  return {card,png,send:()=>sendGroupReport({...query,revision,confirm:true})};
}
void reportExample;

async function deliveryExample(query: GroupReportQuery, revision: number, date: string) {
  const {platform, botId, groupId} = query;
  const scope = {platform,botId,groupId};
  const action = {...scope,revision,confirm:true};
  const run: GroupReportRun = await testGroupReport({...action,kind:query.kind});
  const history = await listGroupReportRuns({...scope,kind:query.kind,state:'failed'});
  const failed = history.items.find(item=>item.retryable);
  return {run,history,retry:()=>failed&&retryGroupReport({...action,id:failed.id}),
    resend:()=>resendGroupReport({...action,kind:query.kind,date})};
}
void deliveryExample;

async function profileExample(q: GroupMemberProfileQuery) {
  const {platform,botId,groupId} = q;
  const group = {platform,botId,groupId};
  return [await getGroupActivityRanking({...group,period:'7d'}),await getGroupMemberProfile(q),
    await getGroupInteractionMenu(group), await renderInteractionCard({...q,view:'profile'})];
}
void profileExample;

async function annualExample(q:GroupAnnualQuery){
 const data=await getGroupAnnualReport(q);
 const messages:number=data.messages;
 return [messages,data.monthly,await getGroupAnnualCard(q),await renderGroupAnnualCard(q)];
}
void annualExample;
