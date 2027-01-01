import type { ComponentChildren } from 'preact';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { Pane } from './Client';

type Props = {
  title: string;
  label: string;
  options: [string, string, number][];
  current: string;
  select: (value: string) => void;
  children: ComponentChildren;
};

export function DirectoryPane({ title, label, options, current, select, children }: Props) {
  return (
    <Pane>
      <div className="directory-pane" role="group" aria-label={title}>
        {children}
        <NativeSelect className="directory-mobile" aria-label={label} value={current} onChange={e => select(e.currentTarget.value)}>
          {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
        </NativeSelect>
        <div className="directory-options" role="group" aria-label={label}>
          {options.map(([value, name, count]) => (
            <Button key={value} variant="ghost" aria-pressed={current === value} onClick={() => select(value)}>
              <span title={name}>{name}</span><small>{count}</small>
            </Button>
          ))}
        </div>
      </div>
    </Pane>
  );
}

export function DirectoryEmpty({ icon, title, children }: {
  icon: ComponentChildren;
  title: string;
  children?: ComponentChildren;
}) {
  return (
    <div className="directory-empty">
      {icon}
      <b>{title}</b>
      {children && <small>{children}</small>}
    </div>
  );
}
