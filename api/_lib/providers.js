const PROVIDERS = {
  gemini: {
    label: 'Google Gemini',
    model: 'GEMINI_MODEL',
    key: 'GEMINI_API_KEY',
    kind: 'gemini',
    url: model => `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
  },
  groq: {
    label: 'Groq',
    model: 'GROQ_MODEL',
    key: 'GROQ_API_KEY',
    url: 'https://api.groq.com/openai/v1/chat/completions',
  },
  openrouter: {
    label: 'OpenRouter',
    model: 'OPENROUTER_MODEL',
    key: 'OPENROUTER_API_KEY',
    url: 'https://openrouter.ai/api/v1/chat/completions',
  },
  nvidia: {
    label: 'NVIDIA NIM',
    model: 'NVIDIA_MODEL',
    key: 'NVIDIA_API_KEY',
    url: `${(process.env.NVIDIA_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '')}/chat/completions`,
  },
  huggingface: {
    label: 'Hugging Face',
    model: 'HF_MODEL',
    key: 'HF_TOKEN',
    url: 'https://router.huggingface.co/v1/chat/completions',
  },
};

const DEFAULT_ORDER = ['gemini', 'groq', 'openrouter', 'nvidia', 'huggingface'];
const lastSuccessfulVerification = new Map();

export function configuredProviders() {
  return DEFAULT_ORDER.flatMap(id => {
    const provider = PROVIDERS[id];
    const model = process.env[provider.model];
    const key = process.env[provider.key];
    if (!model || !key) return [];
    return [{ id, label: provider.label, model }];
  });
}

export function modelRegistry() {
  return configuredProviders().map(item => ({
    id: item.id,
    provider: item.label,
    modelId: item.model,
    displayName: `${item.label} · ${item.model}`,
    availability: lastSuccessfulVerification.has(item.id) ? 'available' : 'configured_unverified',
    lastSuccessfulVerification: lastSuccessfulVerification.get(item.id) || null,
    contextWindow: null,
    maxOutputTokens: null,
    streaming: 'implemented_not_live_verified',
    structuredOutput: 'not_verified',
  }));
}

export function providerFailureMessage(error) {
  const provider = error.providerLabel || 'AI provider';
  if (error.name === 'AbortError' || error.name === 'TimeoutError' || error.code === 'ETIMEDOUT') return `${provider} timed out.`;
  if (error.status === 401 || error.status === 403) return `${provider} rejected its configured credential or model permissions.`;
  if (error.status === 402) return `${provider} requires available billing or quota.`;
  if (error.status === 404) return `${provider} could not find the configured model or endpoint.`;
  if (error.status === 429) return `${provider} is rate limited or out of quota.`;
  if (error.status >= 500) return `${provider} is temporarily unavailable (HTTP ${error.status}).`;
  if (error.status) return `${provider} request failed (HTTP ${error.status}).`;
  return `${provider} could not be reached.`;
}

function errorCategory(error) {
  if (error.name === 'AbortError' || error.name === 'TimeoutError' || error.status === 408 || error.status === 504) return 'timeout';
  if (error.status === 401 || error.status === 403) return 'authentication_or_permission';
  if (error.status === 402) return 'billing_or_quota';
  if (error.status === 404) return 'model_or_endpoint_unavailable';
  if (error.status === 429) return 'rate_limit_or_quota';
  if (error.status >= 500) return 'provider_unavailable';
  return error.status ? 'upstream_request' : 'network';
}

function retryDelay(error) {
  if (!error.status && error.name !== 'AbortError') return 300;
  if (![408, 425, 429].includes(error.status) && !(error.status >= 500)) return null;
  const value = error.retryAfter;
  if (!value) return 300;
  const seconds = Number(value);
  const delay = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(value) - Date.now();
  return delay >= 0 && delay <= 3000 ? delay : null;
}

function providerLog(requestId, id, model, start, fields) {
  console.info(JSON.stringify({
    event: 'ai_provider_request', requestId: requestId || null, provider: id, model,
    durationMs: Date.now() - start, ...fields,
  }));
}

export function providerOrder(selected) {
  const configured = configuredProviders().map(provider => provider.id);
  if (!selected) return configured;
  if (!configured.includes(selected)) {
    throw new Error('The selected provider is not configured on this server.');
  }
  return [selected, ...configured.filter(id => id !== selected)];
}

function errorText(value) {
  if (typeof value === 'string') return value;
  if (value?.error?.message) return value.error.message;
  if (value?.message) return value.message;
  return 'Provider returned an error.';
}

function safeError(message) {
  let value = String(message).replace(/\s+/g, ' ');
  for (const provider of Object.values(PROVIDERS)) {
    const secret = process.env[provider.key];
    if (secret) value = value.split(secret).join('[redacted]');
  }
  return value.slice(0, 300);
}

async function requestProvider(id, messages, { signal, temperature = 0.4 } = {}) {
  const provider = PROVIDERS[id];
  const model = process.env[provider.model];
  const key = process.env[provider.key];
  if (!model || !key) throw new Error(`${provider.label} is missing a server-side model or credential.`);

  let url = typeof provider.url === 'function' ? provider.url(model) : provider.url;
  let body;
  const headers = { 'Content-Type': 'application/json' };
  if (provider.kind === 'gemini') {
    url += `?key=${encodeURIComponent(key)}`;
    body = {
      contents: messages.map(message => ({
        role: message.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: message.content }],
      })),
      generationConfig: { temperature, maxOutputTokens: 2048 },
    };
  } else {
    headers.Authorization = `Bearer ${key}`;
    if (id === 'openrouter') headers['HTTP-Referer'] = process.env.APP_ORIGIN || 'http://localhost:5173';
    body = { model, messages, temperature, max_tokens: 2048 };
  }

  const response = await fetch(url, {
    method: 'POST', headers, body: JSON.stringify(body), signal,
  });
  let data;
  try { data = await response.json(); } catch { data = {}; }
  if (!response.ok) {
    const retryAfter = response.headers.get('retry-after');
    const detail = safeError(errorText(data));
    const error = new Error(`${provider.label} returned HTTP ${response.status}: ${detail}`);
    error.status = response.status;
    error.retryAfter = retryAfter;
    throw error;
  }

  const text = provider.kind === 'gemini'
    ? data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('').trim()
    : data.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error(`${provider.label} returned no text for model ${model}.`);
  return { text, provider: id, model };
}

async function* requestProviderStream(id, messages, { signal, temperature = 0.4 } = {}) {
  const provider = PROVIDERS[id];
  const model = process.env[provider.model];
  const key = process.env[provider.key];
  if (!model || !key) throw new Error(`${provider.label} is missing a server-side model or credential.`);

  let url = typeof provider.url === 'function' ? provider.url(model) : provider.url;
  let body;
  const headers = { 'Content-Type': 'application/json' };
  if (provider.kind === 'gemini') {
    url = url.replace(':generateContent', ':streamGenerateContent') + `?alt=sse&key=${encodeURIComponent(key)}`;
    body = {
      contents: messages.map(message => ({
        role: message.role === 'assistant' ? 'model' : 'user', parts: [{ text: message.content }],
      })),
      generationConfig: { temperature, maxOutputTokens: 2048 },
    };
  } else {
    headers.Authorization = `Bearer ${key}`;
    if (id === 'openrouter') headers['HTTP-Referer'] = process.env.APP_ORIGIN || 'http://localhost:5173';
    body = { model, messages, temperature, max_tokens: 2048, stream: true };
  }

  const response = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body), signal });
  if (!response.ok) {
    let data;
    try { data = await response.json(); } catch { data = await response.text().catch(() => ''); }
    const error = new Error(`${provider.label} returned HTTP ${response.status}: ${safeError(errorText(data))}`);
    error.status = response.status;
    error.retryAfter = response.headers.get('retry-after');
    throw error;
  }
  if (!response.body) throw new Error(`${provider.label} did not return a streaming response.`);

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let eventData = [];
  const consumeLine = line => {
    if (line === '') {
      const event = eventData.join('\n');
      eventData = [];
      return event || null;
    }
    if (line.startsWith('data:')) eventData.push(line.slice(5).trimStart());
    return null;
  };
  const extractDelta = payload => {
    if (payload === '[DONE]') return null;
    let data;
    try { data = JSON.parse(payload); }
    catch { throw new Error(`${provider.label} returned malformed stream data.`); }
    if (data.error) throw new Error(`${provider.label} stream error: ${safeError(errorText(data))}`);
    if (provider.kind === 'gemini') return data.candidates?.[0]?.content?.parts?.map(part => part.text || '').join('') || '';
    const content = data.choices?.[0]?.delta?.content;
    if (typeof content === 'string') return content;
    if (Array.isArray(content)) return content.map(part => part.text || '').join('');
    return '';
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      buffer += decoder.decode(value || new Uint8Array(), { stream: !done });
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).replace(/\r$/, '');
        buffer = buffer.slice(newline + 1);
        const payload = consumeLine(line);
        if (payload) {
          const delta = extractDelta(payload);
          if (delta) yield delta;
          if (payload === '[DONE]') return;
        }
      }
      if (done) break;
    }
    if (buffer) {
      const payload = consumeLine(buffer.replace(/\r$/, ''));
      if (payload) {
        const delta = extractDelta(payload);
        if (delta) yield delta;
      }
    }
    const pending = eventData.join('\n');
    if (pending) {
      const delta = extractDelta(pending);
      if (delta) yield delta;
    }
  } finally {
    reader.releaseLock();
  }
}

export async function streamWithFallback(messages, selected, onDelta, { requestId } = {}) {
  const errors = [];
  for (const id of providerOrder(selected)) {
    const provider = PROVIDERS[id];
    const model = process.env[provider.model];
    let text = '';
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);
      const start = Date.now();
      try {
        for await (const delta of requestProviderStream(id, messages, { signal: controller.signal })) {
          text += delta;
          await onDelta(delta, { provider: id, model });
        }
        if (!text.trim()) throw new Error(`${provider.label} returned no text for model ${model}.`);
        lastSuccessfulVerification.set(id, new Date().toISOString());
        providerLog(requestId, id, model, start, { status: 200, retryCount: attempt, fallback: errors.length > 0, outcome: 'success' });
        return { text, provider: id, model, fallbacks: errors };
      } catch (error) {
        if (text) {
          providerLog(requestId, id, model, start, { status: error.status || null, errorCategory: errorCategory(error), retryCount: attempt, fallback: errors.length > 0, outcome: 'partial_stream_failure' });
          throw error;
        }
        const delay = attempt === 0 ? retryDelay(error) : null;
        if (delay !== null) {
          providerLog(requestId, id, model, start, { status: error.status || null, errorCategory: errorCategory(error), retryCount: attempt, fallback: errors.length > 0, outcome: 'retry' });
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }
        const failed = { ...error, providerLabel: provider.label };
        const reason = providerFailureMessage(failed);
        providerLog(requestId, id, model, start, { status: error.status || null, errorCategory: errorCategory(error), retryCount: attempt, fallback: errors.length > 0, outcome: 'failed' });
        errors.push({ provider: id, message: reason, status: error.status || null, category: errorCategory(error), retryAfter: error.retryAfter || null });
        break;
      } finally {
        clearTimeout(timeout);
      }
    }
  }
  const error = new Error('All configured AI providers failed.');
  error.providers = errors;
  throw error;
}

export async function generateWithFallback(messages, selected, { requestId } = {}) {
  const errors = [];
  const ids = providerOrder(selected);
  for (const id of ids) {
    const model = process.env[PROVIDERS[id].model];
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 25000);
      const start = Date.now();
      let delay = null;
      try {
        const result = await requestProvider(id, messages, { signal: controller.signal });
        lastSuccessfulVerification.set(id, new Date().toISOString());
        providerLog(requestId, id, model, start, { status: 200, retryCount: attempt, fallback: errors.length > 0, outcome: 'success' });
        return { ...result, fallbacks: errors };
      } catch (error) {
        delay = attempt === 0 ? retryDelay(error) : null;
        if (delay !== null) {
          providerLog(requestId, id, model, start, { status: error.status || null, errorCategory: errorCategory(error), retryCount: attempt, fallback: errors.length > 0, outcome: 'retry' });
        } else {
          const failed = { ...error, providerLabel: PROVIDERS[id].label };
          providerLog(requestId, id, model, start, { status: error.status || null, errorCategory: errorCategory(error), retryCount: attempt, fallback: errors.length > 0, outcome: 'failed' });
          errors.push({ provider: id, message: providerFailureMessage(failed), status: error.status || null, category: errorCategory(error), retryAfter: error.retryAfter || null });
        }
      } finally {
        clearTimeout(timeout);
      }
      if (delay === null) break;
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  const error = new Error('All configured AI providers failed.');
  error.providers = errors;
  throw error;
}

export async function probeProvider(id, { requestId } = {}) {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    const start = Date.now();
    let delay = null;
    try {
      const result = await requestProvider(id, [{ role: 'user', content: 'Reply with the single word OK.' }], {
        temperature: 0, signal: controller.signal,
      });
      lastSuccessfulVerification.set(id, new Date().toISOString());
      providerLog(requestId, id, result.model, start, { status: 200, retryCount: attempt, fallback: false, outcome: 'verification_success' });
      return { id, model: result.model, available: true };
    } catch (error) {
      delay = attempt === 0 ? retryDelay(error) : null;
      if (delay !== null) {
        providerLog(requestId, id, process.env[PROVIDERS[id]?.model] || null, start, { status: error.status || null, errorCategory: errorCategory(error), retryCount: attempt, fallback: false, outcome: 'verification_retry' });
      } else {
        providerLog(requestId, id, process.env[PROVIDERS[id]?.model] || null, start, { status: error.status || null, errorCategory: errorCategory(error), retryCount: attempt, fallback: false, outcome: 'verification_failed' });
        if (error.name === 'AbortError') {
          const timeoutError = new Error(`${PROVIDERS[id].label} timed out after 25 seconds.`);
          timeoutError.name = 'TimeoutError';
          timeoutError.status = 504;
          throw timeoutError;
        }
        throw error;
      }
    } finally { clearTimeout(timeout); }
    await new Promise(resolve => setTimeout(resolve, delay));
  }
}

export async function probeProviderStream(id) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  let text = '';
  try {
    for await (const delta of requestProviderStream(id, [{ role: 'user', content: 'Reply with the single word OK.' }], { temperature: 0, signal: controller.signal })) {
      text += delta;
      if (text.length > 40) break;
    }
    if (!text.trim()) throw new Error(`${PROVIDERS[id].label} returned no streamed text.`);
    lastSuccessfulVerification.set(id, new Date().toISOString());
    return { id, model: process.env[PROVIDERS[id].model], streamingAvailable: true };
  } catch (error) {
    if (error.name === 'AbortError') {
      const timeoutError = new Error(`${PROVIDERS[id].label} timed out after 25 seconds.`);
      timeoutError.name = 'TimeoutError';
      timeoutError.status = 504;
      throw timeoutError;
    }
    throw error;
  } finally { clearTimeout(timeout); }
}
