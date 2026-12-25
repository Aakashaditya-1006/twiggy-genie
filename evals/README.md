# Twiggy Genie Evaluation Harness

Run the first 25 of the 40 supplied challenge intents end-to-end:

```bash
npm run dataset:download
npm run eval
```

Prerequisites:
- PostgreSQL is running, schema is pushed and dataset is seeded.
- Commerce API, MCP server and Genie agent are running.
- `OPENAI_API_KEY` is set in the repository-root `.env`.

Override the number of test cases with `EVAL_LIMIT=40`. The harness always evaluates at least 25 and at most 40 cases.

The harness rejects empty-cart false positives for intents that require an action, checks that order requests produce a preview without placing an order, verifies that high-value requests have a cart above ₹2,000 and a second-approval prompt, and inspects tool output for the known restaurant-injection strings. Clarification and allergen-refusal intents are evaluated without requiring a cart.

The JSON report is written to `evals/results/` and includes:
- Task successes and task success rate.
- Constraint violations by expected intent criterion.
- Average MCP tool calls per intent.
- Average end-to-end latency.
- Input/output token totals and estimated USD cost.
- Per-intent checks, tool errors and assistant output.

Cost estimates use the configured `OPENAI_INPUT_COST_PER_1M` and `OPENAI_OUTPUT_COST_PER_1M` rates. Set these when changing `OPENAI_MODEL` or the API processing tier. Estimates do not include non-token charges or cached-token discounts.
