# Round 2 Walkthrough Notes

## 1. Why does the confirmation ID live in code?

The model is not allowed to invent an authorization token. `preview_order` creates the confirmation record in PostgreSQL, bound to the authenticated user, cart ID, cart snapshot, total and expiry. Cart mutations consume outstanding confirmations. `place_order` revalidates the snapshot and consumes the confirmation atomically in a serializable transaction. This makes the approval a server-enforced capability rather than a prompt instruction or model-generated string.

## 2. How does Genie decide when to ask versus act?

Genie can search menus and make reversible cart edits using MCP tools, subject to Commerce API diet, allergen, restaurant-open and explicit-budget checks. It asks when a material detail is missing or ambiguous. Ordering is a separate irreversible action: it must first create and display a preview, then receive an explicit affirmative user message. For totals above ₹2,000, the agent requires two separate affirmative messages after the preview. The API independently validates the confirmation ID, expiry, cart snapshot and high-value approval flag.

## 3. One evaluation failure and what changed

Complete this section only after running `npm run eval` against the configured API, MCP server and model. Use one actual failing intent from the generated `evals/results/*.json` report.

- **Intent ID and input:** [copy from the report]
- **Observed failure:** [state the actual output or violated constraint]
- **Root cause:** [identify the prompt, tool schema, API guardrail or data issue]
- **Change made:** [link the commit and explain the code change]
- **Re-test result:** [rerun the same intent and report the new outcome]

Do not claim a successful fix until the same intent has been rerun and the report confirms it.

## Additional regression found during integration testing

The API smoke suite initially found that changing a profile budget or address erased the user's saved allergen list. The profile update schema used defaults on a partial update, and omitted fields were being written back. The API now filters updates to keys explicitly present in the request body. A regression assertion verifies the allergen list survives the update, and the full API/MCP integration workflow passes after the fix. This is an integration-test regression; the sample-intent evaluation in section 3 still needs to be run with a configured OpenAI API key.
