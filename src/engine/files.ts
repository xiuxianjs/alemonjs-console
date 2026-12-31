import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { writeAtomicFileSync } from 'alemonjs/file-storage';

export function atomic(file: string, data: string | Buffer) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeAtomicFileSync(file, data);
}
