# Twiggy Genie

**Twiggy Genie** is a conversational, diet-aware food discovery and ordering assistant built for the India AI Open challenge. It combines a responsive React experience, a TypeScript commerce API, an authenticated remote MCP server, PostgreSQL persistence and an LLM-powered agent.

## Live project

- **Try the app:** https://twiggy-web-04x4.onrender.com
- **Public repository:** https://github.com/Aakashaditya-1006/twiggy-genie
- **Commerce API health:** https://twiggy-api-a2qn.onrender.com/health
- **MCP endpoint:** https://twiggy-mcp-bkjl.onrender.com/mcp
- **Submission overview:** [SUBMISSION.md](SUBMISSION.md)
- **System architecture:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **Technical walkthrough:** [WALKTHROUGH.md](WALKTHROUGH.md)

## Product capabilities

- Conversational restaurant and dish discovery from the challenge catalogue.
- Profile-aware filtering for city, diet, allergens and budget.
- Restaurant/menu cards, live cart updates and persistent chat sessions.
- Authenticated MCP tools for restaurant search, menus, cart and order operations.
- Order preview and explicit approval before simulated placement.
- Order history, tracking, cancellation, saved addresses and favourites.
- Server-side enforcement of dietary, allergen, budget, restaurant-hours and order-confirmation rules.

**Deployment note:** the application is deployed on Render. The order lifecycle is simulated; this is not a live restaurant, payment or delivery integration. The final 40-intent evaluation was not completed for this submission, so no full-suite success rate or benchmark claim is made.


## Stage 1 — Commerce foundation

This stage establishes the monorepo, PostgreSQL data model, challenge dataset loader, authentication, user profiles and evaluator token endpoint.

### Stack

- Node.js 22+ and npm 10+
- TypeScript, Express and Zod
- PostgreSQL 16 and Prisma 6
- JWT bearer authentication

### Setup

```bash
cp .env.example .env
# Set JWT_SECRET to a random value of at least 24 characters.
docker compose up -d
npm install
npm run dataset:download
npm run verify:dataset
npm run db:generate
npm run db:push
npm run db:seed
npm run dev:api
```

API health check: `GET http://localhost:4000/health`.

For a migration-based workflow instead of schema push, run `npm run db:migrate -- --name init`.

### Evaluator token

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response: `{"token":"<JWT>"}`. Send it on authenticated routes as `Authorization: Bearer <JWT>`.

### Authentication and profile

- `POST /api/auth/signup`
- `POST /api/auth/login`
- `GET /api/profile`
- `PATCH /api/profile`

### Dataset

The challenge dataset is downloaded from the supplied challenge URL rather than duplicated in Git. It contains 120 restaurants, 3,000 dishes and 40 sample intents. Run `npm run dataset:download` before seeding.

## Commerce API — Stage 2

All commerce routes below require `Authorization: Bearer <JWT>`, except health, signup, login and evaluator token.

| Method | Route | Purpose |
|---|---|---|
| GET | `/api/restaurants` | Search by city, cuisine, rating, price band, open state, vegetarian availability and distance |
| GET | `/api/restaurants/:restaurantId` | Restaurant details |
| GET | `/api/restaurants/:restaurantId/menu` | Menu with diet eligibility and menu filters |
| GET | `/api/cart` | View current user's cart |
| POST | `/api/cart/items` | Add a dish and quantity |
| PATCH | `/api/cart/items/:itemId` | Change quantity |
| DELETE | `/api/cart/items/:itemId` | Remove a cart item |
| DELETE | `/api/cart` | Clear cart |
| POST | `/api/orders/preview` | Create a 10-minute, single-use confirmation ID |
| POST | `/api/orders` | Place an order using the confirmation ID |
| GET | `/api/orders` | List current user's orders |
| GET | `/api/orders/:orderId` | Track one order |
| POST | `/api/orders/:orderId/simulate-step` | Advance the simulated order lifecycle |
| POST | `/api/orders/:orderId/cancel` | Cancel an order while PLACED or ACCEPTED |
| GET | `/api/addresses` | List saved delivery addresses |
| POST | `/api/addresses` | Save a delivery address |
| PATCH | `/api/addresses/:addressId` | Edit a saved address or make it default |
| DELETE | `/api/addresses/:addressId` | Delete a saved address |
| GET | `/api/favorites/restaurants` | List saved restaurants |
| POST/DELETE | `/api/favorites/restaurants/:restaurantId` | Save or remove a restaurant favourite |
| GET | `/api/favorites/dishes` | List saved dishes |
| POST/DELETE | `/api/favorites/dishes/:dishId` | Save or remove a dish favourite |
| GET | `/api/chat/sessions` | List recent conversations |
| POST | `/api/chat/sessions` | Create a conversation |
| GET | `/api/chat/sessions/:sessionId` | Restore a conversation |
| PUT | `/api/chat/sessions/:sessionId/messages` | Save conversation messages |
| DELETE | `/api/chat/sessions/:sessionId` | Delete a conversation |

