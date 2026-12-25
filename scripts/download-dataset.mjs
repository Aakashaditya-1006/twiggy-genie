import { mkdir, writeFile } from 'node:fs/promises';
import { unzipSync } from 'fflate';

const url = 'https://d2ufls9ug2ki79.cloudfront.net/uploaded/1797832421911-twiggy_genie_v1.zip';
const response = await fetch(url);
if (!response.ok) throw new Error(`Dataset download failed: HTTP ${response.status}`);
const archive = new Uint8Array(await response.arrayBuffer());
const entries = unzipSync(archive);
const required = ['restaurants.json', 'restaurants.csv', 'dishes.json', 'dishes.csv', 'intents.json', 'README.md'];
await mkdir(new URL('../dataset/', import.meta.url), { recursive: true });
for (const name of required) {
  const path = `twiggy_genie_v1/${name}`;
  const bytes = entries[path];
  if (!bytes) throw new Error(`Dataset archive missing ${path}`);
  await writeFile(new URL(`../dataset/${name}`, import.meta.url), bytes);
}
console.log('Challenge dataset downloaded and extracted into ./dataset');
