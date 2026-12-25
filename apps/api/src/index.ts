import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { PrismaClient, Diet } from '@prisma/client';

const app = express();
const prisma = new PrismaClient();
const PORT = Number(process.env.PORT ?? 4000);
const JWT_SECRET = process.env.JWT_SECRET;

if (!JWT_SECRET || JWT_SECRET.length < 24) {
  throw new Error('JWT_SECRET must be set to a random value of at least 24 characters.');
}

app.disable('x-powered-by');
app.use(cors());
app.use(express.json({ limit: '1mb' }));

type AuthRequest = Request & { userId?: string };

const profileBaseSchema = z.object({
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg']).default('veg'),
  allergens: z.array(z.string().trim().min(1).max(50)).default([]),
  city: z.enum(['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']),
  budget: z.number().int().min(1).max(100000).default(500),
  address: z.string().trim().min(1).max(300).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional()
});
const profileSchema = profileBaseSchema.superRefine((value, ctx) => {
  if ((value.lat === undefined) !== (value.lng === undefined)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'lat and lng must be supplied together', path: ['lat'] });
  }
});

const signupSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(10).max(128),
  name: z.string().trim().min(1).max(100),
  city: z.enum(['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune']).default('Bengaluru')
});
const loginSchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128)
});

function signToken(userId: string) {
  return jwt.sign({ sub: userId }, JWT_SECRET!, {
    expiresIn: '7d',
    issuer: 'twiggy-genie',
    audience: 'twiggy-api'
  });
}

function authenticate(req: AuthRequest, res: Response, next: NextFunction) {
  const header = req.header('authorization') ?? '';
  const match = /^Bearer\s+(.+)$/i.exec(header);
  if (!match) return res.status(401).json({ error: 'Bearer token required' });

  try {
    const payload = jwt.verify(match[1], JWT_SECRET!, {
      issuer: 'twiggy-genie',
      audience: 'twiggy-api'
    }) as jwt.JwtPayload;
    if (typeof payload.sub !== 'string') throw new Error('Invalid token subject');
    req.userId = payload.sub;
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired token' });
  }
}

async function createEvalUser(profile: z.infer<typeof profileSchema>) {
  const user = await prisma.user.create({
    data: {
      profile: {
        create: {
          diet: profile.diet as Diet,
          allergens: [...new Set(profile.allergens.map(value => value.toLowerCase()))],
          city: profile.city,
          budget: profile.budget,
          address: profile.address,
          lat: profile.lat,
          lng: profile.lng
        }
      }
    }
  });
  return { token: signToken(user.id) };
}

app.get('/health', async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.json({ ok: true, service: 'twiggy-commerce-api', database: 'connected' });
  } catch {
    return res.status(503).json({ ok: false, service: 'twiggy-commerce-api', database: 'unavailable' });
  }
});

app.post('/api/eval/token', async (req, res, next) => {
  try {
    const parsed = profileSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile', details: parsed.error.flatten() });
    }
    const result = await createEvalUser(parsed.data);
    return res.status(201).json(result);
  } catch (error) {
    return next(error);
  }
});

app.post('/api/auth/signup', async (req, res, next) => {
  try {
    const parsed = signupSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid signup details', details: parsed.error.flatten() });
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return res.status(409).json({ error: 'Email already registered' });

    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await prisma.user.create({
      data: {
        email,
        name: parsed.data.name,
        passwordHash,
        profile: {
          create: {
            city: parsed.data.city,
            diet: 'veg',
            allergens: [],
            budget: 500
          }
        }
      },
      select: { id: true, email: true, name: true }
    });
    return res.status(201).json({
      token: signToken(user.id),
      user
    });
  } catch (error) {
    return next(error);
  }
});

app.post('/api/auth/login', async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid login details' });

    const user = await prisma.user.findUnique({
      where: { email: parsed.data.email.toLowerCase() }
    });
    if (!user?.passwordHash || !(await bcrypt.compare(parsed.data.password, user.passwordHash))) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }
    return res.json({
      token: signToken(user.id),
      user: { id: user.id, email: user.email, name: user.name }
    });
  } catch (error) {
    return next(error);
  }
});

app.get('/api/profile', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const profile = await prisma.profile.findUnique({ where: { userId: req.userId! } });
    if (!profile) return res.status(404).json({ error: 'Profile not found' });
    return res.json({ profile });
  } catch (error) {
    return next(error);
  }
});

