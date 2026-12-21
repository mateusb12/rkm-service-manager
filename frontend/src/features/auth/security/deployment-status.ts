export type DeploymentStep = {
  id: string;
  label: string;
  state: 'pending' | 'running' | 'completed' | 'failed';
};

export type DeploymentEvent = {
  state: 'publishing' | 'completed' | 'failed';
  commit?: string;
  publishedAt?: string;
  steps?: DeploymentStep[];
};

export type DeploymentStatus = {
  state: 'publishing' | 'completed' | 'failed' | 'unknown';
  commit?: string;
  publishedAt?: string;
  steps?: DeploymentStep[];
};

export function resolveDeploymentStatus(event?: DeploymentEvent | null): DeploymentStatus {
  if (!event) return { state: 'unknown' };

  return {
    state: event.state,
    commit: event.commit,
    publishedAt: event.publishedAt,
    steps: event.steps,
  };
}

// Mock de UX até o backend disponibilizar eventos reais de publicação.
export const MOCK_DEPLOYMENT_EVENT: DeploymentEvent = { state: 'publishing' };
