import type { ThemeTokens } from './library.schemas.js';

/**
 * Reads a design's `tokens.md` into `ThemeTokens` (ADR 0040). Pure: text in, values out, never throws.
 *
 * - Every ```css block counts, sections or not: the only real design (Industry) is one block with several
 *   declarations per line, while the template has numbered sections. Comments are dropped first.
 * - The prefix is the one on the first `--<prefix>-color-bg`; without it there are no tokens (`null`).
 * - Only known suffixes are read; the rest (`accent-2-*`, `space-*`…) is ignored.
 * - Semantics and radius missing from the CSS fall back to fixed keys of the AntD mirror (```ts blocks), read
 *   by regex — never evaluated.
 * - Every value is validated; a rejected value is `null`, as if missing.
 */

const STEPS = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const;
// A fence only counts at the start of a line, as in Markdown: an inline "```css" in a sentence must not open a block.
const FENCE = /^```([A-Za-z]*)[^\n]*\n([\s\S]*?)^```/gm;
const COMMENT = /\/\*[\s\S]*?\*\//g;
const DECLARATION = /--([A-Za-z0-9-]+)\s*:\s*([^;{}]*);/g;
const IMPORT_URL = /@import\s+url\(\s*['"]?([^'")\s]+)['"]?\s*\)/g;
const HEX = /^#[0-9a-fA-F]{3,8}$/;
const MAX_VALUE = 200;

/** A value goes into inline styles in the browser: no rule breaks, no URLs, no at-rules. */
export function safeCssValue(raw: string | undefined): string | null {
  const value = raw?.trim();
  if (!value || value.length > MAX_VALUE) return null;
  if (/[;{}<>\\@]/.test(value)) return null;
  if (/url\s*\(|expression\s*\(|javascript:/i.test(value)) return null;
  return value;
}

function blocks(text: string, langs: readonly string[]): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(FENCE)) {
    if (langs.includes((match[1] ?? '').toLowerCase())) found.push((match[2] ?? '').replace(COMMENT, ''));
  }
  return found;
}

function declarations(css: string): Map<string, string> {
  const vars = new Map<string, string>();
  for (const match of css.matchAll(DECLARATION)) {
    const name = match[1];
    if (name && !vars.has(name)) vars.set(name, match[2] ?? '');
  }
  return vars;
}

function googleFontsUrl(css: string): string | null {
  for (const match of css.matchAll(IMPORT_URL)) {
    try {
      const url = new URL(match[1] ?? '');
      if (url.protocol === 'https:' && url.hostname === 'fonts.googleapis.com') return url.href;
    } catch {
      // Not a URL — try the next @import.
    }
  }
  return null;
}

/** `colorError: "#b53333"` in the AntD mirror — a hex string or nothing. */
function mirrorColor(ts: string, key: string): string | null {
  const match = new RegExp(`\\b${key}\\s*:\\s*["']([^"']+)["']`).exec(ts);
  const value = match?.[1]?.trim();
  return value && HEX.test(value) ? value : null;
}

function mirrorRadius(ts: string): string | null {
  const match = /\bborderRadius\s*:\s*(\d{1,3}(?:\.\d+)?)\b/.exec(ts);
  return match?.[1] ? `${match[1]}px` : null;
}

export function parseThemeTokens(text: string): ThemeTokens | null {
  const css = blocks(text, ['css']).join('\n');
  const ts = blocks(text, ['ts', 'typescript', 'js', 'javascript']).join('\n');
  const vars = declarations(css);

  const prefix = [...vars.keys()].map((name) => /^(.+)-color-bg$/.exec(name)?.[1]).find(Boolean);
  if (!prefix) return null;

  const get = (...suffixes: string[]) => {
    for (const suffix of suffixes) {
      const value = safeCssValue(vars.get(`${prefix}-${suffix}`));
      if (value) return value;
    }
    return null;
  };

  const radius = { sm: get('radius-sm'), md: get('radius-md'), lg: get('radius-lg') };
  if (!radius.sm && !radius.md && !radius.lg) {
    const fromMirror = mirrorRadius(ts);
    if (fromMirror) Object.assign(radius, { sm: fromMirror, md: fromMirror, lg: fromMirror });
  }

  return {
    prefix,
    base: {
      bg: get('color-bg'),
      surface: get('color-surface'),
      text: get('color-text'),
      text2: get('color-text-2'),
      divider: get('color-divider'),
      accent: get('color-accent'),
      accent2: get('color-accent-2'),
    },
    neutral: STEPS.map((step) => get(`neutral-${step}`)),
    accent: STEPS.map((step) => get(`accent-${step}`)),
    semantic: {
      success: get('color-success') ?? mirrorColor(ts, 'colorSuccess'),
      warning: get('color-warning') ?? mirrorColor(ts, 'colorWarning'),
      error: get('color-error') ?? mirrorColor(ts, 'colorError'),
      info: get('color-info') ?? mirrorColor(ts, 'colorInfo'),
    },
    fonts: { heading: get('font-heading', 'font-display'), body: get('font-body', 'font-sans'), mono: get('font-mono') },
    fontImport: googleFontsUrl(css),
    radius,
    shadow: { sm: get('shadow-sm'), md: get('shadow-md'), lg: get('shadow-lg') },
  };
}
