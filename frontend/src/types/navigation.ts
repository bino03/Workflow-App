import type { LibraryKind } from './library';

/** As listas da Biblioteca que se abrem diretamente: os Designs são duas (identidades e estruturas). */
export type LibraryView = Exclude<LibraryKind, 'themes'> | 'identities' | 'structures';

/**
 * O que o menu de contexto da navegação pede à página de destino, em `location.state.request`. A página cumpre-o uma
 * vez, assim que tem os dados (`useNavRequest`), e limpa-o: recarregar ou voltar atrás não o repete.
 */
export type NavRequest =
  | { type: 'newTerminal'; path: string }
  | { type: 'openProject'; path: string }
  | { type: 'openFolder' }
  | { type: 'reopenStopped' }
  | { type: 'library'; view: LibraryView }
  | { type: 'import' }
  | { type: 'newApplication' }
  | { type: 'upworkProfile' }
  | { type: 'archivedApplications' }
  | { type: 'application'; id: string };
