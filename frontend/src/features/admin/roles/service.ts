import { apiRequest } from '../../../shared/api/http';

export type RoleAccessRules = {
  key: string;
  label: string;
  permissions: string[];
  capabilities: string[];
};

export async function listRoleAccessRules(): Promise<RoleAccessRules[]> {
  const response = await apiRequest('/admin/roles/permissions');
  if (!response.ok) throw new Error('role_permissions_query_failed');
  return response.json();
}
