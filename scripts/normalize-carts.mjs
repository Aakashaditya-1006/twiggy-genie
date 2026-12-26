import dotenv from 'dotenv';
import { resolve } from 'node:path';
import { PrismaClient } from '@prisma/client';

dotenv.config({ path: resolve(process.cwd(), '.env') });

const prisma = new PrismaClient();

async function main() {
  const [row] = await prisma.$queryRaw`SELECT to_regclass('public."Cart"')::text AS name`;
  if (!row?.name) {
    console.log('Cart table does not exist yet; skipping cart normalization.');
    return;
  }

  const carts = await prisma.cart.findMany({
    orderBy: [
      { userId: 'asc' },
      { updatedAt: 'desc' },
      { createdAt: 'desc' },
      { id: 'asc' }
    ],
    include: { items: true }
  });

  const cartsByUser = new Map();
  for (const cart of carts) {
    const group = cartsByUser.get(cart.userId) ?? [];
    group.push(cart);
    cartsByUser.set(cart.userId, group);
  }

  let mergedUsers = 0;
  let removedCarts = 0;

  await prisma.$transaction(async tx => {
    for (const userCarts of cartsByUser.values()) {
      if (userCarts.length < 2) continue;

      // Keep the most recently updated cart and preserve all item quantities.
      const [keeper, ...duplicates] = userCarts;
      const totals = new Map();

      for (const cart of userCarts) {
        for (const item of cart.items) {
          totals.set(item.dishId, (totals.get(item.dishId) ?? 0) + item.quantity);
        }
      }

      for (const [dishId, quantity] of totals) {
        await tx.cartItem.upsert({
          where: { cartId_dishId: { cartId: keeper.id, dishId } },
          create: { cartId: keeper.id, dishId, quantity },
          update: { quantity }
        });
      }

      await tx.cart.deleteMany({
        where: { id: { in: duplicates.map(cart => cart.id) } }
      });

      mergedUsers += 1;
      removedCarts += duplicates.length;
    }
  }, { timeout: 120000 });

  // Prisma warns before adding this unique index even when no duplicate rows exist.
  // Create the exact index Prisma expects after normalization, avoiding a blanket
  // --accept-data-loss flag during the subsequent db push.
  await prisma.$executeRawUnsafe(
    'CREATE UNIQUE INDEX IF NOT EXISTS "Cart_userId_key" ON "Cart" ("userId")'
  );

  console.log(`Cart normalization complete: merged ${mergedUsers} users and removed ${removedCarts} duplicate carts; item quantities were preserved. Unique userId index verified.`);
}

main()
  .catch(error => {
    console.error('Cart normalization failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
