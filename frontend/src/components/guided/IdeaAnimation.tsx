import { useEffect, useRef } from 'react';
import { type Draw, type Point, cssToken, rnd, sampleShape } from '@/components/common/particles';

/** Vai de `from` para `goal`, com um desvio a meio do caminho; `goal: null` = a linha do campo, por onde corre. */
type Particle = { from: Point; goal: Point | null; bend: Point; start: number; duration: number; along: number; speed: number; seed: number; color: number };
/** O pó que nunca entra numa forma: paira por todo o ecrã, por trás do texto. */
type Dust = { x: number; y: number; speed: number; sway: number; seed: number; size: number };

const HOLD_MS = 3600;
const TRAVEL_MS = 1600;
/** As partículas partem espalhadas por este tempo: a forma desfaz-se e assenta em onda. */
const STAGGER_MS = 1000;
/** A escrever tudo é mais curto, para responder à tecla. */
const WRITING = { travel: 900, stagger: 350 };
/** Com este texto a janela está completa; daí para a frente, escrever só agita a linha. */
const FULL_LENGTH = 160;
const MAX_PARTICLES = 1900;
const MAX_SIZE = 330;
/** Abaixo disto a forma não se lê: ficam só o pó e a linha. */
const MIN_SIZE = 110;
const COLOR_ALPHA = [0.95, 0.95, 0.75];
const DUST_ALPHA = 0.3;
/** A luz é uma cópia pequena e desfocada dos próprios pontos: só há luz onde eles estão. */
const GLOW_SCALE = 6;
const GLOW_BLUR = 5;
const GLOW_ALPHA = 0.5;
/** Ao abrir a página vêm de toda ela e de mais longe: mais devagar do que entre duas formas. */
const ENTRANCE = { travel: 2400, stagger: 1500 };
const ENTRANCE_FADE_MS = 700;

/** A ideia: uma lâmpada, com o filamento e os raios. */
const drawBulb: Draw = (o, w, h) => {
  const s = h / 100;
  o.save();
  o.translate(w / 2, 0);
  o.scale(s, s);
  o.lineWidth = 1.6;
  o.beginPath();
  o.arc(0, 42, 23, Math.PI * 0.72, Math.PI * 0.28);
  o.lineTo(9, 71);
  o.lineTo(-9, 71);
  o.closePath();
  o.stroke();
  o.beginPath();
  for (const y of [77, 83]) {
    o.moveTo(-8, y);
    o.lineTo(8, y);
  }
  o.moveTo(-4, 89);
  o.lineTo(4, 89);
  o.moveTo(-5, 71);
  o.lineTo(-7, 46);
  o.lineTo(0, 53);
  o.lineTo(7, 46);
  o.lineTo(5, 71);
  for (const angle of [-180, -135, -90, -45, 0]) {
    const a = (angle * Math.PI) / 180;
    o.moveTo(Math.cos(a) * 31, 42 + Math.sin(a) * 31);
    o.lineTo(Math.cos(a) * 39, 42 + Math.sin(a) * 39);
  }
  o.stroke();
  o.restore();
};

/** A app no computador, por peças e pela ordem em que aparecem ao escrever. */
const windowPiece =
  (paint: (o: CanvasRenderingContext2D) => void): Draw =>
  (o, w, h) => {
    const s = h / 100;
    o.save();
    o.translate(w / 2 - 75 * s, 5 * s);
    o.scale(s, s);
    o.lineWidth = 1.4;
    o.beginPath();
    paint(o);
    o.restore();
  };

const WINDOW_PIECES: Draw[] = [
  // A moldura e a barra.
  windowPiece((o) => {
    o.roundRect(0, 0, 150, 90, 5);
    o.moveTo(0, 12);
    o.lineTo(150, 12);
    o.stroke();
    for (const x of [7, 13, 19]) {
      o.beginPath();
      o.arc(x, 6, 1.5, 0, Math.PI * 2);
      o.fill();
    }
  }),
  // A lateral.
  windowPiece((o) => {
    o.moveTo(36, 12);
    o.lineTo(36, 90);
    o.stroke();
    for (const [y, length] of [[22, 22], [31, 16], [40, 20], [49, 13]] as const) o.fillRect(7, y, length, 1.8);
  }),
  // O título.
  windowPiece((o) => {
    o.fillRect(46, 21, 44, 3);
    o.fillRect(46, 28, 28, 1.6);
  }),
  // Os cartões, um a um.
  ...[46, 80, 114].map((x) =>
    windowPiece((o) => {
      o.roundRect(x, 38, 27, 20, 2.5);
      o.stroke();
    }),
  ),
  windowPiece((o) => {
    o.roundRect(46, 66, 95, 15, 2.5);
    o.stroke();
  }),
];

