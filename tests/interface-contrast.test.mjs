import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const css = readFileSync(new URL('../src/styles/brand.css', import.meta.url), 'utf8');
const palette = new Map(
  [...css.matchAll(/--brand-([\w-]+):\s*#([\da-f]{6})\s*;/gi)].map(([, name, rgb]) => {
    const [r, g, b] = rgb.match(/../g).map((pair) => {
      const channel = Number.parseInt(pair, 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return [name, 0.2126 * r + 0.7152 * g + 0.0722 * b];
  }),
);

function assertContrast(foreground, background, minimum) {
  const a = palette.get(foreground);
  const b = palette.get(background);
  assert.ok(a !== undefined && b !== undefined, `Missing color in ${foreground} on ${background}`);
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  assert.ok(ratio >= minimum, `${foreground} on ${background} is ${ratio.toFixed(2)}:1`);
}

test('studio text, captions, controls and reverse mastheads retain readable color contrast', () => {
  for (const background of ['surface', 'paper', 'canvas', 'tint']) {
    for (const foreground of ['ink', 'muted', 'red']) {
      assertContrast(foreground, background, 4.5);
    }
  }
  for (const background of ['wine', 'red', 'red-hover']) {
    assertContrast('surface', background, 4.5);
  }
  assertContrast('gold', 'wine', 4.5);
});

test('control edges and keyboard focus colors remain distinct from their surfaces', () => {
  for (const background of ['surface', 'paper', 'tint', 'canvas']) {
    assertContrast('control', background, 3);
    assertContrast('focus', background, 3);
  }
});
