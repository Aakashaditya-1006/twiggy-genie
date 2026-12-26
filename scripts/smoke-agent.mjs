import dotenv from 'dotenv';
dotenv.config();

const api = process.env.API_URL ?? 'http://localhost:4000';
const provider = (process.env.AI_PROVIDER ?? (process.env.GROQ_API_KEY ? 'groq' : 'openai')).toLowerCase();
const providerKey = provider === 'groq' ? process.env.GROQ_API_KEY : process.env.OPENAI_API_KEY;
const mode = providerKey ? provider : 'rule-based-fallback';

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
    messages: [{ role: 'user', content: 'Find vegetarian restaurants in Bengaluru.' }],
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
  if (done) {
    streamText += decoder.decode();
    break;
  }
  streamText += decoder.decode(value, { stream: true });
}

const events = streamText.split(/\\r?\\n\\r?\\n/).map(block => {
  const eventLine = block.split(/\\r?\\n/).find(line => line.startsWith('event:'));
  const dataLines = block.split(/\\r?\\n/).filter(line => line.startsWith('data:'));
  if (!eventLine || dataLines.length === 0) return null;
  const event = eventLine.slice('event:'.length).trim();
  const raw = dataLines.map(line => line.slice('data:'.length).trim()).join('\\n');
  try { return { event, data: JSON.parse(raw) }; } catch { return null; }
}).filter(Boolean);

if (!events.some(item => item.event === 'start')) throw new Error('Agent stream did not emit start');
if (!events.some(item => item.event === 'done')) {
  const error = events.find(item => item.event === 'error' || item.event === 'limit');
  throw new Error(`Agent stream did not complete normally: ${error?.data?.message ?? 'missing done event'}`);
}

const searchStart = events.find(item => item.event === 'tool_start' && item.data.name === 'search_restaurants');
if (!searchStart) throw new Error('Agent did not invoke search_restaurants through MCP');

const searchResult = events.find(item =>
  item.event === 'tool_result' &&
  item.data.name === 'search_restaurants' &&
  item.data.isError !== true
);
if (!searchResult) throw new Error('MCP restaurant search returned no successful tool result');

const restaurants = searchResult.data.result?.restaurants;
if (!Array.isArray(restaurants) || restaurants.length === 0) {
  throw new Error('MCP restaurant search did not return a non-empty structured restaurant list');
}
if (restaurants.some(restaurant => restaurant.city !== 'Bengaluru')) {
  throw new Error('MCP restaurant search returned a restaurant outside the requested city');
}
console.log(`Agent smoke test passed: authenticated ${mode} stream invoked MCP and returned ${restaurants.length} Bengaluru restaurants.`);
