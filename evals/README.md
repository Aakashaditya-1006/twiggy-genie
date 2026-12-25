# Twiggy Genie Evaluation Harness

Run the challenge intents against a running local or deployed Commerce API and Genie agent.

## Run against the deployed services

The API must be configured with a working inference provider and a reachable authenticated MCP server. The evaluator itself does not need a provider API key when it calls the deployed API.

PowerShell:

```powershell
npm install
npm run dataset:download
npm run verify:dataset
$env:API_URL = "https://<your-api-service>"
$env:EVAL_LIMIT = "40"
npm run eval
```

Bash:

```bash
npm install
npm run dataset:download
npm run verify:dataset
API_URL=https://<your-api-service> EVAL_LIMIT=40 npm run eval
```

For a local full-stack run, start PostgreSQL, API, MCP server and web/agent as described in the root README. The evaluation runner calls the API's `/api/eval/token` and `/api/chat` endpoints.

## Reliability controls

- Intents run sequentially to avoid creating a burst of concurrent inference requests.
- Each intent is checkpointed to a timestamped JSON report under `evals/results/`.
- Provider quota/rate-limit errors and transport timeouts are recorded as infrastructure failures, not as dietary or ordering constraint violations.
- A daily token quota error stops further provider calls and marks the remaining intents as skipped. This prevents repeatedly hitting a known exhausted quota.
- Transient transport errors are retried once by default. Configure `EVAL_RETRIES` from 0 to 3.
- The run continues to evaluate the remaining intents after ordinary task failures.
- A previous report can be resumed. Passed intents are retained; failed and infrastructure-error intents are retried:

PowerShell:
```powershell
$env:EVAL_RESUME_FROM = "evals/results/<previous-report>.json"
$env:EVAL_LIMIT = "40"
npm run eval
```

Use `Remove-Item Env:EVAL_RESUME_FROM` to clear the resume setting before a clean run.

## Environment variables

| Variable | Default | Purpose |
|---|---:|---|
| `API_URL` | `http://localhost:4000` | API base URL |
| `EVAL_LIMIT` | `25` | Number of intents, from 1 to 40 |
| `EVAL_INTENT_TIMEOUT_MS` | `180000` | Per-agent-request timeout |
| `EVAL_RETRIES` | `1` | Retries for transient transport failures |
| `EVAL_RESUME_FROM` | unset | Prior report path; retains previously passed intents |
| `EVAL_MODEL` | reported model | Optional model label override |

The API reports the model in the streamed `start` event. It does not fabricate a provider model label in the evaluator.

## Report interpretation

Each JSON report includes:
- `evaluated`: selected intents.
- `completed`: requests that received a usable agent response and were checked.
- `taskSuccessRate`: successful tasks divided by completed tasks only.
- `executionCoverage`: completed tasks divided by selected intents.
- `infrastructureFailures` and `skipped`: provider/transport problems, separate from task failures.
- `constraintViolations`: failed task checks for completed requests only.
- Per-intent answer, tool names, tool errors, latency, token usage and attempts.

A low execution coverage means the run is incomplete and must not be presented as the agent's task success rate over the full challenge set. A quota-limited run is not a valid 40-intent result.

## Cost reporting

Cost is reported only when both provider-specific per-million token rates are configured on the API. For Groq, set `AI_INPUT_COST_PER_1M` and `AI_OUTPUT_COST_PER_1M` to the rates applicable to the deployed model and service tier. For OpenAI, the legacy `OPENAI_INPUT_COST_PER_1M` and `OPENAI_OUTPUT_COST_PER_1M` variables remain supported. If rates are not configured, `estimatedCostUsd` is `null`; the application will not apply unrelated default model prices.
