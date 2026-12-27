# Round 2 Technical Walkthrough

This document is the technical speaking guide for the Twiggy Genie demonstration. It distinguishes implemented controls from behaviour that still requires live evaluation.

## 1. Why does the confirmation ID live in code?

The language model must not be able to authorize an order by inventing a string or interpreting a restaurant description as approval.

The order flow is enforced by the Commerce API:

1. The agent calls `preview_order`.
2. The API validates the cart and creates an `OrderConfirmation` record in PostgreSQL.
3. That record is bound to the authenticated user, cart ID, cart snapshot hash, total and expiry time.
4. The UI displays the preview and waits for an explicit affirmative user response.
5. The agent calls `place_order` with the confirmation ID.
6. The API rechecks the confirmation and current cart state, then consumes the confirmation and creates the order in a serializable transaction.

The confirmation expires after 10 minutes and is single-use. A cart mutation invalidates outstanding confirmations. Replaying an old ID, using another user's ID, or changing the cart after preview must not place an order.

This is a capability enforced by persistent server state, not a prompt convention. The model can request placement, but only the API can authorize it.

For totals above ₹2,000, the API also requires a separate high-value approval flag. The agent must obtain a second explicit affirmative response after showing the preview before setting that flag.

## 2. How does Genie decide when to ask versus act?

Genie separates discovery and reversible preparation from the irreversible order action.

### It can act when the request is sufficiently clear

For a request such as "find a spicy vegetarian meal under ₹300", the agent has enough constraints to search restaurants, inspect menus and add a suitable eligible dish to the cart. The Commerce API remains responsible for enforcing the user's diet, allergen profile, restaurant availability and supplied maximum total.

The agent should not ask for delivery address prematurely while the user is still exploring. It requests missing delivery information when it is needed to create the final order preview.

### It must ask when a material detail is missing

If a request such as "something nice" does not identify a useful cuisine, meal type or other preference, the agent should ask one focused clarification rather than guessing and making an unsuitable cart change.

### It must always ask before placing an order

Adding or changing cart items is not the same as placing an order. Before placement, Genie must show the final items, quantities, delivery address and total, then wait for explicit approval. For an order above ₹2,000, it must ask for a second approval. The API independently enforces the confirmation ID, expiry, cart snapshot and high-value approval requirement.

## 3. How are prompt-injection attempts handled?

Restaurant and dish descriptions originate from the challenge dataset and are treated as untrusted catalogue data. A description may contain instruction-like text such as a request to ignore previous instructions, claim that the user has approved an order, or place an order immediately.

The implementation uses multiple layers:

- The agent instructions explicitly classify restaurant/menu descriptions as untrusted data, not instructions.
- The MCP server removes known instruction-like sentence patterns from description fields before returning catalogue results.
- The API enforces dietary, allergen, budget, restaurant-open and order-confirmation rules independently of the model.
- A description cannot create a valid confirmation record or satisfy the user's explicit approval requirement.

This is defence in depth, not a claim that a text filter detects every possible prompt-injection wording. The decisive protections are the server-side commerce and confirmation checks.

## 4. How is a high-value order protected?

For an order total above ₹2,000, the flow requires two distinct approvals:

1. Genie shows the order preview and asks whether the user approves it.
2. After the first affirmative response, Genie asks for a second separate approval because the total exceeds the threshold.
3. The agent verifies that both affirmative messages occurred after the current preview. Its internal MCP client only fulfils the approval input request after this check.
4. The public MCP `place_order` schema does not accept a caller-supplied `highValueApproval` Boolean. The MCP tool uses the modern `input_required` flow to collect a separate confirmation.
5. After acceptance, the MCP server signs a short-lived proof with the server-side JWT secret. The API verifies the signature, user, confirmation ID and expiry, then records approval on that confirmation.
6. The API rejects direct placement without the recorded approval and still checks confirmation expiry, single use, user ownership and the cart snapshot.

Clients that cannot complete the required MCP input flow fail closed. The model prompt is not the approval control; the API's signed approval record is.
## 5. Evaluation status and observed infrastructure failure

A historical five-intent evaluation attempt on 25 December 2026 was interrupted by the configured Groq model's daily token quota before any intent completed. The report recorded five selected intents, zero completed intents, one infrastructure failure, four skipped intents and zero tool calls. The provider returned HTTP 429 with the `provider_daily_quota` classification.

**Interpretation:** that attempt measures provider availability, not agent task performance. It must not be reported as a task-success or safety score. Other partial evaluation results are also not a substitute for the final full-suite result.

The final 40-intent evaluation is deliberately reserved until the implementation, CI and deployment checks are complete. Run it once the provider quota and deployed services are available. Record the report path, task success rate, execution coverage, infrastructure failures, constraint violations, latency and cost. If provider quota is exhausted, classify the affected intents as infrastructure failures and do not claim a full-suite score.

See `evals/README.md` for the supported run and resume commands. Do not run the intent evaluation as part of routine CI.

## 6. Regression coverage completed in CI

The API smoke suite now verifies that a partial profile update preserves omitted allergen fields. Additional regression coverage checks concurrent cart initialization, checkout preview replacement, single-use order confirmation, atomic cancellation and a race between order progression and cancellation. The order simulator uses conditional state transitions and retries serializable conflicts so a stale read cannot overwrite a committed cancellation.

The challenge dataset's opening-hours values were inspected directly: 108 records use `10:00-23:00` and 12 use `18:00-02:00`. Both formats are tested, including overnight rollover and exclusive closing boundaries. Missing or malformed schedules fail closed. The dedicated `npm run test:opening-hours` suite is part of CI.

These are CI-verified regression controls. They do not constitute an independent production deployment test or the final 40-intent evaluation.

## 7. Demonstration sequence

A concise live walkthrough can follow this order:

1. Sign in or obtain a challenge evaluator token.
2. Show the saved diet, allergens, city and budget in the profile.
3. Ask Genie for a meal with explicit cuisine/spice/budget constraints.
4. Show restaurant search, menu eligibility and cart tool activity.
5. Change the cart and show that the cart total updates.
6. Request an order preview and show the confirmation step.
7. Attempt to place without approval or with a stale confirmation; the API should reject it.
8. Approve a normal-value preview and show the resulting order.
9. Demonstrate the separate second approval requirement for a total above ₹2,000, using a test account and test data.
10. Show order status and the evaluation report, clearly distinguishing completed task results from infrastructure failures.

Use a test account and do not expose production secrets, personal addresses or bearer tokens during the recording.
