import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import argon2 from 'argon2';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { AppError } from '../src/common/errors.js';
import { LibraryService } from '../src/library/libraryService.js';
import { TerminalManager } from '../src/terminals/terminalManager.js';
import { TEST_USERNAME as USERNAME, testConfig, testStateStore } from './helpers.js';

const PASSWORD = 'library test password';

let workflow: string;
let passwordHash: string;

function write(relativePath: string, content: string): void {
  const file = join(workflow, 'library', relativePath);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

beforeAll(async () => {
  workflow = mkdtempSync(join(tmpdir(), 'wfa-library-'));
  // Shapes copied from the real Workflow manifests (inline maps, lists, CRLF, comments).
  write(
    'stacks/react-vite-antd/STACK.md',
    [
      '---',
      'kind: stack-doc',
      'id: react-vite-antd',
      'name: React + Vite + Ant Design',
      'layer: frontend',
      'maturity: proven',
      'versions: { react: "18 (Worksite) / 19", vite: "7 / 8", antd: "5" }',
      'pairs-with: [spring-boot, supabase]',
      'provides-skills: [frontend-design-system]',
      'updated: 2026-09-27',
      '---',
      '',
      '# Body is ignored',
    ].join('\r\n'),
  );
  write('stacks/tauri/STACK.md', '---\nkind: stack-doc\nid: tauri\nname: Tauri\nlayer: desktop\nmaturity: planned # not built yet\n---\n');
  write('stacks/broken/STACK.md', '---\nkind: stack-doc\nid: broken\nname: Broken\nlayer: backend\nmaturity: someday\n---\n');
  write('stacks/nofront/STACK.md', '# No frontmatter here\n');
  write('stacks/_TEMPLATE/STACK.md', '---\nkind: stack-doc\nid: "{{ID}}"\n---\n');
  write('stacks/spring-boot/skills/skill-backend-crud.md', '---\nkind: skill\nname: backend-crud\ncategory: backend\nstatus: adapted\ndescription: CRUD for {{PROJECT_NAME}}\n---\n');
  write('frontend/themes/industry/THEME.md', '---\nkind: theme\nid: industry\nname: Industry\nmode: light\ndensity: dense\nstatus: proven\nfonts: [Barlow]\n---\n');
  write('frontend/themes/industry/tokens.md', '# Tokens\n\n```css\n:root { --ind-color-bg: #f2f2f3; --ind-color-accent: #5980a6; }\n```\n');
  // A design without tokens.md and one whose tokens.md has no --<prefix>-color-bg: listed, tokens null (ADR 0040).
  write('frontend/themes/plain/THEME.md', '---\nkind: theme\nid: plain\nname: Plain\nstatus: draft\n---\n');
  write('frontend/themes/odd/THEME.md', '---\nkind: theme\nid: odd\nname: Odd\nstatus: adapted\n---\n');
  write('frontend/themes/odd/tokens.md', 'no css here\n');
  write('frontend/themes/_TEMPLATE/THEME.md', '---\nkind: theme\n---\n');
  // The interface-structure catalog, shaped like the real one (library/frontend/structures/README.md).
  write('frontend/structures/README.md', '# Catalog\n');
  write('frontend/structures/_maqueta.css', '.mq { color: #2a2e36; }\n');
  write('frontend/structures/navegacao/AXIS.md', '---\nkind: structure-axis\nid: navegacao\nname: Navegação\nheader: Navegação\nquestion: Como se navega entre as secções da app?\norder: 1\nupdated: 2026-12-01\n---\n\n# Navegação\n');
  write(
    'frontend/structures/navegacao/lateral.md',
    [
      '---',
      'kind: structure-option',
      'axis: navegacao',
      'id: lateral',
      'name: Menu lateral',
      'summary: As secções numa coluna à esquerda.',
      'suits: [muitas-seccoes, backoffice-denso]',
      'not-suits: [telemovel-primeiro]',
      'status: proven',
      'provenance: [Workflow App]',
      'updated: 2026-12-01',
      '---',
      '',
      '# Menu lateral',
      '',
      '## Esboço',
      '',
      '```text',
      '┌──────────┬────┐',
      '│▸Encomen. │    │',
      '└──────────┴────┘',
      '```',
      '',
      '## Maqueta',
      '',
      '```html',
      '<div class="mq"><div class="mq-side">Gestão</div></div>',
      '```',
      '',
      '## Quando escolher',
      '',
      '- Mais de ~5 secções.',
      '- Uma ferramenta usada o dia todo.',
      '',
      '## Quando não',
      '',
      '- Poucas secções → **barra no topo**.',
      '',
      '## No projeto',
      '',
      '**Navegação: menu lateral.** Uma coluna fixa.',
    ].join('\r\n'),
  );
  // Prospective and without a mockup: listed after the proven one, its missing sections null / [].
  write('frontend/structures/navegacao/barra-inferior.md', '---\nkind: structure-option\naxis: navegacao\nid: barra-inferior\nname: Barra inferior\nstatus: prospective\n---\n\n# Barra inferior\n');
  write('frontend/structures/navegacao/perdida.md', '---\nkind: structure-option\naxis: listas\nid: perdida\nname: Perdida\nstatus: proven\n---\n');
  write('frontend/structures/navegacao/estado.md', '---\nkind: structure-option\naxis: navegacao\nid: estado\nname: Estado\nstatus: maybe\n---\n');
  write('frontend/structures/listas/AXIS.md', '---\nkind: structure-axis\nid: listas\nname: Listas\nheader: Listas\nquestion: Como se mostra uma lista de registos?\norder: 3\n---\n');
  write('frontend/structures/listas/tabela.md', '---\nkind: structure-option\naxis: listas\nid: tabela\nname: Tabela\nstatus: adapted\n---\n');
  write('frontend/structures/partida/AXIS.md', '---\nkind: structure-axis\nid: partida\nname: Partida\nheader: Partida\norder: 2\n---\n');
  write('frontend/structures/partida/x.md', '---\nkind: structure-option\naxis: partida\nid: x\nname: X\nstatus: proven\n---\n');
  write('frontend/structures/sem-eixo/y.md', '# a folder without AXIS.md is not a part\n');
  write('skills/process/skill-refine-idea.md', '---\nkind: skill\nname: refine-idea\ncategory: process\nstatus: prospective\napplies-when: always\ndescription: Turn an idea into a ToDo entry\n---\n');
  write('skills/process/README.md', '# not a skill\n');
  write('skills/agents/architect.md', '---\nname: architect\nmodel: opus\n---\n');
  passwordHash = await argon2.hash(PASSWORD, { type: argon2.argon2id });
});

afterAll(() => {
  rmSync(workflow, { recursive: true, force: true });
});

describe('LibraryService', () => {
  const service = () => new LibraryService(workflow);

  it('reads stacks, skipping _TEMPLATE, and lists broken manifests as invalid', async () => {
    const { entries, invalid } = await service().stacks();
    expect(entries.map((s) => s.id)).toEqual(['react-vite-antd', 'tauri']);
    expect(entries[0]).toMatchObject({
      name: 'React + Vite + Ant Design',
      layer: 'frontend',
      maturity: 'proven',
      maturityRaw: 'proven',
      technologies: ['react', 'vite', 'antd'],
      pairsWith: ['spring-boot', 'supabase'],
      providesSkills: ['frontend-design-system'],
      updated: '2026-09-27',
    });
    expect(entries[1]).toMatchObject({ maturity: 'draft', maturityRaw: 'planned', technologies: [], updated: null });
    expect(invalid).toHaveLength(2);
    expect(invalid.map((i) => i.message).join('\n')).toMatch(/broken.*maturity/);
    expect(invalid.map((i) => i.message).join('\n')).toMatch(/nofront.*no frontmatter/);
  });

  it('reads themes with their tokens; a missing or unreadable tokens.md never makes a design invalid', async () => {
    const { entries, invalid } = await service().themes();
    expect(invalid).toEqual([]);
    expect(entries.map((t) => t.id)).toEqual(['industry', 'odd', 'plain']);
    expect(entries[0]).toEqual(
      expect.objectContaining({ id: 'industry', mode: 'light', density: 'dense', maturity: 'proven', fonts: ['Barlow'] }),
    );
    expect(entries[0]?.tokens).toMatchObject({ prefix: 'ind', base: { bg: '#f2f2f3', accent: '#5980a6', text: null } });
    expect(entries[1]?.tokens).toBeNull();
    expect(entries[2]?.tokens).toBeNull();
  });

  it('reads process and stack skills; ignores agents and READMEs; keeps placeholders raw', async () => {
    const { entries, invalid } = await service().skills();
    expect(invalid).toEqual([]);
    expect(entries.map((s) => s.name)).toEqual(['backend-crud', 'refine-idea']);
    expect(entries[0]).toMatchObject({ stack: 'spring-boot', maturity: 'partial', maturityRaw: 'adapted', description: 'CRUD for {{PROJECT_NAME}}' });
    expect(entries[1]).toMatchObject({ stack: null, category: 'process', appliesWhen: 'always', maturity: 'draft' });
  });

  it('reads the structure catalog: parts in /create order, each option with its sections by title', async () => {
    const { entries, mockupCss } = await service().structures();
    expect(entries.map((a) => a.id)).toEqual(['navegacao', 'listas']);
    expect(entries[0]).toMatchObject({ name: 'Navegação', header: 'Navegação', question: 'Como se navega entre as secções da app?', order: 1, updated: '2026-12-01' });
    expect(entries[0]!.options.map((o) => o.id)).toEqual(['lateral', 'barra-inferior']);
    expect(entries[0]!.options[0]).toMatchObject({
      axis: 'navegacao',
      name: 'Menu lateral',
      summary: 'As secções numa coluna à esquerda.',
      suits: ['muitas-seccoes', 'backoffice-denso'],
      notSuits: ['telemovel-primeiro'],
      maturity: 'proven',
      sketch: '┌──────────┬────┐\n│▸Encomen. │    │\n└──────────┴────┘',
      mockup: '<div class="mq"><div class="mq-side">Gestão</div></div>',
      whenToChoose: ['Mais de ~5 secções.', 'Uma ferramenta usada o dia todo.'],
      whenNot: ['Poucas secções → **barra no topo**.'],
      inProject: '**Navegação: menu lateral.** Uma coluna fixa.',
    });
    expect(entries[0]!.options[1]).toMatchObject({ maturity: 'draft', maturityRaw: 'prospective', summary: '', sketch: null, mockup: null, whenToChoose: [], whenNot: [], inProject: null, notSuits: [] });
    expect(entries[1]!.options.map((o) => o.id)).toEqual(['tabela']);
    expect(mockupCss).toBe('.mq { color: #2a2e36; }\n');
  });

  it('structures: a broken part takes its options along; a broken option or one in the wrong folder goes alone', async () => {
    const { invalid } = await service().structures();
    const messages = invalid.map((i) => i.message).join('\n');
    expect(invalid).toHaveLength(3);
    expect(messages).toMatch(/partida.AXIS\.md: question/);
    expect(messages).toMatch(/perdida\.md: axis "listas" is not the folder name "navegacao"/);
    expect(messages).toMatch(/estado\.md: status/);
    expect(messages).not.toMatch(/x\.md|sem-eixo/);
  });

  it('structures: no catalog folder yet → empty, not an error', async () => {
    const bare = mkdtempSync(join(tmpdir(), 'wfa-library-bare-'));
    mkdirSync(join(bare, 'library'));
    try {
      expect(await new LibraryService(bare).structures()).toEqual({ entries: [], invalid: [], mockupCss: null });
    } finally {
      rmSync(bare, { recursive: true, force: true });
    }
  });

  it('missing library folder → LIBRARY_001', async () => {
    const error = await new LibraryService(join(workflow, 'nope')).stacks().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe('LIBRARY_001');
  });
});

describe('GET /api/library/*', () => {
  let app: FastifyInstance;

  beforeAll(async () => {
    const config = testConfig({ WORKFLOW_PATH: workflow, APP_PASSWORD_HASH: passwordHash });
    const terminalManager = new TerminalManager({ spawn: () => { throw new Error('no spawn'); }, maxTerminals: 1, scrollbackBytes: 1024 });
    app = await buildApp({ stateStore: await testStateStore(), config, terminalManager, logger: false });
  });

  afterAll(async () => {
    await app.close();
  });

  it('/api/library/structures with a session → 200 {entries, invalid, mockupCss}', async () => {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: USERNAME, password: PASSWORD } });
    const cookie = login.cookies.find((c) => c.name === 'session')!;
    const res = await app.inject({ method: 'GET', url: '/api/library/structures', headers: { cookie: `session=${cookie.value}` } });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ entries: [{ id: 'navegacao' }, { id: 'listas' }], mockupCss: expect.stringContaining('.mq') });
  });

  it.each(['stacks', 'themes', 'skills', 'structures'])('/api/library/%s without a session → 401', async (kind) => {
    const res = await app.inject({ method: 'GET', url: `/api/library/${kind}` });
    expect(res.statusCode).toBe(401);
    expect(res.json().errorCode).toBe('AUTH_002');
  });

  it('with a session → 200 {entries, invalid}', async () => {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: USERNAME, password: PASSWORD } });
    const cookie = login.cookies.find((c) => c.name === 'session');
    if (!cookie) throw new Error('no session cookie');
    const res = await app.inject({ method: 'GET', url: '/api/library/stacks', headers: { cookie: `session=${cookie.value}` } });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.entries).toHaveLength(2);
    expect(body.invalid).toHaveLength(2);
  });

  it('the direct skill upload is gone (ADR 0019 replaced ADR 0014) → 404', async () => {
    const login = await app.inject({ method: 'POST', url: '/api/auth/login', payload: { username: USERNAME, password: PASSWORD } });
    const cookie = login.cookies.find((c) => c.name === 'session')!;
    const res = await app.inject({ method: 'POST', url: '/api/library/stacks/react-vite-antd/skills', headers: { cookie: `session=${cookie.value}` } });
    expect(res.statusCode).toBe(404);
    expect(res.json().errorCode).toBe('COMMON_003');
  });
});
