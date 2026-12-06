'use strict';
// Pure-node tests: no Electron, no network. Run with `npm test`.
const assert = require('assert');
const { encodeWav, resample } = require('../ask/ui/wav');
const { splitReply, buildRequest, createSSEParser, friendlyError, askGeminiStream } = require('../ask/gemini');

let passed = 0;
async function t(name, fn) {
  try { await fn(); passed++; console.log('  ok   ' + name); }
  catch (e) { console.error('  FAIL ' + name + '\n       ' + (e && e.stack || e)); process.exitCode = 1; }
}

(async () => {
  console.log('wav');
  await t('header is a valid 16 kHz mono 16-bit PCM WAV', () => {
    const w = encodeWav([new Float32Array(4800).fill(0.5)], 48000, 16000), v = new DataView(w.buffer);
    assert.strictEqual(String.fromCharCode(...w.slice(0, 4)), 'RIFF');
    assert.strictEqual(String.fromCharCode(...w.slice(8, 12)), 'WAVE');
    assert.strictEqual(v.getUint16(20, true), 1);        // PCM
    assert.strictEqual(v.getUint16(22, true), 1);        // mono
    assert.strictEqual(v.getUint32(24, true), 16000);    // sample rate
    assert.strictEqual(v.getUint16(34, true), 16);       // bits
    assert.strictEqual(v.getUint32(40, true), 1600 * 2); // 4800 @48k -> 1600 @16k
    assert.strictEqual(w.length, 44 + 3200);
    assert.ok(Math.abs(v.getInt16(44, true) - 0.5 * 0x7fff) < 2);
  });
  await t('resample keeps length ratio, merges chunks, clips', () => {
    assert.strictEqual(resample(new Float32Array(441), 44100, 16000).length, 160);
    const w = encodeWav([new Float32Array([2, -2]), new Float32Array([0])], 16000, 16000), v = new DataView(w.buffer);
    assert.strictEqual(v.getInt16(44, true), 0x7fff);
    assert.strictEqual(v.getInt16(46, true), -0x8000);
    assert.strictEqual(w.length, 44 + 6);
  });

  console.log('request');
  await t('request carries audio, image, system prompt and history in order', () => {
    const r = buildRequest({ wav: Buffer.from('abc'), jpeg: Buffer.from('xyz'), history: [{ q: 'q1', a: 'a1' }] });
    assert.ok(r.systemInstruction.parts[0].text.includes('You asked:'));
    assert.deepStrictEqual(r.contents.map((c) => c.role), ['user', 'model', 'user']);
    const last = r.contents[2].parts;
    assert.strictEqual(last[0].inlineData.mimeType, 'audio/wav');
    assert.strictEqual(last[0].inlineData.data, Buffer.from('abc').toString('base64'));
    assert.strictEqual(last[1].inlineData.mimeType, 'image/jpeg');
    assert.ok(last[2].text);
  });

  console.log('splitReply');
  await t('splits question and answer, live and complete', () => {
    assert.deepStrictEqual(splitReply('You asked: Why is it grey?\n\nNothing is selected.'), { question: 'Why is it grey?', answer: 'Nothing is selected.', phase: 'answer' });
    assert.deepStrictEqual(splitReply('You asked: Why is'), { question: 'Why is', answer: '', phase: 'question' });
    assert.deepStrictEqual(splitReply('You as'), { question: '', answer: '', phase: 'question' });
    assert.deepStrictEqual(splitReply('  you asked:   hi\n\n'), { question: 'hi', answer: '', phase: 'answer' });
    assert.strictEqual(splitReply('Just an answer').answer, 'Just an answer');
    assert.strictEqual(splitReply('You asked: a\nb\n\nc').answer, 'b\n\nc');
  });

  console.log('sse');
  await t('events cut mid-line, CRLF, and DONE are handled', () => {
    const got = [], p = createSSEParser((o) => got.push(o));
    const ev = (o) => 'data: ' + JSON.stringify(o) + '\r\n\r\n';
    const all = ev({ n: 1 }) + ev({ n: 2 }) + 'data: [DONE]\r\n\r\n' + ev({ n: 3 });
    for (let i = 0; i < all.length; i += 5) p.push(all.slice(i, i + 5)); // 5-char slices cut everything
    p.flush();
    assert.deepStrictEqual(got.map((o) => o.n), [1, 2, 3]);
  });
  await t('a trailing event with no blank line is flushed; junk is ignored', () => {
    const got = [], p = createSSEParser((o) => got.push(o));
    p.push('data: {nope}\n\ndata: {"n":9}');
    p.flush();
    assert.deepStrictEqual(got, [{ n: 9 }]);
  });

  console.log('stream + errors');
  const enc = new TextEncoder();
  const mkFetch = (chunks, status = 200, body = '') => {
    const calls = [];
    const fn = async (url, init) => {
      calls.push({ url, init });
      if (status !== 200) return new Response(body, { status });
      return new Response(new ReadableStream({ start(c) { chunks.forEach((s) => c.enqueue(enc.encode(s))); c.close(); } }), { status: 200 });
    };
    fn.calls = calls; return fn;
  };
  const sse = (text) => 'data: ' + JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }) + '\n\n';

  await t('streams text, builds the right URL and headers', async () => {
    const f = mkFetch([sse('You asked: hi\n\n'), sse('Hello '), sse('there.')]);
    const seen = [];
    const full = await askGeminiStream({ apiKey: 'K', model: 'm-1', wav: Buffer.from('a'), jpeg: Buffer.from('b'), onText: (x) => seen.push(x), fetchImpl: f });
    assert.strictEqual(full, 'You asked: hi\n\nHello there.');
    assert.deepStrictEqual(seen, ['You asked: hi\n\n', 'You asked: hi\n\nHello ', 'You asked: hi\n\nHello there.']);
    assert.strictEqual(f.calls[0].url, 'https://generativelanguage.googleapis.com/v1beta/models/m-1:streamGenerateContent?alt=sse');
    assert.strictEqual(f.calls[0].init.headers['x-goog-api-key'], 'K');
  });
  await t('maps HTTP errors to friendly messages', async () => {
    const run = (status, body) => askGeminiStream({ apiKey: 'K', model: 'm', fetchImpl: mkFetch([], status, body) }).then(() => null, (e) => e);
    assert.strictEqual((await run(400, '{"error":{"details":[{"reason":"API_KEY_INVALID"}]}}')).code, 'bad-key');
    assert.strictEqual((await run(403, '')).code, 'bad-key');
    assert.strictEqual((await run(404, '')).code, 'model');
    assert.strictEqual((await run(429, '')).code, 'rate');
    assert.strictEqual((await run(503, '')).code, 'server');
    assert.ok((await run(429, '')).friendly.length > 10);
    assert.strictEqual(friendlyError(400, 'weird').code, 'bad-request');
  });
  await t('network failure, empty reply and blocked prompt', async () => {
    const off = await askGeminiStream({ apiKey: 'K', model: 'm', fetchImpl: async () => { throw new TypeError('fetch failed'); } }).then(() => null, (e) => e);
    assert.strictEqual(off.code, 'offline');
    const empty = await askGeminiStream({ apiKey: 'K', model: 'm', fetchImpl: mkFetch(['data: {"candidates":[{}]}\n\n']) }).then(() => null, (e) => e);
    assert.strictEqual(empty.code, 'empty');
    const blocked = await askGeminiStream({ apiKey: 'K', model: 'm', fetchImpl: mkFetch(['data: {"promptFeedback":{"blockReason":"SAFETY"}}\n\n']) }).then(() => null, (e) => e);
    assert.strictEqual(blocked.code, 'empty');
    assert.ok(/declined/.test(blocked.friendly));
  });

  console.log('\n' + passed + ' passed' + (process.exitCode ? ', some FAILED' : ''));
})();
