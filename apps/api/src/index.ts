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

app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
  return res.status(500).json({ error: 'Internal server error' });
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
