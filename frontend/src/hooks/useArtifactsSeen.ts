import { useCallback, useState } from 'react';
import type { ArtifactView } from '@/types/artifacts';

// Preferência do dispositivo, no localStorage (docs/database.md): por projeto, a data do artefacto mais recente que
// o dono já viu na galeria. O botão da lateral acende quando há um mais recente do que isso.
const KEY = 'workflow-app.artifacts-seen';

function readSeen(): Record<string, string> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

function writeSeen(seen: Record<string, string>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(seen));
  } catch {
    // localStorage indisponível: o "visto" dura só esta visita.
  }
}

const newest = (artifacts: ArtifactView[]) => artifacts.reduce((max, a) => (a.updatedAt > max ? a.updatedAt : max), '');

/**
 * Há artefactos novos neste projeto desde a última vez que a galeria esteve aberta? Na primeira vez que um projeto é
 * visto, o que já lá está conta como visto (sem marca falsa em projetos antigos). `markSeen` chama-se com a galeria
 * aberta, e a cada lista nova enquanto está aberta.
 */
export function useArtifactsSeen(path: string | null, artifacts: ArtifactView[] | null) {
  const [seen, setSeen] = useState<Record<string, string>>(readSeen);

  const save = useCallback((projectPath: string, at: string) => {
    setSeen((current) => {
      if ((current[projectPath] ?? '') >= at) return current;
      const next = { ...current, [projectPath]: at };
      writeSeen(next);
      return next;
    });
  }, []);

  // Primeira vez deste projeto: o que já lá está conta como visto (estado derivado, acertado durante o render).
  if (path && artifacts && seen[path] === undefined) {
    const next = { ...seen, [path]: newest(artifacts) || new Date(0).toISOString() };
    writeSeen(next);
    setSeen(next);
  }

  const markSeen = useCallback(() => {
    if (path && artifacts) save(path, newest(artifacts));
  }, [path, artifacts, save]);

  const seenAt = path ? seen[path] : undefined;
  const unseen = seenAt === undefined || !artifacts ? 0 : artifacts.filter((a) => a.updatedAt > seenAt).length;
  return { unseen, seenAt, markSeen };
}
