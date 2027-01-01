import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import ts from 'typescript';

const backend = new Set([
  'jsxp',
  'react',
  'image-size',
  'alemonjs',
  'alemonjs/panel',
  'alemonjs/file-storage',
  '@alemonjs/db',
  'koa',
  'koa-router',
  'sequelize',
  'yaml',
  'node:crypto',
  'node:async_hooks',
  'node:fs',
  'node:fs/promises',
  'node:path',
  'node:sqlite',
  'node:timers/promises'
]);
const ui = new Set(['preact', 'preact/compat', 'preact/hooks', 'class-variance-authority', 'clsx', 'lucide-preact']);
test('生产代码仅通过公开 API 访问机器人平台', () => {
  const issues = [];
  for (const root of ['src', 'frontend/src']) {
    const server = root === 'src';
    for (const file of readdirSync(root, { recursive: true }).filter((x) => /\.[cm]?[jt]sx?$/.test(x))) {
      const path = root + '/' + file;
      const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
      const report = (n, msg) => issues.push(path + ':' + (source.getLineAndCharacterOfPosition(n.getStart()).line + 1) + ' ' + msg);
      function dependency(node) {
        if (!node || !ts.isStringLiteralLike(node)) return report(node || source, '不支持动态路径');
        const id = node.text;
        if (path === 'src/command-patterns.ts') return report(node, '共享指令规则必须无依赖');
        if (path === 'src/reply-conflicts.ts' && id !== './command-patterns.js') return report(node, '共享规则检测只能引用纯指令规则');
        // The browser and plugin client share this pure converter. No server runtime imports.
        if (path === 'src/features/contacts/sheets.ts') {
          if (node.parent.importClause?.isTypeOnly && id === './transfer.js') return;
          if (!['xlsx', 'csv-parse/browser/esm/sync'].includes(id)) report(node, id);
          return;
        }
        if (id.startsWith('.') || (!server && id.startsWith('@/'))) {
          const target = id.startsWith('@/') ? resolve(root, id.slice(2)) : resolve(root, file, '..', id);
          const shared =
            !server &&
            ((node.parent.importClause?.isTypeOnly && target.startsWith(resolve('src') + sep)) ||
              target === resolve('src/reply-conflicts') || target === resolve('src/features/contacts/sheets'));
          if ((!shared && !target.startsWith(resolve(root) + sep)) || target.split(sep).includes('node_modules')) report(node, id);
        } else if (!(server ? backend : ui).has(id)) report(node, id);
      }
      function walk(node) {
        if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier) dependency(node.moduleSpecifier);
        if (ts.isExternalModuleReference(node)) dependency(node.expression);
        if (
          ts.isIdentifier(node) &&
          ['sendAction', 'useClient', 'getClient', 'useBotClient', 'WebSocket', 'XMLHttpRequest', 'createRequire', 'eval'].includes(
            node.text
          )
        )
          report(node, node.text);
        if (ts.isCallExpression(node)) {
          const name = node.expression.getText(source);
          if (name === 'require' || node.expression.kind === ts.SyntaxKind.ImportKeyword) dependency(node.arguments[0]);
          if (name === 'fetch' || name.endsWith('.fetch')) {
            const arg = node.arguments[0]?.getText(source) || '';
            const local = !server && (arg.startsWith('operationsUrl(') || arg.startsWith("'./api/"));
            if (!local) report(node, '非控制台请求');
          }
        }
        ts.forEachChild(node, walk);
      }
      walk(source);
    }
  }
  assert.deepEqual(issues, []);
});
