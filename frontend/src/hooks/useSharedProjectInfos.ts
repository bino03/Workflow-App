import { use } from 'react';
import { ProjectInfosContext } from '@/contexts/projectInfosContextValue';

/** As fichas dos projetos e o `openProjectInfo`, do `<ProjectInfosProvider>` (no `AppLayout`). */
export function useSharedProjectInfos() {
  const value = use(ProjectInfosContext);
  if (!value) throw new Error('useSharedProjectInfos fora do <ProjectInfosProvider>');
  return value;
}
