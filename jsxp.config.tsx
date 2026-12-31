import React from 'react';
import { defineConfig } from 'jsxp';
import { CardView } from './src/features/groups/card-view.js';
import type { Card } from './src/features/groups/cards.js';

const panel: Card = {
  title: '管理面板', subtitle: '群 102400', buttons: [],
  rows: [['入群申请', '2 待处理'], ['入群验证', '已开启'], ['自动群管', '已开启'], ['本群管理员', '3 人'], ['本地黑名单', '1 人']].map(([label,value])=>({ label,value }))
};
const ranking: Card = {
  title: '本周 · 群活跃榜', subtitle: '依次比较活跃天数、发言覆盖的小时数和消息量', buttons: [],
  rows: ['青柠','小满','星河','云朵'].map((name,i)=>({label:(i+1)+'. '+name,value:(7-i)+'天 · '+(22-i)+'时 · '+(48-i*4)+'条'})),
  trend: { label: '每日发言', counts: [8,18,4,16,11,19,7] }
};
const status: Card = {
  title:'机器人状态 · 概览', subtitle:'运行监控', buttons:[],
  rows:[{label:'在线账号',value:'3 / 3'},{label:'今日消息',value:'1,256 条'}]
};
function previews(platform: string) {
  return {
    '/': {component:<CardView card={ranking} platform={platform} footer="群聊互动"/>},
    '/groups': {component:<CardView card={panel} platform={platform} footer="群聊管理"/>},
    '/status': {component:<CardView card={status} platform={platform} footer="运行监控"/>}
  };
}
const harbor = previews('discord');
export default defineConfig({
  routes: {
    ...previews('qq-bot'),
    '/harbor': harbor['/'],
    '/harbor/groups': harbor['/groups'],
    '/harbor/status': harbor['/status']
  }
});
