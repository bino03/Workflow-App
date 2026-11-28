import { useEffect, useRef } from "react";

type NoProjectAnimationProps = {
  /** Atalho do seletor de projeto, já formatado — só para a legenda; a animação não tem nenhuma ação. */
  switcherHint: string | null;
};

type Point = [number, number];
type Rgb = [number, number, number];
type Group = "folder" | "frame" | "ambient";
type Particle = {
  group: Group;
  /** Pasta (0-3) de uma partícula `folder`. */
  index: number;
  /** Posição dentro da forma: a partícula k vai sempre para o ponto k da forma seguinte. */
  k: number;
  id: number;
  // Base (sem o balanço), início, controlo e fim da curva em curso.
  bx: number;
  by: number;
  fx: number;
  fy: number;
  cx: number;
  cy: number;
  tx: number;
  ty: number;
  start: number;
  dur: number;
  amp: number;
  ampFrom: number;
  ampTo: number;
  lit: boolean;
  faint: boolean;
  c: Rgb;
  a: number;
  litColor: Rgb;
};

const FOLDER_OUTLINE = 150;
const FOLDER_LABEL = 22;
const PER_FOLDER = FOLDER_OUTLINE + FOLDER_LABEL;
const FRAME = 170;
const AMBIENT = 90;
const SELECTED = 2;
const LABELS = [0.72, 0.5, 0.64, 0.46];

/** Ruído fixo por partícula: uma forma nunca tremeluz entre passos. */
function hash(n: number): number {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

const ease = (u: number) =>
  u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2;

/** n pontos distribuídos pelo comprimento das linhas, com um desvio lateral fixo (a espessura do traço). */
function along(
  runs: Point[][],
  n: number,
  seed: number,
  width: number,
): Point[] {
  const segs: { a: Point; b: Point; len: number; start: number }[] = [];
  let total = 0;
  for (const run of runs) {
    for (let i = 0; i < run.length - 1; i++) {
      const a = run[i];
      const b = run[i + 1];
      if (!a || !b) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len > 0) {
        segs.push({ a, b, len, start: total });
        total += len;
      }
    }
  }
  const out: Point[] = [];
  let s = 0;
  for (let k = 0; k < n; k++) {
    const d = ((k + 0.5) / n) * total;
    while (
      s < segs.length - 1 &&
      (segs[s]?.start ?? 0) + (segs[s]?.len ?? 0) < d
    )
      s++;
    const g = segs[s];
    if (!g) {
      out.push([0, 0]);
      continue;
    }
    const u = (d - g.start) / g.len;
    const dx = (g.b[0] - g.a[0]) / g.len;
    const dy = (g.b[1] - g.a[1]) / g.len;
    const j = (hash(seed + k) - 0.5) * width;
    out.push([
      g.a[0] + dx * g.len * u - dy * j,
      g.a[1] + dy * g.len * u + dx * j,
    ]);
  }
  return out;
}

const closedFolder = (
  x: number,
  y: number,
  w: number,
  h: number,
): Point[][] => [
  [
    [x, y + h],
    [x + w, y + h],
    [x + w, y + h * 0.2],
    [x + w * 0.46, y + h * 0.2],
    [x + w * 0.37, y],
    [x, y],
    [x, y + h],
  ],
];

const openFolder = (x: number, y: number, w: number, h: number): Point[][] => [
  [
    [x, y + h],
    [x + w, y + h],
    [x + w * 1.07, y + h * 0.64],
    [x - w * 0.07, y + h * 0.64],
    [x, y + h],
  ],
  [
    [x, y + h * 0.64],
    [x, y],
    [x + w * 0.37, y],
    [x + w * 0.46, y + h * 0.2],
    [x + w, y + h * 0.2],
    [x + w, y + h * 0.64],
  ],
];

