import test from 'node:test';
import assert from 'node:assert/strict';
import { garmentSignature, maxPhotoBytes } from '../src/lib/finished-photo.ts';
import { parseProject } from '../src/lib/files.ts';
import { makeYokeProject } from '../src/lib/yoke-design.ts';
import { removeYarn, ribbingYarn } from '../src/lib/model.ts';

// Two gray pixels encoded by Pillow as a baseline, single-component JPEG.
const base64 =
  '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAIBAREA/8QAFAABAAAAAAAAAAAAAAAAAAAABf/EABQQAQAAAAAAAAAAAAAAAAAAAAD/2gAIAQEAAD8ASf/Z';
const prefix = 'data:image/jpeg;base64,';

test('finished photo survives a portable project and distinguishes visual edits from reading progress', () => {
  const p = makeYokeProject(),
    signature = garmentSignature(p);
  const attached = {
    ...p,
    finishedPhoto: { dataUrl: prefix + base64, caption: 'Blocked yoke after washing', signature },
  };
  assert.deepEqual(parseProject(JSON.stringify(attached)), attached);
  assert.equal(
    garmentSignature({
      ...p,
      id: 'copy',
      name: 'New name',
      readingRow: 3,
      yarns: p.yarns.map((y) => ({ ...y, name: 'New label' })),
    }),
    signature,
  );
  assert.notEqual(
    garmentSignature({ ...p, garment: { ...p.garment, placement: 'hem-cuffs' } }),
    signature,
  );
  assert.notEqual(
    garmentSignature({ ...p, cells: p.cells.map((cell, i) => (i === 0 ? 0 : cell)) }),
    signature,
  );
  assert.notEqual(
    garmentSignature({ ...p, yarns: p.yarns.map((y, i) => (i ? y : { ...y, color: '#89ABCD' })) }),
    signature,
  );
});

test('rejects unsafe image schemes, excessively large payloads, oversized pixel frames, and truncated images', () => {
  const p = makeYokeProject(),
    signature = garmentSignature(p);
  const invalid = [
    'https://example.test/sample.jpg',
    'data:image/svg+xml;base64,PHN2Zy8+',
    prefix + 'PHN2Zy8+',
    prefix + base64.slice(0, -8),
    prefix + 'A'.repeat(4 * Math.ceil((maxPhotoBytes + 10) / 3)),
  ];
  const bytes = Buffer.from(base64, 'base64');
  const frame = bytes.indexOf(Buffer.from([255, 192]));
  bytes.writeUInt16BE(60000, frame + 7);
  invalid.push(prefix + bytes.toString('base64'));
  for (const dataUrl of invalid)
    assert.throws(
      () =>
        parseProject(
          JSON.stringify({ ...p, finishedPhoto: { dataUrl, caption: 'Sleeve', signature } }),
        ),
      /invalid finished sweater photo/,
    );
  for (const caption of ['', 'x'.repeat(181)])
    assert.throws(
      () =>
        parseProject(
          JSON.stringify({ ...p, finishedPhoto: { dataUrl: prefix + base64, caption, signature } }),
        ),
      /invalid finished sweater photo/,
    );
  assert.deepEqual(parseProject(JSON.stringify(p)), p);
});

test('a finished photo follows the visible all-over design independently of swatch and band settings', () => {
  const base = makeYokeProject();
  const project = {
    ...base,
    cells: [0, ...base.cells.slice(1)],
    garment: { ...base.garment, placement: 'all-over' },
  };
  const signature = garmentSignature(project);
  const withPhoto = {
    ...project,
    finishedPhoto: { dataUrl: prefix + base64, caption: 'Completed pullover', signature },
  };
  assert.deepEqual(parseProject(JSON.stringify(withPhoto)), withPhoto);
  assert.notEqual(signature, garmentSignature({ ...project, garment: base.garment }));
  assert.equal(signature, garmentSignature({
    ...project, repeatX: project.repeatX + 1, repeatY: project.repeatY + 1, shape: 'circle',
    cells: project.cells.map(id => id || project.yarns[0].id),
    garment: { ...project.garment, bandRow: project.garment.bandRow + 2, echoTrim: false },
  }));
  assert.notEqual(signature, garmentSignature({
    ...project, garment: { ...project.garment, phase: project.garment.phase + 1 },
  }));
  const direction = project.direction === 'top-down' ? 'bottom-up' : 'top-down';
  assert.notEqual(signature, garmentSignature({ ...project, direction }));
});

test('ribbing follows a saved yarn slot and its visible color in the finished sweater', () => {
  const p = makeYokeProject();
  p.garment.placement = 'all-over';
  const withRib = ribYarn => ({ ...p, garment: { ...p.garment, ribYarn } });
  const [main, contrast] = p.yarns;
  assert.equal(ribbingYarn(p), main);
  assert.equal(garmentSignature(p), garmentSignature(withRib(main.id)));
  for (const choice of [contrast.id, 'pattern']) {
    const design = withRib(choice);
    assert.deepEqual(parseProject(JSON.stringify(design)), design);
    assert.notEqual(garmentSignature(design), garmentSignature(p));
  }
  assert.throws(() => parseProject(JSON.stringify(withRib(0))));
  assert.throws(() => parseProject(JSON.stringify(withRib(9999))));
  const replaced = removeYarn(withRib(contrast.id), contrast.id, main.id);
  assert.equal(ribbingYarn(replaced).id, main.id);
  assert.equal(parseProject(JSON.stringify(replaced)).garment.ribYarn, main.id);
  const removed = removeYarn(withRib(contrast.id), contrast.id);
  assert.equal(ribbingYarn(parseProject(JSON.stringify(removed))).id, main.id);
});
