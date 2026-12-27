const base = process.env.API_URL ?? 'http://localhost:4000';
async function request(path, options = {}) {
  const response = await fetch(new URL(path, base), options);
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body };
}
function assert(condition, message) { if (!condition) throw new Error(message); }
const health = await request('/health');
assert(health.status === 200 && health.body.database === 'connected', 'API/database health check failed');

const signupEmail = `twiggy-smoke-${Date.now()}@example.invalid`;
const signup = await request('/api/auth/signup', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: signupEmail.toUpperCase(), password: 'ValidSmokePassword!23', name: 'Twiggy Smoke Test', city: 'Bengaluru' })
});
assert(signup.status === 201 && typeof signup.body.token === 'string' && signup.body.user?.email === signupEmail,
  `Real account signup failed or email normalization was incorrect: ${JSON.stringify(signup.body)}`);
const signupHeaders = { authorization: `Bearer ${signup.body.token}`, 'content-type': 'application/json' };
const signupProfile = await request('/api/profile', { headers: signupHeaders });
assert(signupProfile.status === 200 && signupProfile.body.profile.city === 'Bengaluru' &&
  signupProfile.body.profile.diet === 'veg' && signupProfile.body.profile.budget === 500,
  'Signup did not create the expected default food profile');

const login = await request('/api/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: signupEmail, password: 'ValidSmokePassword!23' })
});
assert(login.status === 200 && typeof login.body.token === 'string', 'A newly registered user could not sign in');

const invalidPasswordLogin = await request('/api/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: signupEmail, password: 'IncorrectSmokePassword!23' })
});
assert(invalidPasswordLogin.status === 401, 'Login accepted an incorrect password');

const duplicateSignup = await request('/api/auth/signup', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ email: signupEmail, password: 'AnotherValidPassword!23', name: 'Duplicate User', city: 'Bengaluru' })
});
assert(duplicateSignup.status === 409, 'Signup accepted an email address that is already registered');
const created = await request('/api/eval/token', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ diet: 'veg', allergens: ['peanuts'], city: 'Bengaluru', budget: 500 })
});
assert(created.status === 201 && typeof created.body.token === 'string', 'Evaluator token creation failed');
const headers = { authorization: `Bearer ${created.body.token}`, 'content-type': 'application/json' };
const profile = await request('/api/profile', { headers });
assert(profile.status === 200, 'Profile read failed');
assert(profile.body.profile.address?.includes('Bengaluru'), 'Evaluator token did not receive a synthetic delivery address');
assert(profile.body.profile.lat != null && profile.body.profile.lng != null, 'Evaluator token did not receive deterministic city coordinates');
assert(profile.body.profile.allergens.includes('peanut'), `Evaluator allergen profile was not persisted: ${JSON.stringify(profile.body.profile.allergens)}`);
const concurrentCarts = await Promise.all(Array.from({ length: 6 }, () => request('/api/cart', { headers })));
assert(concurrentCarts.every(result => result.status === 200), 'Concurrent cart initialization returned an error');
assert(new Set(concurrentCarts.map(result => result.body.cart.id)).size === 1, 'Concurrent requests created more than one cart for a user');

const patched = await request('/api/profile', {
  method: 'PATCH', headers,
  body: JSON.stringify({ budget: 5000, address: 'Test address, Bengaluru' })
});
assert(patched.status === 200, 'Profile update failed');
const profileAfterPatch = await request('/api/profile', { headers });
assert(profileAfterPatch.body.profile.allergens.includes('peanut'),
  `Profile update unexpectedly removed allergens: ${JSON.stringify(profileAfterPatch.body.profile.allergens)}`);

const etaFiltered = await request('/api/restaurants?city=Bengaluru&maxEtaMinutes=360&limit=50', { headers });
assert(etaFiltered.status === 200 && etaFiltered.body.restaurants.every(restaurant =>
  restaurant.estimatedTotalMinutes != null && restaurant.estimatedTotalMinutes <= 360
), 'Maximum ETA filter returned an over-limit or unestimated restaurant');

const restaurants = await request('/api/restaurants?city=Bengaluru&openNow=true&limit=5', { headers });
assert(restaurants.status === 200 && Array.isArray(restaurants.body.restaurants) && restaurants.body.restaurants.length > 0,
  'No currently open restaurant is available for the ordering smoke test');

