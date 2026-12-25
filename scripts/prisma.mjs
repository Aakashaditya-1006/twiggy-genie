import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

dotenv.config({ path: resolve(process.cwd(), '.env') });
const args = process.argv.slice(2);
if (!args.length) {
  console.error('Usage: node scripts/prisma.mjs <prisma command> [args...]');
  process.exit(2);
}
const isWindows = process.platform === 'win32';
const result = spawnSync(isWindows ? 'npm.cmd' : 'npm', ['--workspace', '@twiggy/api', 'exec', '--', 'prisma', ...args], {
  stdio: 'inherit',
  env: process.env,
  shell: isWindows
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
