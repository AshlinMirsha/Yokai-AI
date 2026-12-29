import { test } from 'node:test';
import assert from 'node:assert/strict';
import { configuredProviders, generateWithFallback, modelRegistry, probeProvider, probeProviderStream, streamWithFallback } from '../api/_lib/providers.js';

const names = ['GEMINI_API_KEY', 'GEMINI_MODEL', 'GROQ_API_KEY', 'GROQ_MODEL', 'OPENROUTER_API_KEY', 'OPENROUTER_MODEL', 'NVIDIA_API_KEY', 'NVIDIA_MODEL', 'HF_TOKEN', 'HF_MODEL'];

function withEnvironment(values, run) {
  const previous = Object.fromEntries(names.map(name => [name, process.env[name]]));
  for (const name of names) delete process.env[name];
  Object.assign(process.env, values);
  return Promise.resolve().then(run).finally(() => {
    for (const name of names) {
      if (previous[name] === undefined) delete process.env[name]; else process.env[name] = previous[name];
    }
  });
}

test('only providers with both credentials and model IDs are listed', () => withEnvironment({
  GROQ_API_KEY: 'secret', GROQ_MODEL: 'test-model', HF_TOKEN: 'token',
}, () => {
  assert.deepEqual(configuredProviders(), [{ id: 'groq', label: 'Groq', model: 'test-model' }]);
}));

test('uses selected provider first, falls back on provider errors, and returns actual provider text', () => withEnvironment({
  GROQ_API_KEY: 'secret', GROQ_MODEL: 'groq-test', OPENROUTER_API_KEY: 'secret2', OPENROUTER_MODEL: 'router-test',
}, async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async url => {
    calls.push(String(url));
    if (String(url).includes('groq.com')) return new Response(JSON.stringify({ error: { message: 'rate limited' } }), { status: 429 });
    return new Response(JSON.stringify({ choices: [{ message: { content: 'real provider answer' } }] }), { status: 200 });
  };
  try {
    const result = await generateWithFallback([{ role: 'user', content: 'question' }], 'groq');
    assert.equal(result.text, 'real provider answer');
    assert.equal(result.provider, 'openrouter');
    assert.equal(result.fallbacks[0].status, 429);
    assert.equal(calls.length, 3, 'transient rate limit is retried once before fallback');
  } finally { globalThis.fetch = originalFetch; }
}));

test('model registry reports configured models as unverified until a real probe succeeds', () => withEnvironment({
  GROQ_API_KEY: 'secret', GROQ_MODEL: 'registry-model',
}, async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), { status: 200 });
  try {
    const before = modelRegistry().find(item => item.id === 'groq');
    assert.equal(before.availability, 'configured_unverified');
    assert.equal(before.contextWindow, null);
    assert.equal(before.streaming, 'implemented_not_live_verified');
    await probeProvider('groq');
    const after = modelRegistry().find(item => item.id === 'groq');
    assert.equal(after.availability, 'available');
    assert.ok(after.lastSuccessfulVerification);
  } finally { globalThis.fetch = originalFetch; }
}));

test('streaming provider adapter retries a transient error once and returns streamed text', () => withEnvironment({
  GROQ_API_KEY: 'secret', GROQ_MODEL: 'groq-stream-test',
}, async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  const deltas = [];
  globalThis.fetch = async () => {
    calls += 1;
    if (calls === 1) return new Response(JSON.stringify({ error: { message: 'busy' } }), { status: 429, headers: { 'retry-after': '0' } });
    return new Response(`data: ${JSON.stringify({ choices: [{ delta: { content: 'streamed OK' } }] })}\n\ndata: [DONE]\n\n`, { status: 200 });
  };
  try {
    const result = await streamWithFallback([{ role: 'user', content: 'Reply OK.' }], 'groq', delta => deltas.push(delta));
    assert.equal(result.text, 'streamed OK');
    assert.equal(calls, 2);
    assert.deepEqual(deltas, ['streamed OK']);
    assert.deepEqual(await probeProviderStream('groq'), { id: 'groq', model: 'groq-stream-test', streamingAvailable: true });
  } finally { globalThis.fetch = originalFetch; }
}));

test('does not invent an answer when all providers fail', () => withEnvironment({
  GEMINI_API_KEY: 'secret', GEMINI_MODEL: 'model-test',
}, async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'model unavailable' } }), { status: 404 });
  try {
    await assert.rejects(generateWithFallback([{ role: 'user', content: 'question' }]), error => {
      assert.match(error.message, /All configured AI providers failed/);
      assert.match(error.providers[0].message, /could not find the configured model or endpoint/);
      assert.equal(error.providers[0].status, 404);
      return true;
    });
  } finally { globalThis.fetch = originalFetch; }
}));

test('provider probes verify that the configured model returns content', () => withEnvironment({
  HF_TOKEN: 'token', HF_MODEL: 'organization/model',
}, async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    assert.equal(String(url), 'https://router.huggingface.co/v1/chat/completions');
    assert.equal(JSON.parse(init.body).model, 'organization/model');
    return new Response(JSON.stringify({ choices: [{ message: { content: 'OK' } }] }), { status: 200 });
  };
  try { assert.deepEqual(await probeProvider('huggingface'), { id: 'huggingface', model: 'organization/model', available: true }); }
  finally { globalThis.fetch = originalFetch; }
}));
