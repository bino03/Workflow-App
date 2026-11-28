import { type CSSProperties, useEffect } from 'react';
import type { ThemeTokens } from '@/types/library';

/**
 * As variáveis `--pv-*` da pré-visualização de um design (ADR 0040). O CSS do design nunca entra na página: os
 * valores, já validados pelo backend, ficam no `style` de um contentor e os elementos só leem `var(--pv-*)`.
 * Um token em falta é pintado com um neutro da própria app (a paleta marca-o "não definido"). Nunca se deriva.
 */
export function previewVars(tokens: ThemeTokens): CSSProperties {
  const { base, semantic, fonts, radius, shadow } = tokens;
  const vars: Record<string, string> = {
    '--pv-bg': base.bg ?? 'var(--wfa-color-bg)',
    '--pv-surface': base.surface ?? 'var(--wfa-color-surface-1)',
    '--pv-text': base.text ?? 'var(--wfa-color-text-1)',
    '--pv-text-2': base.text2 ?? 'var(--wfa-color-text-3)',
    '--pv-divider': base.divider ?? 'var(--wfa-color-border)',
    '--pv-accent': base.accent ?? 'var(--wfa-color-accent)',
    '--pv-accent-2': base.accent2 ?? 'var(--wfa-color-text-3)',
    '--pv-success': semantic.success ?? 'var(--wfa-color-text-3)',
    '--pv-warning': semantic.warning ?? 'var(--wfa-color-text-3)',
    '--pv-error': semantic.error ?? 'var(--wfa-color-text-3)',
    '--pv-font-heading': fonts.heading ?? fonts.body ?? 'system-ui, sans-serif',
    '--pv-font-body': fonts.body ?? 'system-ui, sans-serif',
    '--pv-font-mono': fonts.mono ?? 'var(--wfa-font-mono)',
    '--pv-radius-sm': radius.sm ?? radius.md ?? 'var(--wfa-radius-sm)',
    '--pv-radius-md': radius.md ?? radius.sm ?? 'var(--wfa-radius-md)',
    '--pv-radius-lg': radius.lg ?? radius.md ?? 'var(--wfa-radius-lg)',
    '--pv-shadow': shadow.sm ?? 'none',
  };
  return vars as CSSProperties;
}

/** A primeira família de uma lista CSS, sem aspas: `"Barlow Condensed", system-ui` → `Barlow Condensed`. */
export function familyName(stack: string | null): string | null {
  const first = stack?.split(',')[0]?.trim().replace(/^["']|["']$/g, '');
  return first || null;
}

const GOOGLE_FONTS = 'https://fonts.googleapis.com/';

/** Junta ao `<head>` a folha do Google Fonts do design, uma vez por URL. Nunca a tira: outra abertura reutiliza-a. */
export function useDesignFont(url: string | null): void {
  useEffect(() => {
    if (!url?.startsWith(GOOGLE_FONTS)) return;
    const already = [...document.querySelectorAll<HTMLLinkElement>('link[data-design-font]')].some((link) => link.href === url);
    if (already) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = url;
    link.dataset.designFont = '';
    document.head.appendChild(link);
  }, [url]);
}