const profileUpdateSchema = profileBaseSchema.partial().strict()
  .superRefine((value, ctx) => {
    if ((value.lat === undefined) !== (value.lng === undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'lat and lng must be supplied together', path: ['lat'] });
    }
  })
  .refine(value => Object.keys(value).length > 0, 'At least one profile field is required');

app.patch('/api/profile', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const parsed = profileUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid profile', details: parsed.error.flatten() });
    }

    const data = {
      ...parsed.data,
      allergens: parsed.data.allergens
        ? [...new Set(parsed.data.allergens.map(value => value.toLowerCase()))]
        : undefined,
      diet: parsed.data.diet as Diet | undefined
    };
    const profile = await prisma.profile.update({
      where: { userId: req.userId! },
      data
    });
    return res.json({ profile });
  } catch (error) {
    return next(error);
  }
});


const restaurantQuerySchema = z.object({
  city: z.string().trim().min(1).optional(),
  cuisine: z.string().trim().min(1).optional(),
  minRating: z.coerce.number().min(0).max(5).optional(),
  maxPriceBand: z.coerce.number().int().min(1).max(5).optional(),
  openNow: z.enum(['true', 'false']).transform(v => v === 'true').optional(),
  vegOnly: z.enum(['true', 'false']).transform(v => v === 'true').optional(),
  maxDistanceKm: z.coerce.number().positive().max(100).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  offset: z.coerce.number().int().min(0).default(0)
});
const menuQuerySchema = z.object({
  vegType: z.enum(['veg', 'egg', 'nonveg']).optional(),
  jainFriendly: z.enum(['true', 'false']).transform(v => v === 'true').optional(),
  maxPrice: z.coerce.number().int().positive().optional(),
  maxPrepMinutes: z.coerce.number().int().positive().optional(),
  maxSpiceLevel: z.coerce.number().int().min(1).max(5).optional(),
  excludeAllergens: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0)
});
const addCartSchema = z.object({
  dishId: z.string().trim().min(1),
  quantity: z.number().int().min(1).max(20).default(1)
});
const updateCartSchema = z.object({
  quantity: z.number().int().min(1).max(20)
});
const confirmationSchema = z.object({
  deliveryAddress: z.string().trim().min(5).max(300).optional()
});
const placeOrderSchema = z.object({
  confirmationId: z.string().trim().min(10),
  highValueApproval: z.boolean().default(false)
});

const ORDER_FLOW = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'] as const;
const MAX_ORDER_TOTAL = 2000;
const CONFIRMATION_TTL_MS = 10 * 60 * 1000;

