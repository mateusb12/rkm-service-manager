import { useEffect, useState } from 'react';

import { apiRequest } from '../../../shared/api/http';

import type { DeploymentStatus } from './deployment-status';

const POLL_INTERVAL_MS = 5000;

/** Retorna null até a primeira resposta do backend. */
export function useDeploymentStatus(): DeploymentStatus | null {
  const [status, setStatus] = useState<DeploymentStatus | null>(null);

  useEffect(() => {
    let active = true;
    let timeout: number | undefined;

    const update = async () => {
      try {
        const response = await apiRequest('/health/deployment');
        if (!response.ok) throw new Error('deployment_status_unavailable');
        const next: DeploymentStatus = await response.json();
        // Uma falha momentânea do Coolify não apaga o último estado conhecido.
        if (active) setStatus((current) => (next.state === 'unknown' && current ? current : next));
      } catch {
        // O backend cai por instantes na troca de versão; mantém o último estado conhecido.
        if (active) setStatus((current) => current ?? { state: 'unknown' });
      }
      if (active) timeout = window.setTimeout(update, POLL_INTERVAL_MS);
    };

    update();
    return () => {
      active = false;
      window.clearTimeout(timeout);
    };
  }, []);

  return status;
}
