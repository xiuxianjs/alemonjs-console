import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

// Opt in with a fresh absolute directory. The normal business suites don't write artifacts.
export async function checkpoint(page, number, name) {
  const dir = process.env.CONSOLE_SURFACE_REVIEW;
  if (!dir) return;
  const id = String(number).padStart(2,'0');
  mkdirSync(dir, {recursive:true});
  const file = join(dir, id + '.json');
  if (existsSync(file)) return;
  const metrics = await page.evaluate(async () => {
    await document.fonts.ready;
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    const modal = [...document.querySelectorAll('dialog[open]')].at(-1);
    const root = modal ?? document.body;
    const warnings = [];
    let controls = 0;
    for (const el of root.querySelectorAll('button,a[href],select,input:not([type=hidden]),textarea,summary,[role=button]')) {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height || el.closest('[inert]') || !el.checkVisibility({contentVisibilityAuto:true,visibilityProperty:true})) continue;
      if (el.closest('details:not([open])') && !el.closest('summary')) continue;
      const label = el.getAttribute('aria-label') || el.innerText.trim() || el.title ||
        el.labels?.[0]?.innerText.trim() || el.getAttribute('aria-labelledby') || el.placeholder;
      const note = kind => warnings.push([kind,el.tagName,el.classList[0],label?.slice(0,16), Math.round(rect.width),Math.round(rect.height)]);
      controls++;
      if (!label) note('name');
      if (Math.min(rect.width,rect.height)<23.9 && !el.labels?.length) note('target');
      if (rect.left < -1 || rect.right > innerWidth+1) note('outside');
      if (!el.closest('nav') && el.matches('button,summary') && el.scrollWidth>el.clientWidth+2) note('clip');
    }
    return {width:innerWidth,height:innerHeight,dpr:devicePixelRatio,theme:document.documentElement.dataset.theme,
      controls,overflow:Math.max(0,root.scrollWidth-root.clientWidth,document.documentElement.scrollWidth-innerWidth),
      modal:modal?.getAttribute('aria-label'),focusInside:modal ? modal.contains(document.activeElement):null,warnings};
  });
  if (process.env.CONSOLE_SURFACE_IMAGES === '1') {
    const png = await page.screenshot({timeout:4000});
    const hash = createHash('sha256').update(png).digest('hex');
    const path = join(dir,hash+'.png');
    if (!existsSync(path)) writeFileSync(path,png);
    metrics.image = hash;
  }
  writeFileSync(file,JSON.stringify({id,name,...metrics},null,2));
}
