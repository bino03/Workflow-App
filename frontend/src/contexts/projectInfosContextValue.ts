import { createContext } from 'react';
import type { useProjectInfos } from '@/hooks/useProjectInfos';
import type { ProjectEntry } from '@/types/project';

export type ProjectInfosContextValue = ReturnType<typeof useProjectInfos> & {
  /** Abre a ficha do projeto por cima da página em que se está; `edit` = já em edição. */
  openProjectInfo: (project: ProjectEntry, options?: { edit: boolean }) => void;
};

export const ProjectInfosContext = createContext<ProjectInfosContextValue | null>(null);
