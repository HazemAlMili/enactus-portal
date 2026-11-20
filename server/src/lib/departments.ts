/** Canonical combined department; legacy labels remain readable during migration. */
export const activeDepartments = ['General', 'IT', 'HR', 'PM', 'PR-FR', 'Organization', 'Marketing', 'Multi-Media', 'Presentation'] as const;
export const legacyDepartments = ['PR', 'FR', 'Logistics'] as const;
export const operationDepartments = ['PR-FR', 'PM'];
export function canonicalDepartment(value: string): string { return value === 'PR' || value === 'FR' ? 'PR-FR' : value; }
export function departmentReadScope(values: readonly string[]): string[] {
  return [...new Set(values.flatMap(value => canonicalDepartment(value) === 'PR-FR' ? ['PR-FR', 'PR', 'FR'] : [value]))];
}
export function sameDepartment(left: string | null | undefined, right: string | null | undefined): boolean {
  return left === right || (left != null && right != null && canonicalDepartment(left) === canonicalDepartment(right));
}
export function resolveHRDepartment(token: string): string {
  const normalized = (text: string) => text.replace(/[^a-zA-Z]/g, '').toLowerCase();
  const match = [...activeDepartments.filter(department => department !== 'General'), ...legacyDepartments].find(department => normalized(department) === normalized(token));
  return canonicalDepartment(match || token.toUpperCase().replace('MULTIMEDIA', 'Multi-Media'));
}
