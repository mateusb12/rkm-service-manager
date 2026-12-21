import { useEffect, useState } from 'react';

import { apiRequest } from '../../../shared/api/http';

import type { DeploymentStatus } from './deployment-status';

const POLL_INTERVAL_MS = 5000;
const PUBLISHING_POLL_INTERVAL_MS = 2000;
/** O deploy em andamento bloqueia o login; sem notícias do Coolify por ~30s, o bloqueio não pode ficar preso. */
const MAX_UNKNOWN_RESPONSES = 15;

/** Retorna null até a primeira resposta do backend. */
export function useDeploymentStatus(): DeploymentStatus | null {
  const [status, setStatus] = useState<DeploymentStatus | null>(null);

  useEffect(() => {
    let active = true;
    let timeout: number | undefined;

    let interval = POLL_INTERVAL_MS;
    let unknownResponses = 0;

    const update = async () => {
      try {
        const response = await apiRequest('/health/deployment');
        if (!response.ok) throw new Error('deployment_status_unavailable');
        const next: DeploymentStatus = await response.json();
        if (next.state !== 'unknown') interval = next.state === 'publishing' ? PUBLISHING_POLL_INTERVAL_MS : POLL_INTERVAL_MS;
        unknownResponses = next.state === 'unknown' ? unknownResponses + 1 : 0;
        const keepCurrent = unknownResponses > 0 && unknownResponses < MAX_UNKNOWN_RESPONSES;
        // Uma falha momentânea do Coolify não apaga o último estado conhecido.
        if (active) setStatus((current) => (keepCurrent && current ? current : next));
      } catch {
        // O backend cai por instantes na troca de versão; mantém o último estado conhecido.
        if (active) setStatus((current) => current ?? { state: 'unknown' });
      }
      if (active) timeout = window.setTimeout(update, interval);
    };

    update();
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, []);

  return status;
}
