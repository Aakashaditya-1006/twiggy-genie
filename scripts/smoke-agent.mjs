import dotenv from 'dotenv';
dotenv.config();

const api = process.env.API_URL ?? 'http://localhost:4000';
const provider = (process.env.AI_PROVIDER ?? 'groq').toLowerCase();
const providerKey = provider === 'groq' ? process.env.GROQ_API_KEY : process.env.OPENAI_API_KEY;
if (!providerKey) {
  console.log(`Agent smoke test skipped: ${provider.toUpperCase()} provider key is not configured.`);
  process.exit(0);
}
const tokenResponse = await fetch(new URL('/api/eval/token', api), {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 })
});
if (!tokenResponse.ok) throw new Error('Could not create evaluator token');
const { token } = await tokenResponse.json();
const response = await fetch(new URL('/api/chat', api), {
  method: 'POST',
  headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
  body: JSON.stringify({
    messages: [{ role: 'user', content: 'Find three open vegetarian restaurants in Bengaluru.' }],
    toolHistory: []
  })
});
if (!response.ok || !response.body) {
  const body = await response.text();
  throw new Error(`Agent endpoint failed: HTTP ${response.status} ${body}`);
}
const reader = response.body.getReader();
const decoder = new TextDecoder();
let streamText = '';
while (true) {
  const { value, done } = await reader.read();
  if (done) break;
  streamText += decoder.decode(value, { stream: true });
}
if (!streamText.includes('event: start') || !streamText.includes('event: done')) {
  throw new Error('Agent stream did not complete normally');
}
if (!streamText.includes('event: tool_start') || !streamText.includes('search_restaurants')) {
  throw new Error('Agent smoke test completed without executing the restaurant-search MCP tool');
}
console.log(`Agent smoke test passed: authenticated ${provider} response streamed and executed restaurant search.`);
