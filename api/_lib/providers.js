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

export function configuredProviders() {
  return DEFAULT_ORDER.flatMap(id => {
    const provider = PROVIDERS[id];
    const model = process.env[provider.model];
    const key = process.env[provider.key];
    if (!model || !key) return [];
    return [{ id, label: provider.label, model }];
  });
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

export async function generateWithFallback(messages, selected) {
  const errors = [];
  const ids = providerOrder(selected);
  for (const id of ids) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25000);
    try {
      const result = await requestProvider(id, messages, { signal: controller.signal });
      return { ...result, fallbacks: errors };
    } catch (error) {
      const provider = PROVIDERS[id];
      const reason = error.name === 'AbortError'
        ? `${provider.label} timed out after 25 seconds.`
        : safeError(error.message || 'Provider request failed.');
      errors.push({ provider: id, message: reason, status: error.status || null, retryAfter: error.retryAfter || null });
    } finally {
      clearTimeout(timeout);
    }
  }
  const error = new Error('All configured AI providers failed.');
  error.providers = errors;
  throw error;
}

export async function probeProvider(id) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 25000);
  try {
    const result = await requestProvider(id, [{ role: 'user', content: 'Reply with the single word OK.' }], {
      temperature: 0, signal: controller.signal,
    });
    return { id, model: result.model, available: true };
  } catch (error) {
    if (error.name === 'AbortError') throw new Error(`${PROVIDERS[id].label} timed out after 25 seconds.`);
    throw error;
  } finally { clearTimeout(timeout); }
}