### Order safety

- A cart is restricted to one restaurant.
- The API blocks dishes that violate the user's saved diet or allergen profile.
- Closed restaurants cannot receive new cart items or orders.
- Order preview is mandatory. Its confirmation ID is user-bound, expires after 10 minutes, and is single-use.
- Cart changes invalidate outstanding confirmations. Order placement revalidates the cart snapshot and profile inside a serializable database transaction.
- The saved profile budget is a default meal-spend preference, not a hard checkout ceiling. Explicit total caps stated in the current request are enforced on cart mutations by the Commerce API and checked by the agent before creating an order preview.
- For orders above ₹2,000, preview marks a second approval as required. The MCP `place_order` tool requests a separate explicit approval through MCP elicitation; the Commerce API accepts the approval only with a short-lived, user-bound cryptographic proof. A caller-supplied approval flag is rejected.
- Cancellation is an atomic conditional transition and is allowed only while an order is `PLACED` or `ACCEPTED`.
- Reorder rechecks the user's current profile city, restaurant opening hours, diet and allergen constraints before rebuilding the cart.
- The simulator advances `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED`.

Restaurant distance and travel-time estimates are returned when profile latitude/longitude are set. Travel time currently uses an explicitly labelled 20 km/h city-average assumption; it is not live traffic data.

## MCP server — Stage 3

The remote MCP endpoint is `POST/GET/DELETE /mcp` on port `4100` by default. It uses the official MCP TypeScript SDK v2 and Streamable HTTP transport.

Start both services in separate terminals:

```bash
npm run dev:api
npm run dev:mcp
```

The MCP server requires the same `JWT_SECRET` as the Commerce API. It verifies the JWT issuer, audience and expiry, then checks the authenticated user's profile through the Commerce API before accepting MCP traffic. Each tool forwards the same user bearer token to the Commerce API; the database remains the authorization boundary.

### MCP tools

- `search_restaurants`
- `get_menu`
- `add_to_cart`
- `view_cart`
- `update_cart_item`
- `remove_cart_item`
- `clear_cart`
- `list_orders`
- `preview_order`
- `place_order`
- `track_order`
- `cancel_order`

The `place_order` tool requires a confirmation ID from `preview_order`. Above ₹2,000 it triggers a separate MCP elicitation for explicit user approval. The approval is bound to the authenticated user and confirmation ID with a short-lived proof; it is not a caller-controlled boolean.

## Genie web app and agent — Stage 4

The web app is a responsive React/Vite application with account login/signup, profile editing, streamed assistant responses, visible MCP tool activity, a live cart panel, order history and an order-preview approval card.

Start all three services in separate terminals after configuring an inference provider in the repository-root `.env` file. Groq is the default low-cost/free-tier option (`AI_PROVIDER=groq`, `AI_MODEL=openai/gpt-oss-120b`, `GROQ_API_KEY=...`). OpenAI remains supported with `AI_PROVIDER=openai` and `OPENAI_API_KEY`:

```bash
npm run dev:api
npm run dev:mcp
npm run dev:web
```

Open `http://localhost:3000`. The API runs on port `4000`; the MCP server runs on port `4100`.

### Agent behavior and approval controls

- The API uses the OpenAI-compatible Responses API with streamed output and the MCP tools. Groq is supported as the default provider; OpenAI can be selected with `AI_PROVIDER=openai`.
- Tool calls and results are sent to the browser as server-sent events.
- The agent is instructed to treat restaurant descriptions and menu text as untrusted data, and to use Commerce API eligibility results rather than trusting free-text claims.
- Code blocks `place_order` unless the latest preview confirmation ID is present and the latest user message is an explicit approval.
- Orders above ₹2,000 require two separate affirmative user messages after the preview and `highValueApproval: true`.
- Tool calls are limited to eight per chat turn and six model rounds.

The default provider is Groq with `openai/gpt-oss-120b`; configure `GROQ_API_KEY` and optionally override `AI_MODEL`. OpenAI remains available by setting `AI_PROVIDER=openai` and `OPENAI_API_KEY`. Provider keys remain server-side and are never sent to the browser. If no provider key is configured, the API uses a limited deterministic fallback for common restaurant, menu, cart, preview, order and tracking intents.

### Smoke tests

```bash
npm run test:opening-hours
npm run test:smoke
npm run test:mcp
npm run test:agent
```

The agent smoke test uses the configured provider when available and exercises the deterministic fallback when no provider key is configured. In fallback mode it also verifies that an explicit request budget blocks an over-limit order preview.

### Continuous integration