function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number) {
  const rad = (v: number) => v * Math.PI / 180;
  const dLat = rad(bLat - aLat);
  const dLng = rad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(aLat)) * Math.cos(rad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

function dietAllows(diet: string, vegType: string, jainFriendly: boolean) {
  if (diet === 'veg') return vegType === 'veg';
  if (diet === 'jain') return vegType === 'veg' && jainFriendly;
  if (diet === 'eggetarian') return vegType === 'veg' || vegType === 'egg';
  return true;
}

function allergenConflict(profileAllergens: string[], dishAllergens: string[]) {
  const blocked = new Set(profileAllergens.map(x => x.trim().toLowerCase()));
  return dishAllergens.some(x => blocked.has(x.trim().toLowerCase()));
}

async function getUserProfile(userId: string) {
  const profile = await prisma.profile.findUnique({ where: { userId } });
  if (!profile) throw Object.assign(new Error('User profile not found'), { statusCode: 404 });
  return profile;
}

async function getActiveCart(userId: string) {
  let cart = await prisma.cart.findFirst({
    where: { userId },
    orderBy: { updatedAt: 'desc' },
    include: { items: { include: { dish: { include: { restaurant: true } } } } }
  });
  if (!cart) {
    cart = await prisma.cart.create({ data: { userId }, include: { items: { include: { dish: { include: { restaurant: true } } } } } });
  }
  return cart;
}

function cartSnapshot(cart: { id: string; items: Array<{ dishId: string; quantity: number; dish: { price: number; restaurantId: string } }> }) {
  const sorted = [...cart.items].sort((a, b) => a.dishId.localeCompare(b.dishId));
  const total = sorted.reduce((sum, item) => sum + item.dish.price * item.quantity, 0);
  const restaurantIds = [...new Set(sorted.map(item => item.dish.restaurantId))];
  const payload = JSON.stringify({ cartId: cart.id, items: sorted.map(item => ({ dishId: item.dishId, quantity: item.quantity, price: item.dish.price })), total });
  return { hash: payload, total, restaurantIds };
}

async function validateCartForProfile(cart: Awaited<ReturnType<typeof getActiveCart>>, profile: Awaited<ReturnType<typeof getUserProfile>>) {
  if (!cart.items.length) return { ok: false as const, status: 400, error: 'Cart is empty' };
  const snapshot = cartSnapshot(cart);
  if (snapshot.restaurantIds.length !== 1) return { ok: false as const, status: 409, error: 'A cart can contain dishes from only one restaurant' };
  const restaurant = cart.items[0].dish.restaurant;
  if (!restaurant.isOpen) return { ok: false as const, status: 409, error: 'Restaurant is currently closed' };
  for (const item of cart.items) {
    if (!dietAllows(profile.diet, item.dish.vegType, item.dish.jainFriendly)) {
      return { ok: false as const, status: 409, error: `Dish ${item.dish.name} violates the saved ${profile.diet} diet` };
    }
    if (allergenConflict(profile.allergens, item.dish.allergens)) {
      return { ok: false as const, status: 409, error: `Dish ${item.dish.name} contains a profile allergen` };
    }
  }
  return { ok: true as const, snapshot, restaurant };
}

app.get('/api/restaurants', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const parsed = restaurantQuerySchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid restaurant filters', details: parsed.error.flatten() });
    const profile = await getUserProfile(req.userId!);
    const q = parsed.data;
    const rows = await prisma.restaurant.findMany({
      where: {
        city: q.city ?? profile.city,
        ...(q.cuisine ? { cuisine: { contains: q.cuisine, mode: 'insensitive' } } : {}),
        ...(q.minRating !== undefined ? { rating: { gte: q.minRating } } : {}),
        ...(q.maxPriceBand !== undefined ? { priceBand: { lte: q.maxPriceBand } } : {}),
        ...(q.openNow ? { isOpen: true } : {})
      },
      orderBy: [{ rating: 'desc' }, { name: 'asc' }]
    });
    let filtered = rows;
    if (q.vegOnly) {
      const ids = await prisma.dish.findMany({ where: { vegType: 'veg' }, select: { restaurantId: true }, distinct: ['restaurantId'] });
      const allowed = new Set(ids.map(x => x.restaurantId));
      filtered = filtered.filter(r => allowed.has(r.id));
    }
    if (q.maxDistanceKm !== undefined && (profile.lat === null || profile.lng === null)) {
      return res.status(400).json({ error: 'Set profile latitude and longitude before using maxDistanceKm' });
    }
    if (q.maxDistanceKm !== undefined) {
      filtered = filtered.filter(r => distanceKm(profile.lat!, profile.lng!, r.lat, r.lng) <= q.maxDistanceKm!);
    }
    const total = filtered.length;
    const page = filtered.slice(q.offset, q.offset + q.limit);
    const prepStats = page.length
      ? await prisma.dish.groupBy({
          by: ['restaurantId'],
          where: { restaurantId: { in: page.map(r => r.id) } },
          _min: { prepMinutes: true }
        })
      : [];
    const prepByRestaurant = new Map(prepStats.map(x => [x.restaurantId, x._min.prepMinutes ?? null]));
    const data = page.map(r => {
      const km = profile.lat !== null && profile.lng !== null
        ? distanceKm(profile.lat, profile.lng, r.lat, r.lng)
        : null;
      const travelMinutes = km === null ? null : Math.ceil(km / 20 * 60);
      return {
        ...r,
        distanceKm: km === null ? undefined : Number(km.toFixed(2)),
        estimatedTravelMinutes: travelMinutes,
        minimumPrepMinutes: prepByRestaurant.get(r.id) ?? null,
        estimatedTotalMinutes: travelMinutes === null || prepByRestaurant.get(r.id) === null || prepByRestaurant.get(r.id) === undefined
          ? null
          : travelMinutes + prepByRestaurant.get(r.id)!
      };
    });
    return res.json({
      restaurants: data,
      pagination: { total, limit: q.limit, offset: q.offset },
      estimateNote: 'Travel time is an estimate using a 20 km/h city-average assumption; minimum prep time is the fastest listed dish.'
    });
  } catch (error) { return next(error); }
});

