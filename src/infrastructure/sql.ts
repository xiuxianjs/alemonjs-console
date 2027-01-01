import { Sequelize, DataTypes as D, type Model, type ModelStatic } from 'sequelize';
import { getSequelize } from '@alemonjs/db';
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { config } from '../app/config.js';

export const importCaller = (app?: string) =>
  createHash('sha256')
    .update(JSON.stringify([app ? 'plugin' : 'panel', app]))
    .digest('hex');
const primary = { type: D.STRING(64), primaryKey: true };
const required = { allowNull: false, type: D.STRING(256) };
const settings = { freezeTableName: true, timestamps: false, charset: 'utf8mb4', collate: 'utf8mb4_bin' };
let startup: ReturnType<typeof open> | undefined;
async function open() {
  const instance = config().database?.trim();
  // The unnamed @alemonjs/db pool belongs to the host and may already point at another database.
  if (!instance) mkdirSync(resolve('data/alemonjs-console'), { recursive: true });
  const dialectModule = instance ? undefined : await import('./local-driver.js');
  const db = instance
    ? getSequelize(instance)
    : new Sequelize({ dialect: 'sqlite', dialectModule, storage: resolve('data/alemonjs-console/console.sqlite'), logging: false });
  function model(name: string, fields: Parameters<Sequelize['define']>[1], indexes: string[][] = []): ModelStatic<Model> {
    return db.models[name] ?? db.define(name, fields, { ...settings, indexes: indexes.map((fields) => ({ fields })) });
  }
  try {
    const chatPreferences = model('ac_chat_preferences', {
      id: { ...primary }, owner: D.STRING(64), updated: D.BIGINT, payload: D.TEXT('long')
    }, [['owner','updated'],['updated']]);
    const chatRooms = model('ac_chat_rooms', {
      id: { ...primary }, account: D.STRING(64), updated: D.BIGINT, address: D.TEXT
    }, [['account','updated'],['updated']]);
    const chatHealth = model('ac_chat_health', {
      id: { ...primary }, payload: D.TEXT
    });
    const chatProfiles = model('ac_chat_profiles', {
      id: { ...primary },
      reader: D.STRING(64),
      until: D.BIGINT
    }, [['until']]);
    const chatReads = model('ac_chat_reads', {
      id: { ...primary },
      through: D.BIGINT
    });
    const chatIncoming = model('ac_chat_incoming', {
      id: { ...primary },
      room: D.STRING(64),
      at: D.BIGINT,
      mentioned: D.INTEGER
    }, [['room', 'at'], ['at']]);
    const chatReceipts = model('ac_chat_receipts', {
      id: { ...primary },
      at: D.BIGINT
    }, [['at']]);
    const chatMessages = model('ac_chat_messages', {
      id: { ...primary },
      room: D.STRING(64),
      at: D.BIGINT,
      body: D.TEXT
    }, [['room', 'at', 'id'], ['at']]);
    const sets = model(
      'ac_directories',
      {
        id: { ...primary },
        owner: D.STRING(64),
        platform: { ...required },
        botId: { ...required },
        kind: D.STRING(16),
        groupId: { ...required },
        updatedAt: D.BIGINT,
        partial: D.BOOLEAN,
        digest: D.STRING(64)
      },
      [['owner', 'kind']]
    );
    const entries = model(
      'ac_contacts',
      {
        pk: { ...primary },
        directory: D.STRING(64),
        position: D.INTEGER,
        id: { ...required },
        name: D.TEXT,
        note: D.TEXT,
        destination: D.TEXT,
        memberProtected: D.BOOLEAN,
        scope: D.STRING(16),
        lastSeen: D.BIGINT,
        count: D.BIGINT,
        role: D.TEXT
      },
      [['directory', 'position']]
    );
    const pushSettings = model('ac_push_settings', { id: { ...primary }, payload: D.TEXT('long') });
    const campaigns = model(
      'ac_push_jobs',
      {
        id: { ...primary },
        owner: D.STRING(64),
        caller: D.STRING(64),
        fingerprint: D.STRING(64),
        state: D.STRING(20),
        revision: D.INTEGER,
        dueAt: D.BIGINT,
        createdAt: D.BIGINT,
        payload: D.TEXT('long')
      },
      [
        ['state', 'dueAt'],
        ['owner', 'createdAt'],
        ['caller', 'createdAt']
      ]
    );
    const pushes = model(
      'ac_pushes',
      {
        id: { ...primary },
        owner: D.STRING(64),
        caller: { ...required },
        fingerprint: D.STRING(64),
        state: D.STRING(20),
        createdAt: D.BIGINT
      },
      [['owner', 'createdAt']]
    );
    const events = model(
      'ac_moderation',
      {
        id: { ...primary },
        owner: D.STRING(64),
        groupId: { ...required },
        userId: { ...required },
        operation: D.STRING(32),
        caller: { ...required },
        state: D.STRING(20),
        createdAt: D.BIGINT,
        seconds: D.INTEGER
      },
      [['owner', 'createdAt']]
    );
    const activity = model(
      'ac_activity',
      { id: { ...primary }, owner: D.STRING(64), groupKey: D.STRING(64), userId: { ...required }, name: D.TEXT, lastSeen: D.BIGINT },
      [['groupKey', 'lastSeen']]
    );
    const interactionDays=model('ac_interaction_days',{
      id:{...primary},directory:D.STRING(64),actor:D.STRING(64),bucket:D.BIGINT,bins:D.TEXT
    },[['directory','bucket'],['actor','bucket'],['bucket']]);
    const interactionHours = model('ac_interaction_hours', {
      id: { ...primary }, directory: D.STRING(64), actor: D.STRING(64), bucket: D.BIGINT, messages: D.BIGINT
    }, [['directory', 'bucket'], ['bucket']]);
    const interactionUsers = model('ac_interaction_users', {
      id: { ...primary }, name: D.TEXT, hidden: D.BOOLEAN, updated: D.BIGINT
    }, [['updated']]);
    const groupReportRuns=model('ac_group_report_runs',{id:{...primary},directory:D.STRING(64),kind:D.STRING(16),started:D.BIGINT,state:D.STRING(24),detail:D.TEXT},[['started'],['directory','started']]);
    const interactionSeen = model('ac_interaction_seen', {
      id: { ...primary }, received: D.BIGINT
    }, [['received']]);
    const speakers = model(
      'ac_speakers',
      {
        id: { ...primary },
        directory: D.STRING(64),
        userId: { ...required },
        name: D.TEXT,
        history: D.TEXT,
        seen: D.TEXT,
        messages: D.BIGINT,
        lastSeen: D.BIGINT
      },
      [
        ['directory', 'lastSeen'],
        ['directory', 'messages']
      ]
    );
    const imports = model('ac_qq_imports', {
      id: { ...primary },
      platform: { ...required },
      botId: { ...required },
      groupId: { ...required },
      actor: D.TEXT,
      at: D.BIGINT,
      stats: D.TEXT,
      report: D.TEXT
    });
    const coverage = model('ac_activity_since', { id: { ...primary }, since: D.BIGINT });
    const rooms = model('ac_group_index', {
      id: { ...primary },
      platform: { ...required },
      botId: { ...required },
      groupId: { ...required },
      name: D.TEXT
    });
    const rules = model('ac_group_rules', {
      id: { ...primary },
      platform: { ...required },
      botId: { ...required },
      groupId: { ...required },
      revision: D.INTEGER,
      body: D.TEXT
    });
    const record = () => ({
      id: { ...primary },
      directory: D.STRING(64),
      platform: { ...required },
      botId: { ...required },
      groupId: { ...required },
      userId: { ...required },
      name: D.TEXT,
      state: D.STRING(24),
      createdAt: D.BIGINT,
      expiresAt: D.BIGINT,
      updatedAt: D.BIGINT,
      actor: { ...required },
      detail: D.TEXT
    });
    const requests = model('ac_join_requests', { ...record(), flag: D.TEXT, subtype: D.STRING(16), reason: D.TEXT, filtered: D.BOOLEAN }, [
      ['directory', 'createdAt'],
      ['state', 'expiresAt']
    ]);
    const challenges = model(
      'ac_verifications',
      {
        ...record(),
        answer: D.STRING(32),
        seen: D.TEXT,
        progress: D.INTEGER,
        attempts: D.INTEGER,
        remaining: D.INTEGER,
        remindAt: D.BIGINT,
        penalty: D.STRING(16)
      },
      [
        ['directory', 'userId', 'state'],
        ['state', 'expiresAt']
      ]
    );
    const syncStates = model('ac_sync_states', {
      id: { ...primary },
      platform: { ...required },
      botId: { ...required },
      kind: D.STRING(16),
      payload: D.TEXT('long')
    });
    const recentReceipts = model('ac_recent_receipts', { id: { ...primary }, hashes: D.TEXT });
    const flowRuns = model('ac_flow_runs',{id:{...primary},flowId:{...required},started:D.BIGINT,status:D.STRING(12),body:D.TEXT('long')},[['flowId','started'],['started']]);
    const messageStats = model(
      'ac_message_stats',
      {
        command: D.TEXT,
        platform: { ...required },
        botId: { ...required },
        id: { ...primary },
        owner: D.STRING(64),
        received: D.BIGINT,
        scope: D.STRING(8),
        sender: D.STRING(64),
        outcome: D.STRING(16),
        reply: D.STRING(12)
      },
      [['owner','received'], ['received']]
    );
    const socialRequests = model(
      'ac_social_requests',
      {
        platform: { ...required },
        botId: { ...required },
        fingerprint: { ...primary },
        id: D.STRING(64),
        owner: D.STRING(64),
        createdAt: D.BIGINT,
        state: D.STRING(20),
        payload: D.TEXT('long')
      },
      [['owner', 'createdAt'], ['createdAt'], ['id']]
    );
    const reportRuns = model(
      'ac_sync_report_runs',
      {
        id: { ...primary },
        directory: D.STRING(64),
        createdAt: D.BIGINT,
        period: D.STRING(8),
        dueAt: D.BIGINT,
        payload: D.TEXT('long'),
        tables: D.TEXT('long')
      },
      [['directory', 'createdAt'], ['dueAt']]
    );
    const notificationJobs = model(
      'ac_sync_notifications',
      {
        id: { ...primary },
        directory: D.STRING(64),
        createdAt: D.BIGINT,
        state: D.STRING(16),
        payload: D.TEXT('long')
      },
      [
        ['directory', 'createdAt'],
        ['state', 'createdAt']
      ]
    );
    const syncRecords = model(
      'ac_sync_records',
      {
        id: { ...primary },
        directory: D.STRING(64),
        caller: D.STRING(64),
        createdAt: D.BIGINT,
        summary: D.TEXT('long')
      },
      [['directory', 'createdAt']]
    );
    const syncDetails = model(
      'ac_sync_details',
      {
        id: { ...primary },
        record: D.STRING(64),
        position: D.INTEGER,
        payload: D.TEXT('long')
      },
      [['record', 'position']]
    );
    const contactJobs = model(
      'ac_contact_jobs',
      {
        id: { ...primary },
        directory: D.STRING(64),
        caller: D.STRING(64),
        state: D.STRING(16),
        createdAt: D.BIGINT,
        updatedAt: D.BIGINT,
        processed: D.INTEGER,
        total: D.INTEGER,
        receipt: D.TEXT('long'),
        payload: D.TEXT('long'),
        fingerprint: D.STRING(64)
      },
      [
        ['state', 'createdAt'],
        ['directory', 'createdAt']
      ]
    );
    const contactImports = model(
      'ac_contact_imports',
      {
        caller: D.STRING(64),
        id: { ...primary },
        directory: D.STRING(64),
        createdAt: D.BIGINT,
        summary: D.TEXT('long'),
        issues: D.TEXT('long'),
        undo: D.TEXT('long')
      },
      [['directory', 'createdAt']]
    );
    const logs = model('ac_guard_log', { ...record(), action: D.STRING(24), seconds: D.INTEGER }, [['directory', 'createdAt']]);
    for (const table of [
      sets,
      entries,
      pushSettings,
      syncStates,
      recentReceipts,
      flowRuns,
      messageStats,
      socialRequests,
      reportRuns,
      notificationJobs,
      syncRecords,
      syncDetails,
      contactJobs,
      contactImports,
      campaigns,
      pushes,
      events,
      activity,
      interactionDays,interactionHours,
      interactionUsers,
      groupReportRuns,interactionSeen,
      speakers,
      imports,
      coverage,
      chatPreferences,
      chatRooms,
      chatHealth,
      chatProfiles,
      chatReads,
      chatIncoming,
      chatReceipts,
      chatMessages,
      rooms,
      rules,
      requests,
      challenges,
      logs
    ])
      await table.sync();
    // Older databases only recorded the actor inside the summary.
    const qi = db.getQueryInterface();
    const runsTable=groupReportRuns.getTableName();
    if(!(await qi.describeTable(runsTable)).detail)await qi.addColumn(runsTable,'detail',D.TEXT);
    const contactsTable=entries.getTableName();
    const columns = await qi.describeTable(contactsTable);
    if (!columns.destination) await qi.addColumn(contactsTable, 'destination', D.TEXT);
    if (!columns.memberProtected) await qi.addColumn(contactsTable, 'memberProtected', D.BOOLEAN);
    const name = contactImports.getTableName();
    if (!(await qi.describeTable(name)).caller) await qi.addColumn(name, 'caller', D.STRING(64));
    for (;;) {
      const legacy = await contactImports.findAll({ where: { caller: null }, attributes: ['id', 'summary'], limit: 250 });
      if (!legacy.length) break;
      await db.transaction(async (transaction) => {
        for (const row of legacy) {
          const { actor } = JSON.parse(String(row.get('summary')));
          await row.update({ caller: importCaller(typeof actor === 'string' && actor !== '控制台' ? actor : undefined) }, { transaction });
        }
      });
    }
    return {
      db,
      sets,
      entries,
      pushSettings,
      syncStates,
      recentReceipts,
      flowRuns,
      messageStats,
      socialRequests,
      reportRuns,
      notificationJobs,
      syncRecords,
      syncDetails,
      contactJobs,
      contactImports,
      campaigns,
      pushes,
      events,
      activity,
      interactionDays,interactionHours,
      interactionUsers,
      groupReportRuns,interactionSeen,
      speakers,
      imports,
      coverage,
      chatPreferences,
      chatRooms,
      chatHealth,
      chatProfiles,
      chatReads,
      chatIncoming,
      chatReceipts,
      chatMessages,
      rooms,
      rules,
      requests,
      challenges,
      logs,
      instance,
      owned: !instance
    };
  } catch (e) {
    if (!instance) await db.close();
    throw e;
  }
}
export function sql() {
  return (startup ??= open().catch((e) => {
    startup = undefined;
    throw e;
  }));
}
let chain = Promise.resolve();
export function write<T>(fn: () => Promise<T>) {
  const task = chain.then(fn);
  chain = task.then(
    () => {},
    () => {}
  );
  return task;
}
export async function close() {
  await chain;
  const pool = await startup;
  startup = undefined;
  if (pool?.owned) await pool.db.close();
}
