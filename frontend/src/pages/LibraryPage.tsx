import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Alert, Button, Input, Select, Table, Tabs, Tooltip, type InputRef } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { AppstoreOutlined, PlusOutlined, SearchOutlined, UnorderedListOutlined } from '@ant-design/icons';
import { PageHeader } from '@/components/common/PageHeader';
import { LibraryEntryDrawer } from '@/components/library/LibraryEntryDrawer';
import { MaturityTag } from '@/components/library/MaturityTag';
import { StructureGrid } from '@/components/library/StructureGrid';
import { ThemeCardGrid } from '@/components/library/ThemeCardGrid';
import { ThemeSwatches } from '@/components/library/ThemeSwatches';
import { ImportDrawer } from '@/components/library/ImportDrawer';
import { ImportPanel } from '@/components/library/ImportPanel';
import { KIND_LABEL, MATURITY_CLASS, MATURITY_LABEL, formatShortDate } from '@/components/library/libraryFormat';
import { useCurrentImport } from '@/hooks/useCurrentImport';
import { useLibrary } from '@/hooks/useLibrary';
import { useNavRequest } from '@/hooks/useNavRequest';
import type {
  InvalidEntry,
  LibraryEntry,
  LibraryKind,
  Maturity,
  SkillEntry,
  StackEntry,
  ThemeEntry,
} from '@/types/library';

type MaturityFilter = Maturity | 'all';
type ThemeView = 'table' | 'cards';
/** As duas partes dos Designs: as identidades visuais (os temas) e as estruturas de interface (o catálogo). */
type DesignPart = 'identities' | 'structures';

// Preferência do dispositivo, no localStorage (docs/database.md): a vista da tab Designs.
const THEME_VIEW_KEY = 'workflow-app.library-theme-view';

function loadThemeView(): ThemeView {
  try {
    return localStorage.getItem(THEME_VIEW_KEY) === 'cards' ? 'cards' : 'table';
  } catch {
    return 'table';
  }
}

const MATURITIES: Maturity[] = ['proven', 'partial', 'draft'];
const KINDS: LibraryKind[] = ['stacks', 'themes', 'skills'];

/** Camada só existe nas stacks, categoria só nas skills; os designs não têm agrupamento. */
const GROUP_PLACEHOLDER: Partial<Record<LibraryKind, string>> = {
  stacks: 'Todas as camadas',
  skills: 'Todas as categorias',
};

function matchesSearch(fields: (string | null)[], query: string) {
  if (!query) return true;
  const needle = query.toLowerCase();
  return fields.some((field) => field?.toLowerCase().includes(needle));
}

function Technologies({ values }: { values: string[] }) {
  return (
    <div className="flex gap-1 flex-wrap py-2">
      {values.map((value) => (
        <span key={value} className="tag h-5 px-[7px] text-[11.5px]">
          {value}
        </span>
      ))}
    </div>
  );
}