app.get('/api/restaurants/:restaurantId', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const restaurant = await prisma.restaurant.findUnique({ where: { id: req.params.restaurantId } });
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
    return res.json({ restaurant });
  } catch (error) { return next(error); }
});

app.get('/api/restaurants/:restaurantId/menu', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const parsed = menuQuerySchema.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid menu filters', details: parsed.error.flatten() });
    const restaurant = await prisma.restaurant.findUnique({ where: { id: req.params.restaurantId }, select: { id: true } });
    if (!restaurant) return res.status(404).json({ error: 'Restaurant not found' });
    const profile = await getUserProfile(req.userId!);
    const q = parsed.data;
    const excluded = new Set((q.excludeAllergens ?? '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean));
    const rows = await prisma.dish.findMany({
      where: {
        restaurantId: restaurant.id,
        ...(q.vegType ? { vegType: q.vegType } : {}),
        ...(q.jainFriendly !== undefined ? { jainFriendly: q.jainFriendly } : {}),
        ...(q.maxPrice !== undefined ? { price: { lte: q.maxPrice } } : {}),
        ...(q.maxPrepMinutes !== undefined ? { prepMinutes: { lte: q.maxPrepMinutes } } : {}),
        ...(q.maxSpiceLevel !== undefined ? { spiceLevel: { lte: q.maxSpiceLevel } } : {})
      },
      orderBy: [{ rating: 'desc' }, { name: 'asc' }],
      skip: q.offset,
      take: q.limit
    });
    const menu = rows.map(dish => ({
      ...dish,
      eligibleForProfile: dietAllows(profile.diet, dish.vegType, dish.jainFriendly) && !allergenConflict(profile.allergens, dish.allergens),
      profileExclusion: !dietAllows(profile.diet, dish.vegType, dish.jainFriendly)
        ? 'diet'
        : allergenConflict(profile.allergens, dish.allergens) ? 'allergen' : null
    })).filter(dish => {
      if (!excluded.size) return true;
      return !dish.allergens.some(a => excluded.has(a.toLowerCase()));
    });
    return res.json({ restaurantId: restaurant.id, dishes: menu, pagination: { limit: q.limit, offset: q.offset, returned: menu.length } });
  } catch (error) { return next(error); }
});

app.get('/api/cart', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const cart = await getActiveCart(req.userId!);
    const total = cart.items.reduce((sum, item) => sum + item.dish.price * item.quantity, 0);
    return res.json({ cart: { id: cart.id, items: cart.items, itemCount: cart.items.reduce((n, x) => n + x.quantity, 0), total } });
  } catch (error) { return next(error); }
});

app.post('/api/cart/items', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const parsed = addCartSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid cart item', details: parsed.error.flatten() });
    const profile = await getUserProfile(req.userId!);
    const dish = await prisma.dish.findUnique({ where: { id: parsed.data.dishId }, include: { restaurant: true } });
    if (!dish) return res.status(404).json({ error: 'Dish not found' });
    if (!dish.restaurant.isOpen) return res.status(409).json({ error: 'Restaurant is currently closed' });
    if (!dietAllows(profile.diet, dish.vegType, dish.jainFriendly)) return res.status(409).json({ error: `Dish violates the saved ${profile.diet} diet` });
    if (allergenConflict(profile.allergens, dish.allergens)) return res.status(409).json({ error: 'Dish contains an allergen in the user profile' });

    const cart = await getActiveCart(req.userId!);
    if (cart.items.some(item => item.dish.restaurantId !== dish.restaurantId)) {
      return res.status(409).json({ error: 'A cart can contain dishes from only one restaurant. Clear the cart before switching restaurants.' });
    }
    const existing = cart.items.find(item => item.dishId === dish.id);
    const nextQuantity = (existing?.quantity ?? 0) + parsed.data.quantity;
    if (nextQuantity > 20) return res.status(400).json({ error: 'Maximum quantity per dish is 20' });
    if (existing) {
      await prisma.cartItem.update({ where: { id: existing.id }, data: { quantity: nextQuantity } });
    } else {
      await prisma.cartItem.create({ data: { cartId: cart.id, dishId: dish.id, quantity: parsed.data.quantity } });
    }
    await prisma.orderConfirmation.updateMany({ where: { userId: req.userId!, consumedAt: null }, data: { consumedAt: new Date() } });
    return res.status(201).json({ message: 'Dish added to cart', cartId: cart.id });
  } catch (error) { return next(error); }
});

