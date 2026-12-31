import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as client from 'alemonjs-console/client';
import { pushActions } from '../lib/features/contacts/push.js';
import { socialActions, socialOps } from '../lib/features/contacts/social.js';
import { groupActions, operations } from '../lib/features/groups/api.js';

export function checkClient() {
  const types = readFileSync(new URL('../lib/client.d.ts', import.meta.url), 'utf8');
  const js = readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8');
  assert.deepEqual(Object.keys(groupActions).sort(), Object.keys(operations).sort());
  assert.deepEqual(Object.keys(socialActions).sort(), Object.keys(socialOps).sort());
  const names = [pushActions, groupActions, socialActions].flatMap((x) => Object.keys(x));
  assert.equal(names.length, new Set(names).size);
  for (const name of names) {
    assert.equal(typeof client[name], 'function', name);
    assert.ok(types.includes('export declare const ' + name + ':'), name);
    // lvyjs emits a separate export list. Check the initializer independently of export style.
    const binding = js.split('const ' + name + ' = ')[1]?.split(';')[0];
    const method = Object.hasOwn(groupActions, name) ? 'groupMethod' : Object.hasOwn(socialActions, name) ? 'socialMethod' : 'pushRequest';
    assert.match(binding ?? '', new RegExp(method + "\\([\"']" + name + "[\"']"), name);
  }
}
