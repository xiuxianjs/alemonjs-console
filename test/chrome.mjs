import { createRequire } from 'node:module';
// Use the same Playwright version as the other CLI suites, with a process-local browser.
const cli = createRequire(import.meta.resolve('@playwright/cli/package.json'));
const { chromium } = cli('playwright');
export async function withChrome(verify) {
  const browser = await chromium.launch({ channel: 'chrome', headless: true, timeout: 30000 });
  try {
    const page = await browser.newPage({ viewport: { width: 1366, height: 840 } });
    return await verify(page);
  } finally {
    await browser.close();
  }
}
