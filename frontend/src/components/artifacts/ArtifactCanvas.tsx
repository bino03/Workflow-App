import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MinusOutlined, PlusOutlined } from '@ant-design/icons';
import { Button } from 'antd';

/**
 * Um canvas do tipo Design dentro da app (ADR 0047): o `canvas.json` diz onde fica cada quadro, e cada quadro é o seu
 * `.dc.html` copiado, num iframe **sem scripts** (`sandbox=""`) — só para ver. O runtime do claude.ai não está cá, por
 * isso um quadro interativo aparece parado e um `{{campo}}` aparece tal e qual; para editar, "Abrir no claude.ai".
 */

type Board = { path: string; title: string; x: number; y: number; w: number; h: number };
type Note = { id: string; text: string; x: number; y: number; title: boolean };
type Layout = { boards: Board[]; notes: Note[]; minX: number; minY: number; width: number; height: number };

const LABEL = 28;
const PAD = 32;

const num = (value: unknown, fallback: number) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);

function layoutOf(index: unknown): Layout {
  const raw = (index && typeof index === 'object' ? index : {}) as { boards?: unknown; order?: unknown; notes?: unknown };
  const entries = raw.boards && typeof raw.boards === 'object' && !Array.isArray(raw.boards) ? (raw.boards as Record<string, Record<string, unknown>>) : {};
  const order = Array.isArray(raw.order) ? raw.order.filter((path): path is string => typeof path === 'string' && path in entries) : [];
  const paths = [...order, ...Object.keys(entries).filter((path) => !order.includes(path))];
  // Um quadro sem posição vai para a direita do anterior.
  let nextX = 0;
  const boards = paths.map((path) => {
    const entry = entries[path] ?? {};
    const w = Math.min(Math.max(num(entry.w, 880), 40), 8000);
    const h = Math.min(Math.max(num(entry.h, 560), 40), 8000);
    const x = num(entry.x, nextX);
    const y = num(entry.y, 0);
    nextX = x + w + 80;
    const title = typeof entry.title === 'string' && entry.title.trim() ? entry.title.trim() : path.replace(/\.dc\.html$/i, '');
    return { path, title, x, y, w, h };
  });
  const noteEntries = raw.notes && typeof raw.notes === 'object' && !Array.isArray(raw.notes) ? (raw.notes as Record<string, Record<string, unknown>>) : {};
  const notes = Object.entries(noteEntries)
    .filter(([, note]) => typeof note.text === 'string' && (note.kind === undefined || note.kind === 'title1'))
    .map(([id, note]) => ({ id, text: String(note.text), x: num(note.x, 0), y: num(note.y, 0), title: note.kind === 'title1' }));
  const xs = [...boards.map((b) => b.x), ...notes.map((n) => n.x)];
  const ys = [...boards.map((b) => b.y - LABEL), ...notes.map((n) => n.y)];
  const minX = xs.length ? Math.min(...xs) : 0;
  const minY = ys.length ? Math.min(...ys) : 0;
  const maxX = Math.max(minX + 1, ...boards.map((b) => b.x + b.w), ...notes.map((n) => n.x + 400));
  const maxY = Math.max(minY + 1, ...boards.map((b) => b.y + b.h), ...notes.map((n) => n.y + 80));
  return { boards, notes, minX, minY, width: maxX - minX, height: maxY - minY };
}

const encodePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

/** `indexUrl`: o link com token do `project/canvas.json`; os quadros são os irmãos dele. */
export function ArtifactCanvas({ indexUrl, title }: { indexUrl: string; title: string }) {
  const [layout, setLayout] = useState<{ url: string; layout: Layout } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const [fit, setFit] = useState(1);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(indexUrl)
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
      .then((index: unknown) => !cancelled && setLayout({ url: indexUrl, layout: layoutOf(index) }))
      .catch(() => !cancelled && setFailed(indexUrl));
    return () => {
      cancelled = true;
    };
  }, [indexUrl]);

  const current = layout?.url === indexUrl ? layout.layout : null;

  // Por omissão cabe na largura (nunca acima de 100%); os botões mudam-no.
  useLayoutEffect(() => {
    const element = box.current;
    if (!element || !current) return;
    const measure = () => setFit(Math.min(1, (element.clientWidth - PAD * 2) / current.width));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [current]);

  if (failed === indexUrl) return <p className="m-0 p-6 text-center text-text-3">Não foi possível ler este canvas.</p>;
  if (!current) return <p className="m-0 p-6 text-center text-text-3">A abrir…</p>;
  if (current.boards.length === 0) return <p className="m-0 p-6 text-center text-text-3">Este canvas ainda não tem quadros.</p>;

  const scale = zoom ?? fit;
  const base = indexUrl.slice(0, indexUrl.lastIndexOf('/') + 1);
  const step = (factor: number) => setZoom(Math.min(2, Math.max(0.1, Math.round(scale * factor * 100) / 100)));

  return (
    <div className="relative flex-1 min-h-0 flex flex-col" data-artifact-canvas>
      <div ref={box} className="flex-1 min-h-0 overflow-auto bg-bg">
        <div style={{ width: current.width * scale + PAD * 2, height: current.height * scale + PAD * 2 }} className="relative">
          <div
            className="absolute origin-top-left"
            style={{ left: PAD, top: PAD, width: current.width, height: current.height, transform: `scale(${scale})` }}
          >
            {current.notes.map((note) => (
              <div
                key={note.id}
                className={`absolute whitespace-pre-line ${note.title ? 'text-[56px] font-semibold text-text-1' : 'w-[260px] p-3 rounded-md bg-surface-2 text-[14px] text-text-2'}`}
                style={{ left: note.x - current.minX, top: note.y - current.minY }}
              >
                {note.text}
              </div>
            ))}
            {current.boards.map((board) => (
              <div key={board.path} className="absolute" style={{ left: board.x - current.minX, top: board.y - current.minY - LABEL }} data-canvas-board={board.path}>
                <div className="h-[28px] flex items-end pb-1.5 text-[13px] text-text-2 truncate" style={{ width: board.w }}>
                  {board.title}
                </div>
                <iframe
                  src={`${base}${encodePath(board.path)}`}
                  title={`${title} — ${board.title}`}
                  sandbox=""
                  loading="lazy"
                  className="block border-0 rounded-sm bg-surface-1 shadow-[0_0_0_1px_var(--wfa-color-border)]"
                  style={{ width: board.w, height: board.h }}
                />
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="absolute right-4 bottom-4 flex items-center gap-1 p-1 rounded-md border border-border bg-surface-2">
        <Button size="small" type="text" icon={<MinusOutlined />} onClick={() => step(1 / 1.25)} aria-label="Afastar" />
        <button
          type="button"
          onClick={() => setZoom(null)}
          title="Caber na largura"
          className="min-w-[48px] px-1 font-mono text-[11px] text-text-2 bg-transparent border-0 cursor-pointer"
          data-canvas-zoom
        >
          {Math.round(scale * 100)}%
        </button>
        <Button size="small" type="text" icon={<PlusOutlined />} onClick={() => step(1.25)} aria-label="Aproximar" />
      </div>
    </div>
  );
}
