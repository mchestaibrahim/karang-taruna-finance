const ORGANIZATION_MANAGER_ROLES = new Set(['bendahara', 'pengurus'])

export function canManageOrganization(role) {
  return ORGANIZATION_MANAGER_ROLES.has(role)
}
