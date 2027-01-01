

export async function auditDialog(dialog, action) {
  const page = dialog.page();
  const original = page.viewportSize();
  try {
    for (const width of [320,1366]) {
      await page.setViewportSize({width,height:width===320?568:800});
      await action.scrollIntoViewIfNeeded();
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
      const issues = await dialog.evaluate(root=>{
        const found=[];
        const bounds=root.getBoundingClientRect();
        if (bounds.left < -1 || bounds.right > innerWidth+1 || (root.matches("dialog:not(.workspace-editor)") && (bounds.top < -1 || bounds.bottom>innerHeight+1)) ||
            root.scrollWidth>root.clientWidth+1) found.push('弹窗越界');
        if (root.matches('.workspace-editor') && (root.matches(':modal') || !root.closest('main') || bounds.width < root.closest('main').clientWidth * .7)) found.push('编辑区未铺满主栏');
        for (const el of root.querySelectorAll('button:enabled,input:enabled:not([type=file]),textarea:enabled,select:enabled,summary')) {
          if (!el.getClientRects().length || el.closest('dialog,.push-compose')!==root) continue;
          const name=el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.title || el.textContent || el.placeholder || el.type;
          if ([el,...(el.labels||[])].every(node=>{
            const r=node.getBoundingClientRect();
            return r.width<24 || r.height<24;
          })) found.push(name.trim().slice(0,22)+'尺寸不足');
        }
        return [...new Set(found)].slice(0,10);
      });
      const box=await action.boundingBox();
      if (!box || box.y<0 || box.y+box.height>page.viewportSize().height) issues.push('操作按钮不可见');
      if (issues.length) throw Error(width+'px '+await dialog.getAttribute('aria-label')+' '+issues.join('、'));
    }
  } finally {
    await page.setViewportSize(original);
  }
}
