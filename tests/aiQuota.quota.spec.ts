import JSZip from 'jszip';
import { PDFDocument } from 'pdf-lib';
import path from 'node:path';
import { expect, test, type Page, type Route } from '@playwright/test';

const accounts = [
  { id: 1, username: 'acc01', fullName: 'Kế toán Một', role: 'USER', active: true },
  { id: 2, username: 'acc02', fullName: 'Kế toán Hai', role: 'USER', active: true },
];

const usage = (chatUsed = 2, chatReserved = 1, resetAt = '2026-12-20T00:00:00+07:00') => ({
  day: '2026-12-19',
  chatUsed,
  chatReserved,
  chatLimit: 8,
  ocrUsed: 1,
  ocrReserved: 0,
  ocrLimit: 3,
  enabled: true,
  resetAt,
  chatTokensUsed: 1200,
  chatTokensReserved: 200,
  chatTokensLimit: 5000,
  tokenReconciliationPending: true,
});

const defaults = {
  chatDailyLimit: 8,
  ocrDailyLimit: 3,
  chatDailyTokenLimit: 5000,
  version: 'defaults-v1',
  sources: {
    chatDailyLimit: 'DEFAULT',
    ocrDailyLimit: 'ENV',
    chatDailyTokenLimit: 'DEFAULT',
  },
};

function accountQuota(userId: number) {
  return {
    userId,
    enabled: true,
    chatDailyLimit: null,
    ocrDailyLimit: 0,
    chatDailyTokenLimit: null,
    effectiveChatDailyLimit: userId === 1 ? 8 : 10,
    effectiveOcrDailyLimit: 0,
    effectiveChatDailyTokenLimit: 5000,
    sources: {
      chatDailyLimit: 'DEFAULT',
      ocrDailyLimit: 'USER',
      chatDailyTokenLimit: 'DEFAULT',
    },
    version: `account-${userId}-v1`,
    usage: usage(),
  };
}

function ok(data: unknown, status = 200) {
  return { status, contentType: 'application/json', body: JSON.stringify({ ok: true, data }) };
}

