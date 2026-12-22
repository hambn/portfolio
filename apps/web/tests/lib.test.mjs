import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { buildBlogIndex } from '../scripts/blog-index.mjs';
import { nearest } from '../src/lib/nearest.js';
import { skillGroups, skillList } from '../src/lib/skills.js';
import { buildVCard } from '../src/lib/vcard.js';
import { foldAt } from '../src/pages/links/islandShape.js';
import { tintOf } from '../src/hooks/useArtTint.js';

// Reaches lib/api.js, which reads import.meta.env, so it is bundled first.
async function loadCardSummary() {
  const result = await build({
    entryPoints: [fileURLToPath(new URL('../src/pages/links/cardSummary.js', import.meta.url))],
    bundle: true,
    write: false,
    format: 'esm',
    define: { 'import.meta.env': '{"BASE_URL":"/"}' },
  });
  const code = Buffer.from(result.outputFiles[0].text).toString('base64');
  return import(`data:text/javascript;base64,${code}`);
}

test('nearest suggests a close name and stays quiet otherwise', () => {
  const pages = ['projects', 'blog', 'links', 'resume'];
  assert.equal(nearest('porjects', pages), 'projects');
  assert.equal(nearest('BLOGS', pages), 'blog');
  assert.equal(nearest('res', pages), 'resume');
  assert.equal(nearest('zzzzzz', pages), null);
  assert.equal(nearest('', pages), null);
});

test('skills read by area, as a plain list, and when missing', () => {
  const skills = { systems: ['linux'], empty: [], delivery: ['git', 'ansible'] };
  assert.deepEqual(
    skillGroups(skills).map((group) => group.label),
    ['systems', 'delivery'],
  );
  assert.deepEqual(skillList(skills), ['linux', 'git', 'ansible']);
  assert.deepEqual(skillList(['linux']), ['linux']);
  assert.deepEqual(skillList(undefined), []);
});

test('the contact card escapes text and leaves out what is not set', () => {
  const card = buildVCard({
    profile: { name: 'ada king lovelace', title: 'ops; infra, tools' },
    links: { email: { address: 'ada@example.com' } },
    services: [
      { slug: 'github', handle: 'ada', url: 'https://github.com/ada' },
      { slug: 'email', handle: 'ada', url: 'mailto:ada@example.com' },
    ],
    site: 'https://example.com',
  });
  const lines = card.split('\r\n');
  assert.equal(lines[0], 'BEGIN:VCARD');
  assert.ok(lines.includes('N:King Lovelace;Ada;;;'));
  assert.ok(lines.includes('FN:Ada King Lovelace'));
  assert.ok(lines.includes('TITLE:ops\\; infra\\, tools'));
  assert.ok(lines.includes('X-SOCIALPROFILE;TYPE=github;X-USER=ada:https://github.com/ada'));
  assert.ok(!card.includes('NICKNAME'));
  assert.ok(!card.includes('mailto:'));
  assert.ok(card.endsWith('END:VCARD\r\n'));
});

test('a card summary says one live thing, and nothing for malformed data', async () => {
  const { summarize } = await loadCardSummary();
  assert.deepEqual(summarize('gh', { public_repos: 8 }, { total: { lastYear: 1204 } }), {
    text: '1,204 contributions',
  });
  assert.deepEqual(summarize('gh', { public_repos: 1 }, null), { text: '1 repo' });
  assert.deepEqual(summarize('dc', { status: 'idle', activities: [{ type: 4, name: 'Custom' }] }), {
    text: 'idle',
    dot: 'idle',
  });
  assert.equal(summarize('st', { currentGame: 'Factorio' }).text, 'playing Factorio');
  for (const id of ['dc', 'x', 'gh', 'gl', 'li', 'sp', 'st', 'em']) {
    for (const data of [null, undefined, {}, 'oops', { items: 3, recent: 'no', activities: {} }]) {
      assert.equal(summarize(id, data, data), null, `${id} with ${JSON.stringify(data)}`);
    }
  }
});

test('post search text is what a reader sees, without the Markdown', () => {
  const dir = mkdtempSync(join(tmpdir(), 'blog-index-'));
  try {
    writeFileSync(
      join(dir, 'one.md'),
      '---\ntitle: One\ndate: 2026-01-01\n---\n\n## Set *up*\n\nRead [the docs](https://example.com) for `kube_proxy`.\n\n```sh\nkubectl get pods\n```\n',
    );
    const search = JSON.parse(buildBlogIndex(dir).search);
    assert.equal(Object.values(search)[0], 'set up read the docs for kube_proxy. kubectl get pods');
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test('an album cover gives one colour, dark enough for white text', () => {
  const pixels = (...colours) => colours.flatMap((rgb) => [...rgb, 255]);
  const channels = (tint) => tint.match(/\d+/g).map(Number);
  assert.equal(tintOf([]), null);
  assert.equal(tintOf(pixels([0, 0, 0])), 'rgb(0 0 0)');
  // One vivid pixel outweighs the greys around it.
  const [red, green, blue] = channels(
    tintOf(pixels([128, 128, 128], [128, 128, 128], [230, 20, 20])),
  );
  assert.ok(red > green * 1.5 && red > blue * 1.5);
  // White is brought down until white text reads on it at 4.5:1.
  const linear = channels(tintOf(pixels([255, 255, 255])))[0] / 255;
  assert.ok(1.05 / (linear ** 2.2 + 0.05) > 4.5);
});

test('the jump bar folds in even steps from one layout to the other', () => {
  const open = { left: 0, width: 700, height: 120 };
  const strip = { left: 155, width: 390, height: 40 };
  const box = ({ left, width, height }) => ({ left, width, height });
  assert.deepEqual(box(foldAt(0, open, strip)), open);
  assert.deepEqual(box(foldAt(1, open, strip)), strip);
  let last = foldAt(0, open, strip);
  for (let i = 1; i <= 50; i++) {
    const next = foldAt(i / 50, open, strip);
    // The height keeps pace with the scroll; nothing else moves in a lurch.
    assert.ok(Math.abs(last.height - next.height - 1.6) < 1e-9);
    assert.ok(next.width <= last.width && last.width - next.width < 15);
    assert.ok(next.words <= last.words && last.words - next.words < 0.1);
    last = next;
  }
});
