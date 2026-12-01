import { useState } from 'react';

export const useServiceOrderAdminUnlock = (orderId, workflowLocked, canUnlock) => {
  const [unlockedOrderId, setUnlockedOrderId] = useState(null);
  const locked = workflowLocked && unlockedOrderId !== orderId;

  return {
    locked,
    onUnlock: canUnlock ? () => setUnlockedOrderId(orderId) : null,
  };
};
