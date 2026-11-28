---
kind: theme
status: draft
applies-when: always
provenance: []
updated: AAAA-MM-DD
---

# <Nome> — Tokens

> Secções fixas: o `/choose-design` e o `/create` copiam-nas por nome. O prefixo das variáveis é sempre
> `--tk-` aqui; no projeto passa a `{{TOKEN_PREFIX}}`.

## 1. Cores base

```css
--tk-color-bg: ;
--tk-color-surface: ;
--tk-color-text: ;
--tk-color-text-2: ;        /* secundário */
--tk-color-divider: ;
--tk-color-accent: ;
--tk-color-accent-2: ;      /* hover / variante */
```

## 2. Escalas

```css
/* --tk-neutral-100 … -900 */
/* --tk-accent-100 … -900 */
```

## 3. Semânticas

```css
--tk-color-success: ;  --tk-color-warning: ;  --tk-color-error: ;  --tk-color-info: ;
```

## 4. Tipografia

- Famílias (+ import, ex.: Google Fonts): títulos / corpo / mono
- Escala: tamanhos e pesos por nível (h1…h6, corpo, pequeno, kicker)

## 5. Espaçamento e raios

```css
/* --tk-space-1 … */
/* --tk-radius-sm / -md / -lg */
```

## 6. Sombras e elevação

```css
--tk-shadow-sm: ;  --tk-shadow-md: ;  --tk-shadow-lg: ;
```

## 7. Movimento

Durações, easing, e o que respeita `prefers-reduced-motion`.

## 8. Classes utilitárias e padrões

Cards, tags, estados de foco, pele da tabela — o que o design define para além dos tokens.

## 9. Espelho por stack

### react-vite-antd — `theme.ts`
```ts
export const theme = { token: { colorPrimary: "", colorError: "", colorSuccess: "", colorWarning: "", borderRadius: 0, fontFamily: "" } };
```

### Tailwind 4 — `@theme`
```css
@theme { --color-accent: var(--tk-color-accent); /* … */ }
```
