export async function selectRobot(page, key) {
  const head = page.locator('.client-head');
  const option = head.locator('[data-account=' + JSON.stringify(key) + ']');
  await head.locator('summary').click();
  await option.click();
  await head.locator('[data-account=' + JSON.stringify(key) + '][aria-pressed=true]').waitFor({state:'attached'});
}
