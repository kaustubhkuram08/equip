/* Shared by the main process (gemini.js) and the pill UI.
   The system prompt forces: "You asked: <transcript>\n\n<answer>". This parses it while it streams. */
(function (root) {
  'use strict';
  var PREFIX = 'you asked:';
  function splitReply(text) {
    var t = String(text || '').replace(/^\s+/, '');
    var m = /^you asked:\s*/i.exec(t);
    if (!m) {
      // Prefix may still be arriving ("You as"), so show nothing yet.
      if (t.length < PREFIX.length && PREFIX.indexOf(t.toLowerCase()) === 0) return { question: '', answer: '', phase: 'question' };
      return { question: '', answer: t, phase: 'answer' };
    }
    var rest = t.slice(m[0].length);
    var s = /\n\s*/.exec(rest);
    if (!s) return { question: rest.trim(), answer: '', phase: 'question' };
    return { question: rest.slice(0, s.index).trim(), answer: rest.slice(s.index + s[0].length), phase: 'answer' };
  }
  var api = { splitReply: splitReply };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.EquipSplit = api;
})(typeof self !== 'undefined' ? self : this);
