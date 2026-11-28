---
kind: frontend
status: proven
applies-when: has-frontend
provenance: [Worksite]
updated: 2026-09-27
---

# Tema "Industry" (blueprint)

O sistema visual de um back-office real: steel-blue, tipografia Barlow, cantos quadrados, bordas
hairline, marcas "+" de registo nos cantos dos cards. Substituiu uma paleta terracotta herdada; a
migração ficou completa e documentada.

No projeto gerado, o prefixo `--ind-` é substituído por `{{TOKEN_PREFIX}}`.

## Tokens (valores reais)

```css
@import "tailwindcss";
@import url('https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;700&family=Barlow+Condensed:wght@400;600&display=swap');

:root {
  /* Base */
  --ind-color-bg: #f2f2f3;
  --ind-color-surface: #e9e9ea;
  --ind-color-text: #1d1f20;
  --ind-color-accent: #5980a6;     /* steel-blue */
  --ind-color-accent-2: #728fab;
  --ind-color-divider: color-mix(in srgb, #1d1f20 16%, transparent);

  /* Neutros */
  --ind-neutral-100: #f5f5f8;  --ind-neutral-200: #e7e7ea;  --ind-neutral-300: #d4d4d7;
  --ind-neutral-400: #b7b7ba;  --ind-neutral-500: #98989b;  --ind-neutral-600: #7a7a7d;
  --ind-neutral-700: #5d5d60;  --ind-neutral-800: #424244;  --ind-neutral-900: #2b2b2d;

  /* Acento */
  --ind-accent-100: #eef6ff;  --ind-accent-200: #d6ebff;  --ind-accent-300: #b5d9fd;
  --ind-accent-400: #94bce3;  --ind-accent-500: #749dc4;  --ind-accent-600: #597ea3;
  --ind-accent-700: #416180;  --ind-accent-800: #2c455d;  --ind-accent-900: #1d2d3d;

  /* Acento 2 */
  --ind-accent-2-100: #eef6ff;  --ind-accent-2-200: #d6ebff;  --ind-accent-2-300: #bdd8f2;
  --ind-accent-2-400: #9ebbd8;  --ind-accent-2-500: #7e9cb8;  --ind-accent-2-600: #627d98;
  --ind-accent-2-700: #486077;  --ind-accent-2-800: #314457;  --ind-accent-2-900: #1f2d3a;

  /* Tipografia */
  --ind-font-heading: "Barlow Condensed", system-ui, sans-serif;
  --ind-font-body: "Barlow", system-ui, sans-serif;

  /* Espaçamento (múltiplos de 3.4px) */
  --ind-space-1: 3.4px;   --ind-space-2: 6.8px;   --ind-space-3: 10.2px;
  --ind-space-4: 13.6px;  --ind-space-6: 20.4px;  --ind-space-8: 27.2px;

  /* Sombras */
  --ind-shadow-sm: 0 1px 2px color-mix(in srgb, #2b2b2d 14%, transparent);
  --ind-shadow-md: 0 3px 10px color-mix(in srgb, #2b2b2d 16%, transparent);
  --ind-shadow-lg: 0 12px 32px color-mix(in srgb, #2b2b2d 22%, transparent);
}

body { font-family: var(--ind-font-body); }
h1, h2, h3, h4, h5, h6 { font-family: var(--ind-font-heading); font-weight: 600; }

.ind-card-kicker { font-size: 10px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--ind-color-accent); }
.ind-card-title  { font-family: var(--ind-font-heading); font-weight: 600; font-size: 17px; line-height: 1.2; }
.ind-card-body   { margin: 0; font-size: 13px; opacity: 0.8; }
```

> O layout usa `padding: 27.2px 20.4px` no `<main>` (`--ind-space-8` / `--ind-space-6`) — as
> páginas não repetem padding.

## Espelho no tema da biblioteca de componentes (Ant Design)

```ts
// theme.ts
export const theme = {
  token: {
    colorPrimary: "#5980a6",
    colorError: "#b53333",
    colorSuccess: "#3a7d44",
    colorWarning: "#a0622b",
    borderRadius: 0,               // cantos quadrados, forçados globalmente
    fontFamily: '"Barlow", sans-serif',
  },
};
```

## Classes utilitárias

`.ind-card`, `.ind-card-body`, `.ind-card-title`, `.ind-card-kicker`, `.ind-card-meta`,
`.ind-tag` (+ `-accent`, `-accent-2`, `-neutral`, `-outline`), `.ind-elev-sm/md/lg`, `.ind-hatch`,
`.ind-blueprint`, `.ind-corner` (marcas de registo nos cantos).

## Pele global da tabela

Fundo transparente; cabeçalhos em maiúsculas 11px com `letter-spacing: .08em` a 60% do texto;
linhas separadas por hairline a 8%; hover a 4%. Definida uma vez no CSS global, nunca por ficheiro.

## Relacionado

[[../README]] · [[tokens-and-colors]]