async function mockApi(page: Page, options: {
  delayFirstAccount?: boolean;
  conflictAccountUpdate?: boolean;
  conflictDefaultUpdate?: boolean;
  tokenExhausted?: boolean;
  aiDisabled?: boolean;
} = {}) {
  const state = {
    defaults: structuredClone(defaults),
    accounts: new Map([[1, accountQuota(1)], [2, accountQuota(2)]]),
    usageCalls: 0,
    stopCalls: 0,
    chatMode: 'done' as 'done' | 'quota' | 'disabled' | 'stop',
    ocrMode: 'success' as 'success' | 'quota',
    rollOnRefresh: false,
    conflictAccountUpdate: options.conflictAccountUpdate ?? false,
    conflictDefaultUpdate: options.conflictDefaultUpdate ?? false,
  };
  await page.addInitScript(() => {
    sessionStorage.setItem('accoffice_token', 'e30.e30.e30');
  });
  await page.route('**/api/**', async (route: Route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!url.pathname.startsWith('/api/')) {
      await route.continue();
      return;
    }
    const path = url.pathname.replace(/^\/api/, '');
    const method = request.method();
    if (path === '/auth/me') {
      await route.fulfill(ok({ id: 99, username: 'admin', fullName: 'Admin', role: 'ADMIN' }));
    } else if (path === '/admin/users') {
      await route.fulfill(ok(accounts));
    } else if (path === '/admin/ai/overview') {
      await route.fulfill(ok({ gateway: { reachable: false, safeMessage: 'Gateway mock', models: [] } }));
    } else if (path === '/admin/ai/knowledge') {
      await route.fulfill(ok([]));
    } else if (path === '/admin/ai/usage') {
      await route.fulfill(ok([]));
    } else if (path === '/admin/ai/quotas/defaults' && method === 'GET') {
      await route.fulfill(ok(state.defaults));
    } else if (path === '/admin/ai/quotas/defaults/preview') {
      await route.fulfill(ok({ affected: { chatDailyLimit: 2, ocrDailyLimit: 1, chatDailyTokenLimit: 2 } }));
    } else if (path === '/admin/ai/quotas/defaults' && method === 'PUT') {
      if (state.conflictDefaultUpdate) {
        state.defaults = { ...state.defaults, version: 'defaults-v2' };
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ ok: false, code: 'QUOTA_VERSION_CONFLICT', message: 'Conflict' }),
        });
        return;
      }
      const body = request.postDataJSON() as typeof defaults;
      state.defaults = { ...state.defaults, ...body, version: 'defaults-v2' };
      await route.fulfill(ok(state.defaults));
    } else if (/^\/admin\/ai\/quotas\/\d+$/.test(path) && method === 'GET') {
      const userId = Number(path.split('/').at(-1));
      if (userId === 1 && options.delayFirstAccount) await new Promise(resolve => setTimeout(resolve, 650));
      await route.fulfill(ok(state.accounts.get(userId)));
    } else if (/^\/admin\/ai\/quotas\/\d+$/.test(path) && method === 'PUT') {
      if (state.conflictAccountUpdate) {
        await route.fulfill({
          status: 409,
          contentType: 'application/json',
          body: JSON.stringify({ ok: false, code: 'QUOTA_VERSION_CONFLICT', message: 'Conflict' }),
        });
      } else {
        const userId = Number(path.split('/').at(-1));
        const body = request.postDataJSON() as Record<string, unknown>;
        const saved = { ...state.accounts.get(userId)!, ...body, version: `account-${userId}-v2` };
        state.accounts.set(userId, saved);
        await route.fulfill(ok(saved));
      }
    } else if (path === '/ai/preferences') {
      await route.fulfill(ok({ excel: false, reminders: [] }));
    } else if (path === '/ai/usage') {
      state.usageCalls++;
      const rolled = state.rollOnRefresh && state.usageCalls > 1;
      const data = {
        ...usage(rolled ? 0 : 2, rolled ? 0 : 1, rolled ? new Date(Date.now() + 60_000).toISOString() : new Date(Date.now() + 900).toISOString()),
        day: rolled ? '2026-12-20' : '2026-12-19',
        enabled: !options.aiDisabled,
        chatTokensUsed: options.tokenExhausted ? 5000 : 1200,
      };
      await route.fulfill(ok(data));
    } else if (path === '/ai/conversations' && method === 'GET') {
      await route.fulfill(ok([]));
    } else if (path === '/ai/conversations' && method === 'POST') {
      await route.fulfill(ok({ id: 'conversation-1', title: 'Cuộc trò chuyện mới', createdAt: '', updatedAt: '' }));
    } else if (path === '/ai/conversations/conversation-1/messages') {
      await route.fulfill(ok([]));
    } else if (path === '/ai/chat/stream') {
      if (state.chatMode === 'quota') {
        await route.fulfill({
          status: 200,
          contentType: 'text/event-stream',
          body: 'event:error\ndata:{"code":"CHAT_LIMIT_REACHED","message":"Blocked"}\n\n',
        });
      } else if (state.chatMode === 'disabled') {
        await route.fulfill({
          status: 403,
          contentType: 'application/json',
          body: JSON.stringify({ ok: false, code: 'AI_DISABLED', message: 'Disabled' }),
        });
      } else if (state.chatMode === 'stop') {
        await new Promise(resolve => setTimeout(resolve, 1000));
        try {
          await route.fulfill({
            status: 200,
            contentType: 'text/event-stream',
            body: 'event:delta\ndata:"partial"\n\n',
          });
        } catch { /* The browser aborts the pending request when Stop is clicked. */ }
      } else {
        await route.fulfill({
          status: 200,
          contentType: 'text/event-stream',
          body: 'event:delta\ndata:"Mock response"\n\nevent:done\ndata:{"status":"COMPLETED"}\n\n',
        });
      }
    } else if (path.startsWith('/ai/chat/stop')) {
      state.stopCalls++;
      await route.fulfill(ok(null));
    } else if (path === '/templates') {
      await route.fulfill(ok([{ id: 7, name: 'Mẫu phiếu thử', category: 'FORM', provider: 'Test', fields: [] }]));
    } else if (path === '/templates/entities' || path === '/tax/packages') {
      await route.fulfill(ok([]));
    } else if (path === '/admin/activity') {
      await route.fulfill(ok({ items: [], totalPages: 0, totalElements: 0 }));
    } else if (path === '/templates/7/original') {
      await route.fulfill({ status: 200, contentType: 'application/octet-stream', body: Buffer.from([]) });
    } else if (path === '/ai/ocr') {
      if (state.ocrMode === 'quota') {
        await route.fulfill({
          status: 429,
          contentType: 'application/json',
          body: JSON.stringify({ ok: false, code: 'OCR_LIMIT_REACHED', message: 'Blocked' }),
        });
      } else {
        await route.fulfill(ok({ fields: {} }));
      }
    } else {
      await route.fulfill(ok([]));
    }
  });
  return state;
}

