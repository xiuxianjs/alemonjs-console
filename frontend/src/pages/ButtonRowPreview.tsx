import { Badge } from '@/components/ui/badge';

export function ButtonRowPreview({ labels }: { labels: string[] }) {
  return <div className="format-buttons">
    {labels.map((label, index) => <Badge key={index} variant="outline">{label || '按钮'}</Badge>)}
  </div>;
}
