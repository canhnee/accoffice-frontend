import { difference, money } from '../src/engines/calc/difference.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { calcForwardVat, calcReverseVat } from '../src/engines/calc/vatCalculator.ts';
import { calcUnitPrice } from '../src/engines/calc/unitPriceCalculator.ts';

test('VAT round trips at each supported rate, including half-dong rounding', () => {
  for (const rate of [0, 5, 8, 10]) {
    for (const amount of [0, 5, 10, 100000, 1234567]) {
      const vat = Math.floor((amount * rate + 50) / 100);
      const expected = { preTax: amount, vat, total: amount + vat, oneVndWarning: false };
      assert.deepEqual(calcForwardVat(amount, rate), expected);
      assert.deepEqual(calcReverseVat(amount + vat, rate), expected);
    }
  }
});

test('unreachable gross total preserves input and explains VAT difference', () => {
  assert.deepEqual(calcReverseVat(5, 10), { preTax: 5, vat: 0, total: 5, oneVndWarning: true });
  assert.equal(calcUnitPrice('5', '1', 10).vatDelta, 1n);
});

test('exact decimal quantities with both separators', () => {
  for (const qty of ['2,5', '2.50']) {
    assert.deepEqual(calcUnitPrice('108000', qty, 8), {
      preTax: 100000n, vat: 8000n, vatDelta: 0n,
      net: { value: '40.000,0000', delta: 0n },
      gross: { value: '43.200,0000', delta: 0n },
    });
  }
});

test('round once per unit and measure both signs of recomposition error', () => {
  assert.equal(calcUnitPrice('108000', '3', 8).net.value, '33.333,3333');
  assert.deepEqual(calcUnitPrice('1', '20000', 0).gross, { value: '0,0001', delta: 1n });
  assert.deepEqual(calcUnitPrice('1', '30000', 0).net, { value: '0,0000', delta: -1n });
  assert.equal(calcUnitPrice('0', '0.001', 5).net.value, '0,0000');
  assert.equal(calcUnitPrice('9007199254740991', '0.1', 0).net.value, '90.071.992.547.409.910,0000');
});

test('reject invalid money, quantities and rates', () => {
  for (const qty of ['', '0', '0,00', '-2', '1..2', 'Infinity', '3e5', '1'.repeat(65)]) {
    assert.ok(calcUnitPrice('100', qty, 8).error);
  }
  for (const amount of ['', '-1', '100.5', '9007199254740992']) {
    assert.ok(calcUnitPrice(amount, '1', 8).error);
  }
  for (const rate of [-1, 101, NaN]) assert.ok(calcUnitPrice('100', '1', rate).error);
});

test('package scenario matches htechvn VAT chenh and TNDN formula', () => {
  assert.deepEqual(difference(1_000_000, 756_000, 1_800_000, 8, 20), {
    margin: 244_000,
    net: 925_926,
    vatAmount: 133_333,
    base: 966_667,
    incomeTax: 193_333,
    taxes: 326_666,
    collection: 1_252_592,
  });
  assert.deepEqual(difference(2_000_000, 864_000, 3_000_000, 10, 18), {
    margin: 1_136_000,
    net: 1_818_182,
    vatAmount: 272_727,
    base: 1_941_818,
    incomeTax: 349_527,
    taxes: 622_254,
    collection: 2_440_436,
  });
  assert.equal(difference(30, 50, 0, 0, 20).incomeTax, 0);
  assert.equal(difference(10, 0, 5, 0, 10).incomeTax, 1);
  for (const value of ['', '-1', '1.5', '1e6', '1000000000000']) {
    assert.equal(difference(money(value), 0, 0, 8, 10), null);
  }
});