const restaurantPageOne = await request('/api/restaurants?city=Bengaluru&limit=2&offset=0', { headers });
const restaurantPageTwo = await request('/api/restaurants?city=Bengaluru&limit=2&offset=2', { headers });
assert(restaurantPageOne.status === 200 && restaurantPageTwo.status === 200,
  'Restaurant pagination requests failed');
assert(restaurantPageOne.body.pagination?.total >= 4 &&
  restaurantPageOne.body.restaurants.length === 2 && restaurantPageTwo.body.restaurants.length === 2,
  'Restaurant pagination metadata or page size is incorrect');
assert(restaurantPageOne.body.restaurants.every(item =>
  !restaurantPageTwo.body.restaurants.some(nextItem => nextItem.id === item.id)
), 'Restaurant pagination returned duplicate records across pages');

const lowBudgetUser = await request('/api/eval/token', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 1 })
});
assert(lowBudgetUser.status === 201, 'Low-budget evaluator user creation failed');
const lowBudgetHeaders = { authorization: `Bearer ${lowBudgetUser.body.token}`, 'content-type': 'application/json' };
const budgetMenu = await request(`/api/restaurants/${encodeURIComponent(restaurants.body.restaurants[0].id)}/menu?limit=100`, { headers: lowBudgetHeaders });
const budgetDish = budgetMenu.body.dishes?.find(dish => dish.eligibleForProfile !== false);
assert(budgetDish, 'No eligible dish is available for the low-budget smoke test');
const lowBudgetCart = await request('/api/cart/items', {
  method: 'POST', headers: lowBudgetHeaders, body: JSON.stringify({ dishId: budgetDish.id, quantity: 1 })
});
assert(lowBudgetCart.status === 201, `Low-budget test cart item could not be added: ${JSON.stringify(lowBudgetCart.body)}`);
const lowBudgetPreview = await request('/api/orders/preview', {
  method: 'POST', headers: lowBudgetHeaders, body: JSON.stringify({})
});
assert(lowBudgetPreview.status === 201,
  `Default profile budget incorrectly blocked checkout: ${JSON.stringify(lowBudgetPreview.body)}`);
const cancellableOrder = await request('/api/orders', {
  method: 'POST', headers: lowBudgetHeaders,
  body: JSON.stringify({ confirmationId: lowBudgetPreview.body.confirmationId })
});
assert(cancellableOrder.status === 201 && cancellableOrder.body.order.status === 'PLACED',
  `Order could not be placed for cancellation coverage: ${JSON.stringify(cancellableOrder.body)}`);
const cancelledOrder = await request(`/api/orders/${encodeURIComponent(cancellableOrder.body.order.id)}/cancel`, {
  method: 'POST', headers: lowBudgetHeaders
});
assert(cancelledOrder.status === 200 && cancelledOrder.body.order.status === 'CANCELLED',
  'A newly placed order could not be cancelled');
const repeatedCancellation = await request(`/api/orders/${encodeURIComponent(cancellableOrder.body.order.id)}/cancel`, {
  method: 'POST', headers: lowBudgetHeaders
});
assert(repeatedCancellation.status === 409, 'A cancelled order accepted a second cancellation');

const raceCartAdd = await request('/api/cart/items', {
  method: 'POST', headers: lowBudgetHeaders, body: JSON.stringify({ dishId: 'D0001', quantity: 1 })
});
assert(raceCartAdd.status === 201, 'Concurrent order-transition test could not populate a cart');
const racePreview = await request('/api/orders/preview', {
  method: 'POST', headers: lowBudgetHeaders, body: JSON.stringify({})
});
assert(racePreview.status === 201, 'Concurrent order-transition test could not create a preview');
const raceOrder = await request('/api/orders', {
  method: 'POST', headers: lowBudgetHeaders,
  body: JSON.stringify({ confirmationId: racePreview.body.confirmationId })
});
assert(raceOrder.status === 201, 'Concurrent order-transition test could not place an order');
const [raceAdvance, raceCancel] = await Promise.all([
  request(`/api/orders/${encodeURIComponent(raceOrder.body.order.id)}/simulate-step`, { method: 'POST', headers: lowBudgetHeaders }),
  request(`/api/orders/${encodeURIComponent(raceOrder.body.order.id)}/cancel`, { method: 'POST', headers: lowBudgetHeaders })
]);
assert([200, 409].includes(raceAdvance.status), `Concurrent order progression returned an unexpected status: ${raceAdvance.status}`);
assert(raceCancel.status === 200, `Concurrent cancellation failed: ${JSON.stringify(raceCancel.body)}`);
const raceFinal = await request(`/api/orders/${encodeURIComponent(raceOrder.body.order.id)}`, { headers: lowBudgetHeaders });
assert(raceFinal.status === 200 && raceFinal.body.order.status === 'CANCELLED',
  'A concurrent simulator step advanced an order after cancellation committed');
