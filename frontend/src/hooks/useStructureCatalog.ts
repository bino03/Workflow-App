import { useEffect, useState } from 'react';
import { ErrorHandler } from '@/errors/errorHandler';
import { getStructures } from '@/services/libraryService';
import type { StructureCatalog } from '@/types/library';

// Uma leitura por visita: o catálogo só muda quando o dono mexe no vault, e cada pergunta guiada o pediria outra vez.
let cached: Promise<StructureCatalog | null> | null = null;

function load(): Promise<StructureCatalog | null> {
  cached ??= getStructures().catch((e: unknown) => {
    // Sem catálogo (Workflow por configurar, LIBRARY_001…) a pergunta continua a funcionar, só sem o link.
    ErrorHandler.handle(e, { showNotification: false });
    cached = null;
    return null;
  });
  return cached;
}

/**
 * O catálogo de estruturas, para quem só o consulta (a criação guiada). `null` enquanto carrega ou se falhou —
 * nunca um erro no ecrã: quem o usa esconde o que depende dele. `enabled: false` não o pede.
 */
export function useStructureCatalog(enabled: boolean): StructureCatalog | null {
  const [catalog, setCatalog] = useState<StructureCatalog | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    void load().then((next) => {
      if (!cancelled) setCatalog(next);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return catalog;
}
