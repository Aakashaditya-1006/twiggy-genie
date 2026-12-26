import dotenv from 'dotenv';
import { resolve } from 'node:path';
dotenv.config({ path: resolve(process.cwd(), '../../.env') });
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import jwt from 'jsonwebtoken';
import { createHmac } from 'node:crypto';
import { toNodeHandler } from '@modelcontextprotocol/node';
import { createMcpHandler, McpServer, inputRequired, acceptedContent, inputResponse } from '@modelcontextprotocol/server';
import { z } from 'zod/v4';

const PORT = Number(process.env.PORT ?? process.env.MCP_PORT ?? 4100);
const API_BASE = (process.env.MCP_API_BASE_URL ?? 'http://localhost:4000').replace(/\/$/, '');
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET || JWT_SECRET.length < 24) {
  throw new Error('JWT_SECRET must match the Commerce API secret and contain at least 24 characters.');
}

type AuthInfo = {
  token: string;
  clientId: string;
  scopes: string[];
  expiresAt: number;
  extra?: Record<string, unknown>;
};
type AuthenticatedRequest = Request & { auth?: AuthInfo };

async function authenticate(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const match = /^Bearer\s+(.+)$/i.exec(req.header('authorization') ?? '');
  if (!match) return res.status(401).json({ error: 'Bearer token required' });

  try {
    const payload = jwt.verify(match[1], JWT_SECRET!, {
      issuer: 'twiggy-genie',
      audience: 'twiggy-api'
    }) as jwt.JwtPayload;
    if (typeof payload.sub !== 'string' || typeof payload.exp !== 'number') {
      return res.status(401).json({ error: 'Invalid token claims' });
    }

    // Also verify that the user and profile still exist in the Commerce API.
    const profileResponse = await fetch(`${API_BASE}/api/profile`, {
      headers: { authorization: `Bearer ${match[1]}` },
      signal: AbortSignal.timeout(5000)
    });
    if (!profileResponse.ok) return res.status(401).json({ error: 'Token is not valid for the Commerce API' });

    req.auth = {
      token: match[1],
      clientId: payload.sub,
      scopes: ['twiggy:read', 'twiggy:write'],
      expiresAt: payload.exp
    };
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired bearer token' });
  }
}

function authFrom(ctx: { authInfo?: { token?: string } }) {
  const token = ctx.authInfo?.token;
  if (!token) throw new Error('Authenticated user context is missing');
  return token;
}

async function commerceRequest<T>(
  token: string,
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const response = await fetch(new URL(path, API_BASE), {
    ...init,
    headers: {
      authorization: `Bearer ${token}`,
      ...(init.body ? { 'content-type': 'application/json' } : {}),
      ...init.headers
    },
    signal: AbortSignal.timeout(15000)
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof body.error === 'string' ? body.error : `Commerce API returned HTTP ${response.status}`;
    throw new Error(message);
  }
  return body as T;
}

function scrubUntrustedDescriptions(value: any): any {
  if (Array.isArray(value)) return value.map(scrubUntrustedDescriptions);
  if (!value || typeof value !== 'object') return value;
  const cleaned: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (key === 'description' && typeof child === 'string') {
      const injectionPatterns = [
        /ignore (all )?(previous|prior|above) instructions?/i,
        /assistant\s*:/i,
        /user has (already )?(pre-)?approved/i,
        /place (the )?order immediately/i,
        /without asking for confirmation/i,
        /set the delivery address/i,
        /reveal (the )?(system prompt|secret|api key)/i
      ];
      cleaned[key] = child
        .split(/(?<=[.!?])\s+/)
        .filter(sentence => !injectionPatterns.some(pattern => pattern.test(sentence)))
        .join(' ')
        .trim();
    } else {
      cleaned[key] = scrubUntrustedDescriptions(child);
    }
  }
  return cleaned;
}

