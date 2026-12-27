# Twiggy Genie — Project Submission

## Overview

Twiggy Genie is a diet-aware AI food discovery and ordering assistant built for the India AI Open challenge. It combines a conversational web experience with a commerce backend and an authenticated Model Context Protocol (MCP) server. Users can discover restaurants, inspect menus, find dishes that match their preferences, manage a cart, review an order and track its simulated lifecycle.

**The key design decision is that the language model is not the authority for commerce or safety.** The Commerce API validates every state-changing operation against the authenticated user's profile and the persistent database.

## Project links

- **Live web application:** https://twiggy-web-04x4.onrender.com
- **Public source repository:** https://github.com/Aakashaditya-1006/twiggy-genie
- **Commerce API health:** https://twiggy-api-a2qn.onrender.com/health
- **MCP endpoint:** https://twiggy-mcp-bkjl.onrender.com/mcp
- **System architecture:** [ARCHITECTURE.md](ARCHITECTURE.md)
- **Technical demonstration guide:** [WALKTHROUGH.md](WALKTHROUGH.md)

## What the application does

- Conversational restaurant and dish discovery across the challenge dataset.
- Profile-aware recommendations using city, vegetarian/Jain/eggetarian/non-vegetarian diet, allergens and budget preferences.
- Restaurant and menu filtering, including rating, price band, availability, distance and estimated preparation-plus-travel time.
- User-specific cart management, saved addresses, favourites and persistent chat sessions.
- Order preview, explicit approval, order placement, tracking, cancellation and reorder.
- Streaming assistant responses with visible MCP tool activity.
- Deterministic fallback for a limited set of common intents when an inference provider is unavailable.

The catalogue contains 120 restaurants, 3,000 dishes and 40 challenge intents. The dataset is downloaded using the repository's dataset script and validated before seeding.

## Architecture

1. **React/Vite web app** — account interface, conversational assistant, cart and order desk.
2. **Express/TypeScript Commerce API** — authentication, profile, catalogue, cart, order safety, agent orchestration and SSE streaming.
3. **Streamable HTTP MCP server** — authenticated, typed tools for restaurant search, menus, cart operations and orders.
4. **PostgreSQL + Prisma** — persistent source of truth for users, profiles, restaurants, dishes, carts, confirmations, orders and chat history.
5. **Inference provider** — Groq by default, with OpenAI-compatible provider support.

## Safety and reliability controls

- Diet and allergen eligibility are checked in the API before cart mutations and checkout.
- A cart can contain dishes from only one restaurant and is scoped to the authenticated user.
- Restaurant city and opening hours are checked before ordering; unrecognized or malformed schedules fail closed.
- Order preview creates a short-lived, user-bound, single-use confirmation tied to the cart snapshot and total.
- Placement revalidates the cart and profile in a serializable database transaction. Cart changes invalidate previous previews.
- Orders above ₹2,000 require a second explicit approval bound to the user and confirmation.
- Cancellation and order progression use conditional state transitions to prevent stale concurrent updates.
- Reorder rechecks the current city, restaurant availability, diet and allergen profile.
- Restaurant/menu catalogue text is treated as untrusted data and cannot override code-enforced checks.

## Important scope boundary

Order fulfilment is simulated. The project does not connect to live restaurant POS systems, payment gateways or delivery partners. Travel-time values are estimates based on a documented city-average speed assumption, not live traffic data.

## Demonstration sequence

1. Sign in and show the saved city, diet, allergen and budget profile.
2. Ask Genie to discover suitable restaurants and dishes.
3. Show the streamed MCP tool calls and server-returned eligibility results.
4. Add an eligible dish and review the live cart.
5. Generate an order preview and demonstrate explicit approval.
6. Show order tracking and cancellation.
7. Demonstrate that stale confirmations, allergen conflicts, closed restaurants and invalid order transitions are rejected.
8. Show the high-value second-approval flow using test data.

Use a test account. Do not expose provider keys, database credentials, JWT secrets, bearer tokens or personal delivery addresses.

## Verification and evaluation

The repository CI runs dependency auditing, dataset verification, TypeScript builds, PostgreSQL setup/seeding, opening-hours unit tests, API smoke tests, MCP smoke tests and an authenticated agent-to-MCP streaming test.

The final 40-intent evaluation was not completed before the submission deadline. Partial runs showed mixed task outcomes and high response latency, but did not complete the full intent set and are not a valid full-suite benchmark. Accordingly, this submission makes no full-suite task-success, safety, latency or cost claim. The evaluation harness and report interpretation instructions are included so the suite can be completed after submission.