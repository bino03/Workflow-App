import { useEffect, useRef } from 'react';

type EmptyProjectAnimationProps = {
  projectName: string;
  /** Atalho de "Novo terminal", já formatado — só para a legenda; a animação não tem nenhuma ação. */
  newTerminalHint: string | null;
};

type Point = { x: number; y: number };
type Particle = { x: number; y: number; vx: number; vy: number; tx: number; ty: number; group: number; stiff: number; seed: number };
type Draw = (o: CanvasRenderingContext2D, w: number, h: number) => void;

const MARK_PATH = 'M3 12h6M9 12c4 0 5-6 9-6M9 12h9M9 12c4 0 5 6 9 6';
const HOLD_MS = 3800;
const SCATTER_MS = 900;
/** Alfa de cada grupo de cor (accent, accent-300, accent-500). */
const GROUP_ALPHA = [0.85, 0.85, 0.7];

/** A marca "Em paralelo" (a mesma forma do `ParallelMark`), centrada acima da legenda. */
const drawMark: Draw = (o, w, h) => {
  const s = Math.min((w * 0.62) / 16, (h * 0.5) / 13);
  o.save();
  o.translate(w / 2 - 10.5 * s, h * 0.42 - 12 * s);
  o.scale(s, s);
  o.lineWidth = 1.5;
  o.stroke(new Path2D(MARK_PATH));
  o.restore();
};

/** Três painéis de terminal: moldura, cabeçalho, três linhas e o cursor. */
const drawPanes: Draw = (o, w, h) => {
  const total = Math.min(w * 0.74, 560);
  const gap = total * 0.035;
  const pw = (total - gap * 2) / 3;
  const ph = Math.min(h * 0.46, pw * 1.15);
  const x0 = (w - total) / 2;
  const y0 = h * 0.42 - ph / 2;
  const widths = [
    [0.18, 0.62, 0.4],
    [0.18, 0.48, 0.7],
    [0.18, 0.55, 0.3],
  ];
  o.lineWidth = 2;
  widths.forEach((lines, i) => {
    const px = x0 + i * (pw + gap);
    o.strokeRect(px, y0, pw, ph);
    o.beginPath();
    o.moveTo(px, y0 + ph * 0.13);
    o.lineTo(px + pw, y0 + ph * 0.13);
    o.stroke();
    lines.forEach((lw, k) => o.fillRect(px + pw * 0.1, y0 + ph * (0.28 + k * 0.15), pw * lw, 3));
    o.fillRect(px + pw * 0.1, y0 + ph * 0.75, pw * 0.07, ph * 0.09);
  });
};

/** O prompt `>_` em Geist Mono. */
const drawPrompt: Draw = (o, w, h) => {
  o.font = `600 ${Math.min(h * 0.42, w * 0.26)}px 'Geist Mono', monospace`;
  o.textAlign = 'center';
  o.textBaseline = 'middle';
  o.fillText('>_', w / 2, h * 0.42);
};

const SHAPES: Draw[] = [drawMark, drawPanes, drawPrompt];

const rnd = (a: number, b: number) => a + Math.random() * (b - a);