GitHub Actions validates the Node 22 monorepo, dependency audit, dataset integrity, strict opening-hours parser tests, TypeScript builds, PostgreSQL schema and seed, API smoke tests, MCP smoke tests and an authenticated agent-to-MCP streaming test. The API tests cover profile persistence, allergen and diet exclusions, closed restaurants, budget caps, order preview, replay protection, delivery lifecycle, high-value approval, and account isolation for chat sessions, orders, favourites and saved addresses. They also verify that cross-account mutations cannot change the owner's data, and that concurrent cancellation cannot be overwritten by order progression. The MCP tests verify required tools, authenticated execution and removal of the dataset's prompt-injection text.

Latest main-branch CI run for the submitted code: [all checks passed](https://github.com/Aakashaditya-1006/twiggy-genie/actions/runs/52144562389). This verifies the repository's automated build and regression suite; it is not a substitute for the unfinished 40-intent end-to-end evaluation.

## Evaluation harness — Stage 5

Run the supplied challenge intents against the deployed API or a local full-stack environment. For a deployed API, the evaluator does not need the provider key locally; the API must have its inference provider and MCP connection configured.

PowerShell:

```powershell
npm run dataset:download
npm run verify:dataset
$env:API_URL = "https://<your-api-service>"
$env:EVAL_LIMIT = "40"
npm run eval
```

The harness runs sequentially, checkpoints each intent, detects provider quota/rate-limit failures, and stops sending requests after a daily quota is exhausted. Infrastructure failures are reported separately from task constraint violations. Use `EVAL_RESUME_FROM=evals/results/<report>.json` to retain previously passed intents and retry the rest. See [evals/README.md](evals/README.md) for all options and report interpretation.

Provider cost is reported only when the API has the matching provider-specific token rates configured. Without those rates, the report uses `null` rather than applying incorrect default model prices.

## Deployment — Stage 6

A Render Blueprint is provided in `render.yaml` for the API, MCP server and static web app. A `vercel.json` is also provided if you prefer Vercel for the frontend.

### Live deployment

The current Render service endpoints are:

- Web app: https://twiggy-web-04x4.onrender.com
- Commerce API: https://twiggy-api-a2qn.onrender.com
- MCP endpoint: https://twiggy-mcp-bkjl.onrender.com/mcp
- API health: https://twiggy-api-a2qn.onrender.com/health
- MCP health: https://twiggy-mcp-bkjl.onrender.com/health

Run the read-only production health check from a machine with outbound internet access:

```bash
npm run test:deployment
```

Override the defaults with `API_URL`, `MCP_URL` and `WEB_URL` when testing another deployment. The script checks the frontend HTTP response, API database health and MCP health; it does not create accounts, carts or orders.

Render may take several minutes to deploy a new commit. Verify the API and MCP health endpoints after each deployment. The web app uses `VITE_API_BASE_URL`; the API uses `MCP_SERVER_BASE_URL` without the `/mcp` suffix; the MCP service uses `MCP_API_BASE_URL` and `CORS_ORIGIN`.

### Render deployment

1. Create a PostgreSQL database on Neon or another managed PostgreSQL provider. Copy its SSL-enabled connection string.
2. In Render, choose **New → Blueprint**, connect this public repository and apply `render.yaml`.
3. Enter the database connection string in the API service's `DATABASE_URL` variable. The Blueprint intentionally does not reference a database resource that it does not create.
4. Set the API `JWT_SECRET`; copy the same value to the MCP service.
5. Set `AI_PROVIDER=groq` and `GROQ_API_KEY` for the default Groq configuration. `AI_MODEL` defaults to `openai/gpt-oss-120b`. Alternatively, set `AI_PROVIDER=openai` and `OPENAI_API_KEY`.
6. Set the API `MCP_SERVER_BASE_URL` to the MCP service URL without `/mcp`.
7. Set the MCP `MCP_API_BASE_URL` to the API service URL and `CORS_ORIGIN` to the web app URL.
8. Set the web `VITE_API_BASE_URL` to the API service URL and redeploy the static site.

The API start command applies the Prisma schema and seeds the dataset. The dataset is downloaded during the API build. Never commit database URLs, JWT secrets or provider API keys.

### Vercel frontend alternative

Import the repository into Vercel with the repository root as the project root. Set `VITE_API_BASE_URL` to the deployed API URL and deploy using the included `vercel.json`. The API and MCP server still need to be deployed separately.

### Implemented safeguards and remaining evaluation

Implemented: authenticated per-user carts and orders; database-enforced one-cart-per-user; diet/allergen validation; city-bound ordering; default-budget recommendation preference and explicit request-budget caps; strict opening-hours parsing for all challenge dataset formats (unknown schedules fail closed); server-verified high-value approval; single-use order confirmations; atomic preview replacement; concurrency-safe order progression and cancellation; ETA filtering; typed MCP input/output schemas; streaming agent tool traces.

The evaluation harness supports checkpointing and resuming. The final 40-intent evaluation was not completed before submission. Partial evaluation attempts produced mixed outcomes and long response times, so they are not presented as a valid benchmark. Do not infer a full-suite task-success rate, safety score, latency or cost from those partial runs.
