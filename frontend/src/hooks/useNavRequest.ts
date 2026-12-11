import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { NavRequest } from '@/types/navigation';

/**
 * Cumpre o pedido que o menu de contexto da navegação deixou em `location.state.request`, uma só vez. `ready` espera
 * pelos dados de que a página precisa (ex.: a lista de terminais). Serve com a página acabada de abrir ou já aberta.
 */
export function useNavRequest(handle: (request: NavRequest) => void, ready = true) {
  const location = useLocation();
  const navigate = useNavigate();
  const request = (location.state as { request?: NavRequest } | null)?.request;
  // Pela chave da navegação: o StrictMode corre o efeito duas vezes, e "Novo terminal" não pode abrir dois.
  const handledKey = useRef<string | null>(null);

  useEffect(() => {
    if (!request || !ready || handledKey.current === location.key) return;
    handledKey.current = location.key;
    void navigate(location.pathname, { replace: true, state: null });
    handle(request);
  }, [request, ready, location.key, location.pathname, navigate, handle]);
}
