import type { AuthUser } from './types';

/** Check a server-granted capability from the authenticated user. */
export function can(user: Pick<AuthUser, 'permissions' | 'capabilities'> | null | undefined, action: string): boolean {
  const permissions = user?.permissions ?? [];
  const capabilities = user?.capabilities ?? [];
  return permissions.includes('*') || permissions.includes(action) || capabilities.includes(action);
}

export function canAny(user: Pick<AuthUser, 'permissions' | 'capabilities'> | null | undefined, actions: string[]): boolean {
  return actions.some((action) => can(user, action));
}
