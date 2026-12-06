import { Popover } from 'antd';
import { QuotaDetails, QuotaGlance } from '@/components/usage/QuotaIndicators';
import { readQuota } from '@/components/usage/usageLimits';
import { useAccounts } from '@/hooks/useAccounts';
import { useQuotaStyle } from '@/hooks/useQuotaStyle';
import { useUsage } from '@/hooks/useUsage';

/**
 * A quota da conta ativa na barra de título, antes do utilizador. A forma escolhe-se nas Definições (5 estilos do
 * canvas de 2026-12-06; por omissão os dois anéis); ao passar o rato abre o painel com o detalhe. Vem da status line
 * dos terminais (ADR 0012), por isso só se atualiza quando algum terminal recebe uma resposta. Um valor velho fica a
 * cinzento e o painel diz há quanto tempo foi lido.
 */
export function TitleBarQuota() {
  const { usage, now } = useUsage();
  const { view, active } = useAccounts();
  const [style] = useQuotaStyle();
  const { empty, staleAgo, cells } = readQuota(usage, now);
  const accountLabel = (view?.accounts.length ?? 0) > 1 ? active?.label : undefined;
  const footer = [accountLabel && `conta ${accountLabel}`, staleAgo ? `lida ${staleAgo}` : 'atualizada'].filter(Boolean).join(' · ');

  const content = empty ? (
    <span className="text-[12.5px] text-text-2">A quota aparece depois da primeira resposta num terminal.</span>
  ) : (
    <QuotaDetails style={style} cells={cells} stale={staleAgo !== null} now={now} footer={footer} />
  );

  return (
    <Popover content={content} placement="bottomRight" mouseEnterDelay={0.2} arrow={false}>
      <div
        className="flex items-center gap-3 px-3 border-l border-border text-text-3 cursor-default hover:bg-surface-2"
        data-quota="titlebar"
        data-quota-style={style}
        aria-label="Quota da conta"
      >
        {accountLabel && (
          <span className="max-w-[120px] truncate text-[12px] text-text-2" data-quota-account>
            {accountLabel}
          </span>
        )}
        {empty ? <span className="font-mono text-[11px]">quota —</span> : <QuotaGlance style={style} cells={cells} stale={staleAgo !== null} />}
      </div>
    </Popover>
  );
}
