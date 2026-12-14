// The model layer: several large models read the same window and the engine
// keeps what they agree on.
//
// Why a panel and not one model: Egyptian sarcasm and reproach are exactly the
// cases where a single model is confidently wrong. Three models that disagree
// are useful information; one model that agrees with itself is not.
//
// Each call sends the message with up to 10 messages before and 10 after, the
// way a human reads a chat. Nothing is sent until the caller passes a key, and
// the caller decides which providers to use.

import { classifyMessage } from './classify.js';
import { LABELS, LEAVES } from './taxonomy/index.js';
import { mergeModelLabels } from './confidence.js';

export const PROVIDERS = {
  gemini: {
    label: 'Gemini',
    endpoint: (model) =>
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    headers: (key) => ({ 'content-type': 'application/json', 'x-goog-api-key': key }),
    body: (model, prompt, temperature) => ({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: { temperature, maxOutputTokens: 1024, responseMimeType: 'application/json' },
    }),
    parse: (json) => json?.candidates?.[0]?.content?.parts?.map((p) => p.text).join('') || '',
    defaultModel: 'gemini-2.5-flash',
  },
  groq: {
    label: 'Groq',
    endpoint: () => 'https://api.groq.com/openai/v1/chat/completions',
    headers: (key) => ({ 'content-type': 'application/json', authorization: `Bearer ${key}` }),
    body: (model, prompt, temperature) => ({
      model,
      temperature,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
    }),
    parse: (json) => json?.choices?.[0]?.message?.content || '',
    defaultModel: 'llama-3.3-70b-versatile',
  },
  openrouter: {
    label: 'OpenRouter',
    endpoint: () => 'https://openrouter.ai/api/v1/chat/completions',
    headers: (key) => ({ 'content-type': 'application/json', authorization: `Bearer ${key}` }),
    body: (model, prompt, temperature) => ({
      model,
      temperature,
      messages: [{ role: 'user', content: prompt }],
    }),
    parse: (json) => json?.choices?.[0]?.message?.content || '',
    defaultModel: 'openai/gpt-4o-mini',
  },
  mistral: {
    label: 'Mistral',
    endpoint: () => 'https://api.mistral.ai/v1/chat/completions',
    headers: (key) => ({ 'content-type': 'application/json', authorization: `Bearer ${key}` }),
    body: (model, prompt, temperature) => ({
      model,
      temperature,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
    }),
    parse: (json) => json?.choices?.[0]?.message?.content || '',
    defaultModel: 'mistral-small-latest',
  },
  openai: {
    label: 'OpenAI',
    endpoint: () => 'https://api.openai.com/v1/chat/completions',
    headers: (key) => ({ 'content-type': 'application/json', authorization: `Bearer ${key}` }),
    body: (model, prompt, temperature) => ({
      model,
      temperature,
      messages: [{ role: 'user', content: prompt }],
      response_format: { type: 'json_object' },
    }),
    parse: (json) => json?.choices?.[0]?.message?.content || '',
    defaultModel: 'gpt-4o-mini',
  },
};

export function candidatesFor(text, limit = 48) {
  const local = classifyMessage(text);
  const out = new Map();
  for (const l of local.labels) out.set(l.id, l.name);
  for (const l of local.labels) {
    // siblings of a fired label are plausible alternatives, and they teach the
    // model the level of detail we want
    const parent = LABELS.get(l.id)?.parent;
    for (const leaf of LEAVES) {
      if (leaf.parent === parent && out.size < limit) out.set(leaf.id, leaf.name);
    }
  }
  for (const leaf of LEAVES) {
    if (out.size >= limit) break;
    if (leaf.sensitive) continue;
    if (leaf.name.length <= 6) out.set(leaf.id, leaf.name);
  }
  return [...out.entries()].map(([id, name]) => ({ id, name }));
}

export function buildWindowPrompt(messages, index, { before = 10, after = 10 } = {}) {
  const start = Math.max(0, index - before);
  const end = Math.min(messages.length - 1, index + after);
  const lines = [];
  for (let i = start; i <= end; i++) {
    const m = messages[i];
    const mark = i === index ? '>>' : '  ';
    lines.push(`${mark} ${m.author}: ${String(m.text || '').replace(/\s+/g, ' ').slice(0, 300)}`);
  }
  const target = messages[index];
  const cands = candidatesFor(target.text || '');
  return `انت محلل محادثات مصرية. اقرأ السياق كله (الرسالة المطلوبة معلّمة بـ >>) وبعدين صنّف الرسالة المطلوبة.

قواعد:
- الرسالة ممكن يكون ليها أكتر من معنى؛ متختارش معنى واحد لو فيه أكتر.
- ركّز على اللي بيتقال بين السطور: السخرية، التلميح، النفي، الزعل المستتر، التريقة.
- استخدم تصنيفات من القايمة دي بس (id: الاسم):
${cands.map((c) => `${c.id}: ${c.name}`).join('\n')}

المحادثة:
${lines.join('\n')}

رجّع JSON بالشكل ده بالظبط:
{"labels":[{"id":"...","confidence":0.0,"why":"سبب قصير بالمصري"}],"tone":"جملة قصيرة عن نبرة الرسالة في سياقها"}`;
}