function isTypingTarget(target: EventTarget | null) {
  return target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

export function LibraryPage() {
  const library = useLibrary();
  const [kind, setKind] = useState<LibraryKind>('stacks');
  const [search, setSearch] = useState('');
  const [maturity, setMaturity] = useState<MaturityFilter>('all');
  const [group, setGroup] = useState<string | null>(null);
  const [selected, setSelected] = useState<LibraryEntry | null>(null);
  const [importing, setImporting] = useState(false);
  const [themeView, setThemeView] = useState<ThemeView>(loadThemeView);
  const [designPart, setDesignPart] = useState<DesignPart>('identities');
  const showingStructures = kind === 'themes' && designPart === 'structures';
  const changeThemeView = (next: ThemeView) => {
    setThemeView(next);
    try {
      localStorage.setItem(THEME_VIEW_KEY, next);
    } catch {
      // localStorage indisponível: a escolha dura só esta visita.
    }
  };
  const imports = useCurrentImport();
  const searchRef = useRef<InputRef>(null);

  // "/" leva à pesquisa, como no protótipo — nunca enquanto se escreve noutro campo.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.ctrlKey || event.metaKey || event.altKey || isTypingTarget(event.target)) return;
      event.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const changeKind = (next: LibraryKind) => {
    setKind(next);
    setGroup(null);
  };

  // Uma lista, ou Importar, escolhidas no menu de contexto da navegação.
  useNavRequest((request) => {
    if (request.type === 'import') setImporting(true);
    if (request.type !== 'library') return;
    const design = request.view === 'identities' || request.view === 'structures';
    if (design) setDesignPart(request.view as DesignPart);
    changeKind(design ? 'themes' : (request.view as LibraryKind));
  });

  const byMaturity = useCallback((entry: { maturity: Maturity }) => maturity === 'all' || entry.maturity === maturity, [maturity]);

  const stacks = useMemo(
    () =>
      library.stacks.entries.filter(
        (entry) =>
          byMaturity(entry) &&
          (kind !== 'stacks' || group === null || entry.layer === group) &&
          matchesSearch([entry.id, entry.name, entry.layer, ...entry.technologies], search),
      ),
    [library.stacks.entries, byMaturity, group, kind, search],
  );
  const themes = useMemo(
    () =>
      library.themes.entries.filter(
        (entry) => byMaturity(entry) && matchesSearch([entry.id, entry.name, ...entry.suits, ...entry.fonts], search),
      ),
    [library.themes.entries, byMaturity, search],
  );
  const structureOptions = useMemo(() => library.structures.entries.flatMap((axis) => axis.options), [library.structures.entries]);
  // A pesquisa e a maturidade filtram as opções; uma parte sem nenhuma que sirva sai da grelha.
  const structures = useMemo(
    () =>
      library.structures.entries
        .map((axis) => ({
          ...axis,
          options: axis.options.filter(
            (option) => byMaturity(option) && matchesSearch([option.id, option.name, option.summary, axis.name, ...option.suits], search),
          ),
        }))
        .filter((axis) => axis.options.length > 0),
    [library.structures.entries, byMaturity, search],
  );
  const skills = useMemo(
    () =>
      library.skills.entries.filter(
        (entry) =>
          byMaturity(entry) &&
          (kind !== 'skills' || group === null || entry.category === group) &&
          matchesSearch([entry.name, entry.description, entry.category, entry.stack], search),
      ),
    [library.skills.entries, byMaturity, group, kind, search],
  );

  const groupOptions = useMemo(() => {
    const values =
      kind === 'stacks'
        ? library.stacks.entries.map((entry) => entry.layer)
        : kind === 'skills'
          ? library.skills.entries.map((entry) => entry.category)
          : [];
    return [...new Set(values)].sort().map((value) => ({ value, label: value }));
  }, [kind, library.stacks.entries, library.skills.entries]);

  // Lista só de leitura: a ação é um link "Ver" em accent, à direita (tables-and-lists.md §3).
  const viewColumn = <T,>(open: (entry: T) => void): ColumnsType<T>[number] => ({
    title: <span className="block text-right">Ações</span>,
    key: 'actions',
    width: 70,
    render: (_, entry) => (
      <div className="text-right">
        <button
          type="button"
          className="bg-transparent border-0 p-0 cursor-pointer text-[13px] font-semibold text-accent hover:text-accent-hover"
          onClick={(event) => {
            event.stopPropagation();
            open(entry);
          }}
        >
          Ver
        </button>
      </div>
    ),
  });

  const maturityColumn = {
    title: 'Maturidade',
    key: 'maturity',
    width: 130,
    render: (_: unknown, entry: { maturity: Maturity; maturityRaw: string }) => (
      <MaturityTag maturity={entry.maturity} raw={entry.maturityRaw} />
    ),
  };

  const updatedColumn = {
    title: 'Atualizado',
    key: 'updated',
    width: 100,
    render: (_: unknown, entry: { updated: string | null }) => (
      <span className="font-mono text-[12px] text-text-3">{formatShortDate(entry.updated)}</span>
    ),
  };

  const nameCell = (value: string) => <span className="font-mono text-[13px] font-medium text-text-1">{value}</span>;
  const descriptionCell = (value: string) => <span className="text-[13.5px] text-text-2">{value || '—'}</span>;

  const stackColumns: ColumnsType<StackEntry> = [
    { title: 'Nome', dataIndex: 'id', width: 220, render: nameCell },
    { title: 'Descrição', dataIndex: 'name', ellipsis: true, render: descriptionCell },
    {
      title: 'Camada',
      dataIndex: 'layer',
      width: 120,
      render: (value: string) => <span className="font-mono text-[12px] text-text-2">{value}</span>,
    },
    { title: 'Tecnologias', dataIndex: 'technologies', width: 260, render: (values: string[]) => <Technologies values={values} /> },
    maturityColumn,
    updatedColumn,
    viewColumn<StackEntry>((entry) => setSelected({ kind: 'stacks', entry })),
  ];

  const themeColumns: ColumnsType<ThemeEntry> = [
    { title: 'Nome', dataIndex: 'id', width: 220, render: nameCell },
    { title: 'Cores', key: 'colors', width: 104, render: (_, entry) => <ThemeSwatches tokens={entry.tokens} /> },
    { title: 'Descrição', dataIndex: 'name', ellipsis: true, render: descriptionCell },
    {
      title: 'Modo',
      key: 'mode',
      width: 160,
      render: (_, entry) => (
        <span className="text-[13px] text-text-2">{[entry.mode, entry.density].filter(Boolean).join(' · ') || '—'}</span>
      ),
    },
    { title: 'Serve para', dataIndex: 'suits', width: 260, render: (values: string[]) => <Technologies values={values} /> },
    maturityColumn,
    updatedColumn,
    viewColumn<ThemeEntry>((entry) => setSelected({ kind: 'themes', entry })),
  ];

  const skillColumns: ColumnsType<SkillEntry> = [
    { title: 'Nome', dataIndex: 'name', width: 220, render: nameCell },
    { title: 'Descrição', dataIndex: 'description', ellipsis: true, render: descriptionCell },
    {
      title: 'Categoria',
      key: 'category',
      width: 260,
      render: (_, entry) => <Technologies values={entry.stack ? [entry.category, entry.stack] : [entry.category]} />,
    },
    maturityColumn,
    updatedColumn,
    viewColumn<SkillEntry>((entry) => setSelected({ kind: 'skills', entry })),
  ];

  const isSelected = (path: string) => selected?.entry.path === path;
  const emptyText = <span className="text-text-3 text-[13px]">Nenhuma entrada corresponde aos filtros.</span>;

  const renderTable = <T extends { path: string }>(rows: T[], columns: ColumnsType<T>, open: (entry: T) => void) => (
    <Table<T>
      rowKey="path"
      dataSource={rows}
      columns={columns}
      loading={library.loading}
      pagination={false}
      tableLayout="fixed"
      locale={{ emptyText }}
      rowClassName={(entry) => `cursor-pointer ${isSelected(entry.path) ? 'ant-table-row-selected' : ''}`}
      onRow={(entry) => ({ onClick: () => open(entry) })}
    />
  );

  const designPartSwitch = (
    <div className="flex gap-1.5" role="group" aria-label="Parte dos designs" data-design-part>
      <button type="button" className="filter-chip" aria-pressed={designPart === 'identities'} onClick={() => setDesignPart('identities')}>
        Identidades
        <span className="font-mono text-[11.5px] text-text-3">{library.themes.entries.length}</span>
      </button>
      <button type="button" className="filter-chip" aria-pressed={designPart === 'structures'} onClick={() => setDesignPart('structures')}>
        Estruturas
        <span className="font-mono text-[11.5px] text-text-3">{structureOptions.length}</span>
      </button>
    </div>
  );

  const tables: Record<LibraryKind, { total: { maturity: Maturity }[]; shown: number; invalid: InvalidEntry[]; table: ReactNode }> = {
    stacks: {
      total: library.stacks.entries,
      shown: stacks.length,
      invalid: library.stacks.invalid,
      table: renderTable(stacks, stackColumns, (entry) => setSelected({ kind: 'stacks', entry })),
    },
    themes: showingStructures
      ? {
          total: structureOptions,
          shown: structures.reduce((sum, axis) => sum + axis.options.length, 0),
          invalid: library.structures.invalid,
          table: (
            <>
              {designPartSwitch}
              {!library.loading && (
                <StructureGrid
                  axes={structures}
                  mockupCss={library.structures.mockupCss}
                  selectedPath={selected?.entry.path ?? null}
                  onOpen={(entry, axis) => setSelected({ kind: 'structures', entry, axis })}
                  empty={emptyText}
                />
              )}
            </>
          ),
        }
      : {
          total: library.themes.entries,
          shown: themes.length,
          invalid: library.themes.invalid,
          table: (
            <>
              {designPartSwitch}
              {themeView === 'cards' && !library.loading ? (
                <ThemeCardGrid
                  themes={themes}
                  selectedPath={selected?.entry.path ?? null}
                  onOpen={(entry) => setSelected({ kind: 'themes', entry })}
                  empty={emptyText}
                />
              ) : (
                renderTable(themes, themeColumns, (entry) => setSelected({ kind: 'themes', entry }))
              )}
            </>
          ),
        },
    skills: {
      total: library.skills.entries,
      shown: skills.length,
      invalid: library.skills.invalid,
      table: renderTable(skills, skillColumns, (entry) => setSelected({ kind: 'skills', entry })),
    },
  };

  const current = tables[kind];
  const counts = MATURITIES.map((key) => `${current.total.filter((entry) => entry.maturity === key).length} ${MATURITY_LABEL[key].plural}`);
  const plural = showingStructures ? 'estruturas' : KIND_LABEL[kind].plural;
  const footer = [
    showingStructures ? `${library.structures.entries.length} partes · ${current.total.length} ${plural}` : `${current.total.length} ${plural}`,
    ...counts,
  ].join(' · ');
  const groupPlaceholder = GROUP_PLACEHOLDER[kind];

  const viewToggle = kind === 'themes' && !showingStructures && (
    <div className="flex gap-1.5 pl-3 ml-1.5 border-l border-border" role="group" aria-label="Vista dos designs">
      <Tooltip title="Tabela">
        <button type="button" className="filter-chip" aria-label="Tabela" aria-pressed={themeView === 'table'} onClick={() => changeThemeView('table')}>
          <UnorderedListOutlined />
        </button>
      </Tooltip>
      <Tooltip title="Cards com pré-visualização">
        <button type="button" className="filter-chip" aria-label="Cards" aria-pressed={themeView === 'cards'} onClick={() => changeThemeView('cards')}>
          <AppstoreOutlined />
        </button>
      </Tooltip>
    </div>
  );

  const chips = (
    <div className="flex items-center pb-2">
      <div className="flex gap-1.5" role="group" aria-label="Filtrar por maturidade">
        <button type="button" className="filter-chip" aria-pressed={maturity === 'all'} onClick={() => setMaturity('all')}>
          Todas
        </button>
        {MATURITIES.map((key) => (
          <button key={key} type="button" className="filter-chip" aria-pressed={maturity === key} onClick={() => setMaturity(key)}>
            <span className={`mat-glyph ${MATURITY_CLASS[key].glyph}`} aria-hidden />
            {MATURITY_LABEL[key].singular}
          </button>
        ))}
      </div>
      {viewToggle}
    </div>
  );

  return (
    <div className="flex flex-col">
      <PageHeader
        kicker="Biblioteca"
        title="Workflow"
        description="Stacks, designs e skills do teu registo. Importar corre a skill do próprio Workflow."
        actions={
          <>
        <Tooltip title={imports.current ? 'Já há uma importação aberta — acaba-a primeiro' : undefined}>
          <Button type="primary" icon={<PlusOutlined />} disabled={imports.current !== null} onClick={() => setImporting(true)}>
            Importar
          </Button>
        </Tooltip>
        {groupPlaceholder && (
          <Select
            className="w-[200px]"
            placeholder={groupPlaceholder}
            allowClear
            value={group}
            onChange={(value: string | undefined) => setGroup(value ?? null)}
            options={groupOptions}
            aria-label={groupPlaceholder}
          />
        )}
        <Input
          ref={searchRef}
          className="w-[280px]"
          prefix={<SearchOutlined className="opacity-50" />}
          suffix={<span className="kbd">/</span>}
          placeholder={`Pesquisar ${plural}…`}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          allowClear
          aria-label="Pesquisar"
        />
          </>
        }
      />

      <div className="px-[var(--wfa-page-gutter)] pt-2 pb-2 flex flex-col">
      {imports.current && (
        <div className="mt-1 mb-2">
          <ImportPanel current={imports.current} onChanged={imports.replace} onLibraryChanged={library.reload} />
        </div>
      )}

      <Tabs
        size="small"
        activeKey={kind}
        onChange={(key) => changeKind(key as LibraryKind)}
        tabBarExtraContent={chips}
        items={KINDS.map((key) => ({
          key,
          label: (
            <span className="flex items-center gap-2">
              {KIND_LABEL[key].tab}
              <span className="font-mono text-[11.5px] text-text-3">
                {key === 'themes' ? library.themes.entries.length + structureOptions.length : tables[key].total.length}
              </span>
            </span>
          ),
          children: library.error ? (
            <Alert
              type="error"
              showIcon
              title={library.error}
              action={
                <Button size="small" onClick={library.reload}>
                  Tentar de novo
                </Button>
              }
            />
          ) : (
            <div className="flex flex-col gap-3">
              {tables[key].invalid.length > 0 && (
                <Alert
                  type="warning"
                  showIcon
                  title={`${tables[key].invalid.length} manifesto(s) com erro — não aparecem na lista`}
                  description={
                    <ul className="m-0 pl-4">
                      {tables[key].invalid.map((invalid) => (
                        <li key={invalid.path}>
                          <span className="font-mono text-[12px]">{invalid.path}</span> — {invalid.message}
                        </li>
                      ))}
                    </ul>
                  }
                />
              )}
              {tables[key].table}
            </div>
          ),
        }))}
      />

      {!library.error && !library.loading && (
        <p className="m-0 h-9 flex items-center text-[12.5px] text-text-3">
          {footer}
          {current.shown !== current.total.length && ` · a mostrar ${current.shown}`}
        </p>
      )}
      </div>

      <LibraryEntryDrawer selected={selected} onClose={() => setSelected(null)} mockupCss={library.structures.mockupCss} />
      <ImportDrawer
        open={importing}
        onClose={() => setImporting(false)}
        stacks={library.stacks.entries}
        onCreated={imports.replace}
      />
    </div>
  );
}
