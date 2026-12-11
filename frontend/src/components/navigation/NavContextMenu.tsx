import { useState, type ReactElement } from 'react';
import { Dropdown, type MenuProps } from 'antd';
import { useNavigate } from 'react-router';
import { ENVIRONMENT_KIND_LABEL } from '@/components/projects/projectInfoFormat';
import { displayNames, joinProjects } from '@/components/terminals/projects';
import { StateIcon } from '@/components/terminals/StateIcon';
import { terminalStateMeta, wantsAttention } from '@/components/terminals/terminalDisplay';
import { ErrorHandler } from '@/errors/errorHandler';
import { useLayoutMode } from '@/hooks/useLayoutMode';
import { useSharedProjectInfos } from '@/hooks/useSharedProjectInfos';
import { useSharedTerminals } from '@/hooks/useSharedTerminals';
import { getCurrentCreation } from '@/services/creationService';
import { revealGuided } from '@/services/guidedService';
import { getCurrentImport } from '@/services/importService';
import { getProjectInfos } from '@/services/projectInfoService';
import { getProjects } from '@/services/projectService';
import { getApplications } from '@/services/upworkService';
import type { GuidedView } from '@/types/guided';
import type { NavRequest } from '@/types/navigation';
import type { ProjectEntry } from '@/types/project';
import type { ProjectInfo } from '@/types/projectInfo';
import type { ApplicationView } from '@/types/upwork';

type MenuItems = NonNullable<MenuProps['items']>;

/** O que os menus mostram e a moldura não tem: lê-se ao abrir cada menu, nunca antes. */
type MenuData = {
  projects?: ProjectEntry[];
  infos?: ProjectInfo[];
  importing?: boolean;
  applications?: ApplicationView[];
  creation?: GuidedView | null;
};

const LOADERS: Record<string, () => Promise<MenuData>> = {
  '/terminals': async () => ({ projects: await getProjects() }),
  '/projects': async () => {
    const [projects, infos] = await Promise.all([getProjects(), getProjectInfos()]);
    return { projects, infos };
  },
  '/library': async () => ({ importing: (await getCurrentImport()) !== null }),
  '/upwork': async () => ({ applications: await getApplications(false) }),
  '/new-project': async () => ({ creation: await getCurrentCreation() }),
};

/** Um submenu sem nada dentro fica desativado, em vez de abrir vazio. */
const submenu = (key: string, label: string, children: MenuItems) => ({ key, label, disabled: children.length === 0, children });

type NavContextMenuProps = {
  /** A página do separador (`NAV_ITEMS` do AppLayout). */
  to: string;
  children: ReactElement;
};

/**
 * Menu de contexto de um separador da navegação: atalhos para o que a página já sabe fazer, sem passar por ela. O que
 * é da página vai como pedido no estado da navegação (`useNavRequest`). Substitui o menu do browser num link, por isso
 * traz sempre "Abrir em separador novo".
 */