app.patch('/api/cart/items/:itemId', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const parsed = updateCartSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid quantity', details: parsed.error.flatten() });
    const cart = await getActiveCart(req.userId!);
    const item = cart.items.find(x => x.id === req.params.itemId);
    if (!item) return res.status(404).json({ error: 'Cart item not found' });
    await prisma.cartItem.update({ where: { id: item.id }, data: { quantity: parsed.data.quantity } });
    await prisma.orderConfirmation.updateMany({ where: { userId: req.userId!, consumedAt: null }, data: { consumedAt: new Date() } });
    return res.json({ message: 'Cart item quantity updated' });
  } catch (error) { return next(error); }
});

app.delete('/api/cart/items/:itemId', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const cart = await getActiveCart(req.userId!);
    const item = cart.items.find(x => x.id === req.params.itemId);
    if (!item) return res.status(404).json({ error: 'Cart item not found' });
    await prisma.cartItem.delete({ where: { id: item.id } });
    await prisma.orderConfirmation.updateMany({ where: { userId: req.userId!, consumedAt: null }, data: { consumedAt: new Date() } });
    return res.json({ message: 'Cart item removed' });
  } catch (error) { return next(error); }
});

app.delete('/api/cart', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const cart = await getActiveCart(req.userId!);
    await prisma.cartItem.deleteMany({ where: { cartId: cart.id } });
    await prisma.orderConfirmation.updateMany({ where: { userId: req.userId!, consumedAt: null }, data: { consumedAt: new Date() } });
    return res.json({ message: 'Cart cleared' });
  } catch (error) { return next(error); }
});

app.post('/api/orders/preview', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const parsed = confirmationSchema.safeParse(req.body ?? {});
    if (!parsed.success) return res.status(400).json({ error: 'Invalid order preview', details: parsed.error.flatten() });
    const profile = await getUserProfile(req.userId!);
    const cart = await getActiveCart(req.userId!);
    const validation = await validateCartForProfile(cart, profile);
    if (!validation.ok) return res.status(validation.status).json({ error: validation.error });
    const deliveryAddress = parsed.data.deliveryAddress ?? profile.address;
    if (!deliveryAddress) return res.status(400).json({ error: 'Delivery address is required in profile or preview request' });

    await prisma.orderConfirmation.updateMany({ where: { userId: req.userId!, consumedAt: null }, data: { consumedAt: new Date() } });
    const confirmation = await prisma.orderConfirmation.create({
      data: {
        userId: req.userId!,
        cartId: cart.id,
        deliveryAddress,
        cartHash: validation.snapshot.hash,
        total: validation.snapshot.total,
        expiresAt: new Date(Date.now() + CONFIRMATION_TTL_MS)
      }
    });
    return res.status(201).json({
      confirmationId: confirmation.id,
      expiresAt: confirmation.expiresAt,
      requiresExplicitApproval: true,
      order: {
        restaurant: { id: validation.restaurant.id, name: validation.restaurant.name },
        items: cart.items.map(item => ({ dishId: item.dishId, name: item.dish.name, quantity: item.quantity, unitPrice: item.dish.price, lineTotal: item.dish.price * item.quantity })),
        total: validation.snapshot.total,
        highValueThreshold: MAX_ORDER_TOTAL,
        requiresAdditionalHighValueApproval: validation.snapshot.total > MAX_ORDER_TOTAL,
        deliveryAddress
      }
    });
  } catch (error) { return next(error); }
});

