import test from 'node:test';
import assert from 'node:assert/strict';

function createMemoryStorage() {
  const map = new Map();
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    removeItem(k) { map.delete(k); },
    clear() { map.clear(); },
  };
}

function makeJwt(jti, sub) {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ jti, sub })).toString('base64url');
  return `${header}.${payload}.sig`;
}

globalThis.sessionStorage = createMemoryStorage();
globalThis.localStorage = createMemoryStorage();
globalThis.window = {
  location: { replace() {} },
  addEventListener() {},
  removeEventListener() {},
};

const client = await import('../src/shared/api/httpClient.ts');

test('POST A pending -> switch to B -> A receives 401 -> no retry as B and B stays logged in', async () => {
  client.clearSessionTokens();
  let redirected = 0;
  globalThis.window.location = { replace() { redirected++; } };

  const tokenA = makeJwt('sess-a', '1');
  const tokenB = makeJwt('sess-b', '2');
  client.setSessionTokens(tokenA, 'ref-a', true);

  let releaseA;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    const auth = new Headers(init?.headers).get('Authorization');
    calls.push({ url, auth });
    if (url.endsWith('/documents') && auth === 'Bearer ' + tokenA) {
      await new Promise(r => { releaseA = r; });
      return new Response(JSON.stringify({ ok: false, message: 'Expired' }), { status: 401 });
    }
    if (url.endsWith('/auth/refresh')) {
      throw new Error('Refresh must NOT be called for stale A request after switch to B');
    }
    return new Response(JSON.stringify({ ok: true, data: { ok: true } }), { status: 200 });
  };

  const postA = client.apiFetch('/documents', { method: 'POST', body: JSON.stringify({ x: 1 }) });
  // Wait for fetch A to be in flight
  await new Promise(r => setTimeout(r, 10));

  // Switch session to B
  client.setSessionTokens(tokenB, 'ref-b', true);
  releaseA();

  await assert.rejects(postA, (err) => err instanceof client.SessionStaleError);
  assert.equal(calls.length, 1);
  assert.equal(client.getAccessToken(), tokenB);
  assert.equal(client.getRefreshToken(), 'ref-b');
  assert.equal(redirected, 0);
});

