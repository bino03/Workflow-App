import { useMemo, useState } from 'react';
import { SearchOutlined } from '@ant-design/icons';
import { Alert, Button, Empty, Input, Spin } from 'antd';
import { PageHeader } from '@/components/common/PageHeader';
import { ProjectCard } from '@/components/projects/ProjectCard';
import { LIFECYCLES, lifecycleLabel } from '@/components/projects/projectInfoFormat';
import { useProjects } from '@/hooks/useProjects';
import { useSharedProjectInfos } from '@/hooks/useSharedProjectInfos';
import type { Lifecycle } from '@/types/projectInfo';

// Preferência do dispositivo, no localStorage (docs/database.md): os ciclos de vida escolhidos, em JSON; [] = Todos.
const FILTER_KEY = 'workflow-app.projects-lifecycle-filter';

function readSavedFilter(): ReadonlySet<Lifecycle> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(FILTER_KEY) ?? '[]');
    // Um valor estragado ou um ciclo de vida que deixou de existir não pode esconder projetos.
    return new Set(Array.isArray(saved) ? LIFECYCLES.filter((lifecycle) => saved.includes(lifecycle)) : []);
  } catch {
    return new Set();
  }
}

function saveFilter(selected: ReadonlySet<Lifecycle>) {
  try {
    localStorage.setItem(FILTER_KEY, JSON.stringify([...selected]));
  } catch {
    // localStorage indisponível: a escolha dura só esta visita.
  }
}

/** A ficha de cada projeto do registo: ciclo de vida, onde corre e o último deploy (spec informacao-dos-projetos). */
export function ProjectsPage() {
  const projects = useProjects();
  const infos = useSharedProjectInfos();
  // Vários ciclos de vida ao mesmo tempo (mostra-se a união); nenhum escolhido = Todos. Guardado neste browser.
  const [selected, setSelected] = useState<ReadonlySet<Lifecycle>>(readSavedFilter);
  const choose = (next: ReadonlySet<Lifecycle>) => {
    setSelected(next);
    saveFilter(next);
  };
  const toggle = (lifecycle: Lifecycle) => {
    const next = new Set(selected);
    if (next.has(lifecycle)) next.delete(lifecycle);
    else next.add(lifecycle);
    choose(next);
  };
  const [search, setSearch] = useState('');

  const openInfo = (path: string, options?: { edit: boolean }) => {
    const project = projects.projects.find((candidate) => candidate.path === path);
    if (project) infos.openProjectInfo(project, options);
  };

  const infoByPath = useMemo(() => new Map(infos.infos.map((info) => [info.projectPath, info])), [infos.infos]);

  const countOf = (lifecycle: Lifecycle) => projects.projects.filter((project) => infoByPath.get(project.path)?.lifecycle === lifecycle).length;

  const shown = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return projects.projects.filter(
      (project) =>
        (selected.size === 0 || selected.has(infoByPath.get(project.path)?.lifecycle as Lifecycle)) &&
        (!needle || project.name.toLowerCase().includes(needle)),
    );
  }, [projects.projects, infoByPath, selected, search]);

  const loading = projects.loading || infos.loading;
  const error = projects.error ?? infos.error;
  const reload = () => {
    projects.refresh();
    infos.refresh();
  };

  return (
    <div className="flex flex-col">
      <PageHeader
        kicker="Projetos"
        title="As tuas aplicações"
        description="Onde cada projeto corre, em que URL e quando foi o último deploy."
        actions={
          <Input
            className="w-[280px]"
            prefix={<SearchOutlined className="opacity-50" />}
            placeholder="Pesquisar projetos…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            allowClear
            aria-label="Pesquisar projetos"
          />
        }
      />

      <div className="px-[var(--wfa-page-gutter)] pt-3 pb-6 flex flex-col gap-3">
      <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Filtrar por ciclo de vida">
        <button type="button" className="filter-chip" aria-pressed={selected.size === 0} onClick={() => choose(new Set())}>
          Todos <span className="font-mono text-[11.5px] text-text-3">{projects.projects.length}</span>
        </button>
        {LIFECYCLES.map((lifecycle) => (
          <button key={lifecycle} type="button" className="filter-chip" aria-pressed={selected.has(lifecycle)} onClick={() => toggle(lifecycle)}>
            {lifecycleLabel(lifecycle)} <span className="font-mono text-[11.5px] text-text-3">{countOf(lifecycle)}</span>
          </button>
        ))}
      </div>

      {error ? (
        <Alert
          type="error"
          showIcon
          title={error}
          action={
            <Button size="small" onClick={reload}>
              Tentar de novo
            </Button>
          }
        />
      ) : loading ? (
        <div className="flex justify-center py-16">
          <Spin />
        </div>
      ) : projects.projects.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={
            <span className="text-text-2">
              Nenhum projeto encontrado. Confirma o <span className="font-mono">WORKFLOW_PATH</span> e as <span className="font-mono">ALLOWED_ROOTS</span> do
              backend.
            </span>
          }
        />
      ) : shown.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={<span className="text-text-2">Nenhum projeto com esse filtro.</span>} />
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(320px,1fr))] gap-3">
          {shown.map((project) => (
            <ProjectCard key={project.path} project={project} info={infoByPath.get(project.path)} onOpen={openInfo} />
          ))}
        </div>
      )}
      </div>
    </div>
  );
}
