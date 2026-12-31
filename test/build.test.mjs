import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

test('lvy emits JavaScript and declarations for every Console module', () => {
  const modules = readdirSync('src', { recursive: true }).filter(path => /\.tsx?$/.test(path) && !path.endsWith('.d.ts'));
  assert.ok(modules.includes('index.ts') && modules.includes('client.ts'));
  for (const path of modules) {
    for (const suffix of ['.js', '.d.ts']) {
      const output = 'lib/' + path.replace(/\.tsx?$/, '') + suffix;
      assert.ok(existsSync(output), output);
    }
  }
});
