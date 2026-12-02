/**
 * The body sections of a structure option (`library/frontend/structures/README.md` → "Forma de cada parte"), read
 * by their `## ` title, as the Workflow's own `tools/structures-gallery.mjs` does. Pure text in, text out.
 */

/** The text under `## <title>`, up to the next `## ` heading; `null` when the section is absent or empty. */
export function sectionOf(body: string, title: string): string | null {
  const lines = body.replace(/\r\n/g, '\n').split('\n');
  const start = lines.findIndex((line) => line.trim() === `## ${title}`);
  if (start < 0) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^## /.test(line));
  const text = (end < 0 ? rest : rest.slice(0, end)).join('\n').trim();
  return text.length > 0 ? text : null;
}

/** The first ```<lang> fenced block of a section, without the fences; `null` when there is none. */
export function fencedBlock(section: string | null, lang: string): string | null {
  if (section === null) return null;
  const match = new RegExp('```' + lang + '\\n([\\s\\S]*?)\\n```').exec(section);
  return match?.[1] ?? null;
}

/** The top-level `- ` bullets of a section, as their text. */
export function bulletsOf(section: string | null): string[] {
  if (section === null) return [];
  return section
    .split('\n')
    .filter((line) => line.startsWith('- '))
    .map((line) => line.slice(2).trim());
}

/** Everything after the frontmatter block. */
export function bodyOf(text: string): string {
  const unix = text.replace(/\r\n/g, '\n');
  const match = /^\uFEFF?---\n[\s\S]*?\n---(?:\n|$)/.exec(unix);
  return match ? unix.slice(match[0].length) : unix;
}
