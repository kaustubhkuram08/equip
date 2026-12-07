'use strict';
const { splitReply } = require('./ui/split');

function systemPrompt(control) {
  return [
    'You are Equip Ask, a quick helper inside a desktop launcher.',
    'The user spoke a request out loud (the audio) and you can see one screenshot of their screen.',
    'Reply in exactly this shape:',
    'MODE: answer',
    'You asked: <their request, transcribed on one short line>',
    '',
    '<body>',
    'MODE is one of:',
    '- answer: they want information. Body = one to three short sentences of plain text, no markdown.',
    '- show: they ask where something is or how to find it ("where is", "show me", "point to"). Body = ONE numbered step naming what to point at, like "1. Point to the Export button".',
    '- do: they ask you to do something on the screen ("export this", "open", "click", "type", "run"). Body = a numbered plan of 2 to 8 short steps, each starting with a verb, like "1. Click Export". Only steps that are needed. For a value to set, put the value in the step ("2. Set Zoom to 10"). For a message to send, put the exact message in quotes inside the step ("3. Type \"Running 10 min late\" and send it"), one step per message, and use the words the user gave you.',
    control
      ? 'CONTROL is on: you may use do.'
      : 'CONTROL is off: never use do. For anything they want done, use show and give ONE numbered step pointing at the first thing they would click.',
    'Point at things by what they say or look like, never by pixel positions.',
    'If the audio is silent or unclear, use MODE: answer, write "You asked: (could not hear a question)" and ask them to try again.',
    'Earlier turns, if any, are the last few questions and answers: use them for follow-ups.'
  ].join('\n');
}
const SYSTEM = systemPrompt(false);

const b64 = (x) => Buffer.from(x).toString('base64');

function buildRequest({ wav, jpeg, history, control }) {
  const contents = [];
  (history || []).forEach((h) => {
    contents.push({ role: 'user', parts: [{ text: h.q }] });
    contents.push({ role: 'model', parts: [{ text: h.a }] });
  });
  const parts = [];
  if (wav) parts.push({ inlineData: { mimeType: 'audio/wav', data: b64(wav) } });
  if (jpeg) parts.push({ inlineData: { mimeType: 'image/jpeg', data: b64(jpeg) } });
  parts.push({ text: 'Answer the spoken question using the screenshot.' });
  contents.push({ role: 'user', parts });
  return {
    systemInstruction: { parts: [{ text: systemPrompt(!!control) }] },
    contents,
    generationConfig: { temperature: 0.4, maxOutputTokens: 1500 }
  };
}

function friendlyError(status, body) {
  const text = String(body || '');
  let code = 'unknown', friendly = 'Something went wrong. Try again in a moment.';
  if (status === 400 && /API_KEY_INVALID|API key not valid/i.test(text)) { code = 'bad-key'; friendly = "That API key isn't valid. Check it in the tray menu: Set Gemini API key."; }
  else if (status === 401 || status === 403) { code = 'bad-key'; friendly = 'Google rejected this key. Check it, and that the Gemini API is enabled for it.'; }
  else if (status === 404) { code = 'model'; friendly = "Google doesn't know that model name. Change \"model\" in ask-config.json."; }
  else if (status === 429) { code = 'rate'; friendly = 'Gemini is rate limiting this key. Wait a minute and try again.'; }
  else if (status >= 500) { code = 'server'; friendly = 'Gemini is having a moment. Try again shortly.'; }
  else if (status === 400) { code = 'bad-request'; friendly = 'Gemini could not use that request. Try again.'; }
  const e = new Error(`Gemini ${status}: ${text.slice(0, 300)}`);
  e.code = code; e.friendly = friendly; e.status = status;
  return e;
}

// Aborts when the caller's signal fires OR after ms, so a stalled request can never hang the app.
function withTimeout(signal, ms) {
  const t = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, t]) : t;
}
function timeoutError() {
  const e = new Error('Gemini timed out');
  e.code = 'timeout'; e.friendly = 'Gemini took too long to answer. Check your connection, then try again.';
  return e;
}
const isTimeout = (err) => err && (err.name === 'TimeoutError' || (err.cause && err.cause.name === 'TimeoutError'));

function offlineError(cause) {
  const e = new Error('Network error: ' + (cause && cause.message));
  e.code = 'offline'; e.friendly = "Can't reach Google. Check your connection.";
  return e;
}

// Server-sent events arrive in arbitrary chunks (cut mid-line, CRLF or LF). Buffer until a blank line.
function createSSEParser(onData) {
  let buf = '';
  function handle(block) {
    const data = block.split('\n').filter((l) => l.startsWith('data:')).map((l) => l.slice(5).replace(/^ /, '')).join('\n');
    if (!data || data === '[DONE]') return;
    try { onData(JSON.parse(data)); } catch (_) { /* ignore a malformed event */ }
  }
  return {
    push(chunk) {
      buf = (buf + chunk).replace(/\r\n/g, '\n');
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) { const block = buf.slice(0, i); buf = buf.slice(i + 2); handle(block); }
    },
    flush() { if (buf.trim()) handle(buf); buf = ''; }
  };
}

