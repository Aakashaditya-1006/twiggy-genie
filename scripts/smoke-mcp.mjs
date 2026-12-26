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
  for (const name of listing.tools) {
    if (!name.outputSchema) throw new Error(`MCP tool is missing an output schema: ${name.name}`);
  }
  const searchSchema = listing.tools.find(tool => tool.name === 'search_restaurants')?.inputSchema;
  if (!searchSchema?.properties?.maxEtaMinutes) throw new Error('MCP restaurant search is missing maxEtaMinutes');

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
  const highTokenResponse = await fetch(new URL('/api/eval/token', apiBase), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 5000 })
  });
  if (!highTokenResponse.ok) throw new Error(`Could not create high-value evaluator token: HTTP ${highTokenResponse.status}`);
  const { token: highToken } = await highTokenResponse.json();
  const highClient = new Client(
    { name: 'twiggy-high-value-smoke', version: '1.0.0' },
    { capabilities: { elicitation: { form: {} } }, versionNegotiation: { mode: 'auto' } }
  );
  highClient.setRequestHandler('elicitation/create', async request => {
    if (!String(request.params.message ?? '').includes('exceeds ₹2,000')) {
      return { action: 'decline' };
    }
    return { action: 'accept', content: { confirm: true } };
  });
  const highTransport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: { headers: { Authorization: `Bearer ${highToken}` } }
  });
  try {
    await highClient.connect(highTransport);
    const add = await highClient.callTool({ name: 'add_to_cart', arguments: { dishId: 'D0001', quantity: 6 } });
    if (add.isError) throw new Error(`High-value test cart add failed: ${add.content?.[0]?.text ?? 'unknown'}`);
    const preview = await highClient.callTool({ name: 'preview_order', arguments: {} });
    if (preview.isError) throw new Error(`High-value preview failed: ${preview.content?.[0]?.text ?? 'unknown'}`);
    const previewPayload = JSON.parse(preview.content?.find(part => part.type === 'text')?.text ?? '{}');
    if (!previewPayload.confirmationId || previewPayload.order?.requiresAdditionalHighValueApproval !== true) {
      throw new Error('High-value preview did not require separate approval');
    }
    const bypass = await highClient.callTool({
      name: 'place_order',
      arguments: { confirmationId: previewPayload.confirmationId, highValueApproval: true }
    });
    if (!bypass.isError) throw new Error('MCP accepted a caller-supplied highValueApproval flag');
    const placed = await highClient.callTool({
      name: 'place_order',
      arguments: { confirmationId: previewPayload.confirmationId }
    });
    if (placed.isError) throw new Error(`High-value MCP elicitation flow failed: ${placed.content?.[0]?.text ?? 'unknown'}`);
  } finally {
    await highClient.close();
  }
  console.log(`MCP smoke tests passed: ${required.length} required tools, search, injection filtering and elicited high-value approval.`);
} finally {
  await client.close();
}
