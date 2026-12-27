import assert from 'node:assert/strict';
import { isWithinOpeningHours } from '../apps/api/dist/src/opening-hours.js';

const at = value => new Date(value);
assert.equal(isWithinOpeningHours('10:00-23:00', at('2026-12-26T18:00:00+05:30')), true, 'daytime schedule should be open at 18:00');
assert.equal(isWithinOpeningHours('10:00-23:00', at('2026-12-26T23:00:00+05:30')), false, 'closing boundary should be exclusive');
assert.equal(isWithinOpeningHours('10:00-23:00', at('2026-12-26T09:59:00+05:30')), false, 'before opening should be closed');
assert.equal(isWithinOpeningHours('18:00-02:00', at('2026-12-26T18:00:00+05:30')), true, 'overnight schedule should include opening boundary');
assert.equal(isWithinOpeningHours('18:00-02:00', at('2026-12-27T01:59:00+05:30')), true, 'overnight schedule should remain open after midnight');
assert.equal(isWithinOpeningHours('18:00-02:00', at('2026-12-27T02:00:00+05:30')), false, 'overnight schedule should close at 02:00');
assert.equal(isWithinOpeningHours('18:00-02:00', at('2026-12-27T17:59:00+05:30')), false, 'overnight schedule should be closed before 18:00');
assert.equal(isWithinOpeningHours('24/7', at('2026-12-27T03:00:00+05:30')), true, '24/7 should always be open');
assert.equal(isWithinOpeningHours('Closed', at('2026-12-27T12:00:00+05:30')), false, 'closed schedule should be closed');
for (const invalid of ['', 'unknown', 'not provided', '10:99-23:00', '25:00-26:00', '10:00-10:00', '10:00-23:00 weekdays']) {
  assert.equal(isWithinOpeningHours(invalid, at('2026-12-26T18:00:00+05:30')), false, `invalid schedule must fail closed: ${JSON.stringify(invalid)}`);
}
console.log('Opening-hours tests passed (dataset formats, overnight windows, boundaries, 24/7, and fail-closed invalid input).');