export async function callModel(provider, { apiKey, model, prompt, temperature = 0.1, timeoutMs = 45000 } = {}) {
  const p = PROVIDERS[provider];
  if (!p) throw new Error(`unknown provider: ${provider}`);
  if (!apiKey) throw new Error(`${provider}: مفيش مفتاح`);
  const chosen = model || p.defaultModel;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(p.endpoint(chosen), {
      method: 'POST',
      headers: p.headers(apiKey),
      body: JSON.stringify(p.body(chosen, prompt, temperature)),
      signal: controller.signal,
    });
    if (!res.ok) throw new Error(`${provider} ${res.status}`);
    const json = await res.json();
    const text = p.parse(json);
    return { text, model: chosen };
  } finally {
    clearTimeout(timer);
  }
}

function parseLabels(text) {
  if (!text) return null;
  const cleaned = text.replace(/```json|```/g, '').trim();
  let data;
  try {
    data = JSON.parse(cleaned);
  } catch {
    const m = cleaned.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try {
      data = JSON.parse(m[0]);
    } catch {
      return null;
    }
  }
  const labels = Array.isArray(data?.labels) ? data.labels : [];
  return {
    labels: labels
      .filter((l) => l && typeof l.id === 'string' && LABELS.has(l.id))
      .map((l) => ({
        id: l.id,
        name: LABELS.get(l.id).name,
        confidence: Math.max(0, Math.min(1, Number(l.confidence) || 0.5)),
        why: typeof l.why === 'string' ? l.why.slice(0, 200) : '',
      })),
    tone: typeof data?.tone === 'string' ? data.tone.slice(0, 200) : '',
  };
}

// Runs the panel over one message. Every model is tried; failures are reported,
// never hidden, and a message with no successful call keeps its rule labels.
export async function analyzeMessageWithPanel(messages, index, panel, onEvent = () => {}) {
  const prompt = buildWindowPrompt(messages, index);
  const results = [];
  const failed = [];
  for (const entry of panel) {
    onEvent({ type: 'model-start', index, provider: entry.provider, model: entry.model });
    const started = Date.now();
    try {
      const { text, model } = await callModel(entry.provider, {
        apiKey: entry.apiKey,
        model: entry.model,
        prompt,
      });
      const parsed = parseLabels(text);
      if (!parsed) throw new Error('رد مش JSON');
      results.push({ provider: entry.provider, model, labels: parsed.labels, tone: parsed.tone, ms: Date.now() - started });
      onEvent({ type: 'model-done', index, provider: entry.provider, model, labels: parsed.labels.length, ms: Date.now() - started });
    } catch (err) {
      failed.push({ provider: entry.provider, model: entry.model, error: String(err.message || err) });
      onEvent({ type: 'model-failed', index, provider: entry.provider, error: String(err.message || err) });
    }
  }
  return { results, failed };
}

// Merges panel output for one message: a label two models agree on outranks a
// label one model insisted on alone.
export function mergePanel(messages, index, panelResults) {
  const local = classifyMessage(messages[index].text || '');
  const votes = new Map();
  for (const r of panelResults) {
    for (const l of r.labels) {
      const v = votes.get(l.id) || { id: l.id, name: l.name, models: [], confidences: [], why: [] };
      v.models.push(r.model);
      v.confidences.push(l.confidence);
      if (l.why) v.why.push(`${r.model}: ${l.why}`);
      votes.set(l.id, v);
    }
  }
  const modelLabels = [...votes.values()].map((v) => ({
    id: v.id,
    name: v.name,
    confidence: Math.min(0.95, (v.confidences.reduce((a, b) => a + b, 0) / v.confidences.length) + 0.1 * (v.models.length - 1)),
    why: v.why[0] || '',
    models: v.models,
  }));
  return {
    labels: mergeModelLabels(local.labels, modelLabels),
    agreement: modelLabels.filter((l) => l.models.length > 1).map((l) => l.id),
    modelOnly: modelLabels.filter((l) => !local.labels.some((x) => x.id === l.id)).map((l) => l.id),
  };
}