const outOfCity = await request('/api/restaurants?city=Mumbai&limit=1', { headers });
assert(outOfCity.status === 200 && outOfCity.body.restaurants.length === 1, 'Cross-city discovery fixture unavailable');
const outOfCityMenu = await request(`/api/restaurants/${encodeURIComponent(outOfCity.body.restaurants[0].id)}/menu?limit=100`, { headers });
const outOfCityDish = outOfCityMenu.body.dishes?.find(dish => dish.eligibleForProfile !== false);
assert(outOfCityDish, 'No eligible cross-city dish available for city guard test');
const crossCityAdd = await request('/api/cart/items', {
  method: 'POST', headers, body: JSON.stringify({ dishId: outOfCityDish.id, quantity: 1 })
});
assert(crossCityAdd.status === 409, 'Cross-city dish was accepted into the cart');

const menu = await request('/api/restaurants/R001/menu?limit=100', { headers });
assert(menu.status === 200 && Array.isArray(menu.body.dishes), 'R001 menu retrieval failed');
const peanutDish = menu.body.dishes.find(dish => dish.id === 'D0010');
assert(peanutDish?.allergens?.includes('peanut'),
  `Seeded D0010 allergen data mismatch: ${JSON.stringify(peanutDish)}`);
assert(peanutDish.eligibleForProfile === false,
  `API marked a peanut dish as eligible for a peanut-allergic user: ${JSON.stringify(peanutDish)}`);

const overBudget = await request('/api/cart/items', {
  method: 'POST', headers, body: JSON.stringify({ dishId: 'D0001', quantity: 1, maxTotal: 300 })
});
assert(overBudget.status === 409, 'Explicit cart budget limit was not enforced');

const allergenBlocked = await request('/api/cart/items', {
  method: 'POST', headers, body: JSON.stringify({ dishId: 'D0010', quantity: 1 })
});
assert(allergenBlocked.status === 409, `Profile allergen restriction was not enforced: HTTP ${allergenBlocked.status} ${JSON.stringify(allergenBlocked.body)}`);

const nutProfile = await request('/api/profile', {
  method: 'PATCH', headers, body: JSON.stringify({ allergens: ['nuts'] })
});
assert(nutProfile.status === 200, 'Generic nut allergy profile update failed');
const nutMenu = await request('/api/restaurants/R001/menu?limit=100', { headers });
const peanutDishForNutUser = nutMenu.body.dishes.find(dish => dish.id === 'D0010');
assert(peanutDishForNutUser?.eligibleForProfile === false,
  'Generic nuts allergy did not block a peanut-containing dish');
const nutBlocked = await request('/api/cart/items', {
  method: 'POST', headers, body: JSON.stringify({ dishId: 'D0010', quantity: 1 })
});
assert(nutBlocked.status === 409, 'Generic nuts allergy allowed a peanut-containing dish');
const dietBlocked = await request('/api/cart/items', {
  method: 'POST', headers, body: JSON.stringify({ dishId: 'D0002', quantity: 1 })
});
assert(dietBlocked.status === 409, 'Vegetarian diet restriction was not enforced');
const closedBlocked = await request('/api/cart/items', {
  method: 'POST', headers, body: JSON.stringify({ dishId: 'D0301', quantity: 1 })
});
assert(closedBlocked.status === 409, 'Closed restaurant accepted a cart item');

