// Build-time Open Graph image generator (1200×630 PNG) using Satori + resvg-wasm.
//
// Pure flat Swiss typographic composition in hgh.dev's Zinc + Blue + JetBrains
// Mono identity: no glowing blobs, no top bars, no decorative boxes — just
// crisp hierarchy, calm negative space, and high legibility at preview scale.

import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import satori from 'satori';
import { initWasm, Resvg } from '@resvg/resvg-wasm';

const require = createRequire(import.meta.url);

let ready;
let fonts;

async function ensureReady() {
  if (ready) return ready;
  ready = (async () => {
    const wasmPath = require.resolve('@resvg/resvg-wasm/index_bg.wasm');
    await initWasm(readFileSync(wasmPath));
    const regular = readFileSync(
      require.resolve('@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff'),
    );
    const bold = readFileSync(
      require.resolve('@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff'),
    );
    fonts = [
      { name: 'JetBrains Mono', data: regular, weight: 400, style: 'normal' },
      { name: 'JetBrains Mono', data: bold, weight: 700, style: 'normal' },
    ];
  })();
  return ready;
}

const el = (type, style, children, extra = {}) => ({
  type,
  props: {
    ...extra,
    style,
    ...(children !== undefined ? { children } : {}),
  },
});

const clampText = (text, max) => {
  const clean = String(text || '')
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= max) return clean;
  const sliced = clean.slice(0, max - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = lastSpace > max * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${trimmed.trimEnd()}…`;
};

/**
 * Render a clean, flat 1200×630 Swiss typographic OG card as a PNG Buffer.
 */
export async function renderOgImage({
  path = '',
  title,
  description,
  host = 'hgh.dev',
  handle = 'hambn',
  author = 'hamed ghasempour',
  kicker = '',
  byline = '',
}) {
  await ensureReady();
  const headline = clampText(title, 58);
  const summary = clampText(description, 185);
  const cleanPath = String(path || '')
    .replace(/^\/+|\/+$/g, '')
    .trim();
  const isHome = !cleanPath;
  const titleSize = headline.length > 34 ? 52 : headline.length > 20 ? 62 : 72;

  const tree = el(
    'div',
    {
      width: '100%',
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'space-between',
      backgroundColor: '#09090b',
      color: '#fafafa',
      fontFamily: 'JetBrains Mono',
      padding: '80px 92px 84px',
      boxSizing: 'border-box',
    },
    [
      // Quiet top row: understated domain/route on left, optional date on right
      el(
        'div',
        {
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          width: '100%',
          fontSize: '21px',
          letterSpacing: '-0.01em',
        },
        [
          el('div', { display: 'flex', alignItems: 'center', gap: '8px' }, [
            el('span', { color: '#a1a1aa', fontWeight: 400 }, host),
            ...(cleanPath
              ? [el('span', { color: '#3f3f46' }, '/'), el('span', { color: '#71717a' }, cleanPath)]
              : []),
          ]),
          kicker ? el('span', { color: '#52525b', fontSize: '20px' }, kicker) : null,
        ].filter(Boolean),
      ),

      // Calm negative space naturally separates top header from bottom focal block.
      el(
        'div',
        {
          display: 'flex',
          flexDirection: 'column',
          gap: '22px',
          width: '100%',
        },
        [
          el(
            'div',
            {
              fontSize: `${titleSize}px`,
              fontWeight: 700,
              lineHeight: 1.08,
              letterSpacing: '-0.04em',
              color: '#fafafa',
              maxWidth: '980px',
            },
            headline,
          ),
          summary
            ? el(
                'div',
                {
                  fontSize: '24px',
                  fontWeight: 400,
                  lineHeight: 1.5,
                  letterSpacing: '-0.01em',
                  color: '#a1a1aa',
                  maxWidth: '960px',
                },
                summary,
              )
            : null,
          el(
            'div',
            {
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              marginTop: '14px',
              fontSize: '20px',
            },
            isHome
              ? [
                  el('span', { color: '#3b82f6', fontWeight: 700 }, `@${handle}`),
                  ...(byline
                    ? [
                        el('span', { color: '#3f3f46' }, '·'),
                        el('span', { color: '#71717a' }, byline),
                      ]
                    : []),
                ]
              : [
                  el('span', { color: '#d4d4d8', fontWeight: 400 }, author),
                  el('span', { color: '#3f3f46' }, '·'),
                  el('span', { color: '#3b82f6', fontWeight: 700 }, `@${handle}`),
                  ...(byline
                    ? [
                        el('span', { color: '#3f3f46' }, '·'),
                        el('span', { color: '#71717a' }, byline),
                      ]
                    : []),
                ],
          ),
        ].filter(Boolean),
      ),
    ],
  );

  const svg = await satori(tree, { width: 1200, height: 630, fonts });
  const png = new Resvg(svg, { fitTo: { mode: 'width', value: 1200 } }).render().asPng();
  return Buffer.from(png);
}
