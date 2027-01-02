import { useState } from 'preact/hooks';
import { Search, Heart, Smile, Plus, Clock } from 'lucide-preact';
import { Picture, useConsole } from '../shared';

const emojiGroups = [
  ['笑脸', '😀😃😄😁😆😅🤣😂🙂🙃😉😊😇🥰😍😘😋😛😜🤪🤭🤫🫣🤔🫡🤐😶😏😒🙄😬😌😔🥺🥹😭😤😡😱😳😢😓😴🥱🤓😎🤩🥳😇🤗'],
  ['手势','👍👎👌🤌✌🤞🫰🤟🤘🤙👈👉👆👇👏🙌🫶🙏🤝💪👋🖐✋👌'],
  ['动物','🐶🐱🐭🐹🐰🦊🐻🐼🐨🐯🦁🐮🐷🐸🐵🙈🙉🙊🐔🐧🐦🐤🦆🐝'],
  ['食物','🍏🍎🍐🍊🍋🍌🍉🍇🍓🫐🍈🍒🍑🥭🍍🥝🥑🍕🍟🍔🍜🍣🍰🍺'],
  ['庆祝','❤🧡💛💚💙💜💞💖💘💯💢💥💫💦🌹🌻🍀🔥🎉🎊🥇🏆🎁🌙']
];
const tabs = [['搜索',Search],['表情',Smile],['收藏图片',Heart],['最近使用',Clock]] as const;
const savedImages = new Map<string,string[]>();
const used = new Map<string,string[]>();
export function FacePanel({insert, select, upload, close}:{
  insert:(s:string)=>void; select:(id:string)=>void; upload:()=>void; close:()=>void;
}) {
  const {sessionId,can,state} = useConsole();
  const [current, tab] = useState('表情');
  const [query, search] = useState('');
  const recent = used.get(sessionId) || [];
  const assets = can('view.assets') ? state.assets : [];
  const [stars, update] = useState(savedImages.get(sessionId) || []);
  const [onlyStars, filterStars] = useState(false);
  function toggle(id:string) {
    const next = stars.includes(id) ? stars.filter(x=>x!==id) : [id,...stars];
    savedImages.set(sessionId,next);
    update(next);
  }
  const options = tabs.filter(([label]) => label !== '收藏图片' || can('view.assets'));
  function add(symbol:string) {
    used.set(sessionId,[symbol,...recent.filter(x=>x!==symbol)].slice(0,24));
    insert(symbol);
  }
  return <div className="chat-emoji qq-emotes" role="dialog" aria-label="表情面板">
    {current==='搜索' && <label className="chat-search"><Search size={14}/><input type="search" autoFocus placeholder="笑脸、手势、动物、食物、庆祝" value={query} onInput={e=>search(e.currentTarget.value)}/></label>}
    <div className="qq-emotes-body">
      {current==='收藏图片' ? <>
        <label className="room-check"><input type="checkbox" checked={onlyStars} onChange={e=>filterStars(e.currentTarget.checked)}/>只看本次收藏</label>
        <div className="qq-emote-images">
          {can('upload') && <button title="添加图片" aria-label="添加表情图片" onClick={upload}><Plus /><span>添加图片</span></button>}
          {assets.filter(asset=>!onlyStars || stars.includes(asset)).map(asset =>
            <div key={asset} className="qq-asset-tile">
              <button aria-label="附加素材图片" onClick={()=>select(asset)}><Picture id={asset} thumbnail /></button>
              <button aria-label={stars.includes(asset)?'取消收藏图片':'收藏这张图片'} aria-pressed={stars.includes(asset)}
                onClick={()=>toggle(asset)}><Heart size={14} fill={stars.includes(asset)?'currentColor':'none'}/></button>
            </div>)}
        </div>
        <small>来自 Console 素材库，选择后可在输入框预览。</small>
      </> : current==='最近使用' ? <>
        {!recent.length && <small>选择表情后会显示在这里</small>}
        <div className="qq-emote-grid">{recent.map(symbol=><button key={symbol} onClick={()=>add(symbol)}>{symbol}</button>)}</div>
      </> : <>
        {emojiGroups.filter(([name,chars])=>current!=='搜索' || name.includes(query) || chars.includes(query)).map(([name,chars])=>
          <section key={name}><small>{name}</small><div className="qq-emote-grid">
            {Array.from(chars).map((symbol,i)=><button key={i} onClick={()=>add(symbol)}>{symbol}</button>)}
          </div></section>)}
      </>}
    </div>
    <div className="qq-emote-tabs">
      {options.map(([label,Icon])=><button key={label} title={label} aria-label={label} aria-pressed={current===label}
        onClick={()=>tab(label)}><Icon size={17}/><span>{label}</span></button>)}
      <button aria-label="关闭表情面板" onClick={close}>×</button>
    </div>
  </div>;
}
