import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Alert, Button, Spin, type MenuProps } from 'antd';
import { accountLabelOf } from '@/components/accounts/accountLabel';
import { ContextSizeNotice } from '@/components/terminals/ContextSizeNotice';
import { EmptyProjectAnimation } from '@/components/terminals/EmptyProjectAnimation';
import { NoProjectAnimation } from '@/components/terminals/NoProjectAnimation';
import { ResumeSessionModal } from '@/components/terminals/new/ResumeSessionModal';
import { ProjectSwitcher } from '@/components/terminals/ProjectSwitcher';
import { DEFAULT_GRID_STYLE, type GridStyle, firstFreeSlot, initialSlotIds, slotPlacement } from '@/components/terminals/gridStyle';
import { GridStylePicker } from '@/components/terminals/GridStylePicker';
import { displayNames, type Project, joinProjects, projectsWithTerminals } from '@/components/terminals/projects';
import { TerminalGrid } from '@/components/terminals/TerminalGrid';
import { TerminalsHeader } from '@/components/terminals/TerminalsHeader';
import { parseTerminalMenuKey, terminalMenuItems, type TerminalViewAction } from '@/components/terminals/terminalMenu';
import { PreviewPortsModal } from '@/components/terminals/PreviewPortsModal';
import { type PaneViewIcon, TerminalPane } from '@/components/terminals/TerminalPane';
import { TerminalSidebar } from '@/components/terminals/TerminalSidebar';
import { ErrorHandler, getApiErrorResponse } from '@/errors/errorHandler';
import { getUserFriendlyMessage } from '@/errors/errorMessages';
import { useConfirm } from '@/hooks/useConfirm';
import { useLayoutMode } from '@/hooks/useLayoutMode';
import { useNavRequest } from '@/hooks/useNavRequest';
import { useProjects } from '@/hooks/useProjects';
import { useKeybindings } from '@/hooks/useKeybindings';
import { useShortcuts } from '@/hooks/useShortcuts';
import { formatBinding } from '@/keyboard/shortcuts';
import { usePublishSight, useSharedTerminals } from '@/hooks/useSharedTerminals';
import { artifactsKey } from '@/hooks/useTerminals';
import { useAccounts } from '@/hooks/useAccounts';
import { useUsage } from '@/hooks/useUsage';
import { useProjectTasks } from '@/hooks/useProjectTasks';
import { ProjectTasksPanel } from '@/components/projectTasks/ProjectTasksPanel';
import { ArtifactViewer } from '@/components/artifacts/ArtifactViewer';
import { ArtifactsGallery } from '@/components/artifacts/ArtifactsGallery';
import { useArtifactsSeen } from '@/hooks/useArtifactsSeen';
import { useProjectArtifacts } from '@/hooks/useProjectArtifacts';
import type { ArtifactView } from '@/types/artifacts';
import { OpenFolderModal } from '@/components/terminals/new/OpenFolderModal';
import { useStatusBar } from '@/hooks/useStatusBar';
import { getFolders, setFavoriteFolder } from '@/services/folderService';
import { notificationService } from '@/services/general/notificationService';
import { getTerminalContext } from '@/services/terminalService';
import { estimateTerminalSize } from '@/terminal/terminalSize';
import type { SavedSession } from '@/types/session';
import type { CreateTerminalBody, DevPort, TerminalSize, TerminalView } from '@/types/terminal';

const PANE_HEADER_HEIGHT = 26; // --wfa-row-height

/** As dicas da barra de estado (proposta C), com a bind atual de cada ação; uma ação sem bind não aparece. */
const STATUS_HINTS = [
  { id: 'newTerminal', label: 'novo' },
  { id: 'splitToggle', label: 'dividir' },
  { id: 'projectSwitch', label: 'projeto' },
  { id: 'toggleTasks', label: 'tarefas' },
  { id: 'toggleArtifacts', label: 'artefactos' },
];
const FONT_DELTA_LIMITS = { min: -4, max: 16 };

// Preferência do dispositivo — não sobrevive à falta de localStorage, mas nunca bloqueia a lateral.
const SIDEBAR_COLLAPSE_KEY = 'workflow-app.sidebar-collapsed';
function readSidebarCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1';
  } catch {
    return false;
  }
}

// ADR 0037: aberto/fechado é global (não por projeto) e do dispositivo; fechado por omissão, como no protótipo.
const TASKS_PANEL_KEY = 'workflow-app.tasks-panel-open';
function readTasksPanelOpen(): boolean {
  try {
    return localStorage.getItem(TASKS_PANEL_KEY) === '1';
  } catch {
    return false;
  }
}

/** O foco/split/ampliado ficam por projeto — trocar de separador nunca mistura nem perde o de outro.
 * `gridStyle`/`slotIds` (spec docs/features/estilos-de-grelha.md) só se usam fora de `classic` — os
 * lugares fixos do estilo escolhido, na Grelha. */
type ProjectLayout = {
  selectedId: string | null;
  splitId: string | null;
  enlargedId: string | null;
  activeId: string | null;
  previousId: string | null;
  gridStyle: GridStyle;
  slotIds: (string | null)[];
};
const EMPTY_LAYOUT: ProjectLayout = {
  selectedId: null,
  splitId: null,
  enlargedId: null,
  activeId: null,
  previousId: null,
  gridStyle: DEFAULT_GRID_STYLE,
  slotIds: [],
};

/**
 * O estilo/lugares da grelha, por projeto (spec estilos-de-grelha, revisto 2026-09-29 — o dono pediu que
 * sobrevivesse a navegar para a Biblioteca, não só a trocar de separador): guardado no `localStorage` por
 * caminho, sobrevive a desmontar `TerminalsPage` (a rota `/library` é outra árvore React) e a recarregar a
 * página. O resto do `ProjectLayout` (foco/split/ampliado) continua só em memória, sem mudança.
 */
const GRID_LAYOUT_KEY_PREFIX = 'workflow-app.grid-layout.';
type GridPreference = Pick<ProjectLayout, 'gridStyle' | 'slotIds'>;
function readGridPreference(path: string): GridPreference {
  try {
    const raw = localStorage.getItem(GRID_LAYOUT_KEY_PREFIX + path);
    if (!raw) return { gridStyle: DEFAULT_GRID_STYLE, slotIds: [] };
    const parsed = JSON.parse(raw) as Partial<GridPreference>;
    return {
      gridStyle: parsed.gridStyle ?? DEFAULT_GRID_STYLE,
      slotIds: Array.isArray(parsed.slotIds) ? parsed.slotIds : [],
    };
  } catch {
    return { gridStyle: DEFAULT_GRID_STYLE, slotIds: [] };
  }
}
function writeGridPreference(path: string, gridStyle: GridStyle, slotIds: (string | null)[]) {
  try {
    localStorage.setItem(GRID_LAYOUT_KEY_PREFIX + path, JSON.stringify({ gridStyle, slotIds }));
  } catch {
    // localStorage indisponível: a escolha dura só esta visita.
  }
}
function defaultLayoutFor(path: string): ProjectLayout {
  return { ...EMPTY_LAYOUT, ...readGridPreference(path) };
}

