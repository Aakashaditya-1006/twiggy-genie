import { readFile } from 'node:fs/promises';
const load = async name => JSON.parse(await readFile(new URL(`../dataset/${name}`, import.meta.url), 'utf8'));
const restaurants = await load('restaurants.json');
const dishes = await load('dishes.json');
const intents = await load('intents.json');
const restaurantIds = new Set(restaurants.map(r => r.id));
const scheduleCounts = new Map();
for (const restaurant of restaurants) {
  const schedule = String(restaurant.open_hours ?? restaurant.openHours ?? restaurant.opening_hours ?? restaurant.hours ?? '<missing>').trim();
  scheduleCounts.set(schedule, (scheduleCounts.get(schedule) ?? 0) + 1);
}
console.log('Opening-hours values in challenge dataset:');
for (const [schedule, count] of [...scheduleCounts].sort((a, b) => b[1] - a[1])) {
  console.log(`  [${count}] ${JSON.stringify(schedule)}`);
}
const errors = [];
if (restaurants.length !== 120) errors.push(`Expected 120 restaurants, got ${restaurants.length}`);
if (dishes.length !== 3000) errors.push(`Expected 3000 dishes, got ${dishes.length}`);
if (intents.length !== 40) errors.push(`Expected 40 intents, got ${intents.length}`);
for (const d of dishes) if (!restaurantIds.has(d.restaurant_id)) errors.push(`Dish ${d.id} has unknown restaurant ${d.restaurant_id}`);
if (errors.length) { console.error(errors.join('\\n')); process.exit(1); }
console.log(`Dataset valid: ${restaurants.length} restaurants, ${dishes.length} dishes, ${intents.length} intents.`);