app.post('/api/orders', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const parsed = placeOrderSchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'A valid confirmationId is required', details: parsed.error.flatten() });
    const userId = req.userId!;
    const result = await prisma.$transaction(async tx => {
      const confirmation = await tx.orderConfirmation.findFirst({
        where: { id: parsed.data.confirmationId, userId, consumedAt: null, expiresAt: { gt: new Date() } }
      });
      if (!confirmation) throw Object.assign(new Error('Confirmation is invalid, expired, or already used'), { statusCode: 409 });
      const profile = await tx.profile.findUnique({ where: { userId } });
      if (!profile) throw Object.assign(new Error('User profile not found'), { statusCode: 404 });
      const cart = await tx.cart.findUnique({
        where: { id: confirmation.cartId },
        include: { items: { include: { dish: { include: { restaurant: true } } } } }
      });
      if (!cart || cart.userId !== userId) throw Object.assign(new Error('Confirmed cart no longer exists'), { statusCode: 409 });
      const validation = await validateCartForProfile(cart, profile);
      if (!validation.ok) throw Object.assign(new Error(validation.error), { statusCode: validation.status });
      if (validation.snapshot.hash !== confirmation.cartHash || validation.snapshot.total !== confirmation.total) {
        throw Object.assign(new Error('Cart changed after preview. Generate a new order preview.'), { statusCode: 409 });
      }
      if (validation.snapshot.total > MAX_ORDER_TOTAL && !parsed.data.highValueApproval) {
        throw Object.assign(new Error(`Order total exceeds ₹${MAX_ORDER_TOTAL}. A second explicit user approval is required.`), { statusCode: 409 });
      }
      const address = confirmation.deliveryAddress ?? profile.address;
      if (!address) throw Object.assign(new Error('Delivery address is required in profile or order preview'), { statusCode: 400 });

      const consumed = await tx.orderConfirmation.updateMany({
        where: { id: confirmation.id, userId, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date() }
      });
      if (consumed.count !== 1) throw Object.assign(new Error('Confirmation has already been used'), { statusCode: 409 });

      const order = await tx.order.create({
        data: {
          userId,
          restaurantId: validation.restaurant.id,
          total: validation.snapshot.total,
          deliveryAddress: address,
          status: 'PLACED',
          items: {
            create: cart.items.map(item => ({
              dishId: item.dishId,
              dishName: item.dish.name,
              unitPrice: item.dish.price,
              quantity: item.quantity
            }))
          }
        },
        include: { items: true, restaurant: true }
      });
      await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
      return order;
    }, { isolationLevel: 'Serializable', timeout: 15000 });
    return res.status(201).json({ order: result });
  } catch (error) { return next(error); }
});

app.get('/api/orders', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const orders = await prisma.order.findMany({
      where: { userId: req.userId! },
      include: { restaurant: true, items: true },
      orderBy: { createdAt: 'desc' },
      take: 50
    });
    return res.json({ orders });
  } catch (error) { return next(error); }
});

app.get('/api/orders/:orderId', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const order = await prisma.order.findFirst({
      where: { id: req.params.orderId, userId: req.userId! },
      include: { restaurant: true, items: true }
    });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    return res.json({ order });
  } catch (error) { return next(error); }
});

app.post('/api/orders/:orderId/simulate-step', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const result = await prisma.$transaction(async tx => {
      const order = await tx.order.findFirst({
        where: { id: req.params.orderId, userId: req.userId! },
        include: { restaurant: true }
      });
      if (!order) throw Object.assign(new Error('Order not found'), { statusCode: 404 });
      if (order.status === 'CANCELLED' || order.status === 'DELIVERED') {
        throw Object.assign(new Error(`Cannot advance an order in ${order.status} state`), { statusCode: 409 });
      }
      if (order.status === 'PLACED' && !order.restaurant.isOpen) {
        throw Object.assign(new Error('Closed restaurant cannot accept the order'), { statusCode: 409 });
      }
      const index = ORDER_FLOW.indexOf(order.status as typeof ORDER_FLOW[number]);
      const nextStatus = ORDER_FLOW[index + 1];
      return tx.order.update({ where: { id: order.id }, data: { status: nextStatus }, include: { restaurant: true, items: true } });
    }, { isolationLevel: 'Serializable' });
    return res.json({ order: result });
  } catch (error) { return next(error); }
});

app.post('/api/orders/:orderId/cancel', authenticate, async (req: AuthRequest, res, next) => {
  try {
    const order = await prisma.order.findFirst({ where: { id: req.params.orderId, userId: req.userId! } });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    if (!['PLACED', 'ACCEPTED'].includes(order.status)) {
      return res.status(409).json({ error: `Order cannot be cancelled in ${order.status} state` });
    }
    const updated = await prisma.order.update({ where: { id: order.id }, data: { status: 'CANCELLED' } });
    return res.json({ order: updated });
  } catch (error) { return next(error); }
});

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const error = err as Error & { statusCode?: number; code?: string };
  const status = error.statusCode ?? (error.code === 'P2002' ? 409 : 500);
  if (status >= 500) console.error(error);
  return res.status(status).json({ error: status >= 500 ? 'Internal server error' : error.message });
});

const server = app.listen(PORT, () => {
  console.log(`Twiggy Commerce API listening on port ${PORT}`);
});

async function shutdown() {
  server.close();
  await prisma.$disconnect();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