async function openAdmin(page: Page) {
  await page.goto('/admin?tab=ai');
  try {
    await expect(page.getByRole('heading', { name: 'Hạn mức mặc định' })).toBeVisible();
    await expect(page.locator('#default-chatDailyLimit')).toBeVisible();
  } catch {
    throw new Error(`Admin did not load at ${page.url()}: ${await page.locator('body').innerText()}`);
  }
}

test('defaults preview can be cancelled or saved, preserving zero and unlimited token values', async ({ page }) => {
  const state = await mockApi(page);
  await openAdmin(page);

  const chatInput = page.locator('#default-chatDailyLimit');
  await chatInput.fill('0');
  await page.getByLabel('Chưa áp giới hạn token').check();
  await page.getByRole('button', { name: 'Xem trước thay đổi' }).click();
  await expect(page.getByRole('heading', { name: 'Xác nhận hạn mức mặc định' })).toBeVisible();
  await expect(page.getByText('2', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Hủy', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Xác nhận hạn mức mặc định' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Xem trước thay đổi' }).click();
  await page.getByRole('button', { name: 'Xác nhận lưu' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã lưu hạn mức mặc định.' })).toBeVisible();
  expect(state.defaults.chatDailyLimit).toBe(0);
  expect(state.defaults.chatDailyTokenLimit).toBeNull();
});

test('account settings distinguish inherit from zero and surface version conflicts', async ({ page }) => {
  const state = await mockApi(page, { conflictAccountUpdate: true });
  await openAdmin(page);
  await page.locator('#quota-account').selectOption('1');
  await expect(page.getByText('Mức đang áp dụng: 8', { exact: false }).first()).toBeVisible();

  await page.getByLabel('Kế thừa mức chung').nth(1).uncheck();
  const ocrInput = page.locator('#account-ocrDailyLimit');
  await expect(ocrInput).toHaveValue('0');
  await page.getByRole('button', { name: 'Lưu hạn mức' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /đã thay đổi ở phiên khác/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Tải lại hạn mức và xác nhận lại' })).toBeVisible();
  expect(state.accounts.get(1)?.ocrDailyLimit).toBe(0);
});

test('default quota version conflict reloads latest data and requires a fresh preview', async ({ page }) => {
  const state = await mockApi(page, { conflictDefaultUpdate: true });
  await openAdmin(page);
  await page.locator('#default-chatDailyLimit').fill('12');
  await page.getByRole('button', { name: 'Xem trước thay đổi' }).click();
  await page.getByRole('button', { name: 'Xác nhận lưu' }).click();
  await expect(page.getByRole('alert')).toContainText('Dữ liệu mới đã tải lại');
  await expect(page.locator('#default-chatDailyLimit')).toHaveValue('8');
  expect(state.defaults.version).toBe('defaults-v2');
});

test('rapid account selection ignores an older response', async ({ page }) => {
  await mockApi(page, { delayFirstAccount: true });
  await openAdmin(page);
  const select = page.locator('#quota-account');
  await select.selectOption('1');
  await select.selectOption('2');
  await expect(page.getByText('Mức đang áp dụng: 10', { exact: false }).first()).toBeVisible();
  await expect(page.getByText('Mức đang áp dụng: 8', { exact: false })).toHaveCount(0);
});

test('restoring account defaults requires confirmation and preserves the disabled state', async ({ page }) => {
  const state = await mockApi(page);
  await openAdmin(page);
  await page.locator('#quota-account').selectOption('1');
  await expect(page.getByRole('button', { name: 'Lưu hạn mức' })).toBeEnabled();
  await page.getByLabel('Bật AI').uncheck();
  await page.getByRole('button', { name: 'Xem trước khôi phục mặc định' }).click();
  await expect(page.getByRole('heading', { name: 'Xem trước khôi phục mặc định' })).toBeVisible();
  await page.getByRole('button', { name: 'Xác nhận khôi phục' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Đã khôi phục các hạn mức' })).toBeVisible();
  const saved = state.accounts.get(1)!;
  expect(saved.enabled).toBe(false);
  expect(saved.chatDailyLimit).toBeNull();
  expect(saved.ocrDailyLimit).toBeNull();
  expect(saved.chatDailyTokenLimit).toBeNull();
});

test('chat quota SSE error preserves the draft and refreshes the usage query', async ({ page }) => {
  const state = await mockApi(page);
  state.chatMode = 'quota';
  await page.goto('/ai');
  const input = page.getByTestId('ai-chat-input');
  await input.fill('Giữ nguyên nội dung này');
  await page.getByTestId('ai-send').click();
  await expect(page.getByRole('alert')).toContainText('hết lượt hỏi chat');
  await expect(input).toHaveValue('Giữ nguyên nội dung này');
  await expect.poll(() => state.usageCalls).toBeGreaterThan(1);
});

test('disabled-account 403 is explained and retains the unsent draft', async ({ page }) => {
  const state = await mockApi(page, { aiDisabled: true });
  state.chatMode = 'disabled';
  await page.goto('/ai');
  await expect(page.getByRole('status', { name: /AI đã bị quản trị viên tắt/ }).first()).toBeVisible();
  const input = page.getByTestId('ai-chat-input');
  await input.fill('Giữ câu hỏi khi tài khoản bị tắt');
  await page.getByTestId('ai-send').click();
  await expect(page.getByRole('alert')).toContainText('AI đã bị quản trị viên tắt');
  await expect(input).toHaveValue('Giữ câu hỏi khi tài khoản bị tắt');
});

test('exhausted token budget does not disable chat input because local tools remain available', async ({ page }) => {
  await mockApi(page, { tokenExhausted: true });
  await page.goto('/ai');
  await expect(page.getByRole('status', { name: /Ngân sách token đã hết/ }).first()).toBeVisible();
  await expect(page.getByRole('status', { name: /Token: còn 0\/5\.000/ }).first()).toBeVisible();
  await page.getByTestId('ai-chat-input').fill('Tính VAT 1.000.000');
  await expect(page.getByTestId('ai-send')).toBeEnabled();
});

test('stopping an in-flight chat refreshes usage and preserves the stop interaction', async ({ page }) => {
  const state = await mockApi(page);
  state.chatMode = 'stop';
  await page.goto('/ai');
  await page.getByTestId('ai-chat-input').fill('Câu hỏi đang chạy');
  await page.getByTestId('ai-send').click();
  await page.getByTestId('ai-stop').click();
  await expect.poll(() => state.stopCalls).toBe(1);
  await expect.poll(() => state.usageCalls).toBeGreaterThan(1);
});

test('usage refreshes across midnight and shows the new daily remaining amount', async ({ page }) => {
  const state = await mockApi(page);
  state.rollOnRefresh = true;
  await page.goto('/ai');
  await expect(page.getByRole('status', { name: /Còn 5\/8 lượt hỏi chat hôm nay/ }).first()).toBeVisible();
  await expect(page.getByRole('status', { name: /Còn 8\/8 lượt hỏi chat hôm nay/ }).first()).toBeVisible({ timeout: 5_000 });
});

test('OCR limit rejection is distinct, keeps the selected file, and refreshes usage', async ({ page }) => {
  const state = await mockApi(page);
  state.ocrMode = 'quota';
  await page.goto('/documents');
  await page.getByRole('button', { name: 'Mẫu phiếu thử' }).click();
  const upload = page.locator('input[type=file]').first();
  await upload.setInputFiles({ name: 'license.png', mimeType: 'image/png', buffer: Buffer.from([137, 80, 78, 71]) });
  await page.getByRole('checkbox', { name: /Tôi đồng ý gửi tài liệu/ }).check();
  await page.getByRole('button', { name: 'Phân tích tài liệu' }).click();
  await expect(page.getByRole('alert')).toContainText('hết lượt OCR');
  await expect(page.getByText('license.png', { exact: false })).toBeVisible();
  await expect.poll(() => state.usageCalls).toBeGreaterThan(1);
});

test('admin quota settings fit narrow screens and describe unlimited tokens', async ({ page }) => {
  await mockApi(page);
  await openAdmin(page);
  await expect(page.locator('#default-chat-token-help')).not.toContainText('null');
  for (const width of [320, 375, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, 'admin overflow at ' + width).toBe(0);
  }
});

test('chat status remains visible and the UI has no horizontal overflow at target widths', async ({ page }) => {
  await mockApi(page);
  for (const width of [320, 375, 768, 1366]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/ai');
    await expect(page.getByRole('status', { name: /Còn 5\/8 lượt hỏi chat hôm nay/ }).first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
    expect(overflow, `horizontal overflow at ${width}px`).toBe(false);
    if (width === 320) {
      await page.screenshot({ path: path.join(process.cwd(), 'test-results', 'ai-quota-320.png'), fullPage: true });
    }
    if (width === 1366) {
      await page.screenshot({ path: path.join(process.cwd(), 'test-results', 'ai-quota-1366.png'), fullPage: true });
    }
  }
});

test('floating assistant opens with the shared usage status', async ({ page }) => {
  await mockApi(page);
  await page.setViewportSize({ width: 320, height: 900 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Mở Trợ lý AI' }).click();
  const widget = page.getByRole('complementary', { name: 'Trợ lý AI nổi' });
  await expect(widget.getByText('5/8', { exact: true })).toBeVisible();
  const dimensions = await widget.evaluate(element => ({ client: element.clientWidth, scroll: element.scrollWidth }));
  expect(dimensions.scroll).toBeLessThanOrEqual(dimensions.client);
});

test('quota audit link applies its action filter in the existing activity screen', async ({ page }) => {
  await mockApi(page);
  await openAdmin(page);
  await page.locator('#quota-account').selectOption('1');
  await expect(page.getByRole('link', { name: 'Nhật ký thay đổi tài khoản' })).toBeVisible();
  await page.getByRole('link', { name: 'Nhật ký thay đổi tài khoản' }).click();
  await expect(page).toHaveURL(/action=AI_QUOTA_USER_UPDATED/);
  await expect(page.getByPlaceholder('Ví dụ AI_QUOTA_USER_UPDATED')).toHaveValue('AI_QUOTA_USER_UPDATED');
});

test('invoice OCR requires consent, preserves text and clears review when switching files', async ({ page }) => {
  await mockApi(page);
  let calls = 0;
  await page.route('**/api/ai/ocr', async route => {
    calls++;
    expect(route.request().postDataBuffer()?.toString()).toContain('"documentType":"INVOICE"');
    await route.fulfill(ok({ documentType: 'INVOICE', fields: {
      invoiceNumber: '000042', sellerTaxId: '0100000001', totalAmount: '1.080.000', buyerName: '',
    } }));
  });
  await page.goto('/documents');
  await page.getByRole('button', { name: 'Mẫu phiếu thử' }).click();
  const type = page.getByLabel('Loại giấy tờ');
  await type.selectOption('INVOICE');
  const input = page.locator('input[type=file]').first();
  const file = { name: 'test.png', mimeType: 'image/png', buffer: Buffer.from([137, 80, 78, 71]) };
  await input.setInputFiles(file);
  const consent = page.getByRole('checkbox', { name: /Tôi đồng ý gửi tài liệu/ });
  const analyze = page.getByRole('button', { name: 'Phân tích tài liệu' });
  await expect(analyze).toBeDisabled();
  expect(calls).toBe(0);
  await consent.check();
  await analyze.click();
  await expect(page.getByLabel('Số hóa đơn', { exact: true })).toHaveValue('000042');
  await expect(page.getByLabel('Mã số thuế người bán')).toHaveValue('0100000001');
  await expect(page.getByLabel('Tổng tiền thanh toán')).toHaveValue('1.080.000');
  await expect(page.getByLabel('Tên người mua')).toHaveValue('');
  await page.getByLabel('Tên người mua').fill('Test');
  await expect(page.getByText('Áp dụng vào trường còn trống')).toHaveCount(0);
  await input.setInputFiles({ ...file, name: 'new.png' });
  await expect(consent).not.toBeChecked();
  await expect(page.getByLabel('Tên người mua')).toHaveCount(0);
  await consent.check();
  await type.selectOption('BUSINESS_LICENSE');
  await expect(consent).not.toBeChecked();
  await expect(page.getByText('new.png', { exact: false })).toHaveCount(0);
  expect(calls).toBe(1);
});

for (const widget of [false, true]) {
  test('chat OCR reads one document with consent and keeps answers local ' + (widget ? 'widget' : 'page'), async ({ page }) => {
    await mockApi(page);
    let calls = 0;
    await page.route('**/api/ai/ocr', async route => {
      const data = route.request().postDataBuffer()?.toString();
      expect(data).toContain('"consent":true');
      expect(data).toContain(calls === 0 ? 'AUTO_DOCUMENT' : 'CONTRACT');
      calls++;
      await route.fulfill(ok(calls === 1
        ? { documentType: 'INVOICE', fields: { sellerName: 'HelixTest', sellerTaxId: '0011111111', buyerTaxId: '0022222222',
          subtotal: '1.000.000', vatAmount: '80.000', totalAmount: '1.080.001' } }
        : { documentType: 'CONTRACT', fields: { contractNumber: '00099' } }));
    });
    const lookups: string[] = [];
    await page.route('**/api/tax/mst/**', async route => {
      lookups.push(new URL(route.request().url()).pathname);
      await route.fulfill(ok({ name: 'Doanh nghiệp thử', mst: '0011111111' }));
    });
    if (widget) await page.setViewportSize({ width: 320, height: 740 });
    await page.goto(widget ? '/' : '/ai');
    if (widget) await page.getByRole('button', { name: 'Mở Trợ lý AI' }).click();
    const open = page.getByRole('button', { name: 'Đọc chứng từ' });
    await open.click();
    const panel = page.getByRole('dialog', { name: 'Đọc chứng từ' });
    const consent = panel.getByRole('checkbox');
    const read = panel.getByRole('button', { name: 'Phân tích chứng từ' });
    const file = panel.getByLabel('Chọn chứng từ');
    await file.setInputFiles({ name: 'test.png', mimeType: 'image/png',
      buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64') });
    await expect(read).toBeDisabled();
    expect(calls).toBe(0);
    await consent.check();
    await read.click();
    await expect(panel.getByText('0011111111', { exact: true })).toBeVisible();
    const question = panel.getByLabel('Hỏi theo trường');
    await question.fill('Công ty bán hàng là ai?');
    await question.press('Enter');
    await expect(panel.getByText('Người bán · HelixTest')).toBeVisible();
    await question.fill('MST của họ?');
    await question.press('Enter');
    await expect(panel.getByText('MST người bán · 0011111111')).toBeVisible();
    await question.fill('Còn bên mua?');
    await question.press('Enter');
    await expect(panel.getByText('MST người mua · 0022222222')).toBeVisible();
    await panel.getByLabel(/Thuế suất trên hóa đơn/).selectOption('8');
    await expect(panel.getByText(/VAT khớp mức 8%/)).toBeVisible();
    await expect(panel.getByText(/Tổng thanh toán lệch \+1 VND/)).toBeVisible();
    expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(lookups).toEqual([]);
    await panel.getByRole('button', { name: /Tra VietQR.*0011111111/ }).click();
    await expect(panel.getByText(/Doanh nghiệp thử/)).toBeVisible();
    await expect(panel.getByText(/Tên khác chứng từ/)).toBeVisible();
    expect(lookups).toEqual(['/api/tax/mst/0011111111']);
    await panel.getByLabel('Loại chứng từ').selectOption('CONTRACT');
    await expect(consent).not.toBeChecked();
    await expect(panel.getByText('0011111111', { exact: true })).toHaveCount(0);
    await consent.check();
    await read.click();
    await question.fill('Số hợp đồng?');
    await question.press('Enter');
    await expect(panel.getByText('Số hợp đồng · 00099')).toBeVisible();
    await panel.getByLabel('Đóng chứng từ').click();
    await open.click();
    await expect(panel.getByText('00099')).toHaveCount(0);
    expect(await page.evaluate(() => JSON.stringify([localStorage, sessionStorage]))).not.toContain('HelixTest');
    expect(calls).toBe(2);
  });
}

test('chat OCR handles quota errors and discards late documents', async ({ page }) => {
  await mockApi(page);
  let count = 0;
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/api/ai/ocr', async route => {
    count++;
    if (count === 1) {
      await route.fulfill({ status: 429, contentType: 'application/json',
        body: JSON.stringify({ ok: false, code: 'OCR_LIMIT_REACHED', message: 'Blocked' }) });
      return;
    }
    await pending;
    await route.fulfill(ok({ documentType: 'IDENTITY_CARD', fields: { idNumber: '000123456789' } }));
  });
  await page.goto('/ai');
  const open = page.getByRole('button', { name: 'Đọc chứng từ' });
  await open.click();
  const panel = page.getByRole('dialog', { name: 'Đọc chứng từ' });
  await panel.getByLabel('Chọn chứng từ').setInputFiles({ name: 'test.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  await expect(panel.getByTitle('Xem trước PDF')).toBeVisible();
  const analyze = panel.getByRole('button', { name: 'Phân tích chứng từ' });
  await panel.getByRole('checkbox').check();
  await analyze.click();
  await expect(panel.getByRole('alert')).toContainText('hết lượt OCR');
  await expect(analyze).toBeDisabled();
  await panel.getByRole('checkbox').check();
  await analyze.click();
  await expect.poll(() => count).toBe(2);
  await panel.getByLabel('Đóng chứng từ').click();
  await open.click();
  release();
  await expect(panel.getByRole('checkbox')).toBeDisabled();
  await expect(panel.getByText('000123456789')).toHaveCount(0);
});


test('chat transfers fields once and preserves manual edits and skipped fields', async ({page}) => {
  await mockApi(page);
  await page.route('**/api/templates', route => route.fulfill(ok([{id:7, name:'Mẫu phiếu thử', category:'FORM', provider:'Test',
    fields:['sellerTaxId','buyerTaxId','sellerName','custom'].map((key,id) => ({id,key,label:key,kind:'text',required:false}))}])));
  let calls = 0;
  await page.route('**/api/ai/ocr', route => {
    calls++;
    return route.fulfill(ok({documentType:'INVOICE',fields:{sellerTaxId:'0011111111',buyerTaxId:'0022222222',sellerName:'HelixTest'}}));
  });
  await page.goto('/ai');
  await page.getByRole('button',{name:'Đọc chứng từ'}).click();
  const panel = page.getByRole('dialog',{name:'Đọc chứng từ'});
  await panel.getByLabel('Chọn chứng từ').setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from('test')});
  await panel.getByRole('checkbox').check();
  await panel.getByRole('button',{name:'Phân tích chứng từ'}).click();
  await panel.getByRole('button',{name:'Chuyển sang Biểu mẫu'}).click();
  await expect(page).toHaveURL(/\/documents$/);
  await page.getByRole('button',{name:'Mẫu phiếu thử'}).click();
  const target = (name:string) => page.getByRole('textbox',{name,exact:true});
  await expect(page.getByLabel('Giá trị cho sellerTaxId')).toHaveValue('0011111111');
  await target('buyerTaxId').fill('manual');
  await target('buyerTaxId').clear();
  await expect(page.getByLabel('Nguồn cho buyerTaxId')).toHaveCount(0);
  await page.getByLabel('Nguồn cho sellerName').selectOption('');
  await page.getByLabel('Nguồn cho custom').selectOption('sellerName');
  await page.getByLabel('Giá trị cho custom').fill('Edited');
  await page.getByRole('button',{name:'Áp dụng vào trường còn trống'}).click();
  await expect(target('sellerTaxId')).toHaveValue('0011111111');
  await expect(target('buyerTaxId')).toHaveValue('');
  await expect(target('sellerName')).toHaveValue('');
  await expect(target('custom')).toHaveValue('Edited');
  await expect(page.getByText(/Dữ liệu từ chat/)).toHaveCount(0);
  expect(calls).toBe(1);
});

test('direct contract OCR keeps the two parties distinct and applies a corrected field', async ({page}) => {
  await mockApi(page);
  await page.route('**/api/templates', route => route.fulfill(ok([{id:7,name:'Mẫu phiếu thử',category:'FORM',provider:'Test',
    fields:['partyATaxId','partyBTaxId'].map((key,id) => ({id,key,label:key,kind:'text',required:false}))}])));
  await page.route('**/api/ai/ocr', route => {
    expect(route.request().postDataBuffer()?.toString()).toContain('"documentType":"CONTRACT"');
    return route.fulfill(ok({documentType:'CONTRACT',fields:{partyATaxId:'0011111111',partyBTaxId:'0022222222'}}));
  });
  await page.goto('/documents');
  await page.getByRole('button',{name:'Mẫu phiếu thử'}).click();
  await page.getByLabel('Loại giấy tờ').selectOption('CONTRACT');
  const file = page.locator('input[type=file]').first();
  expect(await file.evaluate(el => (el as HTMLInputElement).multiple)).toBe(false);
  await file.setInputFiles({name:'test.png',mimeType:'image/png',buffer:Buffer.from('test')});
  await page.getByRole('checkbox',{name:/Tôi đồng ý gửi tài liệu/}).check();
  await page.getByRole('button',{name:'Phân tích tài liệu'}).click();
  await page.getByRole('textbox',{name:'MST bên B',exact:true}).fill('0033333333');
  await expect(page.getByLabel('Giá trị cho partyBTaxId')).toHaveValue('0033333333');
  await page.getByRole('button',{name:'Áp dụng vào trường còn trống'}).click();
  await expect(page.getByRole('textbox',{name:'partyATaxId',exact:true})).toHaveValue('0011111111');
  await expect(page.getByRole('textbox',{name:'partyBTaxId',exact:true})).toHaveValue('0033333333');
});

async function sampleWorkbook(name: string, amount: number) {
  const zip = new JSZip();
  zip.file('xl/workbook.xml','<workbook xmlns:r="urn:rels"><sheets><sheet name="Bán hàng" r:id="rId1"/></sheets></workbook>');
  zip.file('xl/_rels/workbook.xml.rels','<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>');
  zip.file('xl/sharedStrings.xml','<sst><si><t>Doanh thu</t></si></sst>');
  zip.file('xl/worksheets/sheet1.xml',`<worksheet><sheetData>
    <row r="1"><c r="A1" t="s"><v>0</v></c></row>
    <row r="2"><c r="A2"><v>${amount}</v></c></row>
    <row r="3"><c r="A3"><f>1+1</f><v>100</v></c></row>
  </sheetData></worksheet>`);
  return {name,mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    buffer:await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'})};
}

test('local analysis compares spreadsheets, searches DOCX and PDF, and resets without uploading', async ({page}) => {
  await mockApi(page);
  const uploads:string[] = [];
  page.on('request', req => {
    if (req.url().includes('/api/') && req.method()==='POST') uploads.push(req.url());
  });
  await page.goto('/ai');
  await page.getByRole('button',{name:'Đọc chứng từ'}).click();
  const panel = page.getByRole('dialog',{name:'Đọc chứng từ'});
  await panel.getByRole('button',{name:'Phân tích tệp',exact:true}).click();
  const file = panel.getByLabel(/Chọn 1 hoặc 2 tệp/);
  const read = panel.getByRole('button',{name:'Đọc tệp',exact:true});
  await file.setInputFiles([await sampleWorkbook('first.xlsx',1200),await sampleWorkbook('second.xlsx',2200)]);
  await read.click();
  const comparison = panel.getByRole('region',{name:'So sánh hai tệp'});
  await expect(comparison).toContainText('1.300');
  await expect(comparison).toContainText('2.300');
  const ask = panel.getByPlaceholder(/Có bao nhiêu dòng/);
  await ask.fill('Có bao nhiêu dòng?');
  await ask.press('Enter');
  await expect(panel.getByText(/Có 4 dòng/)).toBeVisible();
  const doc = new JSZip();
  doc.file('word/document.xml','<w:document xmlns:w="urn:word"><w:body><w:p><w:r><w:t>Thời hạn thanh toán</w:t></w:r></w:p></w:body></w:document>');
  const pdf = await PDFDocument.create();
  pdf.addPage().drawText('Thanh toan ABC');
  await file.setInputFiles([{name:'doc.docx',mimeType:'application/vnd.openxmlformats-officedocument.wordprocessingml.document',buffer:await doc.generateAsync({type:'nodebuffer'})},
    {name:'test.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())}]);
  await expect(comparison).toHaveCount(0);
  await read.click();
  const search = panel.getByPlaceholder(/Nhập từ khóa/);
  await search.fill('thanh toan');
  await expect(panel.getByText(/Thời hạn thanh toán/).first()).toBeVisible();
  await expect(panel.getByText(/Thanh toan ABC/).first()).toBeVisible();
  await expect(panel.getByText(/Trang 1/).first()).toBeVisible();
  await file.setInputFiles({name:'bad.xlsx',mimeType:'application/octet-stream',buffer:Buffer.from('bad')});
  await read.click();
  await expect(panel.getByRole('alert')).toBeVisible();
  await expect(search).toHaveCount(0);
  await panel.getByLabel('Đóng chứng từ').click();
  expect(uploads.filter(url => /ocr|upload|messages|storage/.test(url))).toEqual([]);
  expect(await page.evaluate(() => JSON.stringify([localStorage,sessionStorage]))).not.toContain('Thanh toan ABC');
});

test('floating file analysis handles a scan, limits and reset at 320px', async ({page}) => {
  await mockApi(page);
  await page.setViewportSize({width:320,height:740});
  await page.goto('/');
  await page.getByRole('button',{name:'Mở Trợ lý AI'}).click();
  await page.getByRole('button',{name:'Đọc chứng từ'}).click();
  const panel = page.getByRole('dialog',{name:'Đọc chứng từ'});
  await panel.getByRole('button',{name:'Phân tích tệp'}).click();
  const input = panel.getByLabel(/Chọn 1 hoặc 2 tệp/);
  await input.setInputFiles({name:'tooLarge.pdf',mimeType:'application/pdf',buffer:Buffer.alloc(5242881)});
  await expect(panel.getByRole('alert')).toContainText('5 MB');
  const pdf = await PDFDocument.create();
  pdf.addPage();
  await input.setInputFiles({name:'scan.pdf',mimeType:'application/pdf',buffer:Buffer.from(await pdf.save())});
  await panel.getByRole('button',{name:'Đọc tệp',exact:true}).click();
  await expect(panel.getByText(/bản quét/)).toBeVisible();
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  await panel.getByRole('button',{name:'Đặt lại'}).click();
  await expect(panel.getByText(/bản quét/)).toHaveCount(0);
  await panel.getByRole('button',{name:'OCR chứng từ'}).click();
  await expect(panel.getByRole('checkbox')).not.toBeChecked();
});