/** `id` passa a ter o foco no seu projeto: na grelha amplia-o; no foco dividido seleciona-o (sai do split). */
function focusedLayout(current: ProjectLayout, id: string, grid: boolean): ProjectLayout {
  if (grid) return { ...current, enlargedId: id, activeId: id };
  return { ...current, selectedId: id, splitId: null, activeId: id, previousId: current.selectedId };
}

/**
 * Terminais navegados **por projeto** (spec docs/features/separadores-de-projetos.md, 2026-09-28): a
 * lateral lista os projetos (registo do Workflow + terminais existentes), cada projeto aberto ganha um
 * separador tipo browser, e dentro dele mantém-se o foco dividido/grelha da spec original (docs/features/terminais.md
 * §3) — mas só com os terminais desse projeto. Os terminais de projetos não ativos continuam montados
 * (escondidos, sem replay), exatamente como um terminal "fora do ecrã" já ficava antes desta spec.
 */
export function TerminalsPage() {
  const { terminals, loading: terminalsLoading, error, refresh, create, reopen, rename, close, markExited, startPreview, stopPreview, artifactsVersion } =
    useSharedTerminals();
  const { projects: registry, loading: registryLoading } = useProjects();
  const confirm = useConfirm();
  const mainRef = useRef<HTMLDivElement>(null);
  const [favorites, setFavorites] = useState<string[]>([]);
  const [favoritesVersion, setFavoritesVersion] = useState(0);
  const [layout] = useLayoutMode();
  const { now } = useUsage();
  const { view: accountsView } = useAccounts();

  const [openPaths, setOpenPaths] = useState<string[]>([]);
  const [activePath, setActivePath] = useState<string | null>(null);
  // Os artefactos do projeto ativo (ADR 0044), relidos quando o canal de eventos diz que a lista dele mudou.
  const artifactsRefreshKey = activePath ? `${artifactsVersion.all}:${artifactsVersion.byPath[artifactsKey(activePath)] ?? 0}` : '';
  const { artifacts: projectArtifacts, remove: removeProjectArtifact } = useProjectArtifacts(activePath, artifactsRefreshKey);
  // O artefacto no visualizador (ADR 0044, Fase 2), do projeto `path`: noutro projeto ativo não se mostra. Vem da lista
  // relida: segue a republicação (recarrega) e fecha-se sozinho se a cópia sair.
  const [openArtifact, setOpenArtifact] = useState<{ path: string; artifact: ArtifactView } | null>(null);
  const shownArtifact =
    openArtifact && openArtifact.path === activePath
      ? projectArtifacts
        ? (projectArtifacts.find((artifact) => artifact.id === openArtifact.artifact.id) ?? null)
        : openArtifact.artifact
      : null;
  const closeArtifact = useCallback(() => setOpenArtifact(null), []);
  // A galeria dos artefactos do projeto `galleryPath`, no lugar da grelha (aberta pelo botão da lateral). O
  // visualizador abre-se por cima dela: fechá-lo volta à galeria.
  const [galleryPath, setGalleryPath] = useState<string | null>(null);
  const [gallerySeenAt, setGallerySeenAt] = useState<string | undefined>(undefined);
  const shownGallery = galleryPath !== null && galleryPath === activePath && !shownArtifact;
  const closeGallery = useCallback(() => setGalleryPath(null), []);
  const artifactsSeen = useArtifactsSeen(activePath, projectArtifacts);
  const { markSeen: markArtifactsSeen } = artifactsSeen;
  // Com a galeria à vista, o que chega já está visto.
  useEffect(() => {
    if (shownGallery) markArtifactsSeen();
  }, [shownGallery, markArtifactsSeen]);
  /** O botão da lateral: abre a galeria, ou fecha a galeria e o visualizador e volta aos terminais. */
  const toggleArtifacts = useCallback(() => {
    if (!activePath) return;
    const showing = galleryPath === activePath || openArtifact?.path === activePath;
    setOpenArtifact(null);
    setGalleryPath(showing ? null : activePath);
    // Os "novo" da galeria contam a partir do que estava visto ao abri-la (abrir marca tudo como visto logo a seguir).
    if (!showing) setGallerySeenAt(artifactsSeen.seenAt);
  }, [activePath, galleryPath, openArtifact, artifactsSeen.seenAt]);
  const [layouts, setLayouts] = useState<Record<string, ProjectLayout>>({});
  const seeded = useRef(false);

  const [resumePath, setResumePath] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  /** Terminal com várias portas à escuta, à espera de que se escolha uma (PreviewPortsModal). */
  const [previewChoice, setPreviewChoice] = useState<{ id: string; ports: DevPort[] } | null>(null);
  const [previewStarting, setPreviewStarting] = useState<number | null>(null);
  const [reopening, setReopening] = useState<Set<string>>(new Set());
  const [reopeningAll, setReopeningAll] = useState(false);
  const [creatingIn, setCreatingIn] = useState<string | null>(null);
  const [fontDelta, setFontDelta] = useState(0);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarCollapsed);
  const [tasksOpen, setTasksOpen] = useState(readTasksPanelOpen);
  // Abrir o painel pede o foco para o campo novo; mudar de projeto com ele aberto não (o foco fica no terminal).
  const tasksFocusRef = useRef(false);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [openFolderOpen, setOpenFolderOpen] = useState(false);
  const closeSwitcher = useCallback(() => setSwitcherOpen(false), []);
  const { view: keybindingsView } = useKeybindings();
  const switchBinding = keybindingsView?.actions.find((a) => a.id === 'projectSwitch')?.binding ?? null;
  const switcherHint = switchBinding ? formatBinding(switchBinding) : null;
  const newTerminalBinding = keybindingsView?.actions.find((a) => a.id === 'newTerminal')?.binding ?? null;
  const newTerminalHint = newTerminalBinding ? formatBinding(newTerminalBinding) : null;
  const tasksBinding = keybindingsView?.actions.find((a) => a.id === 'toggleTasks')?.binding ?? null;
  const tasksHint = tasksBinding ? formatBinding(tasksBinding) : null;
  // Sem bind por omissão: só existe se o dono a puser nas Definições → Atalhos.
  const artifactsBinding = keybindingsView?.actions.find((a) => a.id === 'toggleArtifacts')?.binding ?? null;
  const artifactsHint = artifactsBinding ? formatBinding(artifactsBinding) : null;
  const closeBinding = keybindingsView?.actions.find((a) => a.id === 'closeTerminal')?.binding ?? null;
  const closeLabel = closeBinding ? `Fechar o terminal (${formatBinding(closeBinding)})` : 'Fechar o terminal';

  useEffect(() => {
    let cancelled = false;
    getFolders()
      .then((list) => !cancelled && setFavorites(list.favorites.map((f) => f.path)))
      .catch((e: unknown) => ErrorHandler.handle(e));
    return () => {
      cancelled = true;
    };
  }, [favoritesVersion]);

  const projects = useMemo(() => joinProjects(registry, terminals, favorites), [registry, terminals, favorites]);
  const names = useMemo(() => displayNames(projects), [projects]);
  /** O nome num aviso: com o projeto, quando não é o ativo ("Terminal 1" sozinho não diria de onde vem). */
  const nameInNotice = (id: string) => {
    const project = projects.find((p) => p.terminals.some((t) => t.id === id));
    const name = names.get(id) ?? 'O terminal';
    return project && project.path !== activePath ? `${name} (${project.name})` : name;
  };
  const grid = layout === 'grid';

  // "Ver terminal" de uma importação (ADR 0019) chega com o id no estado da navegação — a página monta de novo.
  const location = useLocation();
  const navigate = useNavigate();
  const navigationState = location.state as { focusTerminalId?: string } | null;
  const focusFromNavigation = navigationState?.focusTerminalId;
  const [handledFocusId, setHandledFocusId] = useState<string | null>(null);

  // Ao carregar: um separador por cada projeto que já tem terminais (spec §3) — só uma vez. Um terminal pedido pela
  // navegação (mais abaixo) pode já ter aberto o seu separador: junta-se a estes e fica o ativo.
  useEffect(() => {
    if (seeded.current || terminalsLoading || registryLoading) return;
    seeded.current = true;
    const paths = projectsWithTerminals(projects).map((p) => p.path);
    setOpenPaths((prev) => [...paths, ...prev.filter((path) => !paths.includes(path))]);
    setActivePath((prev) => prev ?? paths[0] ?? null);
  }, [terminalsLoading, registryLoading, projects]);

  const openProjects = useMemo(
    () => openPaths.map((path) => projects.find((p) => p.path === path)).filter((p): p is Project => !!p),
    [openPaths, projects],
  );
  const activeProject = useMemo(() => projects.find((p) => p.path === activePath) ?? null, [projects, activePath]);
  const activeTerminals = useMemo(() => activeProject?.terminals ?? [], [activeProject]);
  const projectTasks = useProjectTasks(activeProject?.path ?? null);
  const openTaskCount = projectTasks.tasks.filter((task) => !task.done).length;

  const layoutFor = useCallback((path: string) => layouts[path] ?? defaultLayoutFor(path), [layouts]);
  const updateLayout = useCallback((path: string, patch: Partial<ProjectLayout>) => {
    setLayouts((prev) => ({ ...prev, [path]: { ...(prev[path] ?? defaultLayoutFor(path)), ...patch } }));
  }, []);

  const activeLayout = activePath ? layoutFor(activePath) : EMPTY_LAYOUT;
  // A seleção tem de apontar sempre para um terminal do projeto ativo que existe (fechar, terminar…).
  const existsInActive = useCallback((id: string | null) => !!id && activeTerminals.some((t) => t.id === id), [activeTerminals]);
  const primaryId = existsInActive(activeLayout.selectedId) ? activeLayout.selectedId : (activeTerminals[0]?.id ?? null);
  const secondaryId = existsInActive(activeLayout.splitId) && activeLayout.splitId !== primaryId ? activeLayout.splitId : null;
  const enlarged = grid && existsInActive(activeLayout.enlargedId) ? activeLayout.enlargedId : null;
  const keyboardId = grid
    ? (enlarged ?? (existsInActive(activeLayout.activeId) ? activeLayout.activeId : null))
    : activeLayout.activeId === secondaryId && secondaryId
      ? secondaryId
      : primaryId;
  const keyboardName = keyboardId ? (names.get(keyboardId) ?? null) : null;
  const statusHints = useMemo(
    () =>
      STATUS_HINTS.flatMap(({ id, label }) => {
        const binding = keybindingsView?.actions.find((a) => a.id === id)?.binding;
        return binding ? [`${formatBinding(binding)} ${label}`] : [];
      }),
    [keybindingsView],
  );
  const statusContent = useMemo(
    () => (
      <>
        {keyboardName && (
          <span data-status-keyboard>
            Teclado em <span className="text-accent">{keyboardName}</span>
          </span>
        )}
        <span className="flex-1" />
        {statusHints.map((hint) => (
          <span key={hint}>{hint}</span>
        ))}
      </>
    ),
    [keyboardName, statusHints],
  );
  useStatusBar(statusContent);
  const gridStyle = activeLayout.gridStyle;
  const usesSlots = gridStyle.kind !== 'classic';
  // Um lugar cujo id já não existe (fechado) conta como vazio — lido sempre por este filtro, nunca por um
  // efeito que limpa `slotIds` à parte (spec estilos-de-grelha §4.1).
  const sanitizedSlotIds = activeLayout.slotIds.map((id) => (existsInActive(id) ? id : null));
  const visibleIds = grid
    ? enlarged
      ? [enlarged]
      : usesSlots
        ? sanitizedSlotIds.filter((id): id is string => !!id)
        : activeTerminals.map((t) => t.id)
    : [primaryId, secondaryId].filter((id): id is string => !!id);
  // O losango "Terminais" da navegação só acende pelo que não está nesta lista (nem noutro projeto).
  usePublishSight(activePath, visibleIds);
  const shortcutIndex = useMemo(() => new Map(activeTerminals.map((t, i) => [t.id, i])), [activeTerminals]);

  /** Esconde/mostra a lateral — botão na lateral ou `AltGr+.`, em qualquer sítio (também com um terminal focado). */
  const toggleSidebarCollapsed = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
      } catch {
        // localStorage indisponível: a escolha dura só esta visita.
      }
      return next;
    });
  }, []);

  const toggleTasksOpen = useCallback(() => {
    setTasksOpen((prev) => {
      const next = !prev;
      tasksFocusRef.current = next;
      try {
        localStorage.setItem(TASKS_PANEL_KEY, next ? '1' : '0');
      } catch {
        // localStorage indisponível: a escolha dura só esta visita.
      }
      return next;
    });
  }, []);

  const paneSize = useCallback((split: boolean): TerminalSize => {
    const main = mainRef.current;
    const width = main?.clientWidth ?? window.innerWidth - 288;
    const height = (main?.clientHeight ?? window.innerHeight - 74) - PANE_HEADER_HEIGHT - 10;
    return estimateTerminalSize(split ? width / 2 - 14 : width - 14, height);
  }, []);

  /** Abre/foca o separador de `path` e faz de `id` o foco (respeita foco dividido vs. grelha). */
  const focusTerminal = useCallback(
    (path: string, id: string) => {
      setOpenArtifact(null);
      setGalleryPath(null);
      setOpenPaths((prev) => (prev.includes(path) ? prev : [...prev, path]));
      setActivePath(path);
      setLayouts((prev) => ({ ...prev, [path]: focusedLayout(prev[path] ?? defaultLayoutFor(path), id, grid) }));
    },
    [grid],
  );

  // Um terminal pedido pela navegação ganha o foco assim que está na lista. Pode ser pedido com esta página já aberta:
  // aí ela não monta de novo, e o terminal novo ainda não está na lista.
  const focusTarget = focusFromNavigation ? terminals.find((t) => t.id === focusFromNavigation) : undefined;
  if (focusTarget && handledFocusId !== focusTarget.id) {
    setHandledFocusId(focusTarget.id);
    focusTerminal(focusTarget.cwd, focusTarget.id);
  }

  useEffect(() => {
    if (!focusFromNavigation) return;
    // O estado limpa-se para um "voltar" (ou recarregar) não repetir o pedido.
    if (handledFocusId === focusFromNavigation) void navigate(location.pathname, { replace: true, state: null });
    else if (!terminalsLoading && !focusTarget) refresh();
  }, [focusFromNavigation, handledFocusId, terminalsLoading, focusTarget, refresh, navigate, location.pathname]);

  /**
   * Clicar um terminal (lateral, mosaico, ou painel): abre/foca o separador do projeto dele e dá-lhe o
   * teclado — na grelha, nunca amplia (um clique só edita no mosaico; duplo clique amplia, ver
   * `enlargeTerminal`). Ao mudar de projeto mantém o separador tal como ficou ("trocar de separador e
   * voltar mostra o projeto tal como foi deixado", spec separadores-de-projetos §3). Fora de `classic`
   * (spec estilos-de-grelha), um terminal que não está em nenhum lugar troca para o lugar que tinha o
   * teclado — nunca o mais antigo (§2 "Excesso").
   */
  const selectTerminal = useCallback(
    (id: string) => {
      const project = projects.find((p) => p.terminals.some((t) => t.id === id));
      if (!project) return;
      const path = project.path;
      setOpenArtifact(null);
      setGalleryPath(null);
      setOpenPaths((prev) => (prev.includes(path) ? prev : [...prev, path]));
      setActivePath(path);
      setLayouts((prev) => {
        const current = prev[path] ?? defaultLayoutFor(path);
        if (grid) {
          if (current.gridStyle.kind === 'classic' || current.slotIds.includes(id)) {
            return { ...prev, [path]: { ...current, activeId: id } };
          }
          const targetIndex = current.slotIds.indexOf(current.activeId);
          const slotIds = [...current.slotIds];
          slotIds[targetIndex === -1 ? 0 : targetIndex] = id;
          writeGridPreference(path, current.gridStyle, slotIds);
          return { ...prev, [path]: { ...current, slotIds, activeId: id } };
        }
        const inProject = (candidate: string | null) => !!candidate && project.terminals.some((t) => t.id === candidate);
        if (id === current.splitId) return { ...prev, [path]: { ...current, activeId: id } };
        const primary = inProject(current.selectedId) ? current.selectedId : (project.terminals[0]?.id ?? null);
        if (id !== primary) return { ...prev, [path]: { ...current, previousId: primary, selectedId: id, activeId: id } };
        return { ...prev, [path]: { ...current, activeId: id } };
      });
    },
    [projects, grid],
  );

  /** Botão de estilo da grelha: muda o arranjo do projeto ativo e recalcula os lugares a partir dos
   * terminais já visíveis (ordem do `shortcutIndex`, a mesma do Alt+1…9). Guardado por projeto — sobrevive
   * a trocar de separador, a navegar para a Biblioteca, e a recarregar a página. */
  const setGridStyle = useCallback(
    (style: GridStyle) => {
      if (!activePath) return;
      const slotIds = initialSlotIds(style, activeTerminals.map((t) => t.id));
      writeGridPreference(activePath, style, slotIds);
      updateLayout(activePath, { gridStyle: style, slotIds });
    },
    [activePath, activeTerminals, updateLayout],
  );

  /** O "+" de um lugar vazio na grelha (estilo != classic): cria um terminal novo e ocupa-o logo. */
  const handleSlotNew = async (index: number) => {
    if (!activePath) return;
    setCreatingIn(activePath);
    try {
      const view = await create({ cwd: activePath, mode: 'new', ...paneSize(false) });
      setLayouts((prev) => {
        const current = prev[activePath] ?? defaultLayoutFor(activePath);
        const slotIds = [...current.slotIds];
        slotIds[index] = view.id;
        writeGridPreference(activePath, current.gridStyle, slotIds);
        return { ...prev, [activePath]: { ...current, slotIds, activeId: view.id } };
      });
    } catch (e) {
      ErrorHandler.handle(e);
    } finally {
      setCreatingIn(null);
    }
  };

  /** Duplo clique num mosaico (ou Alt+1…9): amplia-o para fullscreen — só dentro do projeto já ativo. */
  const enlargeTerminal = useCallback(
    (id: string) => {
      if (!activePath) return;
      updateLayout(activePath, { enlargedId: id, activeId: id });
    },
    [activePath, updateLayout],
  );

  /** Clique fora de qualquer mosaico, na grelha: larga o teclado do que estava em edição. */
  const clearGridFocus = useCallback(() => {
    if (!activePath) return;
    updateLayout(activePath, { activeId: null });
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, [activePath, updateLayout]);

  /** Sair da ampliação ("Voltar à grelha", Esc, Alt+\, Alt+N no já ampliado): larga o teclado também —
   * ao voltar à grelha o terminal não deve continuar como se estivesse pronto a escrever. */
  const exitEnlarge = useCallback(() => {
    if (!activePath) return;
    updateLayout(activePath, { enlargedId: null, activeId: null });
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, [activePath, updateLayout]);

  /**
   * Um terminal novo aberto fora do "+" de um lugar ("+" da lateral, "Noutra conta", Novo terminal, Retomar sessão,
   * atalho): na grelha com lugares e um livre, ocupa o primeiro, **sem ampliar**, e fica com o teclado (como o
   * `handleSlotNew`); grelha cheia, `classic` ou foco dividido → como antes (`focusedLayout`). Spec estilos-de-grelha §2.
   */
  const handleCreate = async (body: Omit<CreateTerminalBody, 'cols' | 'rows'>) => {
    // Os terminais que o projeto já tinha — o novo ainda não está em `projects` neste render.
    const existing = new Set(projects.find((p) => p.path === body.cwd)?.terminals.map((t) => t.id) ?? []);
    const view = await create({ ...body, ...paneSize(false) });
    const path = body.cwd;
    setOpenPaths((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setActivePath(path);
    setLayouts((prev) => {
      const current = prev[path] ?? defaultLayoutFor(path);
      const index = grid ? firstFreeSlot(current.gridStyle, current.slotIds, (id) => existing.has(id)) : -1;
      if (index === -1) return { ...prev, [path]: focusedLayout(current, view.id, grid) };
      const slotIds = [...current.slotIds];
      while (slotIds.length < index) slotIds.push(null);
      slotIds[index] = view.id;
      writeGridPreference(path, current.gridStyle, slotIds);
      // Sai de uma ampliação que estivesse aberta: senão o lugar ocupado ficava fora de vista.
      return { ...prev, [path]: { ...current, slotIds, enlargedId: null, activeId: view.id } };
    });
  };

  /** `ResumeSessionModal`: cria um terminal a retomar a sessão escolhida na pasta já conhecida. */
  const handleResumeSession = async (sessionId: string, accountId?: string) => {
    if (!resumePath) return;
    await handleCreate({ cwd: resumePath, mode: 'resume', sessionId, accountId });
  };

  /** Uma sessão gravada da lateral (proposta C): retoma já, na conta em que a conversa foi feita (fora da app = a principal), para não reenviar o contexto a outra conta. */
  const handleResumeFromSidebar = async (path: string, session: SavedSession) => {
    try {
      await handleCreate({ cwd: path, mode: 'resume', sessionId: session.id, accountId: session.accountId ?? 'primary' });
    } catch (e) {
      ErrorHandler.handle(e);
    }
  };

  /** O "+" de um projeto (lateral, cabeçalho da grelha): mais um terminal, sessão nova, sem drawer. "Noutra conta" traz o `accountId`. */
  const handleNewInProject = async (path: string, accountId?: string) => {
    setCreatingIn(path);
    try {
      await handleCreate({ cwd: path, mode: 'new', accountId });
    } catch (e) {
      ErrorHandler.handle(e);
    } finally {
      setCreatingIn(null);
    }
  };

  /**
   * Escolher um projeto no seletor (ADR 0036): só o ativa — vazio, mostra a animação decorativa e a lateral tem as
   * ações (noutra conta, retomar). Ao contrário do antigo clique no projeto, não cria nada sozinho.
   */
  const activateProject = (path: string) => {
    setOpenPaths((prev) => (prev.includes(path) ? prev : [...prev, path]));
    setActivePath(path);
  };

  /** Esconde o separador — os terminais do projeto continuam a correr (spec §3). */
  const closeTab = useCallback(
    (path: string) => {
      setOpenPaths((prev) => prev.filter((p) => p !== path));
      setActivePath((current) => {
        if (current !== path) return current;
        const next = openPaths.filter((p) => p !== path);
        return next[0] ?? null;
      });
    },
    [openPaths],
  );

  const handleToggleFavorite = async (path: string, favorite: boolean) => {
    try {
      await setFavoriteFolder(path, favorite);
      setFavoritesVersion((n) => n + 1);
    } catch (e) {
      ErrorHandler.handle(e);
    }
  };

  const reopenOne = async (id: string, accountId?: string) => {
    const view = await reopen(id, paneSize(false), accountId);
    if (view.freshSession) {
      notificationService.info('Conversa nova', `${nameInNotice(id)} não tinha conversa gravada — começou uma sessão nova.`);
    }
  };

  /** "Já está a correr": outro cliente (o bot de Telegram) reabriu-o entretanto — o que se queria já aconteceu. */
  const alreadyRunning = (e: unknown) => getApiErrorResponse(e)?.errorCode === 'TERMINAL_006';

  const handleReopen = async (id: string, accountId?: string) => {
    setReopening((set) => new Set(set).add(id));
    try {
      await reopenOne(id, accountId);
    } catch (e) {
      if (alreadyRunning(e)) {
        ErrorHandler.handle(e, { showNotification: false });
        refresh();
      } else {
        ErrorHandler.handle(e);
      }
    } finally {
      setReopening((set) => {
        const next = new Set(set);
        next.delete(id);
        return next;
      });
    }
  };

  /** "Continuar noutra conta": primeiro o que vai custar, porque a conversa é reenviada inteira na conta nova (ADR 0027). */
  const handleContinueIn = async (id: string, accountId: string) => {
    try {
      const { tokens } = await getTerminalContext(id);
      const accountLabel = accountsView ? accountLabelOf(accountsView, accountId) : '';
      confirm({
        title: `Continuar ${names.get(id)} em ${accountLabel}?`,
        actionLabel: 'Continuar nesta conta',
        danger: false,
        message: <ContextSizeNotice tokens={tokens} accountLabel={accountLabel} />,
        onConfirm: () => handleReopen(id, accountId),
      });
    } catch (e) {
      ErrorHandler.handle(e);
    }
  };

  /** Reabre os parados de todos os projetos, e para no limite de terminais (o resto fica parado). */
  const handleReopenAll = async () => {
    setReopeningAll(true);
    try {
      for (const terminal of projects.flatMap((p) => p.terminals).filter((t) => t.status === 'stopped')) {
        try {
          await reopenOne(terminal.id);
        } catch (e) {
          ErrorHandler.handle(e, { showNotification: !alreadyRunning(e) });
          if (getApiErrorResponse(e)?.errorCode === 'TERMINAL_002') break;
        }
      }
    } finally {
      refresh();
      setReopeningAll(false);
    }
  };

  // Os pedidos do menu de contexto da navegação. Esperam pelo projeto inicial, senão a abertura da página trocava-o a seguir.
  useNavRequest(
    (request) => {
      if (request.type === 'newTerminal' || request.type === 'openProject') {
        setOpenArtifact(null);
        setGalleryPath(null);
      }
      if (request.type === 'newTerminal') void handleNewInProject(request.path);
      else if (request.type === 'openProject') activateProject(request.path);
      else if (request.type === 'openFolder') setOpenFolderOpen(true);
      else if (request.type === 'reopenStopped') void handleReopenAll();
    },
    !terminalsLoading && !registryLoading && (activePath !== null || projectsWithTerminals(projects).length === 0),
  );

  const requestClose = useCallback(
    (id: string) => {
      confirm({
        title: `Fechar ${names.get(id)}?`,
        actionLabel: 'Fechar terminal',
        message: 'O processo do Claude Code termina. A conversa fica gravada e podes retomá-la em Novo terminal → Retomar.',
        onConfirm: async () => {
          try {
            await close(id);
          } catch (e) {
            ErrorHandler.handle(e);
          }
        },
      });
    },
    [names, confirm, close],
  );

  /** Quem está no ecrã de um projeto, no foco dividido — a mesma regra do projeto ativo, para qualquer projeto. */
  const splitStateOf = (project: Project) => {
    const current = layoutFor(project.path);
    const inProject = (id: string | null) => !!id && project.terminals.some((t) => t.id === id);
    const primary = inProject(current.selectedId) ? current.selectedId : (project.terminals[0]?.id ?? null);
    const secondary = inProject(current.splitId) && current.splitId !== primary ? current.splitId : null;
    return { current, inProject, primary, secondary };
  };

  /**
   * Dividir a partir de um terminal: se já está no ecrã dividido, junta; o principal divide com o anterior (ou o
   * primeiro que houver); qualquer outro fica ao lado do principal. Abre o separador do projeto dele, se preciso.
   */
  const toggleSplitFor = (id: string) => {
    const project = projects.find((p) => p.terminals.some((t) => t.id === id));
    if (!project) return;
    const { current, inProject, primary, secondary } = splitStateOf(project);
    setOpenPaths((prev) => (prev.includes(project.path) ? prev : [...prev, project.path]));
    setActivePath(project.path);
    if (secondary && (id === primary || id === secondary)) {
      updateLayout(project.path, { splitId: null, activeId: primary });
      return;
    }
    const candidate =
      id !== primary
        ? id
        : ((inProject(current.previousId) && current.previousId !== primary ? current.previousId : null) ??
          project.terminals.find((t) => t.id !== primary)?.id ??
          null);
    if (candidate) updateLayout(project.path, { splitId: candidate, activeId: candidate });
  };

  const toggleSplit = () => {
    if (primaryId) toggleSplitFor(primaryId);
  };

  /** O texto da ação de vista do menu: na grelha amplia ou volta; no foco dividido junta, divide, ou põe ao lado. */
  const viewActionFor = (terminal: TerminalView): TerminalViewAction => {
    if (grid) return { label: terminal.id === enlarged ? 'Voltar à grelha' : 'Ampliar' };
    const project = projects.find((p) => p.terminals.some((t) => t.id === terminal.id));
    if (!project) return { label: 'Ver lado a lado', disabled: true };
    const { primary, secondary } = splitStateOf(project);
    if (secondary && (terminal.id === primary || terminal.id === secondary)) return { label: 'Juntar' };
    if (terminal.id === primary) return { label: 'Dividir', disabled: project.terminals.length < 2 };
    return { label: 'Ver lado a lado' };
  };

  /** Traz um terminal para o ecrã. Na grelha, com outro ampliado no projeto dele, o clique normal não chegava: amplia-o. */
  const bringIntoView = (terminal: TerminalView) => {
    const otherEnlarged = layoutFor(terminal.cwd).enlargedId;
    if (grid && otherEnlarged && otherEnlarged !== terminal.id) focusTerminal(terminal.cwd, terminal.id);
    else selectTerminal(terminal.id);
  };

  const runTerminalAction = (terminal: TerminalView, key: string) => {
    const action = parseTerminalMenuKey(key);
    switch (action.type) {
      case 'reopen':
        bringIntoView(terminal);
        void handleReopen(terminal.id);
        break;
      case 'continue':
        bringIntoView(terminal);
        void handleContinueIn(terminal.id, action.accountId);
        break;
      case 'rename':
        bringIntoView(terminal);
        // Na volta seguinte: trazê-lo para o ecrã foca o xterm.js, que tirava o foco ao campo do nome e o fechava.
        window.setTimeout(() => setRenamingId(terminal.id), 0);
        break;
      case 'view':
        if (!grid) toggleSplitFor(terminal.id);
        else if (terminal.id === enlarged) exitEnlarge();
        else focusTerminal(terminal.cwd, terminal.id);
        break;
      case 'preview':
        void togglePreview(terminal.id);
        break;
      case 'close':
        requestClose(terminal.id);
        break;
    }
  };

  const menuFor = (terminal: TerminalView): MenuProps => ({
    items: terminalMenuItems(terminal, viewActionFor(terminal), accountsView),
    onClick: ({ key }) => runTerminalAction(terminal, key),
  });

  /**
   * Saltar para um terminal do projeto ativo. Na grelha, o salto por número amplia (e, no já ampliado,
   * volta à grelha em vez de não fazer nada); seguinte/anterior só muda o teclado — ou o ampliado, se há um.
   */
  const jumpTo = (id: string, byNumber: boolean) => {
    if (!grid) return selectTerminal(id);
    if (enlarged === id && byNumber) return exitEnlarge();
    if (enlarged || byNumber) return enlargeTerminal(id);
    selectTerminal(id);
  };

  /** Terminal seguinte/anterior a partir do que tem o teclado, a dar a volta no fim. */
  const stepTerminal = (delta: 1 | -1) => {
    const count = activeTerminals.length;
    if (count === 0) return;
    const current = activeTerminals.findIndex((t) => t.id === keyboardId);
    const index = current === -1 ? (delta > 0 ? 0 : count - 1) : (current + delta + count) % count;
    jumpTo(activeTerminals[index]!.id, false);
  };

  /** Separador de projeto seguinte/anterior, pela ordem dos separadores. */
  const stepProject = (delta: 1 | -1) => {
    const count = openProjects.length;
    if (count === 0) return;
    const current = openProjects.findIndex((p) => p.path === activePath);
    const index = current === -1 ? 0 : (current + delta + count) % count;
    setActivePath(openProjects[index]!.path);
  };

  /**
   * Erros da pré-visualização. O PREVIEW_007 (Serve por ativar na tailnet) é o único caso em que se tira algo da
   * `message` do backend: só o link de ativação do Tailscale, nunca o texto — é a ação que o dono tem de fazer.
   */
  const handlePreviewError = (e: unknown) => {
    const data = ErrorHandler.handle(e, { showNotification: false });
    const enableUrl = data?.errorCode === 'PREVIEW_007' ? /https:\/\/login\.tailscale\.com\/\S+/.exec(data.message)?.[0] : undefined;
    if (enableUrl) {
      notificationService.action('Tailscale Serve por ativar', getUserFriendlyMessage('PREVIEW_007'), {
        label: 'Ativar o Serve',
        onClick: () => window.open(enableUrl, '_blank', 'noopener'),
      });
    } else {
      notificationService.error('Erro', ErrorHandler.getMessage(e));
    }
  };

  /** Atalho togglePreview: desliga a que está viva, ou liga (uma porta) / pergunta qual (várias). */
  const togglePreview = async (id: string, devPort?: number) => {
    const terminal = terminals.find((t) => t.id === id);
    if (!terminal) return;
    try {
      if (terminal.preview && devPort === undefined) {
        await stopPreview(id);
        notificationService.info('Pré-visualização desligada', names.get(id));
        return;
      }
      if (devPort !== undefined) setPreviewStarting(devPort);
      const result = await startPreview(id, devPort);
      if ('ports' in result) {
        setPreviewChoice({ id, ports: result.ports });
        return;
      }
      setPreviewChoice(null);
      notificationService.success('Pré-visualização ligada', `${result.preview.url} — também enviado para o Telegram.`);
    } catch (e) {
      handlePreviewError(e);
    } finally {
      setPreviewStarting(null);
    }
  };

  // Ações dos Terminais (ADR 0016). As de navegação entre páginas são do AppLayout.
  useShortcuts((actionId) => {
    const jump = /^jump([1-9])$/.exec(actionId);
    if (jump) {
      const target = activeTerminals[Number(jump[1]) - 1];
      if (target) jumpTo(target.id, true);
      return true;
    }
    switch (actionId) {
      case 'newTerminal':
        if (activePath) void handleNewInProject(activePath);
        return true;
      case 'terminalNext':
      case 'terminalPrev':
        stepTerminal(actionId === 'terminalNext' ? 1 : -1);
        return true;
      case 'splitToggle':
        if (grid) {
          if (enlarged) exitEnlarge();
        } else toggleSplit();
        return true;
      case 'closeTerminal':
        if (keyboardId) requestClose(keyboardId);
        return true;
      case 'renameTerminal':
        if (keyboardId) setRenamingId(keyboardId);
        return true;
      case 'togglePreview':
        if (keyboardId) void togglePreview(keyboardId);
        return true;
      case 'zoomIn':
      case 'zoomOut':
      case 'zoomReset':
        setFontDelta((current) => {
          if (actionId === 'zoomReset') return 0;
          const next = current + (actionId === 'zoomIn' ? 1 : -1);
          return Math.max(FONT_DELTA_LIMITS.min, Math.min(FONT_DELTA_LIMITS.max, next));
        });
        return true;
      case 'toggleSidebar':
        toggleSidebarCollapsed();
        return true;
      case 'projectSwitch':
        setSwitcherOpen((open) => !open);
        return true;
      case 'toggleTasks':
        if (activeProject) toggleTasksOpen();
        return true;
      case 'toggleArtifacts':
        if (activeProject) toggleArtifacts();
        return true;
      case 'projectNext':
      case 'projectPrev':
        stepProject(actionId === 'projectNext' ? 1 : -1);
        return true;
      case 'projectClose':
        if (activePath) closeTab(activePath);
        return true;
      default:
        return false;
    }
  }, !resumePath);

  // Esc volta à grelha — só fora do terminal: lá dentro o Esc é do Claude Code (interromper).
  useEffect(() => {
    if (!enlarged || resumePath || !activePath || shownArtifact || shownGallery) return;
    const onKeyDown = (event: KeyboardEvent) => {
      // Num drawer ou modal aberto por cima, o Esc é dele.
      if (event.key !== 'Escape' || (event.target instanceof Element && event.target.closest('.xterm, .ant-drawer, .ant-modal-wrap'))) return;
      exitEnlarge();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enlarged, resumePath, activePath, shownArtifact, shownGallery, exitEnlarge]);

  // Um terminal que termina fora do ecrã só se nota por isto — não há estados "a trabalhar" no MVP.
  const handleExit = (id: string, code: number) => {
    markExited(id, code);
    if (!visibleIds.includes(id)) {
      notificationService.action(`${nameInNotice(id)} terminou`, 'A sessão ficou gravada.', {
        label: 'Reabrir',
        onClick: () => {
          selectTerminal(id);
          void handleReopen(id);
        },
      });
    }
  };

  const handleRenameEnd = async (id: string, label: string | null | undefined) => {
    setRenamingId(null);
    if (label === undefined) return;
    try {
      await rename(id, label);
    } catch (e) {
      ErrorHandler.handle(e);
    }
  };

  if (terminalsLoading || registryLoading) {
    return (
      <div className="h-full flex items-center justify-center">
        <Spin />
      </div>
    );
  }

  /** O ícone do botão de vista do cabeçalho, pelo mesmo texto do menu (). */
  const viewIconFor = (label: string): PaneViewIcon =>
    label === 'Ampliar' ? 'expand' : label === 'Voltar à grelha' || label === 'Juntar' ? 'compress' : 'split';

  const paneFor = (terminal: (typeof terminals)[number], tile: boolean) => {
    const viewAction = viewActionFor(terminal);
    return (
    <TerminalPane
      terminal={terminal}
      paneNumber={(shortcutIndex.get(terminal.id) ?? 0) + 1}
      viewAction={viewAction}
      viewIcon={viewIconFor(viewAction.label)}
      onViewAction={() => runTerminalAction(terminal, 'view')}
      onClose={() => requestClose(terminal.id)}
      closeLabel={closeLabel}
      fontDelta={fontDelta}
      variant={tile ? 'tile' : 'pane'}
      enlarged={tile && terminal.id === enlarged}
      visible={visibleIds.includes(terminal.id)}
      focused={terminal.id === keyboardId}
      renaming={renamingId === terminal.id}
      reopening={reopening.has(terminal.id)}
      onActivate={() => selectTerminal(terminal.id)}
      onEnlarge={() => enlargeTerminal(terminal.id)}
      onRenameEnd={(label) => void handleRenameEnd(terminal.id, label)}
      onReopen={() => void handleReopen(terminal.id)}
      onContinueIn={(accountId) => void handleContinueIn(terminal.id, accountId)}
      onExit={(code) => handleExit(terminal.id, code)}
      onGone={refresh}
      onPreviewStop={() => void togglePreview(terminal.id)}
      menu={menuFor(terminal)}
    />
    );
  };

  const errorState = error && (
    <div className="flex-1 bg-bg p-8">
      <Alert type="error" showIcon title={error} action={<Button size="small" onClick={refresh}>Tentar de novo</Button>} />
    </div>
  );

  // Decorativa, sem ação: escolher um projeto é no seletor da lateral (2026-11-28). Cobre a área toda, como a do projeto vazio.
  const noActiveProject = <NoProjectAnimation switcherHint={switcherHint} />;

  // Sem botão: abrir um terminal é na lateral (2026-11-28). Cobre a área toda, incluindo os "+" dos lugares vazios.
  const emptyProject = activeProject && (
    <EmptyProjectAnimation key={activeProject.path} projectName={activeProject.name} newTerminalHint={newTerminalHint} />
  );

  const resumeModal = <ResumeSessionModal path={resumePath} onClose={() => setResumePath(null)} onResume={handleResumeSession} />;

  const sidebar = (
    <TerminalSidebar
      projects={projects}
      activePath={activePath}
      names={names}
      shortcutIndex={shortcutIndex}
      visibleIds={visibleIds}
      onOpenSwitcher={() => setSwitcherOpen((open) => !open)}
      switcherOpen={switcherOpen}
      switcherHint={switcherHint}
      onSelectTerminal={selectTerminal}
      menuFor={menuFor}
      onNewInProject={(path, accountId) => void handleNewInProject(path, accountId)}
      onResumeInProject={(path) => setResumePath(path)}
      onToggleFavorite={(path, favorite) => void handleToggleFavorite(path, favorite)}
      creatingIn={creatingIn}
      onReopenAll={() => void handleReopenAll()}
      reopeningAll={reopeningAll}
      onResumeSession={(path, session) => void handleResumeFromSidebar(path, session)}
      now={now}
      collapsed={sidebarCollapsed}
      onToggleCollapsed={toggleSidebarCollapsed}
      tasks={{ open: openTaskCount, total: projectTasks.tasks.length }}
      tasksOpen={tasksOpen}
      onToggleTasks={toggleTasksOpen}
      tasksHint={tasksHint}
      onRevealAppRun={(terminalId) => void navigate(location.pathname, { state: { focusTerminalId: terminalId } })}
      artifacts={{ count: projectArtifacts?.length ?? null, unseen: artifactsSeen.unseen, open: shownGallery || !!shownArtifact }}
      onToggleArtifacts={toggleArtifacts}
      artifactsHint={artifactsHint}
    />
  );

  return (
    <div className="relative h-full flex">
      {sidebar}
      <ProjectSwitcher
        open={switcherOpen}
        projects={projects}
        activePath={activePath}
        onPick={activateProject}
        onClose={closeSwitcher}
        onOpenFolder={() => setOpenFolderOpen(true)}
      />
      <OpenFolderModal open={openFolderOpen} onClose={() => setOpenFolderOpen(false)} onOpen={(path) => handleCreate({ cwd: path, mode: 'new' })} />
      <div className="flex-1 min-w-0 flex flex-col">
        {errorState}
        {!error && shownArtifact && <ArtifactViewer key={shownArtifact.id} projectPath={openArtifact?.path ?? ''} artifact={shownArtifact} now={now} onClose={closeArtifact} />}
        {!error && shownGallery && (
          <ArtifactsGallery
            key={galleryPath}
            projectName={activeProject?.name ?? ''}
            artifacts={projectArtifacts}
            seenAt={gallerySeenAt}
            now={now}
            onOpen={(artifact) => activePath && setOpenArtifact({ path: activePath, artifact })}
            onClose={closeGallery}
            remove={removeProjectArtifact}
          />
        )}
        {/* A grelha fica montada por baixo do visualizador: voltar não refaz os terminais. */}
        <div className={shownArtifact || shownGallery ? 'hidden' : 'contents'}>
        {!error && (
          <TerminalsHeader
            terminals={activeTerminals}
            projectName={sidebarCollapsed ? (activeProject?.name ?? null) : null}
            onOpenSwitcher={() => setSwitcherOpen((open) => !open)}
            switcherOpen={switcherOpen}
            switcherHint={switcherHint}
          >
            {grid && !enlarged && <GridStylePicker value={gridStyle} onChange={setGridStyle} />}
          </TerminalsHeader>
        )}
        {!error && grid && (
          <TerminalGrid
            enlarged={!!enlarged}
            onBackgroundMouseDown={clearGridFocus}
            style={gridStyle}
            slotIds={sanitizedSlotIds}
            onSlotNew={(index) => void handleSlotNew(index)}
          >
            {terminals.map((terminal) => {
              const visible = visibleIds.includes(terminal.id);
              const placement =
                visible && !enlarged && usesSlots ? slotPlacement(gridStyle, sanitizedSlotIds.indexOf(terminal.id)) : undefined;
              return (
                <div
                  key={`${terminal.id}:${terminal.lastOpenedAt}`}
                  className={visible ? 'min-h-0 min-w-0 flex flex-1' : 'hidden'}
                  style={placement}
                >
                  {paneFor(terminal, true)}
                </div>
              );
            })}
            {!activeProject && noActiveProject}
            {activeProject && activeTerminals.length === 0 && emptyProject}
          </TerminalGrid>
        )}
        {!error && !grid && (
          <main ref={mainRef} className="relative flex-1 min-w-0 flex gap-px bg-border">
            {terminals.map((terminal) => (
              <div
                key={`${terminal.id}:${terminal.lastOpenedAt}`}
                className={visibleIds.includes(terminal.id) ? 'flex-1 min-w-0 flex' : 'hidden'}
                style={{ order: terminal.id === secondaryId ? 2 : 1 }}
              >
                {paneFor(terminal, false)}
              </div>
            ))}
            {!activeProject && noActiveProject}
            {activeProject && activeTerminals.length === 0 && emptyProject}
          </main>
        )}
        </div>
      </div>
      {tasksOpen && activeProject && (
        <ProjectTasksPanel
          key={activeProject.path}
          projectName={activeProject.name}
          tasks={projectTasks.tasks}
          onAdd={projectTasks.add}
          onSetDone={(id, done) => void projectTasks.setDone(id, done)}
          onRemove={projectTasks.remove}
          onRestore={(task) => void projectTasks.restore(task)}
          onClose={toggleTasksOpen}
          shortcutHint={tasksHint}
          takeFocusRequest={() => {
            const requested = tasksFocusRef.current;
            tasksFocusRef.current = false;
            return requested;
          }}
        />
      )}
      {resumeModal}
      <PreviewPortsModal
        name={previewChoice ? (names.get(previewChoice.id) ?? '') : ''}
        ports={previewChoice?.ports ?? null}
        starting={previewStarting}
        onPick={(port) => previewChoice && void togglePreview(previewChoice.id, port)}
        onClose={() => setPreviewChoice(null)}
      />
    </div>
  );
}