function textOf(evt) {
  const parts = evt && evt.candidates && evt.candidates[0] && evt.candidates[0].content && evt.candidates[0].content.parts;
  return (parts || []).filter((p) => p.text && !p.thought).map((p) => p.text).join('');
}

async function askGeminiStream({ apiKey, model, wav, jpeg, history, control, onText, signal, fetchImpl }) {
  const f = fetchImpl || fetch;
  const url = `${baseUrl()}/v1beta/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`;
  let res;
  try {
    res = await f(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(buildRequest({ wav, jpeg, history, control })),
      signal: withTimeout(signal, 60000)
    });
  } catch (err) {
    if (signal && signal.aborted) throw err;
    throw isTimeout(err) ? timeoutError() : offlineError(err);
  }
  if (!res.ok) throw friendlyError(res.status, await res.text().catch(() => ''));

  let full = '', blocked = null;
  const parser = createSSEParser((evt) => {
    if (evt.promptFeedback && evt.promptFeedback.blockReason) blocked = evt.promptFeedback.blockReason;
    const t = textOf(evt);
    if (t) { full += t; if (onText) onText(full); }
  });
  const reader = res.body.getReader(), dec = new TextDecoder();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      parser.push(dec.decode(value, { stream: true }));
    }
    parser.push(dec.decode());
    parser.flush();
  } catch (err) {
    if (signal && signal.aborted) throw err;
    throw offlineError(err);
  }
  if (!full) {
    const e = new Error('Empty reply' + (blocked ? ' (' + blocked + ')' : ''));
    e.code = 'empty';
    e.friendly = blocked ? "Gemini declined to answer that one." : "Gemini sent back nothing. Try asking again.";
    throw e;
  }
  return full;
}

const baseUrl = () => process.env.EQUIP_GEMINI_BASE || 'https://generativelanguage.googleapis.com';

// The reply starts with "MODE: answer|show|do". Returns mode null while that line is still arriving.
function parseHead(text) {
  const t = String(text || '').replace(/^\s+/, '');
  const m = /^mode:\s*(answer|show|do)\b[^\n]*\n?/i.exec(t);
  if (m) return { mode: m[1].toLowerCase(), rest: t.slice(m[0].length) };
  if (!t || 'mode:'.startsWith(t.toLowerCase()) || /^mode:/i.test(t)) return { mode: null, rest: '' };
  return { mode: 'answer', rest: t };            // the model skipped the mode line: treat as a plain answer
}

function parseSteps(answer) {
  return String(answer || '').split('\n')
    .map((l) => /^\s*\d+[.)]\s*(.+?)\s*$/.exec(l)).filter(Boolean).map((m) => m[1]).slice(0, 8);
}

// One non-streaming call that returns JSON text (used for the per-step action decisions).
async function generateJSON({ apiKey, model, system, parts, signal, fetchImpl, maxTokens, timeoutMs }) {
  const f = fetchImpl || fetch;
  const url = `${baseUrl()}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let res;
  try {
    res = await f(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts }],
        generationConfig: { temperature: 0.2, maxOutputTokens: maxTokens || 2048, responseMimeType: 'application/json' }
      }),
      signal: withTimeout(signal, timeoutMs || 30000)
    });
  } catch (err) {
    if (signal && signal.aborted) throw err;
    throw isTimeout(err) ? timeoutError() : offlineError(err);
  }
  if (!res.ok) throw friendlyError(res.status, await res.text().catch(() => ''));
  let data;
  try { data = await res.json(); } catch (err) { if (signal && signal.aborted) throw err; throw isTimeout(err) ? timeoutError() : offlineError(err); }
  const text = textOf(data);
  if (!text) { const e = new Error('Empty reply'); e.code = 'empty'; e.friendly = 'Gemini sent back nothing. Try again.'; throw e; }
  return text;
}


// Text to speech. Returns { pcm: Buffer (16-bit mono), rate }.
async function ttsPCM({ apiKey, model, voice, text, signal, fetchImpl }) {
  const f = fetchImpl || fetch;
  const url = `${baseUrl()}/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  let res;
  try {
    res = await f(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ parts: [{ text }] }],
        generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice || 'Kore' } } } }
      }),
      signal
    });
  } catch (err) { if (signal && signal.aborted) throw err; throw offlineError(err); }
  if (!res.ok) throw friendlyError(res.status, await res.text().catch(() => ''));
  const data = await res.json();
  const part = (((data.candidates || [])[0] || {}).content || {}).parts;
  const inline = (part || []).map((p) => p.inlineData).find((d) => d && d.data);
  if (!inline) { const e = new Error('No audio'); e.code = 'empty'; throw e; }
  const m = /rate=(\d+)/.exec(inline.mimeType || '');
  return { pcm: Buffer.from(inline.data, 'base64'), rate: m ? Number(m[1]) : 24000 };
}

module.exports = { askGeminiStream, generateJSON, ttsPCM, splitReply, parseHead, parseSteps, buildRequest, createSSEParser, friendlyError, systemPrompt, SYSTEM };
