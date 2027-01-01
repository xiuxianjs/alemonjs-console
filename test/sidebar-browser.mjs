import assert from 'node:assert/strict';
import { withChrome } from './chrome.mjs';
import { instance } from './instance.mjs';

const app = await instance(true);
try {
  await withChrome(async page => {
    page.setDefaultTimeout(5000);
    const login = await page.request.post(new URL('/api/console/auth-login', app.url).href, {
      data: { method: 'password', value: app.password }
    });
    assert.ok(login.ok());
    await page.goto(app.url + '#/push-history');
    const trigger = page.locator('nav .sidebar-trigger');
    await trigger.waitFor();
    for (const height of [667, 480]) {
      await page.setViewportSize({ width: 1200, height });
      const frames = await trigger.evaluate(async button => {
        const nav = button.closest('nav');
        const links = nav.querySelector('.links');
        links.scrollTop = 60;
        const points = [];
        function sample() {
          const positions = [...nav.querySelectorAll('svg:not(details > div svg)')].map(icon => {
            const { x, y } = icon.getBoundingClientRect();
            return [x, y];
          });
          if (document.querySelector('.shell > main').getBoundingClientRect().left < nav.getBoundingClientRect().right - 1) {
            throw new Error('Main content overlaps sidebar during transition');
          }
          points.push({ width: nav.offsetWidth, scroll: links.scrollTop, positions });
        }
        sample();
        for (let i = 0; i < 2; i++) {
          button.click();
          const start = performance.now();
          do {
            await new Promise(requestAnimationFrame);
            sample();
          } while (performance.now() - start < 260);
        }
        return points;
      });
      const widths = new Set(frames.map(frame => frame.width));
      assert.ok(widths.size > 2, 'missing intermediate sidebar widths');
      for (const frame of frames) {
        assert.deepEqual(frame.positions, frames[0].positions);
        assert.equal(frame.scroll, frames[0].scroll);
      }
      assert.equal(frames.at(-1).width, frames[0].width);
    }
    for (const mode of ['collapsed', 'expanded']) {
      const actions = page.locator(`nav[data-state="${mode}"] .sidebar-actions`);
      const box = await actions.boundingBox();
      assert.ok(box.x < 20 && box.y + box.height >= 470);
      const theme = actions.locator('.theme button');
      const previous = await theme.getAttribute('aria-label');
      await theme.click();
      assert.notEqual(await theme.getAttribute('aria-label'), previous);
      const more = actions.locator('summary');
      await more.click();
      await actions.locator('details .account').waitFor();
      await page.keyboard.press('Escape');
      assert.equal(await actions.locator('details').getAttribute('open'), null);
      await trigger.click();
      await page.waitForTimeout(240);
    }
    await trigger.click({ clickCount: 3 });
    await page.reload();
    await page.locator('nav[data-state="expanded"]').waitFor();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await trigger.press('Enter');
    assert.equal(await page.locator('nav').evaluate(el => el.offsetWidth), 62);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator('nav .menu').click();
    await page.locator('.mobile-navigation [aria-current]').waitFor();
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1200, height: 667 });
    await page.locator('nav[data-state="collapsed"] .sidebar-trigger').waitFor();
    const routes = await page.locator('nav [data-route]').evaluateAll(items => items.map(item => item.dataset.route));
    for (const route of routes) {
      const entry = page.locator(`nav [data-route="${route}"]`);
      await entry.click();
      await page.locator(`nav [data-route="${route}"][aria-current]`).waitFor();
      if (route === '8') await page.locator('.contact-menu-trigger').waitFor();
      for (const mode of ['collapsed', 'expanded']) {
        await page.locator(`nav[data-state="${mode}"]`).waitFor();
        const bounds = await page.locator('.shell > main').evaluate(main => {
          const edge = document.querySelector('.shell > nav').getBoundingClientRect().right;
          return [main, ...main.querySelectorAll('.contact-controls, .contact-menu-trigger, .contact-book')]
            .filter(el => el.getClientRects().length)
            .map(el => el.getBoundingClientRect().left - edge);
        });
        assert.ok(bounds.every(offset => offset >= -1), JSON.stringify({ route, mode, bounds }));
        if (route === '8') {
          await page.locator('.contact-menu-trigger').click();
          await page.locator('.contact-menu:not([hidden])').waitFor();
          await page.locator('.contact-menu-trigger').click();
        }
        await trigger.click();
      }
    }
    console.log('Verified desktop content boundaries across', routes.length, 'routes in both modes');
    console.log('PASS sidebar motion, scroll, rapid toggle, persistence, reduced motion, mobile drawer');
  });
} finally {
  await app.close();
}
