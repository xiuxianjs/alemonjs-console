// A rendered card must not grant access to a list hidden in the main panel.
export const cardSources: Record<string, string[]> = {
  panel: ['getGroupRules', 'listJoinRequests'],
  help: ['getGroupHelp'],
  ranking: ['listSpeakers'],
  inactive: ['listSpeakers'],
  requests: ['listJoinRequests'],
  policy: ['getJoinPolicy']
};
