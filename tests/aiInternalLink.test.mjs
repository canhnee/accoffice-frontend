import test from 'node:test';
import assert from 'node:assert/strict';
import { isInternalRoute } from '../src/features/ai/internalLink.ts';

test('recognizes valid AccOffice internal routes and rejects external or protocol-relative URLs', () => {
  assert.equal(isInternalRoute('/'), true);
  assert.equal(isInternalRoute('/einvoice'), true);
  assert.equal(isInternalRoute('/tax?tool=mst'), true);
  assert.equal(isInternalRoute('/library?tool=personal'), true);
  assert.equal(isInternalRoute('/admin?tab=audit'), true);

  assert.equal(isInternalRoute('//evil.example/phish'), false);
  assert.equal(isInternalRoute('https://example.com'), false);
  assert.equal(isInternalRoute('javascript:alert(1)'), false);
  assert.equal(isInternalRoute('/unknown-route'), false);
  assert.equal(isInternalRoute(''), false);
  assert.equal(isInternalRoute(undefined), false);
});