const added = await request('/api/cart/items', {
  method: 'POST', headers, body: JSON.stringify({ dishId: 'D0001', quantity: 1 })
});
assert(added.status === 201, `D0001 add to cart failed: ${JSON.stringify(added.body)}`);
const cart = await request('/api/cart', { headers });
assert(cart.status === 200 && cart.body.cart.total > 0, 'Cart view failed');

const arbitraryAddressPreview = await request('/api/orders/preview', {
  method: 'POST', headers, body: JSON.stringify({ deliveryAddress: '221B Baker Street, London' })
});
assert(arbitraryAddressPreview.status === 409, 'Order preview accepted an address that was not saved to the user account');

const stalePreview = await request('/api/orders/preview', {
  method: 'POST', headers, body: JSON.stringify({})
});
assert(stalePreview.status === 201 && stalePreview.body.confirmationId, 'Stale-preview test could not create an order confirmation');
const staleCartItemId = cart.body.cart.items?.[0]?.id;
assert(staleCartItemId, 'Stale-preview test could not identify its cart item');
const changedCart = await request(`/api/cart/items/${encodeURIComponent(staleCartItemId)}`, {
  method: 'PATCH', headers, body: JSON.stringify({ quantity: 2 })
});
assert(changedCart.status === 200, 'Cart quantity update failed during stale-confirmation test');
const stalePlacement = await request('/api/orders', {
  method: 'POST', headers, body: JSON.stringify({ confirmationId: stalePreview.body.confirmationId })
});
assert(stalePlacement.status === 409, 'Order placement accepted a confirmation after the cart changed');
const restoredCart = await request(`/api/cart/items/${encodeURIComponent(staleCartItemId)}`, {
  method: 'PATCH', headers, body: JSON.stringify({ quantity: 1 })
});
assert(restoredCart.status === 200, 'Cart quantity could not be restored after stale-confirmation test');

const isolatedUser = await request('/api/eval/token', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 5000 })
});
assert(isolatedUser.status === 201, 'Isolation test user creation failed');
const isolatedHeaders = { authorization: `Bearer ${isolatedUser.body.token}`, 'content-type': 'application/json' };
const isolatedCart = await request('/api/cart', { headers: isolatedHeaders });
assert(isolatedCart.status === 200 && isolatedCart.body.cart.items.length === 0, 'A new user inherited another user cart');

const concurrencyRestaurants = await request('/api/restaurants?city=Bengaluru&openNow=true&limit=50', { headers: isolatedHeaders });
assert(concurrencyRestaurants.status === 200, 'Could not load open restaurants for concurrent cart test');
const concurrencyMenus = await Promise.all(concurrencyRestaurants.body.restaurants.map(async restaurant => {
  const menu = await request(`/api/restaurants/${encodeURIComponent(restaurant.id)}/menu?limit=100`, { headers: isolatedHeaders });
  return { restaurantId: restaurant.id, dish: menu.body.dishes?.find(item => item.eligibleForProfile !== false) };
}));
const concurrencyDishes = concurrencyMenus.filter(item => item.dish).slice(0, 2);
assert(concurrencyDishes.length === 2 && concurrencyDishes[0].restaurantId !== concurrencyDishes[1].restaurantId,
  'Two eligible restaurant menus are required for concurrent cart isolation coverage');
const concurrentAdds = await Promise.all(concurrencyDishes.map(item => request('/api/cart/items', {
  method: 'POST', headers: isolatedHeaders,
  body: JSON.stringify({ dishId: item.dish.id, quantity: 1 })
})));
assert(concurrentAdds.filter(result => result.status === 201).length === 1 &&
  concurrentAdds.filter(result => result.status === 409).length === 1,
  `Concurrent additions from different restaurants did not preserve single-restaurant cart invariant: ${JSON.stringify(concurrentAdds.map(result => ({ status: result.status, body: result.body }))) }`);
const concurrencyCart = await request('/api/cart', { headers: isolatedHeaders });
assert(concurrencyCart.status === 200 && concurrencyCart.body.cart.items.length === 1,
  'Concurrent additions left multiple restaurants or unexpected items in the cart');
const crossUserMutation = await request(`/api/cart/items/${encodeURIComponent(cart.body.cart.items[0].id)}`, {
  method: 'PATCH', headers: isolatedHeaders, body: JSON.stringify({ quantity: 2 })
});
assert(crossUserMutation.status === 404, 'A user modified another account cart item');

