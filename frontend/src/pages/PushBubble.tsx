import type { ReplyBlock } from '@/api/console';
import type { Samples } from './CanvasPreview';
import { FormatPreview } from './FormatFields';
import { ImagePreview } from './ImageFields';

export function PushBubble({ group, values = {} }: { group: ReplyBlock[]; values?: Samples }) {
  return (
    <div className="mail-bubble">
      {group.map((block, n) =>
        block.type === 'image' || block.type === 'canvas' ? (
          <ImagePreview key={n} image={block} values={values} maxHeight={280} />
        ) : (
          <FormatPreview key={n} block={block} values={values} />
        )
      )}
    </div>
  );
}
