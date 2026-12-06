'use strict';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// Gemini points are [y, x], integers 0-1000, relative to the screenshot.
// bounds is the area the screenshot covers, in screen DIPs.
function normToDip(point, bounds) {
  if (!Array.isArray(point) || point.length < 2) return null;
  const y = Number(point[0]), x = Number(point[1]);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  return {
    x: Math.round(bounds.x + clamp(x, 0, 1000) / 1000 * bounds.width),
    y: Math.round(bounds.y + clamp(y, 0, 1000) / 1000 * bounds.height)
  };
}

const toLocal = (p, bounds) => ({ x: p.x - bounds.x, y: p.y - bounds.y });

module.exports = { normToDip, toLocal, clamp };
