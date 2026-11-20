// Separate browser package: canonical choices and legacy display/filter matching.
export const departments = ['IT', 'HR', 'PM', 'PR-FR', 'Organization', 'Marketing', 'Multi-Media', 'Presentation'];
export const operationDepartments = ['PR-FR', 'PM'];
export function canonicalDepartment(value: string): string { return value === 'PR' || value === 'FR' ? 'PR-FR' : value; }
export function sameDepartment(left: string | null | undefined, right: string | null | undefined): boolean {
  return left === right || (left != null && right != null && canonicalDepartment(left) === canonicalDepartment(right));
}
