import { useEffect, useState } from 'react';

import { apiRequest } from './api/http';

type Version = { commit: string; branch: string; date: string; title: string };

const UNKNOWN_VERSION: Version = { commit: 'unknown', branch: 'unknown', date: 'unknown', title: 'unknown' };

/** Mudanças em refreshKey forçam uma nova consulta, por exemplo ao terminar um deploy. */
export function useVersion(refreshKey?: string) {
  const [version, setVersion] = useState(UNKNOWN_VERSION);

  useEffect(() => {
    let active = true;
    const update = async () => {
      try {
        const response = await apiRequest('/health/version');
        if (!response.ok) return;
        const next: Version = await response.json();
        if (active) setVersion((current) => (JSON.stringify(current) === JSON.stringify(next) ? current : next));
      } catch {
        // Mantém a última versão conhecida enquanto o backend estiver fora.
      }
    };

    update();
    // Em produção a versão só muda com um novo deploy; em dev acompanha commits e trocas de branch.
    const interval = import.meta.env.DEV ? window.setInterval(update, 2000) : undefined;
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [refreshKey]);

  return version;
}
