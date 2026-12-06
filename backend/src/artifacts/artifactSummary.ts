/**
 * A line on what an artifact holds (ADR 0047): read from its own content, never from the conversation. The author's
 * own line wins — `<meta name="description">` in a page, `description:` in a Markdown report's front matter,
 * `"description"` in a canvas index — else the main heading and the first paragraph, or a canvas's boards.
 */

/** Long enough for two lines on a gallery card and one full sentence in the viewer. */
export const SUMMARY_MAX = 280;
/** How much of a file is read for its summary: the description and the first paragraph come early. */
export const SUMMARY_READ_BYTES = 256 * 1024;

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };

function decode(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number(dec)))
    .replace(/&([a-z#0-9]+);/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole);
}

/** One line, trimmed, cut at a word with "…" when longer than SUMMARY_MAX. Null when empty. */
export function oneLine(text: string | null | undefined): string | null {
  const flat = (text ?? '').replace(/\s+/g, ' ').trim();
  if (!flat) return null;
  if (flat.length <= SUMMARY_MAX) return flat;
  const cut = flat.slice(0, SUMMARY_MAX - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > SUMMARY_MAX * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,;:.·—-]+$/, '')}…`;
}

const stripTags = (html: string) => decode(html.replace(/<[^>]*>/g, ' '));

/** Two parts joined: "Heading — paragraph", or whichever exists. */
const join = (heading: string | null, paragraph: string | null) =>
  oneLine(heading && paragraph && !paragraph.startsWith(heading) ? `${heading} — ${paragraph}` : (heading ?? paragraph));

export function summarizeHtml(html: string): string | null {
  const meta =
    /<meta\s[^>]*name\s*=\s*["']description["'][^>]*content\s*=\s*"([^"]*)"/i.exec(html) ??
    /<meta\s[^>]*name\s*=\s*["']description["'][^>]*content\s*=\s*'([^']*)'/i.exec(html) ??
    /<meta\s[^>]*content\s*=\s*"([^"]*)"[^>]*name\s*=\s*["']description["']/i.exec(html);
  const described = oneLine(meta ? decode(meta[1]!) : null);
  if (described) return described;
  // Scripts, styles and the head say nothing of the content.
  const body = html.replace(/<(script|style|head|template|svg|helmet)\b[\s\S]*?<\/\1>/gi, ' ');
  const heading = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(body) ?? /<h2\b[^>]*>([\s\S]*?)<\/h2>/i.exec(body);
  const paragraph = [...body.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map((match) => oneLine(stripTags(match[1]!))).find((text) => text && text.length >= 20);
  return join(oneLine(heading ? stripTags(heading[1]!) : null), paragraph ?? null);
}

export function summarizeMarkdown(markdown: string): string | null {
  let text = markdown.replace(/^\uFEFF/, '');
  const front = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(text);
  if (front) {
    const line = /^(?:description|summary|resumo)\s*:\s*(.+)$/im.exec(front[1]!);
    const described = oneLine(line?.[1]?.replace(/^["']|["']$/g, ''));
    if (described) return described;
    text = text.slice(front[0].length);
  }
  const blocks = text.replace(/```[\s\S]*?```/g, '').split(/\r?\n\s*\r?\n/);
  const heading = /^#{1,2}\s+(.+)$/m.exec(text)?.[1] ?? null;
  const paragraph = blocks
    .map((block) => block.trim())
    .find((block) => block && !/^(#|>|\||[-*+]\s|\d+\.\s|!\[|<)/.test(block) && block.length >= 20);
  const clean = (value: string | null) => (value ? value.replace(/[*_`]+/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1') : null);
  return join(oneLine(clean(heading)), oneLine(clean(paragraph ?? null)));
}

type CanvasIndex = { description?: unknown; title?: unknown; boards?: unknown; order?: unknown };

/** A canvas (the Design type): its description, else its boards in order — "5 quadros: 1 · Dois anéis, 2 · …". */
export function summarizeCanvas(json: string): string | null {
  let index: CanvasIndex;
  try {
    index = JSON.parse(json) as CanvasIndex;
  } catch {
    return null;
  }
  if (typeof index.description === 'string' && oneLine(index.description)) return oneLine(index.description);
  const boards = canvasBoards(index);
  if (boards.length === 0) return null;
  const names = boards.map((board) => board.title);
  return oneLine(`${boards.length} ${boards.length === 1 ? 'quadro' : 'quadros'}: ${names.join(', ')}`);
}

/** The boards of a canvas index, in its `order` (back to front), each with its title or file name. */
export function canvasBoards(index: CanvasIndex): { path: string; title: string }[] {
  if (!index.boards || typeof index.boards !== 'object' || Array.isArray(index.boards)) return [];
  const boards = index.boards as Record<string, { title?: unknown }>;
  const order = Array.isArray(index.order) ? index.order.filter((path): path is string => typeof path === 'string' && path in boards) : [];
  const paths = [...order, ...Object.keys(boards).filter((path) => !order.includes(path))];
  return paths.map((path) => {
    const title = boards[path]?.title;
    return { path, title: typeof title === 'string' && title.trim() ? title.trim() : path.replace(/\.dc\.html$/i, '').replace(/^.*\//, '') };
  });
}
