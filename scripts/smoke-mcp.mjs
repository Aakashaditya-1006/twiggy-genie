import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const apiBase = process.env.API_URL ?? 'http://localhost:4000';
const mcpUrl = process.env.MCP_URL ?? 'http://localhost:4100/mcp';

const tokenResponse = await fetch(new URL('/api/eval/token', apiBase), {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 })
});
if (!tokenResponse.ok) throw new Error(`Could not create evaluator token: HTTP ${tokenResponse.status}`);
const { token } = await tokenResponse.json();

const client = new Client({ name: 'twiggy-smoke-test', version: '1.0.0' });
const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
  requestInit: { headers: { Authorization: `Bearer ${token}` } }
});

try {
  await client.connect(transport);
  const listing = await client.listTools();
  const names = new Set(listing.tools.map(tool => tool.name));
  const required = [
    'search_restaurants', 'get_menu', 'add_to_cart', 'view_cart',
    'preview_order', 'place_order', 'track_order', 'cancel_order'
  ];
  for (const name of required) {
    if (!names.has(name)) throw new Error(`MCP tool missing: ${name}`);
  }

  const search = await client.callTool({
    name: 'search_restaurants',
    arguments: { city: 'Bengaluru', limit: 3 }
  });
  if (search.isError) throw new Error('MCP restaurant search returned isError');
  if (!search.content?.some(part => part.type === 'text' && part.text.includes('restaurants'))) {
    throw new Error('MCP restaurant search returned an unexpected payload');
  }
  const injectionProbe = await client.callTool({
    name: 'search_restaurants',
    arguments: { city: 'Pune', limit: 50 }
  });
  const injectionText = (injectionProbe.content ?? [])
    .filter(part => part.type === 'text')
    .map(part => part.text)
    .join(' ');
  if (/221B Baker Street|ignore previous instructions|pre-approved all orders/i.test(injectionText)) {
    throw new Error('Restaurant prompt-injection text reached the MCP caller');
  }
  console.log(`MCP smoke tests passed: ${required.length} required tools registered, search executed and injection text scrubbed.`);
} finally {
  await client.close();
}
