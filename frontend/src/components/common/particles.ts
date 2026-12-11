/** O que as animações de partículas em canvas têm em comum (projeto sem terminais, nenhum projeto, Novo projeto). */

export type Point = { x: number; y: number };
/** Desenha uma forma numa área `w × h`; só o alfa conta, a cor é a máscara. */
export type Draw = (o: CanvasRenderingContext2D, w: number, h: number) => void;

export const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** O valor de um token `--wfa-*`: um canvas não lê variáveis de CSS. */
export function cssToken(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** Desenha a forma num canvas fora do ecrã e devolve os pontos opacos, baralhados. */
export function sampleShape(draw: Draw, w: number, h: number, step = w > 500 ? 3 : 2.5): Point[] {
  const off = document.createElement('canvas');
  off.width = Math.max(1, Math.round(w));
  off.height = Math.max(1, Math.round(h));
  const o = off.getContext('2d');
  if (!o) return [];
  // Máscara fora do ecrã: só o alfa conta, esta cor nunca aparece.
  o.fillStyle = 'white';
  o.strokeStyle = 'white';
  o.lineCap = 'round';
  draw(o, w, h);
  const data = o.getImageData(0, 0, off.width, off.height).data;
  const points: Point[] = [];
  for (let y = 0; y < off.height; y += step) {
    for (let x = 0; x < off.width; x += step) {
      if ((data[(Math.floor(y) * off.width + Math.floor(x)) * 4 + 3] ?? 0) > 110) points.push({ x, y });
    }
  }
  return points
    .map((p) => ({ p, k: Math.random() }))
    .sort((a, b) => a.k - b.k)
    .map(({ p }) => p);
}