/** A app no telemóvel: cabeçalho, uma lista e o botão. */
const drawPhone: Draw = (o, w, h) => {
  const s = h / 100;
  o.save();
  o.translate(w / 2 - 25 * s, 2 * s);
  o.scale(s, s);
  o.lineWidth = 1.5;
  o.beginPath();
  o.roundRect(0, 0, 50, 96, 7);
  o.roundRect(7, 78, 36, 9, 4.5);
  for (const y of [28, 44, 60]) o.roundRect(7, y, 10, 10, 2.5);
  o.stroke();
  o.fillRect(19, 5, 12, 1.8);
  o.fillRect(7, 14, 24, 3);
  for (const y of [28, 44, 60]) {
    o.fillRect(22, y + 2, 20, 1.8);
    o.fillRect(22, y + 6.5, 13, 1.4);
  }
  o.restore();
};

/** O ciclo com o campo vazio: lâmpada, janela, telemóvel. */
const WINDOW = 1;

const ease = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
const clamp = (v: number) => Math.min(1, Math.max(0, v));

type IdeaAnimationProps = {
  /** O dono clicou no campo ou já escreveu: o ciclo acaba e as partículas passam a servir a escrita. */
  writing: boolean;
  /** Quantos caracteres tem a descrição: quanto da janela já está construído. */
  length: number;
};

/**
 * Animação decorativa da primeira etapa do Novo projeto, por trás do conteúdo. Com o campo vazio, pó a pairar e, por cima
 * da pergunta, a ideia a ganhar forma em ciclo (lâmpada, janela, telemóvel). A escrever, continua com as mesmas partículas:
 * a forma cai para a linha do campo (`.idea-input`), corre por ela, e cada tecla leva algumas de volta para cima, a
 * construir uma janela peça a peça; apagar devolve-as à linha. Ocupa o antepassado posicionado mais próximo. Cores dos
 * tokens; pausa com o separador escondido; com `prefers-reduced-motion` cada estado mostra-se parado.
 */
