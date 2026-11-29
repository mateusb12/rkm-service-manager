export type Readiness = {
  ready: boolean;
  blockers: readonly string[];
};

export function getReadiness(blockers: readonly string[]): Readiness {
  return { ready: blockers.length === 0, blockers };
}