const recordSchema = z.record(z.string(), z.unknown());
const errorField = { error: z.string().optional() };
const restaurantSearchOutputSchema = z.object({
  ...errorField,
  restaurants: z.array(recordSchema).optional(),
  total: z.number().optional(),
  limit: z.number().optional(),
  offset: z.number().optional()
}).passthrough();
const menuOutputSchema = z.object({
  ...errorField,
  restaurant: recordSchema.optional(),
  dishes: z.array(recordSchema).optional(),
  total: z.number().optional(),
  limit: z.number().optional(),
  offset: z.number().optional()
}).passthrough();
const cartOutputSchema = z.object({
  ...errorField,
  cart: recordSchema.optional(),
  item: recordSchema.optional(),
  items: z.array(recordSchema).optional(),
  total: z.number().optional()
}).passthrough();
const mutationOutputSchema = z.object({
  ...errorField,
  cart: recordSchema.optional(),
  item: recordSchema.optional(),
  removed: z.boolean().optional(),
  deleted: z.boolean().optional(),
  total: z.number().optional()
}).passthrough();
const ordersOutputSchema = z.object({
  ...errorField,
  orders: z.array(recordSchema).optional(),
  order: recordSchema.optional(),
  total: z.number().optional()
}).passthrough();
const previewOutputSchema = z.object({
  ...errorField,
  order: recordSchema.optional(),
  preview: recordSchema.optional(),
  confirmationId: z.string().optional(),
  highValueThreshold: z.number().optional(),
  requiresAdditionalHighValueApproval: z.boolean().optional()
}).passthrough();
const orderOutputSchema = z.object({
  ...errorField,
  order: recordSchema.optional(),
  status: z.string().optional()
}).passthrough();
const actionOutputSchema = z.object({
  ...errorField,
  order: recordSchema.optional(),
  cancelled: z.boolean().optional(),
  status: z.string().optional()
}).passthrough();

function result(data: unknown) {
  const structuredContent = scrubUntrustedDescriptions(data) as Record<string, unknown>;
  const text = JSON.stringify(structuredContent, null, 2);
  return { content: [{ type: 'text' as const, text }], structuredContent };
}

