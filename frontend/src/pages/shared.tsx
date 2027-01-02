import { Spinner } from '@/components/ui/spinner';
import { useConfirm } from '@/components/ui/alert-dialog';
import { DialogContent } from '@/components/ui/dialog';
import { Button, buttonVariants } from '@/components/ui/button';
import { Upload as UploadIcon } from 'lucide-preact';
import { createContext, type ComponentChildren } from 'preact';
import { useContext, useEffect, useRef, useState } from 'preact/hooks';
import { operationsUrl } from '@/api/console';
import type { State } from '@/api/console';

export const ConsoleContext = createContext<{
  administrator?: boolean;
  can: (action: string) => boolean;
  cardViews: string[];
  feedback: ComponentChildren;
  state: State;
  sessionId: string;
  busy: boolean;
  save: (action: string, body: unknown) => Promise<State | undefined>;
}>(null!);
export const useConsole = () => useContext(ConsoleContext);
// Native fieldset semantics cover nested inputs, buttons and selects without changing layout.
export function SavingFields({ children }: { children: ComponentChildren }) {
  const { busy } = useConsole();
  return (
    <>
      {busy && (
        <div role='status' className='flex items-center gap-2 text-sm text-muted-foreground py-2'>
          <Spinner />
          正在保存，请稍候…
        </div>
      )}
      <fieldset className='saving-fields contents' disabled={busy} aria-busy={busy}>
        {children}
      </fieldset>
    </>
  );
}
export function Dialog({ title, close, children }: { title: string; close: () => void; children: ComponentChildren }) {
  const { feedback, busy } = useConsole();
  return (
    <DialogContent title={title} close={close} locked={busy}>
      <SavingFields>{children}</SavingFields>
      {feedback}
    </DialogContent>
  );
}
export function Allowed({ action, children }: { action: string; children: ComponentChildren }) {
  const { can } = useConsole();
  return action.split(' ').every(can) ? <>{children}</> : null;
}
export function Picture({ id, thumbnail = false }: { id: string; thumbnail?: boolean }) {
  return <PreviewImage key={id} id={id} thumbnail={thumbnail} />;
}
function PreviewImage({ id, thumbnail }: { id: string; thumbnail: boolean }) {
  const [loaded, markLoaded] = useState(false);
  const [failed, fail] = useState(false);
  const [attempt, retry] = useState(0);
  const { sessionId } = useConsole();
  const [src, set] = useState('');
  const local = useConsole().can('view.assets') && /^[a-f0-9]{64}\./.test(id);
  useEffect(() => {
    if (!local) return;
    const controller = new AbortController();
    let url = '';
    set('');
    fetch(operationsUrl('assets/' + id), { headers: { 'X-Panel-Session': sessionId }, signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw Error();
        return res.blob();
      })
      .then((blob) => {
        if (!controller.signal.aborted) {
          url = URL.createObjectURL(blob);
          set(url);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) fail(true);
      });
    return () => {
      controller.abort();
      URL.revokeObjectURL(url);
    };
  }, [id, local, sessionId, attempt]);
  const source = local ? src : /^https?:\/\//i.test(id) ? id : '';
  if (failed)
    return (
      <span className='warn' role='status'>
        无法读取图片
        {!thumbnail && (
          <Button
            size='sm'
            onClick={() => {
              set('');
              fail(false);
              retry((n) => n + 1);
            }}
          >
            重试加载
          </Button>
        )}
      </span>
    );
  return source ? (
    <>
      {!thumbnail && !loaded && <small role="status">正在加载图片…</small>}
      <img key={attempt} src={source} onLoad={()=>markLoaded(true)} onError={() => fail(true)}
        loading={thumbnail ? 'lazy' : 'eager'} referrerPolicy='no-referrer' alt='图片预览' />
    </>
  ) : local ? (
    <small role='status'>正在加载图片…</small>
  ) : null;
}
const imageTypes = 'image/png,image/jpeg,image/webp,image/gif';
export function Upload({ choose, tile = false }: { choose?: (id: string) => void; tile?: boolean }) {
  const ask = useConfirm();
  const { busy, save, can } = useConsole();
  const [drag, setDrag] = useState(false);
  const uploading = useRef(false);
  if (!can('upload')) return null;
  async function upload(files: FileList | null | undefined) {
    if (busy || uploading.current || !files?.length) return;
    const file = files[0];
    const reject = (description: string) => ask({ title: '无法上传图片', description });
    if (files.length > 1) return reject('请一次拖入一张图片。');
    if (!file.size) return reject('文件为空，请重新选择图片。');
    if (file.type && file.type !== 'application/octet-stream' && !imageTypes.split(',').includes(file.type))
      return reject('请选择 PNG、JPEG、WebP 或 GIF 图片。');
    if (file.size > 5242880) return reject('图片不能超过 5 MiB');
    uploading.current = true;
    try {
      const result = await save('upload', file);
      if (result?.uploaded) choose?.(result.uploaded);
    } finally {
      uploading.current = false;
    }
  }
  return (
    <label className={tile ? 'upload asset-drop' : buttonVariants({ className: 'upload cursor-pointer' })}
      data-drag={drag} aria-disabled={busy}
      onDragOver={tile ? e => { e.preventDefault(); setDrag(!busy); } : undefined}
      onDragLeave={tile ? () => setDrag(false) : undefined}
      onDrop={tile ? e => {
        e.preventDefault();
        setDrag(false);
        void upload(e.dataTransfer?.files);
      } : undefined}>
      <UploadIcon aria-hidden='true' />
      {tile ? <><b>拖入图片或点击上传</b><small>PNG、JPEG、GIF、WebP<br />每次一张，最大 5 MiB</small></> : '上传图片'}
      <input type='file' aria-label='上传图片' aria-description='支持 PNG、JPEG、WebP 和 GIF，每张最多 5 MiB'
        accept={imageTypes} disabled={busy}
        onChange={e => {
          void upload(e.currentTarget.files);
          e.currentTarget.value = '';
        }} />
    </label>
  );
}
export function Gallery({
  children,
  choose,
  selected,
  ids,
  previewIds,
  references
}: {
  children?: ComponentChildren;
  ids?: string[];
  previewIds?: string[];
  references?: Map<string, Set<string>>;
  choose?: (id: string) => void;
  selected?: string;
}) {
  const { state } = useConsole();
  const [view, show] = useState('');
  const images = previewIds ?? ids ?? state.assets;
  const position = images.indexOf(view);
  const controls = useRef<HTMLDivElement>(null);
  function move(next: number) {
    if (!images[next]) return;
    // A disabled end button loses focus. Keep arrow navigation inside the dialog.
    if (next === 0 || next === images.length - 1) controls.current?.focus({ preventScroll: true });
    show(images[next]);
  }
  return (
    <div
      className='gallery'
      onKeyDown={(e) => {
        if (!view || position < 0 || e.ctrlKey || e.metaKey || e.altKey) return;
        const next = e.key === 'ArrowLeft' ? position - 1 : e.key === 'ArrowRight' ? position + 1 : -1;
        if (images[next]) {
          e.preventDefault();
          move(next);
        }
      }}
    >
      {children}
      {!!view && (
        <Dialog title='素材预览' close={() => show('')}>
          <div className='large'>
            {images.length > 1 && position >= 0 && (
              <div ref={controls} tabIndex={-1} role='group' aria-label='切换素材' className='row mb-3'>
                <Button size='sm' disabled={!position} onClick={() => move(position - 1)}>
                  上一张
                </Button>
                <small role='status'>
                  {position + 1} / {images.length}
                </small>
                <Button size='sm' disabled={position === images.length - 1} onClick={() => move(position + 1)}>
                  下一张
                </Button>
              </div>
            )}
            <div className="asset-stage"><Picture id={view} /></div>
            <p className="asset-filename" title={view}>{view} <span className="ml-2">透明区域以方格显示</span></p>
            {references && <p>引用来源　{Array.from(references.get(view) ?? []).join('、') || '未发现已保存内容的静态引用'}</p>}
          </div>
        </Dialog>
      )}
      {(ids ?? state.assets).map((id) => (
        <Button
          key={id}
          title={choose ? '选择图片' : '查看素材'}
          aria-pressed={choose ? selected === id : undefined}
          variant={selected === id ? 'selected' : 'outline'}
          aria-label={(choose ? '选择图片 ' : '查看素材 ') + id}
          onClick={() => (choose ? choose(id) : show(id))}
        >
          <Picture id={id} thumbnail />
          <small>
            {id.slice(0, 8)}.{id.split('.')[1]} {references && ' · ' + (references.get(id)?.size ?? 0) + ' 个来源'}
          </small>
        </Button>
      ))}
    </div>
  );
}
