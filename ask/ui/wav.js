/* Float32 mic chunks -> 16 kHz mono 16-bit WAV. Runs in the pill UI and in node tests. */
(function (root) {
  'use strict';
  function merge(chunks) {
    var n = 0, i;
    for (i = 0; i < chunks.length; i++) n += chunks[i].length;
    var out = new Float32Array(n), o = 0;
    for (i = 0; i < chunks.length; i++) { out.set(chunks[i], o); o += chunks[i].length; }
    return out;
  }
  // Averages source samples inside each output sample's window (cheap anti-aliasing for speech).
  function resample(input, inRate, outRate) {
    if (inRate === outRate) return input;
    var ratio = inRate / outRate, n = Math.floor(input.length / ratio), out = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var a = Math.floor(i * ratio), b = Math.min(input.length, Math.max(a + 1, Math.floor((i + 1) * ratio)));
      var sum = 0;
      for (var j = a; j < b; j++) sum += input[j];
      out[i] = sum / (b - a);
    }
    return out;
  }
  function encodeWav(chunks, inRate, outRate) {
    outRate = outRate || 16000;
    var mono = resample(merge(chunks), inRate, outRate);
    var buf = new ArrayBuffer(44 + mono.length * 2), v = new DataView(buf);
    function str(o, s) { for (var i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); }
    str(0, 'RIFF'); v.setUint32(4, 36 + mono.length * 2, true); str(8, 'WAVE');
    str(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, outRate, true); v.setUint32(28, outRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    str(36, 'data'); v.setUint32(40, mono.length * 2, true);
    for (var i = 0; i < mono.length; i++) {
      var s = Math.max(-1, Math.min(1, mono[i]));
      v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Uint8Array(buf);
  }
  var api = { encodeWav: encodeWav, resample: resample, merge: merge };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EquipWav = api;
})(typeof self !== 'undefined' ? self : this);