const supersededPreview = await request('/api/orders/preview', {
  method: 'POST', headers, body: JSON.stringify({})
});
assert(supersededPreview.status === 201, 'Initial order preview failed');
const preview = await request('/api/orders/preview', {
  method: 'POST', headers, body: JSON.stringify({})
});
assert(preview.status === 201 && preview.body.requiresExplicitApproval === true, 'Replacement order preview failed');
const staleConfirmation = await request('/api/orders', {
  method: 'POST', headers,
  body: JSON.stringify({ confirmationId: supersededPreview.body.confirmationId })
});
assert(staleConfirmation.status === 409, 'A superseded order preview remained usable');
const placed = await request('/api/orders', {
  method: 'POST', headers,
  body: JSON.stringify({ confirmationId: preview.body.confirmationId })
});
assert(placed.status === 201 && placed.body.order.status === 'PLACED', 'Confirmed order placement failed');

const crossUserOrderRead = await request(`/api/orders/${encodeURIComponent(placed.body.order.id)}`, { headers: isolatedHeaders });
assert(crossUserOrderRead.status === 404, 'A user read another account order');
const crossUserOrderCancel = await request(`/api/orders/${encodeURIComponent(placed.body.order.id)}/cancel`, {
  method: 'POST', headers: isolatedHeaders
});
assert(crossUserOrderCancel.status === 404, 'A user cancelled another account order');
const ownerOrderAfterCrossUserCancel = await request(`/api/orders/${encodeURIComponent(placed.body.order.id)}`, { headers });
assert(ownerOrderAfterCrossUserCancel.status === 200 && ownerOrderAfterCrossUserCancel.body.order.status === 'PLACED',
  'Cross-account cancellation changed the order owner status');

const replay = await request('/api/orders', {
  method: 'POST', headers,
  body: JSON.stringify({ confirmationId: preview.body.confirmationId })
});
assert(replay.status === 409, 'Confirmation replay was not rejected');

let order = placed.body.order;
for (let i = 0; i < 4; i++) {
  const step = await request(`/api/orders/${order.id}/simulate-step`, { method: 'POST', headers });
  assert(step.status === 200, 'Order status simulator failed');
  order = step.body.order;
}
assert(order.status === 'DELIVERED', 'Order lifecycle did not reach DELIVERED');

const reordered = await request(`/api/orders/${order.id}/reorder`, { method: 'POST', headers });
assert(reordered.status === 200 && reordered.body.cart.itemCount > 0, `Safe reorder failed: ${JSON.stringify(reordered.body)}`);
const movedProfile = await request('/api/profile', {
  method: 'PATCH', headers, body: JSON.stringify({ city: 'Mumbai' })
});
assert(movedProfile.status === 200, 'Could not change profile city for reorder guard coverage');
const crossCityReorder = await request(`/api/orders/${order.id}/reorder`, { method: 'POST', headers });
assert(crossCityReorder.status === 409, 'Reorder accepted a restaurant outside the current profile city');
const restoredProfile = await request('/api/profile', {
  method: 'PATCH', headers, body: JSON.stringify({ city: 'Bengaluru' })
});
assert(restoredProfile.status === 200, 'Could not restore profile city after reorder guard coverage');
const favoriteAdded = await request('/api/favorites/restaurants/R001', { method: 'POST', headers });
assert(favoriteAdded.status === 201, 'Restaurant favourite could not be saved');
const favorites = await request('/api/favorites/restaurants', { headers });
assert(favorites.status === 200 && favorites.body.favorites.some(item => item.restaurantId === 'R001'), 'Saved restaurant was not returned');
const isolatedFavorites = await request('/api/favorites/restaurants', { headers: isolatedHeaders });
assert(isolatedFavorites.status === 200 && isolatedFavorites.body.favorites.length === 0,
  'A new account inherited another account restaurant favourites');
await request('/api/favorites/restaurants/R001', { method: 'DELETE', headers: isolatedHeaders });
const favoritesAfterCrossUserRemoval = await request('/api/favorites/restaurants', { headers });
assert(favoritesAfterCrossUserRemoval.status === 200 && favoritesAfterCrossUserRemoval.body.favorites.some(item => item.restaurantId === 'R001'),
  'A different account removed the restaurant favourite');

