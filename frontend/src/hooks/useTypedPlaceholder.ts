import { useEffect, type RefObject } from 'react';

const TYPE_MS = 48;
const ERASE_MS = 22;
const HOLD_MS = 2600;
const FIRST_MS = 1600;
const PAUSE_MS = 350;

/**
 * O placeholder de um `textarea` a escrever exemplos, um a seguir ao outro: `lead` fica e o resto muda. Só com `active`
 * (campo vazio); parado, volta a `lead…`. Escreve no DOM e não em estado: são ~20 mudanças por segundo, e o formulário
 * não precisa de as saber. Com `prefers-reduced-motion` troca a frase inteira, sem a escrever letra a letra.
 */
export function useTypedPlaceholder(container: RefObject<HTMLElement | null>, active: boolean, lead: string, examples: readonly string[]) {
  useEffect(() => {
    const field = container.current?.querySelector('textarea');
    if (!field || !active || examples.length === 0) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
    let index = 0;
    let shown = 0;
    let erasing = false;
    let timer: ReturnType<typeof setTimeout>;

    const step = () => {
      const example = examples[index % examples.length] ?? '';
      if (reduce.matches) {
        field.placeholder = `${lead} ${example}`;
        index += 1;
        timer = setTimeout(step, HOLD_MS * 2);
        return;
      }
      shown += erasing ? -1 : 1;
      field.placeholder = `${lead} ${example.slice(0, shown)}`;
      let wait = erasing ? ERASE_MS : TYPE_MS;
      if (!erasing && shown >= example.length) {
        erasing = true;
        wait = HOLD_MS;
      } else if (erasing && shown <= 0) {
        erasing = false;
        index += 1;
        wait = PAUSE_MS;
      }
      timer = setTimeout(step, wait);
    };
    timer = setTimeout(step, FIRST_MS);

    return () => {
      clearTimeout(timer);
      field.placeholder = `${lead}…`;
    };
  }, [container, active, lead, examples]);
}
