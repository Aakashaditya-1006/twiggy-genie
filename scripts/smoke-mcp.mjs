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
    'update_cart_item', 'remove_cart_item', 'clear_cart', 'list_orders',
    'preview_order', 'place_order', 'track_order', 'cancel_order'
  ];
  for (const name of required) {
    if (!names.has(name)) throw new Error(`MCP tool missing: ${name}`);
  }
  for (const tool of listing.tools) {
    if (!tool.outputSchema) throw new Error(`MCP tool is missing an output schema: ${tool.name}`);
    const properties = tool.outputSchema.properties ?? {};
    if (!properties.error || Object.keys(properties).length < 2) {
      throw new Error(`MCP tool output schema is not meaningfully typed: ${tool.name}`);
    }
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

  const openSearch = await client.callTool({
    name: 'search_restaurants',
    arguments: { city: 'Bengaluru', openNow: true, limit: 5 }
  });
  if (openSearch.isError) throw new Error('Open restaurant search failed for cart-tool smoke tests');
  const openSearchData = openSearch.structuredContent ?? JSON.parse(openSearch.content?.find(part => part.type === 'text')?.text ?? '{}');
  const openRestaurant = openSearchData.restaurants?.[0];
  if (!openRestaurant?.id) throw new Error('No open restaurant available for cart-tool smoke tests');

  const menuProbe = await client.callTool({
    name: 'get_menu', arguments: { restaurantId: openRestaurant.id, limit: 50 }
  });
  if (menuProbe.isError) throw new Error('Menu lookup failed for cart-tool smoke tests');
  const menuProbeData = menuProbe.structuredContent ?? JSON.parse(menuProbe.content?.find(part => part.type === 'text')?.text ?? '{}');
  const eligibleDish = menuProbeData.dishes?.find(dish => dish.eligibleForProfile !== false && dish.price > 0);
  if (!eligibleDish?.id) throw new Error('No eligible dish available for cart-tool smoke tests');

  const cartAdd = await client.callTool({ name: 'add_to_cart', arguments: { dishId: eligibleDish.id, quantity: 1 } });
  if (cartAdd.isError) throw new Error(`MCP add_to_cart failed: ${cartAdd.content?.[0]?.text ?? 'unknown'}`);
  const cartView = await client.callTool({ name: 'view_cart', arguments: {} });
  if (cartView.isError) throw new Error('MCP view_cart failed after adding a dish');
  const cartData = cartView.structuredContent ?? JSON.parse(cartView.content?.find(part => part.type === 'text')?.text ?? '{}');
  const cartItem = cartData.cart?.items?.find(item => item.dishId === eligibleDish.id);
  if (!cartItem?.id) throw new Error('MCP view_cart did not return the added cart item');

  const cartUpdate = await client.callTool({
    name: 'update_cart_item', arguments: { itemId: cartItem.id, quantity: 2 }
  });
  if (cartUpdate.isError) throw new Error('MCP update_cart_item failed');
  const updatedCartView = await client.callTool({ name: 'view_cart', arguments: {} });
  const updatedCartData = updatedCartView.structuredContent ?? JSON.parse(updatedCartView.content?.find(part => part.type === 'text')?.text ?? '{}');
  if (updatedCartData.cart?.items?.find(item => item.id === cartItem.id)?.quantity !== 2) {
    throw new Error('MCP update_cart_item did not persist the new quantity');
  }

  const cartRemove = await client.callTool({ name: 'remove_cart_item', arguments: { itemId: cartItem.id } });
  if (cartRemove.isError) throw new Error('MCP remove_cart_item failed');
  const cartAddAgain = await client.callTool({ name: 'add_to_cart', arguments: { dishId: eligibleDish.id, quantity: 1 } });
  if (cartAddAgain.isError) throw new Error('MCP could not re-add a dish for clear_cart test');
  const cartClear = await client.callTool({ name: 'clear_cart', arguments: {} });
  if (cartClear.isError) throw new Error('MCP clear_cart failed');
  const emptyCartView = await client.callTool({ name: 'view_cart', arguments: {} });
  const emptyCartData = emptyCartView.structuredContent ?? JSON.parse(emptyCartView.content?.find(part => part.type === 'text')?.text ?? '{}');
  if (emptyCartData.cart?.items?.length !== 0) throw new Error('MCP clear_cart left items in the cart');

  const emptyOrders = await client.callTool({ name: 'list_orders', arguments: {} });
  if (emptyOrders.isError) throw new Error('MCP list_orders failed');
  const emptyOrdersData = emptyOrders.structuredContent ?? JSON.parse(emptyOrders.content?.find(part => part.type === 'text')?.text ?? '{}');
  if (!Array.isArray(emptyOrdersData.orders)) throw new Error('MCP list_orders returned an invalid order list');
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
    const search = await highClient.callTool({
      name: 'search_restaurants', arguments: { city: 'Bengaluru', openNow: true, limit: 10 }
    });
    if (search.isError) throw new Error(`High-value restaurant search failed: ${search.content?.[0]?.text ?? 'unknown'}`);
    const searchData = search.structuredContent ?? JSON.parse(search.content?.find(part => part.type === 'text')?.text ?? '{}');
    const restaurant = searchData.restaurants?.[0];
    if (!restaurant) throw new Error('No currently open restaurant available for high-value smoke test');
    const menu = await highClient.callTool({
      name: 'get_menu', arguments: { restaurantId: restaurant.id, limit: 100 }
    });
    if (menu.isError) throw new Error(`High-value menu lookup failed: ${menu.content?.[0]?.text ?? 'unknown'}`);
    const menuData = menu.structuredContent ?? JSON.parse(menu.content?.find(part => part.type === 'text')?.text ?? '{}');
    const eligibleDishes = (menuData.dishes ?? []).filter(dish => dish.eligibleForProfile !== false && dish.price > 0)
      .sort((a, b) => b.price - a.price);
    let estimatedTotal = 0;
    for (const dish of eligibleDishes) {
      if (estimatedTotal > 2000) break;
      let quantity = Math.min(20, Math.ceil((2001 - estimatedTotal) / dish.price));
      quantity = Math.min(quantity, Math.floor((5000 - estimatedTotal) / dish.price));
      if (quantity < 1) continue;
      const add = await highClient.callTool({ name: 'add_to_cart', arguments: { dishId: dish.id, quantity } });
      if (add.isError) throw new Error(`High-value test cart add failed: ${add.content?.[0]?.text ?? 'unknown'}`);
      estimatedTotal += dish.price * quantity;
    }
    if (estimatedTotal <= 2000) throw new Error(`Could not construct a high-value test cart (₹${estimatedTotal})`);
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
    const placedPayload = placed.structuredContent ?? JSON.parse(placed.content?.find(part => part.type === 'text')?.text ?? '{}');
    const orderId = placedPayload.order?.id;
    if (!orderId || placedPayload.order?.status !== 'PLACED') throw new Error('MCP place_order did not return a placed order ID');

    const orderList = await highClient.callTool({ name: 'list_orders', arguments: {} });
    const orderListData = orderList.structuredContent ?? JSON.parse(orderList.content?.find(part => part.type === 'text')?.text ?? '{}');
    if (!orderListData.orders?.some(order => order.id === orderId)) throw new Error('MCP list_orders did not include the new order');

    const tracked = await highClient.callTool({ name: 'track_order', arguments: { orderId } });
    const trackedData = tracked.structuredContent ?? JSON.parse(tracked.content?.find(part => part.type === 'text')?.text ?? '{}');
    if (tracked.isError || trackedData.order?.status !== 'PLACED') throw new Error('MCP track_order did not return the new order');

    const cancelled = await highClient.callTool({ name: 'cancel_order', arguments: { orderId } });
    const cancelledData = cancelled.structuredContent ?? JSON.parse(cancelled.content?.find(part => part.type === 'text')?.text ?? '{}');
    if (cancelled.isError || cancelledData.order?.status !== 'CANCELLED') throw new Error('MCP cancel_order did not cancel the placed order');

    const trackedAfterCancel = await highClient.callTool({ name: 'track_order', arguments: { orderId } });
    const trackedAfterCancelData = trackedAfterCancel.structuredContent ?? JSON.parse(trackedAfterCancel.content?.find(part => part.type === 'text')?.text ?? '{}');
    if (trackedAfterCancel.isError || trackedAfterCancelData.order?.status !== 'CANCELLED') {
      throw new Error('MCP tracking did not reflect the cancelled order status');
    }
  } finally {
    await highClient.close();
  }
  console.log(`MCP smoke tests passed: all ${required.length} commerce tools, cart mutations, order preview, high-value approval, tracking, cancellation and injection filtering.`);
} finally {
  await client.close();
}
