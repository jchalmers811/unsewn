// Generates src/design/tokens.css (CSS custom properties) from src/design/tokens.json (W3C/DTCG).
// Names follow the component library: color.bg.default → --ts-color-bg-default, button.md-height → --ts-button-md-height.
// The `site` group is portfolio-only: site.font-size.caption → --site-font-size-caption.
// References such as "{brand.radius}" become var(--ts-brand-radius), as in the library's build.
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const src = fileURLToPath(new URL('../src/design/tokens.json', import.meta.url));
const out = fileURLToPath(new URL('../src/design/tokens.css', import.meta.url));

const cssName = (pathParts) =>
  pathParts[0] === 'site' ? `--site-${pathParts.slice(1).join('-')}` : `--ts-${pathParts.join('-')}`;

const formatValue = (value) => {
  if (Array.isArray(value)) return value.map((v) => (/\s/.test(v) ? `'${v}'` : v)).join(', ');
  const ref = typeof value === 'string' && value.match(/^\{(.+)\}$/);
  if (ref) return `var(${cssName(ref[1].split('.'))})`;
  return String(value);
};

const tokens = JSON.parse(await readFile(src, 'utf8'));
const defined = new Set();
const references = [];
const lines = [];

const walk = (node, pathParts) => {
  for (const [key, child] of Object.entries(node)) {
    if (key.startsWith('$')) continue;
    if (child && typeof child === 'object' && '$value' in child) {
      const name = cssName([...pathParts, key]);
      defined.add(name);
      const ref = typeof child.$value === 'string' && child.$value.match(/^\{(.+)\}$/);
      if (ref) references.push([name, cssName(ref[1].split('.'))]);
      lines.push(`  ${name}: ${formatValue(child.$value)};`);
    } else if (child && typeof child === 'object') {
      walk(child, [...pathParts, key]);
    }
  }
};

walk(tokens, []);

const broken = references.filter(([, target]) => !defined.has(target));
if (broken.length) {
  throw new Error(`tokens.json has references to tokens that don't exist:\n${broken.map(([n, t]) => `  ${n} → ${t}`).join('\n')}`);
}

await writeFile(
  out,
  `/* Generated from tokens.json by scripts/build-tokens.mjs. Do not edit by hand. */\n:root {\n${lines.join('\n')}\n}\n`,
);
console.log(`tokens: wrote ${lines.length} custom properties`);