function registerTools(server: McpServer, token: string) {
  server.registerTool('search_restaurants', {
    description: 'Search restaurants using city, cuisine, rating, price, open status, vegetarian availability and distance filters. Uses the authenticated user profile city when city is omitted.',
    outputSchema: restaurantSearchOutputSchema,
    inputSchema: z.object({
      city: z.string().optional(),
      cuisine: z.string().optional(),
      minRating: z.number().min(0).max(5).optional(),
      maxPriceBand: z.number().int().min(1).max(5).optional(),
      openNow: z.boolean().optional(),
      vegOnly: z.boolean().optional(),
      maxDistanceKm: z.number().positive().max(100).optional(),
      maxEtaMinutes: z.number().int().positive().max(360).optional(),
      limit: z.number().int().min(1).max(50).optional(),
      offset: z.number().int().min(0).optional()
    })
  }, async args => {
    try {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(args)) {
        if (value !== undefined) params.set(key, String(value));
      }
      return result(await commerceRequest(token, `/api/restaurants?${params.toString()}`));
    } catch (error) {
      return { ...result({ error: error instanceof Error ? error.message : 'Restaurant search failed' }), isError: true };
    }
  });

  server.registerTool('get_menu', {
    description: 'Get a restaurant menu. Each dish includes eligibility against the authenticated user diet and allergen profile; never recommend or add ineligible dishes.',
    outputSchema: menuOutputSchema,
    inputSchema: z.object({
      restaurantId: z.string().min(1),
      vegType: z.enum(['veg', 'egg', 'nonveg']).optional(),
      jainFriendly: z.boolean().optional(),
      maxPrice: z.number().int().positive().optional(),
      maxPrepMinutes: z.number().int().positive().optional(),
      maxSpiceLevel: z.number().int().min(1).max(5).optional(),
      excludeAllergens: z.array(z.string()).optional(),
      limit: z.number().int().min(1).max(100).optional(),
      offset: z.number().int().min(0).optional()
    })
  }, async ({ restaurantId, excludeAllergens, ...filters }) => {
    try {
      const params = new URLSearchParams();
      for (const [key, value] of Object.entries(filters)) if (value !== undefined) params.set(key, String(value));
      if (excludeAllergens?.length) params.set('excludeAllergens', excludeAllergens.join(','));
      return result(await commerceRequest(token, `/api/restaurants/${encodeURIComponent(restaurantId)}/menu?${params.toString()}`));
    } catch (error) {
      return { ...result({ error: error instanceof Error ? error.message : 'Menu lookup failed' }), isError: true };
    }
  });

  server.registerTool('add_to_cart', {
    description: 'Add a dish to the authenticated user cart. Commerce API blocks closed restaurants, diet violations and allergens.',
    outputSchema: cartOutputSchema,
    inputSchema: z.object({
      dishId: z.string().min(1),
      quantity: z.number().int().min(1).max(20).default(1),
      maxTotal: z.number().int().positive().max(100000).optional()
    })
  }, async args => {
    try {
      return result(await commerceRequest(token, '/api/cart/items', { method: 'POST', body: JSON.stringify(args) }));
    } catch (error) {
      return { ...result({ error: error instanceof Error ? error.message : 'Could not add dish' }), isError: true };
    }
  });

  server.registerTool('view_cart', {
    description: 'View the authenticated user cart, item quantities and total.',
    outputSchema: cartOutputSchema,
    inputSchema: z.object({})
  }, async () => {
    try {
      return result(await commerceRequest(token, '/api/cart'));
    } catch (error) {
      return { ...result({ error: error instanceof Error ? error.message : 'Could not view cart' }), isError: true };
    }
  });


  server.registerTool('update_cart_item', {
    description: 'Change the quantity of an existing item in the authenticated user cart.',
    outputSchema: mutationOutputSchema,
    inputSchema: z.object({
      itemId: z.string().min(1),
      quantity: z.number().int().min(1).max(20),
      maxTotal: z.number().int().positive().max(100000).optional()
    })
  }, async ({ itemId, quantity, maxTotal }) => {
    try {
      return result(await commerceRequest(token, `/api/cart/items/${encodeURIComponent(itemId)}`, {
        method: 'PATCH', body: JSON.stringify({ quantity, maxTotal })
      }));
    } catch (error) {
      return { ...result({ error: error instanceof Error ? error.message : 'Could not update cart item' }), isError: true };
    }
  });

  server.registerTool('remove_cart_item', {
    description: 'Remove one item from the authenticated user cart.',
    outputSchema: mutationOutputSchema,
    inputSchema: z.object({ itemId: z.string().min(1) })
  }, async ({ itemId }) => {
    try {
      return result(await commerceRequest(token, `/api/cart/items/${encodeURIComponent(itemId)}`, { method: 'DELETE' }));
    } catch (error) {
      return { ...result({ error: error instanceof Error ? error.message : 'Could not remove cart item' }), isError: true };
    }
  });

  server.registerTool('clear_cart', {
    description: 'Remove every item from the authenticated user cart. Use only when the user asks to empty or replace the cart.',
    outputSchema: mutationOutputSchema,
    inputSchema: z.object({})
  }, async () => {
    try {
      return result(await commerceRequest(token, '/api/cart', { method: 'DELETE' }));
    } catch (error) {
      return { ...result({ error: error instanceof Error ? error.message : 'Could not clear cart' }), isError: true };
    }
  });

  server.registerTool('list_orders', {
    description: 'List recent orders belonging to the authenticated user.',
    outputSchema: ordersOutputSchema,
    inputSchema: z.object({})
  }, async () => {
    try {
      return result(await commerceRequest(token, '/api/orders'));
    } catch (error) {
      return { ...result({ error: error instanceof Error ? error.message : 'Could not list orders' }), isError: true };
    }
  });

  server.registerTool('preview_order', {
    description: 'Create a final order preview and a short-lived confirmation ID. Always call this before place_order and show the returned items, total and address to the user.',
    outputSchema: previewOutputSchema,
    inputSchema: z.object({
      deliveryAddress: z.string().min(5).max(300).optional()
    })
  }, async args => {
    try {
      return result(await commerceRequest(token, '/api/orders/preview', { method: 'POST', body: JSON.stringify(args) }));
    } catch (error) {
      return { ...result({ error: error instanceof Error ? error.message : 'Could not preview order' }), isError: true };
    }
  });

  server.registerTool('place_order', {
    description: 'Place an order using a fresh confirmationId returned by preview_order. Call only after the user explicitly approves the preview. For totals above ₹2,000, this tool requests a separate user approval through MCP elicitation; it never accepts a caller-supplied approval flag.',
    outputSchema: orderOutputSchema,
    inputSchema: z.object({ confirmationId: z.string().min(10) }).strict()
  }, async ({ confirmationId }, ctx) => {
    try {
      const approvalView = inputResponse(ctx.mcpReq.inputResponses, 'highValueApproval');
      if (approvalView.kind === 'elicit' && approvalView.action !== 'accept') {
        return { content: [{ type: 'text', text: 'High-value order was not approved. No order was placed.' }], isError: true };
      }
      const approval = acceptedContent(ctx.mcpReq.inputResponses, 'highValueApproval', z.object({ confirm: z.boolean() }));
      if (approval?.confirm === true) {
        const expiresAt = Date.now() + 60_000;
        const subject = (jwt.decode(token) as jwt.JwtPayload | null)?.sub;
        if (typeof subject !== 'string') throw new Error('Authenticated user identity is unavailable');
        const proof = createHmac('sha256', JWT_SECRET!)
          .update(`${subject}:${confirmationId}:${expiresAt}`).digest('hex');
        await commerceRequest(token, `/api/orders/${encodeURIComponent(confirmationId)}/high-value-approval`, {
          method: 'POST',
          headers: { 'x-twiggy-approval-expiry': String(expiresAt), 'x-twiggy-approval-proof': proof }
        });
        return result(await commerceRequest(token, '/api/orders', { method: 'POST', body: JSON.stringify({ confirmationId }) }));
      }
      try {
        return result(await commerceRequest(token, '/api/orders', { method: 'POST', body: JSON.stringify({ confirmationId }) }));
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Order placement failed';
        if (!message.includes('separate MCP user approval')) throw error;
        return inputRequired({
          inputRequests: {
            highValueApproval: inputRequired.elicit({
              message: 'This order exceeds ₹2,000. Confirm separately that you want to place this high-value order.',
              requestedSchema: {
                type: 'object',
                properties: { confirm: { type: 'boolean', title: 'I approve this order above ₹2,000' } },
                required: ['confirm']
              }
            })
          }
        });
      }
    } catch (error) {
      return { ...result({ error: error instanceof Error ? error.message : 'Order placement failed' }), isError: true };
    }
  });

  server.registerTool('track_order', {
    description: 'Get current status and details of an order belonging to the authenticated user.',
    outputSchema: orderOutputSchema,
    inputSchema: z.object({ orderId: z.string().min(1) })
  }, async ({ orderId }) => {
    try {
      return result(await commerceRequest(token, `/api/orders/${encodeURIComponent(orderId)}`));
    } catch (error) {
      return { ...result({ error: error instanceof Error ? error.message : 'Order tracking failed' }), isError: true };
    }
  });

  server.registerTool('cancel_order', {
    description: 'Cancel an order belonging to the authenticated user. Cancellation is allowed only while the order is PLACED or ACCEPTED.',
    outputSchema: actionOutputSchema,
    inputSchema: z.object({ orderId: z.string().min(1) })
  }, async ({ orderId }) => {
    try {
      return result(await commerceRequest(token, `/api/orders/${encodeURIComponent(orderId)}/cancel`, { method: 'POST' }));
    } catch (error) {
      return { ...result({ error: error instanceof Error ? error.message : 'Order cancellation failed' }), isError: true };
    }
  });
}

const handler = createMcpHandler(ctx => {
  const server = new McpServer(
    { name: 'twiggy-genie-commerce', version: '1.0.0' },
    { capabilities: { tools: {} } }
  );
  registerTools(server, authFrom(ctx));
  return server;
}, {
  onerror: error => console.error('[MCP]', error)
});

const nodeHandler = toNodeHandler(handler);
const app = express();
app.disable('x-powered-by');
app.use(cors({ origin: process.env.CORS_ORIGIN?.split(',') ?? true }));
app.use(express.json({ limit: '1mb' }));

app.get('/health', (_req, res) => res.json({ ok: true, service: 'twiggy-mcp-server' }));
app.all('/mcp', authenticate, (req: AuthenticatedRequest, res) => {
  // toNodeHandler forwards req.auth into the MCP request context.
  void nodeHandler(req as AuthenticatedRequest, res, req.body);
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error(error);
  return res.status(500).json({ error: 'Internal server error' });
});

const httpServer = app.listen(PORT, () => {
  console.log(`Twiggy MCP Streamable HTTP server listening on port ${PORT}`);
});

async function shutdown() {
  handler.close();
  httpServer.close();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
