import { test } from 'node:test';
import assert from 'node:assert/strict';
import { convertAmount } from '../services/conversion.js';

const rates = [{ code: 'USD', buy: 1600, sell: 1615 }, { code: 'GBP', buy: 2000, sell: 2080 }];
test('uses the dealer buy rate when selling foreign currency', () => assert.equal(convertAmount('5', 'USD', 'NGN', rates), 8000));
test('uses the dealer sell rate when buying foreign currency', () => assert.equal(convertAmount('8075', 'NGN', 'USD', rates), 5));
test('applies both sides of a cross currency conversion', () => assert.equal(convertAmount('13', 'GBP', 'USD', rates), 13 * 2000 / 1615));
test('handles missing or invalid amounts and rates', () => {
  assert.equal(convertAmount('', 'USD', 'NGN', rates), null);
  assert.equal(convertAmount('-1', 'USD', 'NGN', rates), null);
  assert.equal(convertAmount('1', 'EUR', 'NGN', rates), null);
  assert.equal(convertAmount('1', 'USD', 'EUR', rates), null);
});
test('keeps amounts unchanged for the same currency', () => assert.equal(convertAmount('5', 'USD', 'USD', rates), 5));
