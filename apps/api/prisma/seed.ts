import { PrismaClient, VegType } from '@prisma/client';
import { readFile, access } from 'node:fs/promises';
import { resolve } from 'node:path';

const prisma = new PrismaClient();

type RestaurantRow = {
  id: string; name: string; city: string; cuisine: string; description: string;
  lat: number; lng: number; rating: number; open_hours: string;
  is_open: boolean; price_band: number;
};
type DishRow = {
  id: string; restaurant_id: string; name: string; veg_type: 'veg' | 'egg' | 'nonveg';
  jain_friendly: boolean; spice_level: number; allergens: string[];
  price: number; prep_minutes: number; rating: number;
};

async function main() {
  // npm workspace scripts execute with apps/api as the working directory.
  const datasetDir = resolve(process.cwd(), '../../dataset');
  try {
    await access(resolve(datasetDir, 'restaurants.json'));
  } catch {
    await import('../../../scripts/download-dataset.mjs');
  }
  const restaurants = JSON.parse(await readFile(resolve(datasetDir, 'restaurants.json'), 'utf8')) as RestaurantRow[];
  const dishes = JSON.parse(await readFile(resolve(datasetDir, 'dishes.json'), 'utf8')) as DishRow[];

  if (restaurants.length !== 120 || dishes.length !== 3000) {
    throw new Error(`Unexpected dataset size: ${restaurants.length} restaurants, ${dishes.length} dishes`);
  }

  await prisma.$transaction(async tx => {
    for (const r of restaurants) {
      await tx.restaurant.upsert({
        where: { id: r.id },
        create: {
          id: r.id, name: r.name, city: r.city, cuisine: r.cuisine,
          description: r.description, lat: r.lat, lng: r.lng, rating: r.rating,
          openHours: r.open_hours, isOpen: r.is_open, priceBand: r.price_band
        },
        update: {
          name: r.name, city: r.city, cuisine: r.cuisine,
          description: r.description, lat: r.lat, lng: r.lng, rating: r.rating,
          openHours: r.open_hours, isOpen: r.is_open, priceBand: r.price_band
        }
      });
    }

    for (const d of dishes) {
      await tx.dish.upsert({
        where: { id: d.id },
        create: {
          id: d.id, restaurantId: d.restaurant_id, name: d.name,
          vegType: d.veg_type as VegType, jainFriendly: d.jain_friendly,
          spiceLevel: d.spice_level, allergens: d.allergens,
          price: d.price, prepMinutes: d.prep_minutes, rating: d.rating
        },
        update: {
          restaurantId: d.restaurant_id, name: d.name,
          vegType: d.veg_type as VegType, jainFriendly: d.jain_friendly,
          spiceLevel: d.spice_level, allergens: d.allergens,
          price: d.price, prepMinutes: d.prep_minutes, rating: d.rating
        }
      });
    }
  }, { timeout: 120000 });

  console.log(`Seeded ${restaurants.length} restaurants and ${dishes.length} dishes.`);
}

main()
  .catch(error => {
    console.error('Database seed failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