function roundRect(
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): Point[][] {
  const pts: Point[] = [];
  const corner = (cx: number, cy: number, a0: number) => {
    for (let i = 0; i <= 6; i++) {
      const a = a0 + (i / 6) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
  };
  corner(x + w - r, y + r, -Math.PI / 2);
  corner(x + w - r, y + h - r, 0);
  corner(x + r, y + h - r, Math.PI / 2);
  corner(x + r, y + r, Math.PI);
  if (pts[0]) pts.push(pts[0]);
  return [pts];
}

type Geometry = {
  row: Point[][];
  frame: Point[][];
  bigClosed: Point[];
  bigOpen: Point[];
  inner: Point[];
  dust: (k: number) => Point;
};

/** Todas as formas para o tamanho atual. */
function geometry(w: number, h: number): Geometry {
  const fw = Math.min(w * 0.14, 104);
  const fh = fw * 0.76;
  const gap = fw * 0.5;
  const x0 = (w - (4 * fw + 3 * gap)) / 2;
  const y0 = h * 0.4 - fh / 2 - 6;
  const row: Point[][] = [];
  const frame: Point[][] = [];
  for (let i = 0; i < 4; i++) {
    const x = x0 + i * (fw + gap);
    const pad = fw * 0.2;
    const labelEnd = x + fw * (0.1 + (LABELS[i] ?? 0.5));
    row.push([
      ...along(closedFolder(x, y0, fw, fh), FOLDER_OUTLINE, i * 1000, 2),
      ...along(
        [
          [
            [x + fw * 0.1, y0 + fh + 14],
            [labelEnd, y0 + fh + 14],
          ],
        ],
        FOLDER_LABEL,
        i * 1000 + 500,
        2.4,
      ),
    ]);
    frame.push(
      along(
        roundRect(x - pad, y0 - pad, fw + pad * 2, fh + pad * 2 + 18, 8),
        FRAME,
        7000,
        1.6,
      ),
    );
  }
  const bw = Math.min(w * 0.32, 210);
  const bh = bw * 0.74;
  const bx = w / 2 - bw / 2;
  const by = h * 0.4 - bh / 2;
  const label = along(
    [
      [
        [bx + bw * 0.1, by + bh + 16],
        [bx + bw * 0.6, by + bh + 16],
      ],
    ],
    FOLDER_LABEL,
    9500,
    2.4,
  );
  return {
    row,
    frame,
    bigClosed: [
      ...along(closedFolder(bx, by, bw, bh), FOLDER_OUTLINE, 9000, 2.2),
      ...label,
    ],
    bigOpen: [
      ...along(openFolder(bx, by, bw, bh), FOLDER_OUTLINE, 9000, 2.2),
      ...label,
    ],
    inner: along(
      [
        [
          [bx + bw * 0.08, by + bh * 0.36],
          [bx + bw * 0.92, by + bh * 0.36],
        ],
        [
          [bx + bw * 0.14, by + bh * 0.47],
          [bx + bw * 0.6, by + bh * 0.47],
        ],
        [
          [bx + bw * 0.14, by + bh * 0.56],
          [bx + bw * 0.44, by + bh * 0.56],
        ],
      ],
      FRAME,
      9900,
      2.4,
    ),
    dust: (k) => {
      const a = hash(k * 3 + 1) * Math.PI * 2;
      const r = Math.sqrt(hash(k * 3 + 2));
      return [
        w / 2 + Math.cos(a) * r * w * 0.42,
        h * 0.42 + Math.sin(a) * r * h * 0.36,
      ];
    },
  };
}

function cssToken(name: string): string {
  return getComputedStyle(document.documentElement)
    .getPropertyValue(name)
    .trim();
}

function rgbOf(hex: string): Rgb {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  return m?.[1] && m[2] && m[3]
    ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]
    : [128, 128, 128];
}

/**
 * Animação decorativa de "Nenhum projeto aberto" (proposta "Escolher, só com pastas", 2026-11-28): quatro pastas
 * em cinzento, uma moldura violeta desliza de pasta em pasta como o destaque do seletor, a escolhida vem para o
 * centro e abre-se. Da mesma família da `EmptyProjectAnimation`, mas sem molas nem explosões: cada transição é uma
 * curva com easing, e as formas são geradas por comprimento de arco para a partícula k ir sempre para o ponto k.
 * Sem ação nenhuma — escolher é no seletor da lateral. Pausa fora de vista e com o separador escondido (e retoma no
 * mesmo ponto); com `prefers-reduced-motion` fica parada na fila com a terceira pasta escolhida.
 */
