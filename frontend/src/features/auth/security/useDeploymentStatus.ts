import { useEffect, useState } from 'react';

import { MOCK_DEPLOYMENT_EVENT, resolveDeploymentStatus, type DeploymentStatus } from './deployment-status';

export function useDeploymentStatus(): DeploymentStatus {
  const [status, setStatus] = useState(() => resolveDeploymentStatus(MOCK_DEPLOYMENT_EVENT));

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      setStatus(resolveDeploymentStatus({ state: 'completed' }));
    }, 5000);

    return () => window.clearTimeout(timeout);
  }, []);

  return status;
}
