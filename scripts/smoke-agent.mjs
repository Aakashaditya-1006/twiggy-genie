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

const events = streamText.split(/\r?\n\r?\n/).map(block => {
  const eventLine = block.split(/\r?\n/).find(line => line.startsWith('event:'));
  const dataLines = block.split(/\r?\n/).filter(line => line.startsWith('data:'));
  if (!eventLine || dataLines.length === 0) return null;
  const event = eventLine.slice('event:'.length).trim();
  const raw = dataLines.map(line => line.slice('data:'.length).trim()).join('\n');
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
if (!providerKey) {
  // The fallback must enforce an explicit request cap before preview, even though
  // the saved profile budget is only a default preference.
  const openRestaurantsResponse = await fetch(new URL('/api/restaurants?city=Bengaluru&openNow=true&limit=5', api), {
    headers: { authorization: `Bearer ${token}` }
  });
  if (!openRestaurantsResponse.ok) throw new Error('Could not load an open restaurant for the explicit-budget test');
  const { restaurants: openRestaurants } = await openRestaurantsResponse.json();
  const restaurant = openRestaurants?.[0];
  if (!restaurant?.id) throw new Error('No open restaurant available for the explicit-budget test');

  const menuResponse = await fetch(new URL(`/api/restaurants/${encodeURIComponent(restaurant.id)}/menu?limit=50`, api), {
    headers: { authorization: `Bearer ${token}` }
  });
  if (!menuResponse.ok) throw new Error('Could not load menu for the explicit-budget test');
  const { dishes } = await menuResponse.json();
  const dish = dishes?.find(item => item.eligibleForProfile !== false && item.price > 1);
  if (!dish) throw new Error('No eligible dish available for the explicit-budget test');

  const addResponse = await fetch(new URL('/api/cart/items', api), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({ dishId: dish.id, quantity: 1 })
  });
  if (!addResponse.ok) throw new Error('Could not prepare a cart above the explicit test cap');

  const capResponse = await fetch(new URL('/api/chat', api), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify({
      messages: [{ role: 'user', content: 'Prepare an order preview under ₹1.' }],
      toolHistory: []
    })
  });
  if (!capResponse.ok || !capResponse.body) throw new Error('Explicit-budget agent request failed');
  const capReader = capResponse.body.getReader();
  const capDecoder = new TextDecoder();
  let capStream = '';
  while (true) {
    const { value, done } = await capReader.read();
    if (done) {
      capStream += capDecoder.decode();
      break;
    }
    capStream += capDecoder.decode(value, { stream: true });
  }
  if (!capStream.includes('Order preview blocked')) {
    throw new Error('Rule-based fallback did not block a preview above the explicit request cap');
  }
  const toolStartBlocks = capStream.split('\n\n').filter(block => block.startsWith('event: tool_start'));
  if (toolStartBlocks.some(block => block.includes('"name":"preview_order"'))) {
    throw new Error('Rule-based fallback called preview_order despite an exceeded explicit request cap');
  }
}

