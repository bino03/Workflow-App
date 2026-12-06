import { describe, expect, it } from 'vitest';
import { SUMMARY_MAX, oneLine, summarizeCanvas, summarizeHtml, summarizeMarkdown } from '../src/artifacts/artifactSummary.js';

describe('artifact summaries (ADR 0047)', () => {
  it('a page: the meta description wins, entities decoded', () => {
    expect(summarizeHtml('<meta name="description" content="Comparação de 3 opções &amp; custos"><h1>Outro</h1>')).toBe('Comparação de 3 opções & custos');
    expect(summarizeHtml("<meta content='Ao contrário' name='description'>")).toBe(null);
    expect(summarizeHtml('<meta content="Ao contrário" name="description">')).toBe('Ao contrário');
  });

  it('a page without one: heading and the first real paragraph; scripts and styles say nothing', () => {
    const html = '<script>var p = "<p>não</p>"</script><h1>Plano <em>Q1</em></h1><p>curto</p><p>O plano junta as três frentes do trimestre.</p>';
    expect(summarizeHtml(html)).toBe('Plano Q1 — O plano junta as três frentes do trimestre.');
    expect(summarizeHtml('<div>nada</div>')).toBe(null);
  });

  it('Markdown: front matter description, else heading and first paragraph, without the markup', () => {
    expect(summarizeMarkdown('---\ndescription: "Notas da reunião"\n---\n# X')).toBe('Notas da reunião');
    expect(summarizeMarkdown('# Relatório **semanal**\n\n- um\n\nEste relatório resume o que mudou no [backend](x.md) esta semana.')).toBe(
      'Relatório semanal — Este relatório resume o que mudou no backend esta semana.',
    );
  });

  it('a canvas: description, else the boards in order', () => {
    expect(summarizeCanvas('{"boards":{"B.dc.html":{"title":"Segundo"},"A.dc.html":{}},"order":["A.dc.html","B.dc.html"]}')).toBe('2 quadros: A, Segundo');
    expect(summarizeCanvas('{"boards":{}}')).toBe(null);
    expect(summarizeCanvas('not json')).toBe(null);
  });

  it('long text is cut at a word with an ellipsis', () => {
    const long = oneLine('palavra '.repeat(100))!;
    expect(long.length).toBeLessThanOrEqual(SUMMARY_MAX);
    expect(long.endsWith('palavra…')).toBe(true);
  });
});
