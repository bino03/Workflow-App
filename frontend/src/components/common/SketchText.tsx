/**
 * O que a Geist Mono desenha a uma coluna (medido: letras com acentos, caixas `─│┌`, `…`, `€`). O resto (`▸`, `◯`, …)
 * vem de outra fonte, com outra largura — o `◯` sai com quase duas —, e as caixas de um esboço desalinham.
 */
const ONE_COLUMN = /[\t\n\r\u0020-\u024F\u2010-\u2027\u20AC\u2500-\u257F]/u;
const TWO_COLUMNS = /\p{Extended_Pictographic}/u;

/**
 * Um esboço em texto (caixas desenhadas, como os do catálogo de estruturas), com cada carácter fora da Geist Mono
 * numa célula de `1ch` (emoji: `2ch`), como faz um terminal. Vai dentro de um `pre.option-preview`.
 */
export function SketchText({ text }: { text: string }) {
  const parts: React.ReactNode[] = [];
  let run = '';
  for (const char of text) {
    if (ONE_COLUMN.test(char)) {
      run += char;
      continue;
    }
    if (run) parts.push(run);
    run = '';
    parts.push(
      <span key={parts.length} className="sketch-cell" style={{ width: TWO_COLUMNS.test(char) ? '2ch' : '1ch' }}>
        {char}
      </span>,
    );
  }
  if (run) parts.push(run);
  return <>{parts}</>;
}
