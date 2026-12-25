const base = process.env.API_URL ?? 'http://localhost:4000';

async function request(path, options = {}) {
  const response = await fetch(new URL(path, base), options);
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body };
}
function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const health = await request('/health');
assert(health.status === 200 && health.body.database === 'connected', 'API/database health check failed');

const invalid = await request('/api/eval/token', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ diet: 'omnivore', city: 'Bengaluru' })
});
assert(invalid.status === 400, 'Invalid evaluator profile should return HTTP 400');

const created = await request('/api/eval/token', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ diet: 'veg', allergens: ['Peanut'], city: 'Bengaluru', budget: 500 })
});
assert(created.status === 201 && typeof created.body.token === 'string', 'Evaluator token creation failed');
const auth = { authorization: `Bearer ${created.body.token}`, 'content-type': 'application/json' };

const profile = await request('/api/profile', { headers: auth });
assert(profile.status === 200 && profile.body.profile.diet === 'veg', 'Authenticated profile read failed');

const patched = await request('/api/profile', {
  method: 'PATCH',
  headers: auth,
  body: JSON.stringify({ budget: 650 })
});
assert(patched.status === 200 && patched.body.profile.budget === 650, 'Profile update failed');

const denied = await request('/api/profile');
assert(denied.status === 401, 'Protected profile endpoint accepted an unauthenticated request');

console.log('Stage 1 API smoke tests passed.');
