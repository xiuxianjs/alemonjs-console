import { WindowRows } from '@/components/ui/continuous';
import type { ComponentChildren } from 'preact';
import { useState, useRef } from 'preact/hooks';
import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-preact';
import { Button } from './button';
import { Empty } from './empty';
import { Checkbox } from './checkbox';
import { DetailView } from './detail-view';
import { NativeSelect } from './native-select';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from './table';

type Column<T> = { label: string; value: (row: T) => number | string; render?: (row: T) => ComponentChildren };
type Props<T> = { label: string; columns: Column<T>[]; rows: T[]; filterKey?: string };

const collator = new Intl.Collator('zh-CN', { numeric: true });
export function DataTable<T>({ label, columns, rows, filterKey }: Props<T>) {
  const root = useRef<HTMLDivElement>(null);
  const [sort, order] = useState(0);
  const [hidden, hide] = useState<string[]>([]);

  const visible = columns.filter(c => !hidden.includes(c.label));
  const sorted = sort ? rows.slice() : rows;
  const column = columns[Math.abs(sort) - 1];
  if (column)
    sorted.sort((a, b) => {
      const x = column.value(a),
        y = column.value(b);
      return Math.sign(sort) * (typeof x === 'number' && typeof y === 'number' ? x - y : collator.compare(String(x), String(y)));
    });

  function change(next: number) {
    order(next);

  }
  return (
    <div ref={root} data-slot='data-table' tabIndex={-1} role='region' aria-label={label + '列表'}>
      <div className='row my-2'>
        <small role='status'>
          共 {rows.length} 条
        </small>
        <NativeSelect className='table-sort' aria-label={label + '排序'} value={String(sort)} onChange={e => change(Number(e.currentTarget.value))}>
          <option value='0'>默认顺序</option>
          {visible.map(c => {
            const n = columns.indexOf(c) + 1;
            return [<option value={n}>{c.label}升序</option>, <option value={-n}>{c.label}降序</option>];
          })}
        </NativeSelect>
        <DetailView title='显示列'>
          <div className='actions py-2'>
            {columns.slice(1).map(c => (
              <label key={c.label} className='inline-flex items-center gap-1 text-sm'>
                <Checkbox
                  checked={!hidden.includes(c.label)}
                  onInput={e => {
                    const checked = e.currentTarget.checked;
                    hide(checked ? hidden.filter(x => x !== c.label) : [...hidden, c.label]);
                    if (column === c) change(0);
                  }}
                />
                {c.label}
              </label>
            ))}
          </div>
        </DetailView>
      </div>
      <Table className='responsive-table' aria-label={label}>
        <TableHeader>
          <TableRow>
            {visible.map(c => {
              const n = columns.indexOf(c) + 1;
              const Icon = sort === n ? ArrowUp : sort === -n ? ArrowDown : ArrowUpDown;
              return (
                <TableHead key={c.label} scope='col' aria-sort={sort === n ? 'ascending' : sort === -n ? 'descending' : undefined}>
                  <Button variant='ghost' size='sm' onClick={() => change(sort === n ? -n : sort === -n ? 0 : n)}>
                    {c.label}
                    <Icon aria-hidden='true' />
                  </Button>
                </TableHead>
              );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {<WindowRows table scope={"../components/ui/data-tablesorted:"+(label+filterKey+sort)} estimate={52} rows={sorted} render={(row, i) => (
            <TableRow key={i}>
              {visible.map((c, j) => (
                <TableCell key={c.label} data-label={j ? c.label : undefined}>
                  {c.render ? c.render(row) : c.value(row)}
                </TableCell>
              ))}
            </TableRow>
          )}/>}
        </TableBody>
      </Table>
      {!rows.length && <Empty>没有匹配的记录</Empty>}

    </div>
  );
}
