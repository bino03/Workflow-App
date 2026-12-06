import type { ArtifactView } from '@/types/artifacts';

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

export type ArtifactDay = { key: string; label: string; count: string; artifacts: ArtifactView[] };

/** "Hoje", "Ontem", ou "quinta, 4 dez" (com o ano, se não for o deste). Na hora local do browser. */
export function dayLabel(date: Date, now: number): string {
  const today = new Date(now);
  if (date.toDateString() === today.toDateString()) return 'Hoje';
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Ontem';
  const year = date.getFullYear() === today.getFullYear() ? '' : ` ${date.getFullYear()}`;
  return `${WEEKDAYS[date.getDay()]}, ${date.getDate()} ${MONTHS[date.getMonth()]}${year}`;
}

/** A hora de um artefacto dentro do seu dia ("14:05"). */
export function timeOf(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

/**
 * Os artefactos agrupados pelo dia da última alteração (`updatedAt`), na ordem em que vêm (mais recentes primeiro),
 * cada dia com o seu rótulo e a contagem ("1 artefacto", "3 artefactos").
 */
export function groupByDay(artifacts: ArtifactView[], now: number): ArtifactDay[] {
  const days: ArtifactDay[] = [];
  for (const artifact of artifacts) {
    const date = new Date(artifact.updatedAt);
    const key = Number.isNaN(date.getTime()) ? 'sem-data' : date.toDateString();
    let day = days.find((d) => d.key === key);
    if (!day) {
      day = { key, label: key === 'sem-data' ? 'Sem data' : dayLabel(date, now), count: '', artifacts: [] };
      days.push(day);
    }
    day.artifacts.push(artifact);
  }
  for (const day of days) day.count = `${day.artifacts.length} ${day.artifacts.length === 1 ? 'artefacto' : 'artefactos'}`;
  return days;
}