test('Late refresh response after logout is discarded and never restores tokens', async () => {
  client.clearSessionTokens();
  const tokenA = makeJwt('sess-a', '1');
  client.setSessionTokens(tokenA, 'ref-a', true);

  let releaseRefresh;
  globalThis.fetch = async (url) => {
    if (url.endsWith('/auth/refresh')) {
      await new Promise(r => { releaseRefresh = r; });
      return new Response(JSON.stringify({
        ok: true,
        data: { accessToken: makeJwt('sess-a', '1') + '2', refreshToken: 'ref-a2' },
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: false }), { status: 401 });
  };

  const refreshP = client.refreshAccessToken(tokenA);
  await new Promise(r => setTimeout(r, 10));

  // User logs out while refresh is in flight
  client.clearSessionTokens();
  releaseRefresh();

  const result = await refreshP;
  assert.equal(result, null);
  assert.equal(client.getAccessToken(), null);
  assert.equal(client.getRefreshToken(), null);
});

test('Late refresh response after login B is discarded and never overwrites B tokens', async () => {
  client.clearSessionTokens();
  const tokenA = makeJwt('sess-a', '1');
  const tokenB = makeJwt('sess-b', '2');
  client.setSessionTokens(tokenA, 'ref-a', true);

  let releaseRefresh;
  globalThis.fetch = async (url) => {
    if (url.endsWith('/auth/refresh')) {
      await new Promise(r => { releaseRefresh = r; });
      return new Response(JSON.stringify({
        ok: true,
        data: { accessToken: makeJwt('sess-a', '1') + 'new', refreshToken: 'ref-a-new' },
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: false }), { status: 401 });
  };

  const refreshP = client.refreshAccessToken(tokenA);
  await new Promise(r => setTimeout(r, 10));

  // New login B happens while A's refresh is in flight
  client.setSessionTokens(tokenB, 'ref-b', true);
  releaseRefresh();

  const result = await refreshP;
  assert.equal(result, null);
  assert.equal(client.getAccessToken(), tokenB);
  assert.equal(client.getRefreshToken(), 'ref-b');
});

test('Five concurrent 401s in same session trigger exactly one /auth/refresh and each retries once', async () => {
  client.clearSessionTokens();
  const token1 = makeJwt('sess-1', '1');
  const token2 = makeJwt('sess-1', '1') + '_rotated';
  client.setSessionTokens(token1, 'ref-1', true);

  let refreshCalls = 0;
  let apiCalls = 0;
  globalThis.fetch = async (url, init) => {
    if (url.endsWith('/auth/refresh')) {
      refreshCalls++;
      await new Promise(r => setTimeout(r, 15));
      return new Response(JSON.stringify({
        ok: true,
        data: { accessToken: token2, refreshToken: 'ref-2' },
      }), { status: 200 });
    }
    apiCalls++;
    const auth = new Headers(init?.headers).get('Authorization');
    if (auth === 'Bearer ' + token1) {
      return new Response(JSON.stringify({ ok: false }), { status: 401 });
    }
    if (auth === 'Bearer ' + token2) {
      return new Response(JSON.stringify({ ok: true, data: 'ok' }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: false }), { status: 401 });
  };

  const results = await Promise.all([
    client.apiFetch('/a'),
    client.apiFetch('/b'),
    client.apiFetch('/c'),
    client.apiFetch('/d'),
    client.apiFetch('/e'),
  ]);

  assert.deepEqual(results, ['ok', 'ok', 'ok', 'ok', 'ok']);
  assert.equal(refreshCalls, 1);
  assert.equal(apiCalls, 10);
});

test('Cross-tab logout matches cloned tab by sessionId or logout-all by userId, ignores independent tab', () => {
  const evtSingle = { type: 'LOGOUT', sessionId: 'sess-a', userId: 1, all: false, ts: Date.now() };
  assert.equal(client.shouldReactToLogoutBroadcast(evtSingle, 'sess-a', 1), true);
  assert.equal(client.shouldReactToLogoutBroadcast(evtSingle, 'sess-b', 1), false);
  assert.equal(client.shouldReactToLogoutBroadcast(evtSingle, 'sess-c', 2), false);

  const evtAll = { type: 'LOGOUT', sessionId: 'sess-a', userId: 1, all: true, ts: Date.now() };
  assert.equal(client.shouldReactToLogoutBroadcast(evtAll, 'sess-b', 1), true);
  assert.equal(client.shouldReactToLogoutBroadcast(evtAll, 'sess-c', 2), false);
});

test('200 response with late JSON body after user switch throws SessionStaleError', async () => {
  client.clearSessionTokens();
  const tokenA = makeJwt('sess-a', '1');
  const tokenB = makeJwt('sess-b', '2');
  client.setSessionTokens(tokenA, 'ref-a', true);

  let releaseJson;
  globalThis.fetch = async () => ({
    ok: true,
    status: 200,
    async json() {
      await new Promise(r => { releaseJson = r; });
      return { ok: true, data: { id: 1, username: 'userA' } };
    },
  });

  const mePromise = client.apiFetch('/auth/me');
  await new Promise(r => setTimeout(r, 10));

  // Switch to user B while res.json() is still pending
  client.setSessionTokens(tokenB, 'ref-b', true);
  releaseJson();

  await assert.rejects(mePromise, (err) => err instanceof client.SessionStaleError);
  assert.equal(client.getAccessToken(), tokenB);
});

test('Cloned tabs sharing jti coordinate refresh via lock + broadcast, independent tab isolated', async () => {
  client.clearSessionTokens();
  const token1 = makeJwt('shared-jti', '1');
  const token2 = makeJwt('shared-jti', '1') + '_v2';
  client.setSessionTokens(token1, 'ref-1', true);

  let lockCalls = 0;
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      locks: {
        async request(_name, cb) {
          lockCalls++;
          return cb();
        },
      },
    },
  });

  let refreshCount = 0;
  globalThis.fetch = async (url) => {
    if (url.endsWith('/auth/refresh')) {
      refreshCount++;
      return new Response(JSON.stringify({
        ok: true,
        data: { accessToken: token2, refreshToken: 'ref-2' },
      }), { status: 200 });
    }
    return new Response(JSON.stringify({ ok: true }), { status: 200 });
  };

  // Tab 1 refreshes
  const t1 = await client.refreshAccessToken(token1);
  assert.equal(t1, token2);
  assert.equal(refreshCount, 1);
  assert.equal(lockCalls, 1);

  // Tab 2 (simulated cloned tab still holding old failed token1, then receiving REFRESHED broadcast)
  const applied = client.applyRefreshedBroadcast({
    type: 'REFRESHED',
    oldSessionId: 'shared-jti',
    accessToken: token2,
    refreshToken: 'ref-2',
    ts: Date.now(),
  });
  // Since same storage in unit test already has token2, applyRefreshedBroadcast returns false (no redundant write)
  assert.equal(applied, false);

  // Independent tab with different jti ignores broadcast for shared-jti
  const otherToken = makeJwt('other-jti', '2');
  client.setSessionTokens(otherToken, 'ref-other', true);
  const appliedOther = client.applyRefreshedBroadcast({
    type: 'REFRESHED',
    oldSessionId: 'shared-jti',
    accessToken: token2,
    refreshToken: 'ref-2',
    ts: Date.now(),
  });
  assert.equal(appliedOther, false);
  assert.equal(client.getAccessToken(), otherToken);
});
