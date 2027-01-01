import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { withChrome } from './chrome.mjs';

const { outputFiles } = await build({
  write: false,
  bundle: true,
  jsx: 'automatic',
  jsxImportSource: 'preact',
  alias: { '@': process.cwd() + '/frontend/src' },
  stdin: { resolveDir: process.cwd(), loader: 'tsx', contents: `
    import {render} from 'preact';
    import {useState} from 'preact/hooks';
    import {Tabs} from './frontend/src/components/ui/tabs';
    import {ToggleGroup} from './frontend/src/components/ui/toggle-group';
    import {DropdownMenu} from './frontend/src/components/ui/dropdown-menu';
    import {Switch} from './frontend/src/components/ui/switch';
    import {Checkbox} from './frontend/src/components/ui/checkbox';
    import {TooltipButton} from './frontend/src/components/ui/tooltip';
    import {Slider} from './frontend/src/components/ui/slider';
    import {More} from './frontend/src/components/ui/continuous';
    import {SearchInput} from './frontend/src/components/ui/input-group';
    import {Chart} from './frontend/src/components/ui/chart';
    import {DataTable} from './frontend/src/components/ui/data-table';
    import {Field} from './frontend/src/components/ui/field';
    import {Input} from './frontend/src/components/ui/input';
    import {Loading} from './frontend/src/components/ui/skeleton';
    import {Progress} from './frontend/src/components/ui/progress';
    import {Avatar} from './frontend/src/components/ui/avatar';
    import {Toast} from './frontend/src/components/ui/toast';
    function Example() {
      const [tab, select] = useState(0);
      const [value, choose] = useState(0);
      const names = ['文本','图片','链接'];
      const [enabled, enable] = useState(false);
      const [offset, go] = useState(0);
      const [query, search] = useState('');
      const [cursor, inspect] = useState(99);
      const points = [7,3,9].map((value,i)=>({value,time:i*5000}));
      return <>
        <DropdownMenu label="操作" items={[
          {label:'Alpha',onSelect:()=>{}},
          {label:'Absent',disabled:true,onSelect:()=>{}},
          {label:'Archive',checked:enabled,onSelect:()=>enable(!enabled)}
        ]}/>
        <Switch aria-label="统计" checked={enabled} onCheckedChange={enable}/>
        <Checkbox aria-label="选择记录"/>
        <Tabs label="内容" items={names} value={tab} onValueChange={select}>{names[tab]}</Tabs>
        <ToggleGroup label="格式" items={names.map((label,value) => ({label,value}))} value={value} onValueChange={choose} />
        <TooltipButton label="切换主题" onClick={()=>{}}>☀</TooltipButton>
        <Slider min={1} max={10} defaultValue={4} aria-label="音量"/>
        <div id='continuation' style={{height:80,overflow:'auto'}} tabIndex={0}><div style={{height:500}}>名单</div>{!offset ? <More token={0} load={()=>go(1)}/> : <div>已追加名单</div>}</div>
        <SearchInput placeholder="搜索群聊" value={query} onValueChange={search}/>
        <Chart label="请求" points={points} cursor={cursor} format={n=>n+'次'} inspect={time=>inspect(time/5000)} />
        <DataTable label="记录" rows={points} columns={[{label:'时间',value:p=>p.time},{label:'次数',value:p=>p.value}]}/>
        <div id="notifications" style="pointer-events:none"></div>
      </>;
    }
    import {AlertDialogProvider,useConfirm} from './frontend/src/components/ui/alert-dialog';
    function Review() {
      const ask = useConfirm();
      window.review = async () => {
        window.controller = new AbortController();
        return ask({title:'核对目标',description:'测试撤销',action:'确认提交',signal:window.controller.signal});
      };
      return null;
    }
    render(<AlertDialogProvider><Example/><Review/></AlertDialogProvider>, document.body);
    function Details() {
      const [name, setName] = useState('');
      return <div id="shared-details">
        <Avatar name="隔离成员" />
        <Loading>正在读取名单</Loading>
        <Progress label="名单进度" value={110}/>
        <Field label="名单名称" description="最多 48 个字" required error={name.trim() ? '' : '请输入名称'}>
          {props => <Input {...props} value={name} onInput={e => setName(e.currentTarget.value)} />}
        </Field>
      </div>;
    }
    window.showDetails = () => render(<Details/>, document.body);
    window.notifyTest = () => {
      const root = document.getElementById('notifications');
      render(<Toast notice={{id:1,message:'已保存'}} dismiss={()=>render(null,root)}/>,root);
    };
  ` }
});
await withChrome(async page => {
  await page.addScriptTag({content:outputFiles[0].text});
  for (const role of ['tab','button']) {
    const items = role === 'tab' ? page.getByRole(role) : page.getByRole('group',{name:'格式'}).getByRole(role);
    await items.first().focus();
    for (const [key,index] of [['ArrowLeft',2],['ArrowRight',0],['End',2],['Home',0],['ArrowRight',1]]) {
      await page.keyboard.press(key);
      const active = items.nth(index);
      assert.ok(await active.evaluate(el => el === document.activeElement));
      assert.equal(await active.getAttribute(role === 'tab' ? 'aria-selected' : 'aria-pressed'), 'true');
      assert.equal(await items.evaluateAll(nodes => nodes.filter(el => el.tabIndex === 0).length),1);
      if (role === 'tab') assert.equal(await page.getByRole('tabpanel').textContent(), await active.textContent());
    }
  }
  const trigger = page.getByRole('button', {name:'操作'});
  const toggle = page.getByRole('switch', {name:'统计'});
  const check = page.getByRole('checkbox', {name:'选择记录'});
  const focused = async el => assert.ok(await el.evaluate(node => node === document.activeElement));
  await trigger.focus();
  await page.keyboard.press('ArrowDown');
  await focused(page.getByRole('menuitem',{name:'Alpha'}));
  await page.keyboard.press('a');
  await focused(page.getByRole('menuitemcheckbox',{name:'Archive', checked:false}));
  await page.keyboard.press('Escape');
  await focused(trigger);
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Tab');
  await focused(toggle);
  await page.keyboard.press('Space');
  assert.equal(await toggle.getAttribute('aria-checked'),'true');
  await page.keyboard.press('Tab');
  await focused(check);
  await page.keyboard.press('Space');
  assert.ok(await check.isChecked());
  await trigger.focus();
  await page.keyboard.press('ArrowUp');
  await focused(page.getByRole('menuitemcheckbox',{name:'Archive', checked:true}));
  await page.keyboard.press('ArrowUp');
  await focused(page.getByRole('menuitem',{name:'Alpha'}));
  const theme = page.getByRole('button',{name:'切换主题'});
  const tip = page.getByRole('tooltip');
  await theme.focus();
  await tip.waitFor();
  await theme.hover();
  await page.mouse.move(650,600);
  assert.equal(await tip.count(),1);
  await page.keyboard.press('Escape');
  await tip.waitFor({state:'hidden'});
  await focused(theme);
  await page.keyboard.press('Tab');
  const range = page.getByRole('slider',{name:'音量'});
  await focused(range);
  for (const [key,expected] of [['End','10'],['Home','1'],['ArrowRight','2']]) {
    await page.keyboard.press(key);
    assert.equal(await range.inputValue(),expected);
  }
  const region = page.locator('#continuation');
  await region.focus();
  await page.keyboard.press('End');
  await page.getByText('已追加名单').waitFor();
  await focused(region);
  const search = page.getByRole('searchbox',{name:'搜索群聊'});
  await search.fill('搜索结果为空');
  await page.keyboard.press('Escape');
  assert.equal(await search.inputValue(),'');
  await focused(search);
  await search.fill('第二次');
  await page.getByRole('button',{name:'清空搜索'}).click();
  await focused(search);
  assert.equal(await search.inputValue(),'');
  const chart = page.getByRole('slider',{name:'请求采样点'});
  await chart.focus();
  for (const [key,value] of [['Home',7],['ArrowRight',3],['End',9]]) {
    await page.keyboard.press(key);
    assert.ok((await chart.getAttribute('aria-valuetext')).endsWith(value+'次'));
    assert.ok((await page.getByRole('img').getAttribute('aria-label')).endsWith(value+'次'));
  }
  const table = page.getByRole('table',{name:'记录'});
  const header = table.getByRole('button',{name:'次数'});
  await header.click();
  assert.equal(await table.locator('th[aria-sort]').count(),1);
  assert.equal(await table.locator('tbody tr:first-child td:last-child').textContent(),'3');
  await header.click();
  assert.equal(await table.locator('tbody tr:first-child td:last-child').textContent(),'9');
  const columns = page.getByRole('button',{name:'显示列',exact:true});
  const tableBounds = await table.boundingBox();
  const countColumn = page.getByRole('checkbox',{name:'次数'});
  await columns.focus();
  for (const key of ['Enter','Space']) {
    await page.keyboard.press(key);
    await countColumn.waitFor();
    assert.deepEqual(await table.boundingBox(), tableBounds);
    await page.keyboard.press('Tab');
    assert.ok(await countColumn.evaluate(el=>el === document.activeElement && !!el.closest('dialog:modal')));
    await page.keyboard.press('Escape');
    await countColumn.waitFor({state:'hidden'});
    assert.ok(await columns.evaluate(el=>el===document.activeElement));
  }
  await page.keyboard.press('Enter');
  await countColumn.uncheck();
  await page.keyboard.press('Escape');
  assert.equal(await table.locator('th[aria-sort]').count(),0);
  assert.equal(await table.locator('tbody tr:first-child td').textContent(),'0');
  await page.addStyleTag({content:'.overflow-auto{overflow:auto} table{min-width:600px}'});
  await page.setViewportSize({width:320,height:740});
  const scroll = page.getByRole('region',{name:'记录滚动区'});
  await scroll.focus();
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('[aria-label="记录滚动区"]')?.scrollLeft > 0, null, {timeout:2500});
  await page.setViewportSize({width:1366,height:840});
  await scroll.waitFor({state:'detached',timeout:2500});
  await page.addStyleTag({content:'.pointer-events-auto{pointer-events:auto}'});
  await page.clock.install();
  await page.evaluate(() => window.notifyTest());
  const closeNotice = page.getByRole('button',{name:'关闭通知'});
  await closeNotice.focus();
  await closeNotice.hover();
  await page.mouse.move(1300,760);
  await page.clock.runFor(4500);
  await focused(closeNotice);
  await page.keyboard.press('Shift+Tab');
  await page.clock.runFor(4500);
  assert.equal(await closeNotice.count(),0);
  await page.evaluate(()=>{window.answer=window.review()});
  const review = page.getByRole('alertdialog',{name:'核对目标'});
  await review.waitFor();
  await page.evaluate(()=>window.controller.abort());
  await review.waitFor({state:'hidden'});
  assert.equal(await page.evaluate(()=>window.answer),false);
  await page.evaluate(()=>{window.answer=window.review()});
  await review.getByRole('button',{name:'确认提交'}).click();
  assert.equal(await page.evaluate(()=>window.answer),true);
  await page.evaluate(() => window.showDetails());
  const details = page.locator('#shared-details');
  assert.equal(await details.getByRole('status').textContent(), '正在读取名单');
  assert.equal(await details.getByRole('progressbar',{name:'名单进度'}).getAttribute('aria-valuenow'), '100');
  const tree = await details.ariaSnapshot();
  assert.ok(!tree.includes('隔离成员'));
  assert.equal((tree.match(/正在读取名单/g) || []).length, 1);
  const field = details.getByRole('textbox',{name:'名单名称'});
  await field.focus();
  assert.equal(await field.getAttribute('aria-required'),'true');
  assert.equal(await details.getByRole('alert').count(),0);
  await page.keyboard.press('Tab');
  await details.getByRole('alert').waitFor();
  const description = () => field.evaluate(el => el.getAttribute('aria-describedby').split(' ').map(id => document.getElementById(id).textContent));
  assert.deepEqual(await description(),['最多 48 个字','请输入名称']);
  assert.equal(await field.getAttribute('aria-invalid'),'true');
  await field.fill('通知组');
  assert.deepEqual(await description(),['最多 48 个字']);
  assert.equal(await field.getAttribute('aria-invalid'),null);
  console.log('PASS field validation, loading, progress and avatar');
  console.log('PASS invalidated confirmation');
  console.log('PASS toast pause and dismiss');
  console.log('PASS chart and data table');
  console.log('PASS pagination and search');
  console.log('PASS tooltip, slider');
  console.log('PASS tabs, toggle group, menu, switch, checkbox');
});
