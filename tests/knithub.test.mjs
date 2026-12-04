import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeKnithubUrl } from '../src/lib/knithub.ts';
import { makeProject } from '../src/lib/model.ts';
import { parseProject } from '../src/lib/files.ts';
import { chartPrintDocument } from '../src/lib/print-chart.ts';

const source = 'https://knithub.nl/charts/86c3cel8zyz9ixr';

test('public KnitHub chart links retain the original identifier and lose tracking parameters', () => {
  assert.equal(normalizeKnithubUrl(' ' + source + '/?utm_source=share#preview '), source);
  assert.equal(normalizeKnithubUrl(source), source);
  for (const value of [
    undefined,
    23,
    '',
    'https://knithub.nl/charts',
    'https://knithub.nl/charts/a/b',
    'http://knithub.nl/charts/a',
    'https://knithub.nl.other.com/charts/a',
    'https://other.com/charts/a',
    'https://user@knithub.nl/charts/a',
    'https://knithub.nl:4040/charts/a',
    'javascript:alert(1)',
    'https://knithub.nl/charts/a%2Fedit',
    'https://knithub.nl/charts/foo\\bar',
    '/charts/a',
  ]) {
    assert.equal(normalizeKnithubUrl(value), undefined, 'Rejected ' + value);
  }
});

test('source links round-trip through project files, and older files need no source', () => {
  const project = makeProject();
  assert.deepEqual(parseProject(JSON.stringify(project)), project);
  assert.ok(
    chartPrintDocument({ ...project, knithubUrl: source + '?campaign=x' }).includes(
      `href="${source}"`,
    ),
  );
  assert.equal(
    parseProject(JSON.stringify({ ...project, knithubUrl: source + '?campaign=x' })).knithubUrl,
    source,
  );
  assert.throws(
    () => parseProject(JSON.stringify({ ...project, knithubUrl: 'https://elsewhere.example' })),
    /KnitHub chart link/,
  );
});
