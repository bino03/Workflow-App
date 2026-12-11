import { useCallback, useMemo, useState, type ReactNode } from 'react';
import { useLocation } from 'react-router';
import { ProjectInfoDrawer } from '@/components/projects/ProjectInfoDrawer';
import { useProjectInfos } from '@/hooks/useProjectInfos';
import type { ProjectEntry } from '@/types/project';
import { ProjectInfosContext } from './projectInfosContextValue';

/**
 * As fichas dos projetos e o drawer de uma, no `AppLayout`: abre-se em qualquer página, sem sair dela, e a página
 * Projetos lê a mesma lista (o que se grava no drawer aparece logo no cartão). Só lê do backend quando é preciso: na
 * página Projetos, ou com o drawer aberto — e aí só sincroniza do git o projeto aberto.
 */
export function ProjectInfosProvider({ children }: { children: ReactNode }) {
  // `project` não se limpa ao fechar (o conteúdo fica durante a animação); `session` muda a cada abertura, para o
  // drawer recomeçar em modo de leitura (ou de edição) com o formulário limpo.
  const [drawer, setDrawer] = useState<{ project: ProjectEntry | null; open: boolean; edit: boolean; session: number }>({
    project: null,
    open: false,
    edit: false,
    session: 0,
  });
  const onProjectsPage = useLocation().pathname === '/projects';
  const path = drawer.project?.path ?? null;
  const infos = useProjectInfos(onProjectsPage ? 'all' : drawer.open ? path : null);
  const { syncQuietly } = infos;

  const openProjectInfo = useCallback(
    (project: ProjectEntry, options?: { edit: boolean }) => {
      setDrawer((current) => ({ project, open: true, edit: options?.edit ?? false, session: current.session + 1 }));
      // ADR 0035: o último deploy está certo quando se consulta. Fora da página, é a leitura da ficha que sincroniza.
      if (onProjectsPage) syncQuietly(project.path);
    },
    [onProjectsPage, syncQuietly],
  );

  const value = useMemo(() => ({ ...infos, openProjectInfo }), [infos, openProjectInfo]);

  return (
    <ProjectInfosContext value={value}>
      {children}
      <ProjectInfoDrawer
        key={drawer.session}
        open={drawer.open}
        project={drawer.project}
        info={path ? infos.infos.find((info) => info.projectPath === path) : undefined}
        infos={infos.infos}
        loading={!infos.everRead}
        error={infos.everRead ? null : infos.error}
        onRetry={infos.refresh}
        startEditing={drawer.edit}
        onClose={() => setDrawer((current) => ({ ...current, open: false }))}
        onSave={infos.save}
        onRemove={infos.remove}
        onRegisterDeploy={infos.registerDeploy}
        onRemoveDeploy={infos.removeDeploy}
        gitWarnings={path ? (infos.gitWarnings[path] ?? []) : []}
        syncing={path !== null && infos.syncing === path}
        onSyncGit={infos.syncFromGit}
      />
    </ProjectInfosContext>
  );
}