/** Desenha a forma num canvas fora do ecrã e devolve os pontos opacos, baralhados. */
function sampleShape(draw: Draw, w: number, h: number): Point[] {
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
  const step = w > 500 ? 3 : 2.5;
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

function cssToken(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}

/** O hex do token com alfa — o rasto é o fundo a apagar devagar o fotograma anterior. */
function withAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m?.[1] || !m[2] || !m[3]) return hex;
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${alpha})`;
}

/**
 * Animação decorativa do projeto sem terminais (proposta "Montagem", 2026-11-28): ~1000 partículas montam-se,
 * em ciclo, na marca, em três painéis de terminal e no prompt, desfazendo-se em pó entre formas. Não tem ação
 * nenhuma — abrir um terminal é na lateral. Cores dos tokens `--wfa-*`; pausa fora de vista e com o separador
 * escondido; com `prefers-reduced-motion` mostra só a marca montada, parada.
 */
export function EmptyProjectAnimation({ projectName, newTerminalHint }: EmptyProjectAnimationProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const bg = cssToken('--wfa-color-bg');
    const trail = withAlpha(bg, 0.3);
    const colors = [cssToken('--wfa-color-accent'), cssToken('--wfa-accent-300'), cssToken('--wfa-accent-500')];

    let w = 0;
    let h = 0;
    let particles: Particle[] = [];
    let shapes: Point[][] = [];
    let current = 0;
    let clock = 0;
    let scattering = false;
    let raf = 0;
    let last = 0;
    let time = 0;
    let onScreen = true;
    let disposed = false;

    const assign = (k: number) => {
      const pts = shapes[k] ?? [];
      if (pts.length === 0) return;
      particles.forEach((p, i) => {
        const target = pts[i % pts.length] ?? { x: w / 2, y: h / 2 };
        p.tx = target.x + rnd(-0.5, 0.5);
        p.ty = target.y + rnd(-0.5, 0.5);
      });
    };

    const build = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      shapes = SHAPES.map((draw) => sampleShape(draw, w, h));
      const count = Math.min(1400, Math.max(500, Math.round((w * h) / 170)));
      particles = Array.from({ length: count }, (_, i) => ({
        x: rnd(0, w),
        y: rnd(0, h),
        vx: 0,
        vy: 0,
        tx: 0,
        ty: 0,
        group: Math.random() < 0.55 ? 0 : Math.random() < 0.6 ? 1 : 2,
        // Rigidezes diferentes: a forma assenta em ondas, não toda de uma vez.
        stiff: 0.01 + (i % 7) * 0.0016,
        seed: i,
      }));
      current = 0;
      clock = 0;
      scattering = false;
      assign(0);
    };

    const paint = () => {
      ctx.globalCompositeOperation = 'lighter';
      colors.forEach((color, g) => {
        ctx.fillStyle = color;
        ctx.globalAlpha = GROUP_ALPHA[g] ?? 0.8;
        for (const p of particles) if (p.group === g) ctx.fillRect(p.x - 0.7, p.y - 0.7, 1.4, 1.4);
      });
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    };

    const step = (dt: number) => {
      clock += dt;
      if (!scattering && clock > HOLD_MS) {
        scattering = true;
        clock = 0;
        for (const p of particles) {
          const angle = rnd(0, Math.PI * 2);
          const force = rnd(0.6, 2.6);
          p.vx += Math.cos(angle) * force;
          p.vy += Math.sin(angle) * force;
        }
      } else if (scattering && clock > SCATTER_MS) {
        scattering = false;
        clock = 0;
        current = (current + 1) % shapes.length;
        assign(current);
      }
      const k = dt / 16.7;
      for (const p of particles) {
        if (scattering) {
          p.vx = (p.vx + Math.sin(p.y * 0.018 + time * 0.0011) * 0.06 * k) * 0.97;
          p.vy = (p.vy + Math.cos(p.x * 0.016 - time * 0.0009) * 0.06 * k) * 0.97;
        } else {
          p.vx = (p.vx + (p.tx - p.x) * p.stiff * k) * 0.88 + Math.sin(time * 0.002 + p.seed) * 0.01;
          p.vy = (p.vy + (p.ty - p.y) * p.stiff * k) * 0.88 + Math.cos(time * 0.0017 + p.seed) * 0.01;
        }
        p.x += p.vx * k;
        p.y += p.vy * k;
      }
      ctx.fillStyle = trail;
      ctx.fillRect(0, 0, w, h);
      paint();
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(last ? now - last : 16.7, 50);
      last = now;
      time += dt;
      step(dt);
    };

    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    };
    const start = () => {
      if (!raf && onScreen && !document.hidden && !reduce.matches) raf = requestAnimationFrame(loop);
    };
    const restart = () => {
      if (disposed) return;
      stop();
      build();
      if (reduce.matches) {
        for (const p of particles) {
          p.x = p.tx;
          p.y = p.ty;
        }
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, w, h);
        paint();
      } else start();
    };

    const resize = new ResizeObserver(restart);
    const visibility = new IntersectionObserver((entries) => {
      onScreen = entries[0]?.isIntersecting ?? true;
      if (onScreen) start();
      else stop();
    });
    const onVisibility = () => (document.hidden ? stop() : start());

    // O prompt usa a Geist Mono; amostrar antes de a fonte chegar dava a forma na fonte de recurso.
    void document.fonts.load("600 40px 'Geist Mono'").finally(() => {
      if (disposed) return;
      resize.observe(canvas);
      visibility.observe(canvas);
    });
    document.addEventListener('visibilitychange', onVisibility);
    reduce.addEventListener('change', restart);

    return () => {
      disposed = true;
      stop();
      resize.disconnect();
      visibility.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      reduce.removeEventListener('change', restart);
    };
  }, []);

  return (
    <div className="absolute inset-0 bg-bg overflow-hidden" data-empty-project>
      <canvas ref={canvasRef} aria-hidden className="absolute inset-0 w-full h-full block" />
      <div className="absolute inset-x-0 bottom-[12%] flex flex-col items-center gap-1 pointer-events-none px-4 text-center">
        <p className="m-0 text-text-2 text-[13px] font-medium">
          Nenhum terminal em <span className="font-mono text-[12px] text-text-1">{projectName}</span>
        </p>
        <p className="m-0 text-text-3 text-[12px]">Abre um na lateral{newTerminalHint ? ` (${newTerminalHint})` : ''}.</p>
      </div>
    </div>
  );
}
