# Twiggy Genie

Twiggy Genie is an AI-powered food-ordering agent for the India AI Open challenge.

## Stage 1 — Commerce foundation

This stage establishes the monorepo, PostgreSQL data model, challenge dataset loader, authentication, user profiles and evaluator token endpoint.

### Stack

- Node.js 20.11+ and npm 10+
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
npm run db:migrate -- --name init
npm run db:seed
npm run dev:api
```

API health check: `GET http://localhost:4000/health`.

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

### Current scope

The Commerce API currently implements the Stage 1 foundation. Restaurant search, cart/order operations, MCP server, Genie UI, agent guardrails and evaluation suite are subsequent implementation stages and are not yet represented as complete.
