const colors = ['#2465a3', '#087568', '#8b4b99', '#a44357', '#955422', '#5254a3'];
function groupColor(id: string) {
  let hash = 0;
  for (const c of id) hash = (hash * 31 + c.charCodeAt(0)) >>> 0;
  return colors[hash % colors.length];
}

export function Avatar({ name, appId, openId, groupId }: { name: string; appId?: string; openId?: string; groupId?: string }) {
  const src = appId && /^[0-9]+$/.test(appId) && openId && /^[a-fA-F0-9]{32}$/.test(openId) ? `https://q.qlogo.cn/qqapp/${appId}/${openId}/640` : '';
  return (
    <span aria-hidden='true' className='relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full'>
      <span
        style={groupId ? { backgroundColor: groupColor(groupId), color: 'white' } : undefined}
        className='flex h-full w-full items-center justify-center rounded-full bg-accent font-medium text-accent-foreground'
      >
        {groupId && (!name.trim() || name === groupId) ? '群' : Array.from(name.trim())[0]?.toUpperCase() || '?'}
      </span>
      {src && (
        <img
          key={src}
          src={src}
          alt=''
          loading='lazy'
          referrerPolicy='no-referrer'
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
          onError={e => {
            e.currentTarget.hidden = true;
          }}
        />
      )}
    </span>
  );
}
