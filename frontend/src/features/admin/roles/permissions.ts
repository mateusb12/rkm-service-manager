import { ROLES } from '../../auth/security/roles';
import type { RoleAccessRules } from './service';

export type PermissionState = 'allowed' | 'denied' | 'restricted';
export type RoleKey = 'admin' | 'pcp' | 'workshop_supervisor' | 'commercial_supervisor' | 'mechanic' | 'commercial';
export type PermissionCell = { state: PermissionState; reason?: string };
export type PermissionRow = { id: string; label: string; roles: Record<RoleKey, PermissionCell> };
export type PermissionGroup = { id: string; label: string; rows: PermissionRow[] };

export const ROLE_ORDER: RoleKey[] = ['admin', 'pcp', 'workshop_supervisor', 'commercial_supervisor', 'mechanic', 'commercial'];

export const matrixRoles = ROLE_ORDER.map((key) => ({
  key,
  label: ROLES.find((role) => role.key === key)?.label ?? key,
}));

function hasRule(rules: RoleAccessRules, rule: string): boolean {
  return rules.permissions.includes('*') || rules.permissions.includes(rule);
}

function hasAnyRule(rules: RoleAccessRules, candidates: string[]): boolean {
  return candidates.some((candidate) => hasRule(rules, candidate));
}

function hasAnyCapability(rules: RoleAccessRules, candidates: string[]): boolean {
  return candidates.some((candidate) => rules.capabilities.includes(candidate));
}

function permissionRow(
  id: string,
  label: string,
  roles: RoleAccessRules[],
  allowed: (rules: RoleAccessRules) => boolean,
  reason?: (rules: RoleAccessRules) => string | undefined,
): PermissionRow {
  const cells = Object.fromEntries(
    roles.map((rules) => {
      const explanation = reason?.(rules);
      return [
        rules.key,
        explanation ? { state: 'restricted' as const, reason: explanation } : { state: allowed(rules) ? ('allowed' as const) : ('denied' as const) },
      ];
    }),
  ) as Record<RoleKey, PermissionCell>;
  return { id, label, roles: cells };
}

export function buildPermissionGroups(roleRules: RoleAccessRules[]): PermissionGroup[] {
  const rulesByKey = new Map(roleRules.map((rules) => [rules.key, rules]));
  const orderedRules = ROLE_ORDER.map((key) => rulesByKey.get(key));
  if (orderedRules.some((rules) => !rules)) throw new Error('role_permissions_incomplete');
  const roles = orderedRules as RoleAccessRules[];
  return [
    {
      id: 'navigation',
      label: 'Navegação',
      rows: [
        permissionRow('workshop-pages', 'Ver páginas de oficina na navegação', roles, (rules) =>
          hasAnyCapability(rules, ['ui.inspection', 'ui.execution', 'ui.finished']),
        ),
      ],
    },
    {
      id: 'service-orders',
      label: 'Ordens de serviço',
      rows: [
        permissionRow('service-view', 'Consultar ordens de serviço', roles, (rules) =>
          hasAnyRule(rules, ['service.view_assigned', 'service.view_status', 'service.budget.view']),
        ),
        permissionRow('service-initial', 'Criar ordem de serviço e editar recebimento ou identificação', roles, (rules) =>
          hasAnyRule(rules, ['service.create', 'service.update_initial']),
        ),
        permissionRow('service-delete', 'Excluir ordem de serviço', roles, (rules) => hasRule(rules, 'service.edit_assigned')),
      ],
    },
    {
      id: 'workshop',
      label: 'Oficina',
      rows: [permissionRow('workshop-execution', 'Executar etapas da oficina', roles, (rules) => hasRule(rules, 'service.edit_assigned'))],
    },
    {
      id: 'commercial',
      label: 'Comercial',
      rows: [
        permissionRow('budget-view', 'Consultar orçamento', roles, (rules) => hasRule(rules, 'service.budget.view')),
        permissionRow('budget-edit', 'Editar orçamento e registrar decisão', roles, (rules) => hasRule(rules, 'service.edit_assigned')),
      ],
    },
    {
      id: 'records',
      label: 'Cadastros',
      rows: [
        permissionRow('clients', 'Gerenciar clientes', roles, (rules) => hasRule(rules, 'clients.manage')),
        permissionRow('price-catalog', 'Gerenciar tabela de preços', roles, (rules) => hasRule(rules, 'price_catalog.manage')),
      ],
    },
    {
      id: 'files',
      label: 'Arquivos',
      rows: [
        permissionRow('files', 'Consultar e gerenciar arquivos', roles, (rules) => hasRule(rules, 'files.view') && hasRule(rules, 'files.manage')),
      ],
    },
    {
      id: 'access',
      label: 'Gestão de acessos',
      rows: [
        permissionRow(
          'users-manage',
          'Gerenciar usuários e acessos',
          roles,
          (rules) => hasRule(rules, 'users.manage'),
          (rules) => (rules.key === 'admin' ? 'Só dá para excluir a conta depois de desativá-la.' : undefined),
        ),
      ],
    },
  ];
}

export const navigationNote =
  'A navegação indica quais páginas aparecem no menu; isso não garante que todas as funções estejam disponíveis. Painel e Ordens de Serviço aparecem para todos e foram omitidos. Os cargos compartilham as permissões operacionais do admin; a gestão de usuários e acessos continua exclusiva do admin.';
