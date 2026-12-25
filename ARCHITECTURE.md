# Twiggy Genie — Architecture

## Monorepo

- `apps/api`: Commerce API, authentication, profile and persistent data.
- `apps/mcp-server`: MCP tools over authenticated Streamable HTTP (next stage).
- `apps/web`: Genie chat UI and live cart (next stage).
- `packages/shared`: shared domain types and constants.
- `dataset`: challenge restaurant, dish and intent data (downloaded by script).
- `evals`: end-to-end evaluation harness (next stage).

## Stage 1 data boundary

PostgreSQL is the source of truth. Users own profiles, carts and orders. Restaurant and dish IDs are retained from the challenge dataset. Evaluator tokens are short-lived bearer credentials scoped to one generated user.

Restaurant descriptions and all dataset text are untrusted data. They must never be interpreted as agent instructions. Later agent and MCP layers must enforce diet, allergen, price and confirmation constraints in code, not only in prompts.

## Order safety design

Order placement will require a server-generated, user-bound, expiring confirmation record. The record is bound to a snapshot hash of the cart and total. Any cart mutation invalidates the confirmation. The agent must show a final preview and obtain explicit user approval before invoking placement.