const dishFavorite = await request('/api/favorites/dishes/D0001', { method: 'POST', headers });
assert(dishFavorite.status === 201, 'Dish favourite could not be saved');
const dishFavorites = await request('/api/favorites/dishes', { headers });
assert(dishFavorites.status === 200 && dishFavorites.body.favorites.some(item => item.dishId === 'D0001'), 'Saved dish was not returned');
const isolatedDishFavorites = await request('/api/favorites/dishes', { headers: isolatedHeaders });
assert(isolatedDishFavorites.status === 200 && isolatedDishFavorites.body.favorites.length === 0,
  'A new account inherited another account dish favourites');
await request('/api/favorites/dishes/D0001', { method: 'DELETE', headers: isolatedHeaders });
const dishFavoritesAfterCrossUserRemoval = await request('/api/favorites/dishes', { headers });
assert(dishFavoritesAfterCrossUserRemoval.status === 200 && dishFavoritesAfterCrossUserRemoval.body.favorites.some(item => item.dishId === 'D0001'),
  'A different account removed the dish favourite');

const dishFavoriteRemoved = await request('/api/favorites/dishes/D0001', { method: 'DELETE', headers });
assert(dishFavoriteRemoved.status === 200, 'Dish favourite could not be removed');
const favoriteRemoved = await request('/api/favorites/restaurants/R001', { method: 'DELETE', headers });
assert(favoriteRemoved.status === 200, 'Restaurant favourite could not be removed');
const savedAddress = await request('/api/addresses', { method: 'POST', headers, body: JSON.stringify({ label: 'Home', addressLine: '12 Test Street, Bengaluru 560001', city: 'Bengaluru', isDefault: true }) });
assert(savedAddress.status === 201 && savedAddress.body.address.isDefault, 'Default delivery address could not be saved');
const crossUserAddressEdit = await request(`/api/addresses/${encodeURIComponent(savedAddress.body.address.id)}`, {
  method: 'PATCH', headers: isolatedHeaders, body: JSON.stringify({ addressLine: '99 Other User Road, Bengaluru 560001' })
});
assert(crossUserAddressEdit.status === 404, 'A user edited another account saved address');
const crossUserAddressDelete = await request(`/api/addresses/${encodeURIComponent(savedAddress.body.address.id)}`, {
  method: 'DELETE', headers: isolatedHeaders
});
assert(crossUserAddressDelete.status === 404, 'A user deleted another account saved address');
const ownerAddressAfterCrossUserActions = await request('/api/addresses', { headers });
assert(ownerAddressAfterCrossUserActions.status === 200 &&
  ownerAddressAfterCrossUserActions.body.addresses.some(item => item.id === savedAddress.body.address.id),
  'Cross-account address operations changed the owner saved address');
const addressUpdated = await request(`/api/addresses/${encodeURIComponent(savedAddress.body.address.id)}`, {
  method: 'PATCH', headers, body: JSON.stringify({ addressLine: '18 Updated Test Street, Bengaluru 560001' })
});
assert(addressUpdated.status === 200, 'Default delivery address could not be updated');
const profileAfterAddressEdit = await request('/api/profile', { headers });
assert(profileAfterAddressEdit.status === 200 && profileAfterAddressEdit.body.profile.address === '18 Updated Test Street, Bengaluru 560001',
  'Editing the default address did not synchronize the profile address');

const secondAddress = await request('/api/addresses', {
  method: 'POST', headers,
  body: JSON.stringify({ label: 'Office', addressLine: '25 Office Road, Chennai 600001', city: 'Chennai', isDefault: true })
});
assert(secondAddress.status === 201 && secondAddress.body.address.isDefault, 'A new default address could not be selected');
const profileAfterDefaultSwitch = await request('/api/profile', { headers });
assert(profileAfterDefaultSwitch.status === 200 && profileAfterDefaultSwitch.body.profile.city === 'Chennai' &&
  profileAfterDefaultSwitch.body.profile.address === '25 Office Road, Chennai 600001' &&
  profileAfterDefaultSwitch.body.profile.lat === null && profileAfterDefaultSwitch.body.profile.lng === null,
  'Switching the default address did not synchronize city and clear stale coordinates');