export function IdeaAnimation({ writing, length }: IdeaAnimationProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const updateRef = useRef<((writing: boolean, length: number) => void) | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const form = canvas?.closest('form');
    const field = form?.querySelector('.idea-input');
    const dots = document.createElement('canvas').getContext('2d');
    const light = document.createElement('canvas').getContext('2d');
    if (!canvas || !ctx || !form || !field || !dots || !light) return;

    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    const colors = [cssToken('--wfa-color-accent'), cssToken('--wfa-accent-300'), cssToken('--wfa-accent-500')];
    const dustColor = cssToken('--wfa-accent-300');

    let w = 0;
    let h = 0;
    /** Onde começa o texto do formulário; a forma fica por cima. */
    let textTop = 0;
    let size = 0;
    let line = { x: 0, y: 0, w: 1 };
    let shapes: Point[][] = [];
    let particles: Particle[] = [];
    let dust: Dust[] = [];
    let current = 0;
    let nextShapeAt = 0;
    let time = 0;
    let raf = 0;
    let last = 0;
    let isWriting = false;
    let chars = 0;
    let ripple = -Infinity;

    // O campo cresce com o texto e entra a deslizar: a linha lê-se em cada fotograma.
    const measureLine = () => {
      const origin = canvas.getBoundingClientRect();
      const rect = field.getBoundingClientRect();
      line = { x: rect.left - origin.left, y: rect.bottom - origin.top - 1, w: Math.max(1, rect.width) };
    };

    const onLine = (p: Particle): Point => {
      // `along` é onde chega à linha. Só dá a volta depois de lá estar: a meio da viagem, o destino saltava de ponta a ponta.
      const flowed = p.along + (time - p.start - p.duration) * p.speed;
      const at = time < p.start + p.duration ? flowed : flowed % 1;
      const front = (time - ripple) * 0.0016;
      const lift = front < 1.3 ? 9 * Math.exp(-(((at - front) / 0.07) ** 2)) : 0;
      return { x: line.x + at * line.w, y: line.y + Math.sin(time * 0.002 + p.seed) * 2.2 - lift * (0.4 + (p.seed % 5) / 5) };
    };

    const place = (p: Particle): Point => {
      const e = ease(clamp((time - p.start) / p.duration));
      const to = p.goal ?? onLine(p);
      const lift = Math.sin(Math.PI * e);
      return { x: p.from.x + (to.x - p.from.x) * e + p.bend.x * lift, y: p.from.y + (to.y - p.from.y) * e + p.bend.y * lift };
    };

    /** Manda a partícula para outro sítio a partir de onde está agora, mesmo a meio de uma viagem. */
    const send = (p: Particle, goal: Point | null, pace: { travel: number; stagger: number }) => {
      if (p.goal === goal) return;
      p.from = place(p);
      p.goal = goal;
      p.bend = { x: rnd(-60, 60), y: rnd(-40, 20) };
      p.start = time + Math.random() * pace.stagger;
      p.duration = pace.travel;
    };

    /** O sítio da partícula `i` numa forma: por ordem, para a janela se construir peça a peça. */
    const spot = (points: Point[], i: number) => points[Math.floor((i * points.length) / particles.length)] ?? null;

    const retarget = (pace = { travel: TRAVEL_MS, stagger: STAGGER_MS }) => {
      if (!isWriting) {
        const points = shapes[current] ?? [];
        particles.forEach((p, i) => send(p, spot(points, i), pace));
        return;
      }
      // A primeira tecla já se vê; a janela completa-se com uma descrição de duas ou três frases.
      const built = chars === 0 ? 0 : Math.min(1, 0.05 + (0.95 * chars) / FULL_LENGTH);
      const points = shapes[WINDOW] ?? [];
      const up = Math.round(built * particles.length);
      particles.forEach((p, i) => send(p, i < up ? spot(points, i) : null, WRITING));
    };

    const build = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const top = form.getBoundingClientRect().top - rect.top + parseFloat(getComputedStyle(form).paddingTop);
      const sameLayout = Math.round(rect.width) === Math.round(w) && Math.round(top) === Math.round(textTop);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      for (const { canvas: small } of [dots, light]) {
        small.width = Math.max(1, Math.ceil(w / GLOW_SCALE));
        small.height = Math.max(1, Math.ceil(h / GLOW_SCALE));
      }
      measureLine();
      // O campo cresceu a escrever e a página com ele: nada mudou por cima da pergunta.
      if (sameLayout) return;

      // Entre a barra da página e a pergunta.
      textTop = top;
      const header = form.offsetParent?.querySelector('.sticky')?.getBoundingClientRect().height ?? 0;
      const free = textTop - header;
      size = Math.min(free * 0.84, MAX_SIZE);
      const y0 = header + (free - size) / 2;
      const sample = (draw: Draw) => sampleShape(draw, w, size, 2.4).map((p) => ({ x: p.x, y: p.y + y0 }));
      shapes = size < MIN_SIZE ? [] : [sample(drawBulb), WINDOW_PIECES.flatMap(sample), sample(drawPhone)];

      const entering = particles.length === 0;
      if (entering) {
        const count = shapes.length === 0 ? 300 : Math.min(MAX_PARTICLES, Math.max(...shapes.map((points) => points.length)));
        particles = Array.from({ length: count }, (_, i) => {
          // Pela página toda menos a barra, e para lá das margens: assim ficam ralos e não se vê onde acabam.
          const from = { x: rnd(w * -0.35, w * 1.35), y: rnd(header, h * 1.4) };
          return { from, goal: from, bend: { x: 0, y: 0 }, start: 0, duration: 1, along: Math.random(), speed: rnd(0.00003, 0.00008), seed: i, color: i % 5 < 3 ? 0 : i % 5 === 3 ? 1 : 2 };
        });
      }
      dust = Array.from({ length: Math.round((w * h) / 9000) }, (_, i) => ({
        x: rnd(0, w),
        y: rnd(0, h),
        speed: rnd(0.004, 0.014),
        sway: rnd(6, 22),
        seed: i * 1.7,
        size: rnd(1, 2.2),
      }));
      if (reduce.matches) current = WINDOW;
      const pace = entering ? ENTRANCE : { travel: TRAVEL_MS, stagger: STAGGER_MS };
      nextShapeAt = time + pace.travel + pace.stagger + HOLD_MS;
      retarget(pace);
    };

    const paint = () => {
      // Em píxeis do canvas e não em `w × h`: com escala ou zoom, `h` acaba a meio do último píxel, que ficava meio por
      // limpar e ia acumulando luz até se ver uma linha no fundo.
      ctx.save();
      ctx.resetTransform();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
      dots.clearRect(0, 0, dots.canvas.width, dots.canvas.height);
      const entrance = reduce.matches ? 1 : clamp(time / ENTRANCE_FADE_MS);
      ctx.fillStyle = dustColor;
      for (const d of dust) {
        ctx.globalAlpha = DUST_ALPHA * (0.55 + 0.45 * Math.sin(time * 0.0012 + d.seed));
        ctx.fillRect(d.x + Math.sin(time * 0.0004 + d.seed) * d.sway, d.y, d.size, d.size);
      }
      colors.forEach((color, c) => {
        ctx.fillStyle = color;
        dots.fillStyle = color;
        for (const p of particles) {
          if (p.color !== c) continue;
          const at = place(p);
          const x = at.x + Math.sin(time * 0.0014 + p.seed) * 0.6;
          const y = at.y + Math.cos(time * 0.0012 + p.seed) * 0.6;
          // Nas pontas da linha aparecem e somem-se, em vez de saltarem de um lado para o outro.
          const ends = p.goal ? 1 : clamp(Math.min(x - line.x, line.x + line.w - x) / 50 + clamp((Math.abs(y - line.y) - 4) / 40));
          const alpha = (COLOR_ALPHA[c] ?? 0.8) * ends * entrance;
          ctx.globalAlpha = alpha;
          ctx.fillRect(x - 0.9, y - 0.9, 1.8, 1.8);
          dots.globalAlpha = alpha * 0.5;
          dots.fillRect(x / GLOW_SCALE - 0.5, y / GLOW_SCALE - 0.5, 1, 1);
        }
      });
      light.clearRect(0, 0, light.canvas.width, light.canvas.height);
      light.filter = `blur(${GLOW_BLUR}px)`;
      light.drawImage(dots.canvas, 0, 0);
      // Por trás do que já está pintado.
      ctx.globalCompositeOperation = 'destination-over';
      ctx.globalAlpha = GLOW_ALPHA;
      ctx.drawImage(light.canvas, 0, 0, light.canvas.width * GLOW_SCALE, light.canvas.height * GLOW_SCALE);
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    };

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(last ? now - last : 16.7, 50);
      last = now;
      time += dt;
      // O pó sobe devagar e volta a entrar por baixo. Passo a passo, e não a partir de `h`: a página cresce ao escrever.
      for (const d of dust) d.y = d.y < -3 ? h : d.y - d.speed * dt;
      if (!isWriting && shapes.length > 0 && time > nextShapeAt) {
        current = (current + 1) % shapes.length;
        nextShapeAt = time + TRAVEL_MS + STAGGER_MS + HOLD_MS;
        retarget();
      }
      measureLine();
      paint();
    };

    const stop = () => {
      cancelAnimationFrame(raf);
      raf = 0;
      last = 0;
    };
    const start = () => {
      if (reduce.matches) {
        // Parado, já no destino.
        for (const p of particles) p.start = time - p.duration;
        measureLine();
        paint();
      } else if (!raf && !document.hidden) raf = requestAnimationFrame(loop);
    };

    updateRef.current = (nextWriting, nextLength) => {
      const changed = nextWriting !== isWriting;
      if (!changed && nextLength === chars) return;
      if (changed && !nextWriting) {
        // Volta ao princípio do ciclo.
        current = reduce.matches ? WINDOW : 0;
        nextShapeAt = time + TRAVEL_MS + STAGGER_MS + HOLD_MS;
      }
      // Cada tecla agita a linha, sem recomeçar a onda que ainda vai a passar.
      if (nextLength !== chars && time - ripple > 600) ripple = time;
      isWriting = nextWriting;
      chars = nextLength;
      retarget();
      start();
    };

    const resize = new ResizeObserver(() => {
      // Ao começar, o formulário sai da página antes de o efeito se limpar: ainda chega um aviso, sem nada para medir.
      if (!canvas.isConnected) return;
      build();
      // Mudar o tamanho apaga o canvas, e isto corre depois do desenho deste fotograma: sem pintar já, via-se piscar.
      paint();
      start();
    });
    const onVisibility = () => (document.hidden ? stop() : start());
    const onMotion = () => {
      stop();
      start();
    };
    resize.observe(canvas);
    // A margem de cima depende da altura da janela, e pode mudar sem a página mudar de tamanho.
    resize.observe(form);
    document.addEventListener('visibilitychange', onVisibility);
    reduce.addEventListener('change', onMotion);

    return () => {
      updateRef.current = null;
      stop();
      resize.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      reduce.removeEventListener('change', onMotion);
    };
  }, []);

  useEffect(() => {
    updateRef.current?.(writing, length);
  }, [writing, length]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden
      data-idea-animation={writing ? 'writing' : 'idle'}
      // Largura da janela e não da página: a barra de scroll que aparece quando o campo cresce não pode refazer as formas.
      className="absolute inset-y-0 left-0 -z-10 w-screen h-full block pointer-events-none"
    />
  );
}
