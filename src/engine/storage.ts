import { atomic } from './files.js';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { home, assetFile, validatePermission, validateImage, validateBlocks, ConsoleError, type ReplyBlock, check } from 'alemonjs/panel';
type CommandPermission = ReturnType<typeof validatePermission>;
const storedAsset = (id: string) => existsSync(assetFile(id));
export type Rule = {
  permission?: CommandPermission;
  blocks?: ReplyBlock[];
  trigger: string;
  aliases: string[];
  enabled: boolean;
  text: string;
  image: string;
  help: boolean;
  automatic: boolean;
};
function string(value: unknown, max: number) {
  check(typeof value === 'string' && value.length <= max, '文本无效或过长');

  return value;
}
export function validateRules(input: unknown, hasAsset = storedAsset): Rule[] {
  check(Array.isArray(input) && input.length <= 300, '最多保存 300 条指令');
  const names = new Set<string>();
  let hasHelp = false;
  const result = input.map(item => {
    check(item && Array.isArray(item.aliases) && item.aliases.length <= 20, '请检查别名，最多 20 个');
    const [trigger, ...aliases] = [item.trigger, ...item.aliases].map(value => {
      const name = string(value, 100).trim();

      check(name && !/[\r\n]/.test(name) && !names.has(name), '触发词不能为空、重复或换行');
      names.add(name);

      return name;
    });
    const permission = item.permission === null || item.permission === undefined ? {} : { permission: validatePermission(item.permission) };
    const text = string(item.blocks !== undefined ? '' : item.text, 4000);
    const image = string(item.blocks !== undefined ? '' : item.image, 2048);

    validateImage(image, hasAsset);
    const { enabled, help } = item;
    const automatic = item.blocks !== undefined ? false : item.automatic;

    check([enabled, help, automatic].every(x => typeof x === 'boolean') && (!automatic || help) && (!help || !hasHelp), '帮助设置无效');
    if (help) {
      hasHelp = true;
    }
    if (item.blocks !== undefined) {
      const blocks = validateBlocks(item.blocks, hasAsset);

      return { ...permission, trigger, aliases, text: '', image: '', enabled, help, automatic: false, blocks };
    }
    check(text.trim() || image || automatic, '请添加文字或图片');

    return { ...permission, trigger, aliases, text, image, enabled, help, automatic };
  });

  check(Buffer.byteLength(JSON.stringify(result)) < 900000, '内容超过总容量限制');

  return result;
}

const rulesFile = () => join(home(), 'operations', 'commands', 'rules.json');
let cache: { file: string; rules: Rule[]; lookup: Map<string, Rule> };

function index(file: string, rules: Rule[]) {
  const lookup = new Map<string, Rule>();

  for (const rule of rules) {
    if (rule.enabled) {
      for (const name of [rule.trigger, ...rule.aliases]) {
        lookup.set(name, rule);
      }
    }
  }

  return (cache = { file, rules, lookup });
}
export function content(refresh = false) {
  const file = rulesFile();

  if (!refresh && cache?.file === file) {
    return cache;
  }
  if (!existsSync(file)) {
    return index(file, []);
  }
  try {
    const stored = JSON.parse(readFileSync(file, 'utf8'));

    check(stored.version === 1, '未知版本');

    return index(file, validateRules(stored.rules));
  } catch {
    index(file, []);
    throw new ConsoleError('规则文件异常，请检查 rules.json，已禁止覆盖', 409);
  }
}
export function saveRules(input: unknown) {
  const file = rulesFile();
  const rules = validateRules(input);

  atomic(file, JSON.stringify({ version: 1, rules }, null, 2));
  index(file, rules);
}
