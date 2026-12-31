if (process.argv.includes('--jsxp')) {
  const { createServer } = await import('jsxp');
  await createServer();
} else {
  const { start } = await import('alemonjs');
  await start('src/index.ts');
}