export function NavContextMenu({ to, children }: NavContextMenuProps) {
  const navigate = useNavigate();
  const { terminals, sight } = useSharedTerminals();
  const { openProjectInfo } = useSharedProjectInfos();
  const [layout, setLayout] = useLayoutMode();
  const [data, setData] = useState<MenuData>({});

  const request = (value: NavRequest) => void navigate(to, { state: { request: value } });
  const requestTerminals = (value: NavRequest) => void navigate('/terminals', { state: { request: value } });

  const projects = joinProjects(data.projects ?? [], terminals, []);
  // Os que têm terminais primeiro: são aqueles em que se está a trabalhar.
  const byUse = [...projects.filter((p) => p.terminals.length > 0), ...projects.filter((p) => p.terminals.length === 0)];

  const terminalsMenu = (): MenuItems[] => {
    const names = displayNames(projects);
    const calling = terminals.filter((t) => wantsAttention(t) && !sight?.visibleIds.includes(t.id));
    const stopped = terminals.filter((t) => t.status === 'stopped').length;
    const active = projects.find((p) => p.path === sight?.activePath);
    return [
      calling.map((terminal) => {
        const meta = terminalStateMeta(terminal);
        const project = projects.find((p) => p.path === terminal.cwd);
        return {
          key: `go:${terminal.id}`,
          icon: (
            <span className="mr-2 flex">
              <StateIcon icon={meta.icon} title={meta.label} slot />
            </span>
          ),
          label: `${project?.name} · ${names.get(terminal.id)}`,
          onClick: () => void navigate('/terminals', { state: { focusTerminalId: terminal.id } }),
        };
      }),
      [
        ...(active ? [{ key: 'new', label: `Novo terminal em ${active.name}`, onClick: () => request({ type: 'newTerminal', path: active.path }) }] : []),
        submenu(
          'new-in',
          active ? 'Novo terminal noutro projeto' : 'Novo terminal em',
          byUse.filter((p) => p !== active).map((p) => ({ key: `new:${p.path}`, label: p.name, onClick: () => request({ type: 'newTerminal', path: p.path }) })),
        ),
        { key: 'folder', label: 'Abrir outra pasta…', onClick: () => request({ type: 'openFolder' }) },
      ],
      [
        ...(stopped > 0 ? [{ key: 'reopen', label: `Reabrir os parados (${stopped})`, onClick: () => request({ type: 'reopenStopped' }) }] : []),
        { key: 'layout', label: layout === 'grid' ? 'Mudar para foco' : 'Mudar para grelha', onClick: () => setLayout(layout === 'grid' ? 'focus' : 'grid') },
      ],
    ];
  };

  const projectsMenu = (): MenuItems[] => {
    const nameOf = (path: string) => projects.find((p) => p.path === path)?.name;
    const sites = (data.infos ?? []).flatMap((info) =>
      info.environments.flatMap(({ id, kind, name, url }) => {
        const project = nameOf(info.projectPath);
        if (!url || !project) return [];
        return [{ key: `site:${id}`, label: `${project} · ${name || ENVIRONMENT_KIND_LABEL[kind]}`, onClick: () => void window.open(url, '_blank', 'noopener,noreferrer') }];
      }),
    );
    return [
      [
        submenu('open', 'Abrir nos Terminais', byUse.map((p) => ({ key: `open:${p.path}`, label: p.name, onClick: () => requestTerminals({ type: 'openProject', path: p.path }) }))),
        submenu('info', 'Ver ficha', (data.projects ?? []).map((p) => ({ key: `info:${p.path}`, label: p.name, onClick: () => openProjectInfo(p) }))),
        submenu('sites', 'Abrir site', sites),
      ],
    ];
  };

  const libraryMenu = (): MenuItems[] => [
    [
      { key: 'stacks', label: 'Stacks', onClick: () => request({ type: 'library', view: 'stacks' }) },
      submenu('designs', 'Designs', [
        { key: 'identities', label: 'Identidades', onClick: () => request({ type: 'library', view: 'identities' }) },
        { key: 'structures', label: 'Estruturas', onClick: () => request({ type: 'library', view: 'structures' }) },
      ]),
      { key: 'skills', label: 'Skills', onClick: () => request({ type: 'library', view: 'skills' }) },
    ],
    // Uma importação de cada vez (ADR 0019): com uma aberta, vai-se a ela.
    [data.importing ? { key: 'import', label: 'Ver a importação aberta', onClick: () => void navigate(to) } : { key: 'import', label: 'Importar…', onClick: () => request({ type: 'import' }) }],
  ];

  const upworkMenu = (): MenuItems[] => [
    [
      { key: 'new', label: 'Nova candidatura', onClick: () => request({ type: 'newApplication' }) },
      submenu('applications', 'Abrir candidatura', (data.applications ?? []).map((a) => ({ key: `application:${a.id}`, label: a.title, onClick: () => request({ type: 'application', id: a.id }) }))),
    ],
    [
      { key: 'profile', label: 'Perfil', onClick: () => request({ type: 'upworkProfile' }) },
      { key: 'archived', label: 'Arquivadas', onClick: () => request({ type: 'archivedApplications' }) },
    ],
  ];

  const newProjectMenu = (): MenuItems[] => {
    const { creation } = data;
    if (!creation) return [];
    const reveal = async () => {
      try {
        const terminal = await revealGuided(creation.id);
        void navigate('/terminals', { state: { focusTerminalId: terminal.id } });
      } catch (e) {
        ErrorHandler.handle(e);
      }
    };
    return [
      [
        { key: 'creation', label: 'Ver a criação aberta', onClick: () => void navigate(to) },
        { key: 'reveal', label: 'Ver o terminal da criação', onClick: () => void reveal() },
      ],
    ];
  };

  const menus: Record<string, () => MenuItems[]> = {
    '/terminals': terminalsMenu,
    '/projects': projectsMenu,
    '/library': libraryMenu,
    '/upwork': upworkMenu,
    '/new-project': newProjectMenu,
  };
  const groups: MenuItems[] = [
    ...(menus[to]?.() ?? []),
    [{ key: 'tab', label: 'Abrir em separador novo', onClick: () => void window.open(to, '_blank', 'noopener') }],
  ];
  // Uma linha entre grupos, nunca no início, no fim ou duas seguidas.
  const items = groups.filter((group) => group.length > 0).flatMap((group, index) => (index === 0 ? group : [{ type: 'divider' as const }, ...group]));

  return (
    <Dropdown
      trigger={['contextMenu']}
      menu={{ items }}
      onOpenChange={(open) => {
        if (open) LOADERS[to]?.().then(setData).catch((e: unknown) => ErrorHandler.handle(e));
      }}
    >
      {/* O Dropdown junta classes ao filho, e o className do NavLink é uma função: fica no invólucro. */}
      <span className="flex items-stretch" data-nav-item={to}>
        {children}
      </span>
    </Dropdown>
  );
}
