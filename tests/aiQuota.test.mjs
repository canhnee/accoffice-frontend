import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatQuotaValue,
  isAiUsage,
  isDefaultQuotas,
  isQuotaRejection,
  quotaErrorMessage,
  remaining,
  validateQuotaValue,
  vietnamDay,
} from '../src/features/ai/quota.ts';

const usage = {
  day: '2026-12-19',
  chatUsed: 2,
  chatReserved: 1,
  chatLimit: 5,
  ocrUsed: 0,
  ocrReserved: 0,
  ocrLimit: 3,
  enabled: true,
  resetAt: '2026-12-20T00:00:00+07:00',
  chatTokensUsed: 500,
  chatTokensReserved: 100,
  chatTokensLimit: null,
  tokenReconciliationPending: false,
};

test('validates quota contracts and reports remaining after reserved work', () => {
  assert.equal(isAiUsage(usage), true);
  assert.equal(isAiUsage({ ...usage, chatReserved: -1 }), false);
  assert.equal(isAiUsage({ ...usage, resetAt: 'invalid' }), false);
  assert.equal(isAiUsage({ ...usage, resetAt: '2026-12-20T00:00:00' }), false);
  assert.equal(isAiUsage({ ...usage, chatLimit: 100001 }), false);
  assert.equal(remaining(5, 2, 1), 2);
  assert.equal(remaining(5, 8, 1), 0);
});

test('distinguishes inherited, unlimited, and zero quota values', () => {
  assert.equal(formatQuotaValue('chatDailyLimit', null), 'Dùng mức kế thừa');
  assert.equal(formatQuotaValue('chatDailyTokenLimit', null), 'Không giới hạn');
  assert.equal(formatQuotaValue('chatDailyLimit', 0), '0');
  assert.equal(validateQuotaValue('chatDailyLimit', '0'), null);
  assert.match(validateQuotaValue('chatDailyLimit', '100001'), /tối đa/);
  assert.match(validateQuotaValue('ocrDailyLimit', '10001'), /tối đa/);
  assert.match(validateQuotaValue('chatDailyLimit', '-1'), /số nguyên/);
  assert.match(validateQuotaValue('chatDailyLimit', '1.5'), /số nguyên/);
});

test('validates default source contract and treats zero as a valid limit', () => {
  const defaults = {
    chatDailyLimit: 0,
    ocrDailyLimit: 10,
    chatDailyTokenLimit: null,
    version: 'opaque-v1',
    sources: {
      chatDailyLimit: 'DEFAULT',
      ocrDailyLimit: 'ENV',
      chatDailyTokenLimit: 'USER',
    },
  };
  assert.equal(isDefaultQuotas(defaults), true);
  assert.equal(isDefaultQuotas({ ...defaults, sources: { ...defaults.sources, ocrDailyLimit: 'bad' } }), false);
});

test('maps quota rejection codes to clear messages and recognizes only policy rejections', () => {
  assert.match(quotaErrorMessage('CHAT_LIMIT_REACHED'), /hết lượt hỏi chat/);
  assert.match(quotaErrorMessage('OCR_LIMIT_REACHED'), /hết lượt OCR/);
  assert.match(quotaErrorMessage('CHAT_TOKEN_LIMIT_REACHED'), /công cụ xử lý tại chỗ/);
  assert.equal(isQuotaRejection('AI_DISABLED'), true);
  assert.equal(isQuotaRejection('UPSTREAM'), false);
});

test('formats the accounting day in Ho Chi Minh time', () => {
  assert.equal(vietnamDay(new Date('2026-12-18T18:00:00Z')), '2026-12-19');
});
