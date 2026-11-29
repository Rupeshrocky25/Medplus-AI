import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const source = resolve('dist');
const destination = resolve('public');

if (!existsSync(source)) {
  throw new Error('Vite output was not found at dist/.');
}

mkdirSync(destination, { recursive: true });
cpSync(source, destination, { recursive: true, force: true });