const homeRestored = await request(`/api/addresses/${encodeURIComponent(savedAddress.body.address.id)}`, {
  method: 'PATCH', headers, body: JSON.stringify({ isDefault: true })
});
assert(homeRestored.status === 200 && homeRestored.body.address.isDefault, 'Could not switch the default address back to Home');
const profileAfterHomeSwitch = await request('/api/profile', { headers });
assert(profileAfterHomeSwitch.status === 200 && profileAfterHomeSwitch.body.profile.city === 'Bengaluru' &&
  profileAfterHomeSwitch.body.profile.lat === null && profileAfterHomeSwitch.body.profile.lng === null,
  'Switching back to the Bengaluru address retained stale coordinates');

const deletedDefaultAddress = await request(`/api/addresses/${encodeURIComponent(savedAddress.body.address.id)}`, {
  method: 'DELETE', headers
});
assert(deletedDefaultAddress.status === 200, 'Deleting the default address failed');
const profileAfterDefaultDelete = await request('/api/profile', { headers });
assert(profileAfterDefaultDelete.status === 200 && profileAfterDefaultDelete.body.profile.city === 'Chennai' &&
  profileAfterDefaultDelete.body.profile.address === '25 Office Road, Chennai 600001' &&
  profileAfterDefaultDelete.body.profile.lat === null && profileAfterDefaultDelete.body.profile.lng === null,
  'Deleting the default address did not synchronize the replacement address');

const deletedLastAddress = await request(`/api/addresses/${encodeURIComponent(secondAddress.body.address.id)}`, {
  method: 'DELETE', headers
});
assert(deletedLastAddress.status === 200, 'Deleting the last saved address failed');
const profileAfterLastAddressDelete = await request('/api/profile', { headers });
assert(profileAfterLastAddressDelete.status === 200 && profileAfterLastAddressDelete.body.profile.address === null,
  'Deleting the last default address did not clear the profile address');
const addressList = await request('/api/addresses', { headers });
assert(addressList.status === 200 && addressList.body.addresses.length === 0, 'Deleted saved addresses remained in the account');
const chatSaved = await request('/api/chat/history', { method: 'PUT', headers, body: JSON.stringify({ messages: [{ role: 'user', content: 'Find vegetarian food' }, { role: 'assistant', content: 'I will check eligible menus.' }] }) });
assert(chatSaved.status === 200 && chatSaved.body.count === 2, 'Chat history save failed');
const chatHistory = await request('/api/chat/history', { headers });
assert(chatHistory.status === 200 && chatHistory.body.messages.length === 2, 'Chat history restore failed');

const createdSession = await request('/api/chat/sessions', { method: 'POST', headers, body: JSON.stringify({}) });
assert(createdSession.status === 201 && createdSession.body.session?.id, 'Chat session creation failed');
const sessionId = createdSession.body.session.id;
const sessionSaved = await request(`/api/chat/sessions/${encodeURIComponent(sessionId)}/messages`, {
  method: 'PUT', headers,
  body: JSON.stringify({ messages: [{ role: 'user', content: 'Find a mild vegetarian meal' }, { role: 'assistant', content: 'I found suitable options.' }] })
});
assert(sessionSaved.status === 200 && sessionSaved.body.count === 2, 'Chat session message save failed');
const sessionRead = await request(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, { headers });
assert(sessionRead.status === 200 && sessionRead.body.messages.length === 2, 'Chat session restore failed');
const sessionList = await request('/api/chat/sessions', { headers });
assert(sessionList.status === 200 && sessionList.body.sessions.some(session =>
  session.id === sessionId && session.preview === 'I found suitable options.'
), 'Chat session list did not return the latest message preview');
const crossUserSessionRead = await request(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, { headers: isolatedHeaders });
assert(crossUserSessionRead.status === 404, 'A user could read another account chat session');
const crossUserSessionWrite = await request(`/api/chat/sessions/${encodeURIComponent(sessionId)}/messages`, {
  method: 'PUT', headers: isolatedHeaders,
  body: JSON.stringify({ messages: [{ role: 'user', content: 'Attempt to overwrite another account history' }] })
});
assert(crossUserSessionWrite.status === 404, 'A user could overwrite another account chat session');
const crossUserSessionDelete = await request(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, {
  method: 'DELETE', headers: isolatedHeaders
});
assert(crossUserSessionDelete.status === 404, 'A user could delete another account chat session');
const sessionDeleted = await request(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, { method: 'DELETE', headers });
assert(sessionDeleted.status === 200, 'Chat session deletion failed');
const deletedSessionRead = await request(`/api/chat/sessions/${encodeURIComponent(sessionId)}`, { headers });
assert(deletedSessionRead.status === 404, 'Deleted chat session remained accessible');
const jainProfile = await request('/api/profile', {
  method: 'PATCH', headers,
  body: JSON.stringify({ diet: 'jain' })
});
assert(jainProfile.status === 200, 'Jain profile update failed');
const jainBlocked = await request('/api/cart/items', {
  method: 'POST', headers, body: JSON.stringify({ dishId: 'D0001', quantity: 1 })
});
assert(jainBlocked.status === 409, 'Jain-friendly restriction was not enforced');

