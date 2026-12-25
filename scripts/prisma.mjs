import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

dotenv.config({ path: resolve(process.cwd(), '.env') });
const args = process.argv.slice(2);
if (!args.length) {
  console.error('Usage: node scripts/prisma.mjs <prisma command> [args...]');
  process.exit(2);
}
const result = spawnSync('npm', ['--workspace', '@twiggy/api', 'exec', '--', 'prisma', ...args], {
  stdio: 'inherit',
  env: process.env
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
