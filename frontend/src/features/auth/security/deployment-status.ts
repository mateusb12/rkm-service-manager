export type DeploymentStep = {
  id: string;
  label: string;
  state: 'pending' | 'running' | 'completed' | 'failed';
};

export type DeploymentStatus = {
  state: 'publishing' | 'completed' | 'failed' | 'unknown';
  /** Quando presente, branch, date e title descrevem este commit (ou valem 'unknown'). */
  commit?: string;
  branch?: string;
  date?: string;
  title?: string;
  publishedAt?: string;
  /** Última linha do log do Coolify, só durante a publicação. */
  log?: string;
  steps?: DeploymentStep[];
};