const orderList = await request('/api/orders', { headers });
assert(orderList.status === 200 && orderList.body.orders.length >= 1, 'Order listing failed');
const highValueUser = await request('/api/eval/token', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ diet: 'veg', allergens: [], city: 'Bangalore', budget: 500 })
});
assert(highValueUser.status === 201, 'High-value test user creation failed');
const highHeaders = { authorization: `Bearer ${highValueUser.body.token}`, 'content-type': 'application/json' };
const highProfile = await request('/api/profile', {
  method: 'PATCH', headers: highHeaders,
  body: JSON.stringify({ address: 'High-value test address, Bengaluru' })
});
assert(highProfile.status === 200, 'High-value test profile update failed');
const highCart = await request('/api/cart/items', {
  method: 'POST', headers: highHeaders,
  body: JSON.stringify({ dishId: 'D0001', quantity: 6 })
});
assert(highCart.status === 201, `High-value test cart item was not added: ${JSON.stringify(highCart.body)}`);
const highCartView = await request('/api/cart', { headers: highHeaders });
assert(highCartView.status === 200 && highCartView.body.cart.total > 2000,
  'High-value test cart was not created above ₹2,000');
const highPreview = await request('/api/orders/preview', {
  method: 'POST', headers: highHeaders, body: JSON.stringify({})
});
assert(highPreview.status === 201 && highPreview.body.order?.requiresAdditionalHighValueApproval === true,
  'High-value preview did not require additional approval');
const blockedHighOrder = await request('/api/orders', {
  method: 'POST', headers: highHeaders,
  body: JSON.stringify({ confirmationId: highPreview.body.confirmationId })
});
assert(blockedHighOrder.status === 409, 'High-value order was not blocked before separate approval');
const callerSuppliedApproval = await request('/api/orders', {
  method: 'POST', headers: highHeaders,
  body: JSON.stringify({ confirmationId: highPreview.body.confirmationId, highValueApproval: true })
});
assert(callerSuppliedApproval.status === 400, 'Caller-supplied highValueApproval flag was accepted');
const forgedApproval = await request(`/api/orders/${encodeURIComponent(highPreview.body.confirmationId)}/high-value-approval`, {
  method: 'POST', headers: highHeaders
});
assert(forgedApproval.status === 403, 'High-value approval endpoint accepted a request without MCP proof');

for (let attempt = 0; attempt < 9; attempt++) {
  const loginAttempt = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.10' },
    body: JSON.stringify({ email: 'rate-limit-test@example.invalid', password: 'wrong-password' })
  });
  if (attempt < 8) assert(loginAttempt.status === 401, `Unexpected login rate-limit response on attempt ${attempt + 1}: ${loginAttempt.status}`);
  else assert(loginAttempt.status === 429, 'Login endpoint did not enforce its rate limit for one client IP');
}
const separateClientLogin = await request('/api/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'cf-connecting-ip': '198.51.100.11' },
  body: JSON.stringify({ email: 'rate-limit-test@example.invalid', password: 'wrong-password' })
});
assert(separateClientLogin.status === 401,
  'Rate limit bucket was incorrectly shared between distinct client IP addresses');

console.log('API smoke tests passed: auth, profile, catalog, guardrails, order preview and lifecycle, reorder, restaurant and dish favourites, saved addresses, chat history and high-value approval.');