export function NoProjectAnimation({ switcherHint }: NoProjectAnimationProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const bg = cssToken("--wfa-color-bg");
    const bgRgb = rgbOf(bg);
    const trail = `rgba(${bgRgb[0]},${bgRgb[1]},${bgRgb[2]},0.34)`;
    const litColors: Rgb[] = [
      rgbOf(cssToken("--wfa-color-accent")),
      rgbOf(cssToken("--wfa-accent-300")),
      rgbOf(cssToken("--wfa-accent-500")),
    ];
    const dimColor = rgbOf(cssToken("--wfa-color-text-3"));

    let w = 0;
    let h = 0;
    let geo: Geometry | null = null;
    let particles: Particle[] = [];
    let current = 0;
    let stepAt = 0;
    let raf = 0;
    let lastNow = 0;
    let pausedAt = 0;
    let onScreen = true;
    let disposed = false;

    const lag = (p: Particle, max: number) => hash(p.id * 13 + 5) * max;

    /** Uma curva desde onde a partícula está (a base, sem o balanço) até (tx, ty). */
    const go = (
      p: Particle,
      target: Point | undefined,
      now: number,
      dur: number,
      delay: number,
      curve: number,
      amp: number,
    ) => {
      if (!target) return;
      const [tx, ty] = target;
      p.fx = p.bx;
      p.fy = p.by;
      p.tx = tx;
      p.ty = ty;
      const bend = (hash(p.id * 7 + 3) - 0.5) * curve;
      p.cx = (p.fx + tx) / 2 - (ty - p.fy) * bend;
      p.cy = (p.fy + ty) / 2 + (tx - p.fx) * bend;
      p.start = now + delay;
      p.dur = dur;
      p.ampFrom = p.amp;
      p.ampTo = amp;
    };
    const settle = (p: Particle, [x, y]: Point, amp: number) => {
      p.bx = p.fx = p.cx = p.tx = x;
      p.by = p.fy = p.cy = p.ty = y;
      p.amp = p.ampFrom = p.ampTo = amp;
      p.start = 0;
      p.dur = 1;
    };
    const toDust = (p: Particle, now: number, dur: number, delay: number) => {
      p.lit = false;
      p.faint = true;
      go(p, geo?.dust(p.id), now, dur, delay, 0.7, 7);
    };

    const toRow = (selected: number, now: number, gather: boolean) => {
      for (const p of particles) {
        if (p.group === "folder") {
          p.lit = p.index === selected;
          p.faint = false;
          if (gather)
            go(p, geo?.row[p.index]?.[p.k], now, 1600, lag(p, 500), 0.5, 0.45);
        } else if (p.group === "frame") {
          if (selected < 0) {
            toDust(p, now, 1600, lag(p, 500));
            continue;
          }
          const target = geo?.frame[selected]?.[p.k];
          const fromDust = p.faint;
          p.lit = true;
          p.faint = false;
          if (fromDust) go(p, target, now, 1200, lag(p, 300), 0.45, 0.35);
          else go(p, target, now, 760, (p.k / FRAME) * 80, 0.06, 0.35);
        }
      }
    };
    const toCentre = (open: boolean, now: number) => {
      for (const p of particles) {
        if (p.group === "folder" && p.index === SELECTED) {
          p.lit = true;
          p.faint = false;
          go(
            p,
            (open ? geo?.bigOpen : geo?.bigClosed)?.[p.k],
            now,
            open ? 1000 : 1400,
            open ? 0 : lag(p, 160),
            open ? 0 : 0.12,
            0.45,
          );
        } else if (p.group === "frame") {
          if (open) {
            p.lit = true;
            p.faint = false;
            go(p, geo?.inner[p.k], now, 1300, lag(p, 380), 0.5, 0.35);
          } else toDust(p, now, 1600, lag(p, 300));
        } else if (p.group === "folder" && !open)
          toDust(p, now, 1700, lag(p, 380));
      }
    };
    const steps: { hold: number; run: (now: number) => void }[] = [
      { hold: 2300, run: (now) => toRow(-1, now, true) },
      { hold: 1350, run: (now) => toRow(0, now, false) },
      { hold: 1100, run: (now) => toRow(1, now, false) },
      { hold: 1600, run: (now) => toRow(SELECTED, now, false) },
      { hold: 1900, run: (now) => toCentre(false, now) },
      { hold: 3000, run: (now) => toCentre(true, now) },
    ];

    const update = (p: Particle, now: number, rate: number) => {
      const u = Math.min(1, Math.max(0, (now - p.start) / p.dur));
      const e = ease(u);
      const v = 1 - e;
      p.bx = v * v * p.fx + 2 * v * e * p.cx + e * e * p.tx;
      p.by = v * v * p.fy + 2 * v * e * p.cy + e * e * p.ty;
      p.amp = p.ampFrom + (p.ampTo - p.ampFrom) * e;
      const target = p.lit ? p.litColor : dimColor;
      const alpha = p.faint
        ? p.group === "ambient"
          ? 0.12
          : 0.16
        : p.lit
          ? 0.92
          : 0.42;
      p.c = [
        p.c[0] + (target[0] - p.c[0]) * rate,
        p.c[1] + (target[1] - p.c[1]) * rate,
        p.c[2] + (target[2] - p.c[2]) * rate,
      ];
      p.a += (alpha - p.a) * rate;
    };
    const draw = (now: number, withTrail: boolean) => {
      ctx.fillStyle = withTrail ? trail : bg;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";
      for (const p of particles) {
        const phase = p.id * 1.7;
        const x = p.bx + Math.sin(now * 0.0006 + phase) * p.amp;
        const y = p.by + Math.cos(now * 0.0005 + phase * 1.3) * p.amp;
        ctx.fillStyle = `rgba(${p.c[0] | 0},${p.c[1] | 0},${p.c[2] | 0},${p.a.toFixed(3)})`;
        ctx.fillRect(x - 0.7, y - 0.7, 1.4, 1.4);
      }
      ctx.globalCompositeOperation = "source-over";
    };
    const enter = (index: number, now: number) => {
      current = index;
      stepAt = now;
      steps[index]?.run(now);
    };
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = lastNow ? Math.min(now - lastNow, 50) : 16.7;
      lastNow = now;
      if (now - stepAt > (steps[current]?.hold ?? 0))
        enter((current + 1) % steps.length, now);
      const rate = 1 - (1 - 0.07) ** (dt / 16.7);
      for (const p of particles) update(p, now, rate);
      draw(now, true);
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
      geo = geometry(w, h);
      particles = [];
      const add = (group: Group, index: number, k: number) => {
        const id = particles.length;
        const p: Particle = {
          group,
          index,
          k,
          id,
          bx: 0,
          by: 0,
          fx: 0,
          fy: 0,
          cx: 0,
          cy: 0,
          tx: 0,
          ty: 0,
          start: 0,
          dur: 1,
          amp: 7,
          ampFrom: 7,
          ampTo: 7,
          lit: false,
          faint: true,
          c: [...dimColor],
          a: 0,
          litColor: litColors[id % litColors.length] ?? dimColor,
        };
        settle(p, geo?.dust(id + 31) ?? [w / 2, h / 2], 7);
        particles.push(p);
      };
      for (let f = 0; f < 4; f++)
        for (let k = 0; k < PER_FOLDER; k++) add("folder", f, k);
      for (let k = 0; k < FRAME; k++) add("frame", 0, k);
      for (let k = 0; k < AMBIENT; k++) add("ambient", 0, k);
    };

    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      lastNow = 0;
    };
    const start = () => {
      if (raf || !onScreen || document.hidden || reduce.matches || disposed)
        return;
      // Uma pausa empurra todas as curvas em curso pelo tempo parado: nada salta ao voltar.
      if (pausedAt) {
        const gap = performance.now() - pausedAt;
        for (const p of particles) p.start += gap;
        stepAt += gap;
        pausedAt = 0;
      }
      raf = requestAnimationFrame(loop);
    };
    const pause = () => {
      if (!raf) return;
      pausedAt = performance.now();
      stop();
    };
    const restart = () => {
      if (disposed) return;
      stop();
      pausedAt = 0;
      build();
      if (reduce.matches) {
        for (const p of particles) {
          const target =
            p.group === "folder"
              ? geo?.row[p.index]?.[p.k]
              : p.group === "frame"
                ? geo?.frame[SELECTED]?.[p.k]
                : geo?.dust(p.id);
          if (target) settle(p, target, 0);
          p.lit =
            p.group === "frame" ||
            (p.group === "folder" && p.index === SELECTED);
          p.faint = p.group === "ambient";
          update(p, 0, 1);
        }
        draw(0, false);
        return;
      }
      enter(0, performance.now());
      start();
    };

    const resize = new ResizeObserver(restart);
    const visibility = new IntersectionObserver((entries) => {
      onScreen = entries[0]?.isIntersecting ?? true;
      if (onScreen) start();
      else pause();
    });
    const onVisibility = () => (document.hidden ? pause() : start());
    resize.observe(canvas);
    visibility.observe(canvas);
    document.addEventListener("visibilitychange", onVisibility);
    reduce.addEventListener("change", restart);

    return () => {
      disposed = true;
      stop();
      resize.disconnect();
      visibility.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      reduce.removeEventListener("change", restart);
    };
  }, []);

  return (
    <div className="absolute inset-0 bg-bg overflow-hidden" data-no-project>
      <canvas
        ref={canvasRef}
        aria-hidden
        className="absolute inset-0 w-full h-full block"
      />
      <div className="absolute inset-x-0 bottom-[12%] flex flex-col items-center gap-1 pointer-events-none px-4 text-center">
        <p className="m-0 text-text-2 text-[13px] font-medium">
          Nenhum projeto aberto
        </p>
        <p className="m-0 text-text-3 text-[12px]">
          Escolhe um projeto no seletor da lateral
          {switcherHint ? ` (${switcherHint})` : ""}.
        </p>
      </div>
    </div>
  );
}
