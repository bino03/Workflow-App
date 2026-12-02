import { useCallback, useEffect, useRef, useState } from 'react';

/**
 * Nada sai da maqueta: sem scripts, sem pedidos à rede, sem formulários; só estilos em linha e imagens `data:`.
 * O HTML vem do vault do Workflow, que também recebe importações da net (ADR 0019) — ADR 0043.
 */
const MOCKUP_CSP = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; form-action 'none'";

function documentOf(html: string, css: string | null) {
  return [
    '<!doctype html><html lang="pt"><head><meta charset="utf-8">',
    `<meta http-equiv="Content-Security-Policy" content="${MOCKUP_CSP}">`,
    // O mesmo esquema da app (só escura): com outro, o browser pinta o fundo do iframe de branco opaco — à volta da
    // maqueta de telemóvel, que é mais estreita que o cartão. As cores da maqueta são todas do _maqueta.css.
    '<meta name="color-scheme" content="dark">',
    '<style>html,body{margin:0;background:transparent;overflow:hidden}</style>',
    css ? `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>` : '',
    '</head><body>',
    html,
    '</body></html>',
  ].join('');
}

type StructureMockupProps = {
  html: string;
  css: string | null;
  /** Para leitores de ecrã: o que a maqueta mostra ("Maqueta: Menu lateral"). */
  title: string;
};

/**
 * Uma maqueta do catálogo de estruturas num iframe isolado (ADR 0043): `sandbox` **sem `allow-scripts`** — o HTML
 * nunca corre código —, com `allow-same-origin` só para a app medir a altura do conteúdo (a maqueta de telemóvel é
 * vertical, as outras 16:10). Os estilos da app e os da maqueta (`_maqueta.css`) não se tocam. Não recebe cliques:
 * quem a mostra decide o que um clique faz.
 */
export function StructureMockup({ html, css, title }: StructureMockupProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  const measure = useCallback(() => {
    const doc = frame.current?.contentDocument;
    if (!doc?.body) return;
    const next = Math.ceil(doc.body.scrollHeight);
    if (next > 0) setHeight(next);
  }, []);

  // A largura muda com a grelha (e o conteúdo com ela, pelo aspect-ratio): voltar a medir.
  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [measure]);

  return (
    <iframe
      ref={frame}
      title={title}
      sandbox="allow-same-origin"
      srcDoc={documentOf(html, css)}
      onLoad={measure}
      tabIndex={-1}
      className="structure-mockup"
      style={height === null ? undefined : { height }}
    />
  );
}
