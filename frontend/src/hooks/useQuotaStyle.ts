import { useCallback, useSyncExternalStore } from 'react';

/** Como a quota se mostra na barra de título (as 5 propostas do canvas de 2026-12-06). */
export type QuotaStyle = 'rings' | 'concentric' | 'bars' | 'gauge' | 'pill';

export const QUOTA_STYLES: { value: QuotaStyle; title: string; detail: string }[] = [
  { value: 'rings', title: 'Dois anéis', detail: 'Um anel por janela, que enche com o uso, e o % ao lado.' },
  { value: 'concentric', title: 'Anel duplo', detail: 'Um só ícone: dentro a sessão de 5 h, fora a semana. O mais pequeno.' },
  { value: 'bars', title: 'Barras com o ritmo', detail: 'Duas barras finas; o painel marca o tempo passado e diz se vais acima do ritmo.' },
  { value: 'gauge', title: 'Meio-mostrador', detail: 'Dois mini mostradores; o painel diz quando chegas a 100% ao ritmo atual.' },
  { value: 'pill', title: 'Pílula', detail: 'Uma pílula que enche e mostra só a janela mais perto do limite.' },
];

// Preferência do dispositivo, no localStorage (docs/database.md), como o layout dos terminais.
const KEY = 'workflow-app.quota-style';
const CHANGE_EVENT = 'workflow-app:quota-style';
const DEFAULT: QuotaStyle = 'rings';

function read(): QuotaStyle {
  try {
    const value = localStorage.getItem(KEY);
    return QUOTA_STYLES.some((style) => style.value === value) ? (value as QuotaStyle) : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

function subscribe(onChange: () => void) {
  // storage: outros separadores; o evento próprio: este separador (o storage não dispara aqui).
  window.addEventListener('storage', onChange);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener('storage', onChange);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** O estilo da quota na barra de título, partilhado entre a barra e a página das Definições. */
export function useQuotaStyle(): [QuotaStyle, (style: QuotaStyle) => void] {
  const style = useSyncExternalStore(subscribe, read, () => DEFAULT);
  const setStyle = useCallback((next: QuotaStyle) => {
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // localStorage indisponível: a escolha dura só esta visita.
    }
    window.dispatchEvent(new Event(CHANGE_EVENT));
  }, []);
  return [style, setStyle];
}
