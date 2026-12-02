import { useEffect, useState } from 'react';

export function useCurrentGitBranch() {
  const [currentBranch, setCurrentBranch] = useState(import.meta.env.VITE_GIT_BRANCH || 'unknown');

  useEffect(() => {
    let active = true;
    const updateBranch = () => {
      fetch('/__rkm/git-branch', { cache: 'no-store' })
        .then((response) => (response.ok ? response.json() : null))
        .then((payload) => {
          if (active && payload?.branch) setCurrentBranch(payload.branch);
        })
        .catch(() => {});
    };

    updateBranch();
    const interval = window.setInterval(updateBranch, 2000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, []);

  return currentBranch;
}
