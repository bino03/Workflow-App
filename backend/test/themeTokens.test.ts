import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseThemeTokens, safeCssValue } from '../src/library/themeTokens.js';

// Copies of the real Workflow files (2026-11-28): Industry is off the template on purpose (one css block,
// several declarations per line, color-mix, semantics and radius only in the AntD mirror).
const fixture = (name: string) => readFileSync(join(import.meta.dirname, 'fixtures', name), 'utf8');

const css = (body: string) => `# Tokens\n\n\`\`\`css\n${body}\n\`\`\`\n`;

describe('parseThemeTokens', () => {
  it('reads the real Industry tokens.md as it is', () => {
    const tokens = parseThemeTokens(fixture('industry-tokens.md'));
    expect(tokens).not.toBeNull();
    expect(tokens).toMatchObject({
      prefix: 'ind',
      base: {
        bg: '#f2f2f3',
        surface: '#e9e9ea',
        text: '#1d1f20',
        text2: null,
        accent: '#5980a6',
        accent2: '#728fab',
        divider: 'color-mix(in srgb, #1d1f20 16%, transparent)',
      },
      fonts: { heading: '"Barlow Condensed", system-ui, sans-serif', body: '"Barlow", system-ui, sans-serif', mono: null },
      // Not in the CSS: from the AntD mirror. `info` exists nowhere.
      semantic: { success: '#3a7d44', warning: '#a0622b', error: '#b53333', info: null },
      radius: { sm: '0px', md: '0px', lg: '0px' },
    });
    expect(tokens?.neutral).toEqual(['#f5f5f8', '#e7e7ea', '#d4d4d7', '#b7b7ba', '#98989b', '#7a7a7d', '#5d5d60', '#424244', '#2b2b2d']);
    expect(tokens?.accent[0]).toBe('#eef6ff');
    expect(tokens?.accent[8]).toBe('#1d2d3d');
    // The accent-2 scale shares the "accent-" start but is a different token.
    expect(tokens?.accent[4]).toBe('#749dc4');
    expect(tokens?.shadow.md).toMatch(/^0 3px 10px color-mix/);
    expect(tokens?.fontImport).toBe('https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;700&family=Barlow+Condensed:wght@400;600&display=swap');
  });

  it('the empty template has a prefix but no values', () => {
    const tokens = parseThemeTokens(fixture('template-tokens.md'));
    expect(tokens?.prefix).toBe('tk');
    expect(tokens?.base.bg).toBeNull();
    expect(tokens?.neutral.every((v) => v === null)).toBe(true);
    // The template mirror has `colorPrimary: ""` and `borderRadius: 0`.
    expect(tokens?.semantic.error).toBeNull();
    expect(tokens?.radius.md).toBe('0px');
  });

  it('no --<prefix>-color-bg → null', () => {
    expect(parseThemeTokens(css('--x-color-text: #000;'))).toBeNull();
    expect(parseThemeTokens('# no code blocks at all')).toBeNull();
  });

  it('the CSS wins over the mirror; radius from the CSS; alias font names', () => {
    const text = `${css('--a-color-bg: #fff; --a-color-error: #f00; --a-radius-md: 6px; --a-font-display: Inter; --a-font-sans: Roboto;')}\n\`\`\`ts\nexport const theme = { token: { colorError: "#00f", borderRadius: 2 } };\n\`\`\`\n`;
    const tokens = parseThemeTokens(text);
    expect(tokens?.semantic.error).toBe('#f00');
    expect(tokens?.radius).toEqual({ sm: null, md: '6px', lg: null });
    expect(tokens?.fonts).toEqual({ heading: 'Inter', body: 'Roboto', mono: null });
  });

  it('drops unsafe values and non-Google imports; ignores comments', () => {
    const tokens = parseThemeTokens(
      css(
        [
          "@import url('https://evil.example/fonts.css');",
          ':root {',
          '  --b-color-bg: #000;',
          '  --b-color-surface: url(https://evil.example/x.png);',
          '  /* --b-color-text: #123; */',
          '  --b-color-accent: red</style><script>;',
          '}',
        ].join('\n'),
      ),
    );
    expect(tokens?.base).toMatchObject({ bg: '#000', surface: null, text: null, accent: null });
    expect(tokens?.fontImport).toBeNull();
  });

  it('an inline ```css inside a sentence does not open a block', () => {
    const text = `Declare every value in a \`\`\`css block, never in prose.\n\n${css('--d-color-bg: #fff; --d-radius-md: 4px;')}`;
    expect(parseThemeTokens(text)).toMatchObject({ prefix: 'd', base: { bg: '#fff' }, radius: { md: '4px' } });
  });

  it('a mirror value that is not a hex is ignored', () => {
    const text = `${css('--c-color-bg: #fff;')}\n\`\`\`ts\nconst t = { colorError: "token.red" };\n\`\`\`\n`;
    expect(parseThemeTokens(text)?.semantic.error).toBeNull();
  });
});

describe('safeCssValue', () => {
  it.each([
    ['#abc', '#abc'],
    ['  rgb(1, 2, 3)  ', 'rgb(1, 2, 3)'],
    ['"Barlow", sans-serif', '"Barlow", sans-serif'],
    ['', null],
    ['a; b', null],
    ['expression(alert(1))', null],
    ['x'.repeat(201), null],
  ])('%s → %s', (input, expected) => {
    expect(safeCssValue(input)).toBe(expected);
  });
});
