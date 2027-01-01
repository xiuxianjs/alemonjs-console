// Use the same designer for the first bubble and all subsequent edits.
export function bubbleEditor(page, root = page) {
  const list = root.locator('.bubble-list').first();
  const rows = list.locator(':scope > .bubble-rows > li');
  const designer = page.getByRole('dialog', {name:'气泡设计器',exact:true});
  const button = (el,name) => el.getByRole('button',{name,exact:true});
  async function write(text, index = 0) {
    await list.waitFor();
    const exists = index < await rows.count();
    if (!text && exists) {
      await button(rows.nth(index),'移除').click();
      await button(page.getByRole('alertdialog'),'移除').click();
      return;
    }
    await (exists ? button(rows.nth(index),'编辑气泡') : button(list,'新增气泡')).click();
    await designer.getByLabel('回复文字',{exact:true}).first().fill(text);
    await button(designer,'应用气泡').click();
    await designer.waitFor({state:'detached'});
  }
  return { list, rows, write, async read(index = 0) {
    await list.waitFor();
    return index < await rows.count() ? (await rows.nth(index).locator('.bubble-body').innerText()).trim() : '';
  }};
}
