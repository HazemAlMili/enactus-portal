// P-HR approved locally: HR Head/Vice may appoint Member specialties inside HR.
export const hrResponsibilityDepartments = ['IT', 'PM', 'PR-FR', 'Organization', 'Marketing', 'Multi-Media', 'Presentation'];

export function hrAppointmentError(body: {
  position?: string; title?: string; responsibleDepartments?: string[];
}): string | null {
  const responsibilities = body.responsibleDepartments || [];
  const coordinatorTitle = body.title?.startsWith('HR Coordinator');
  if (body.position === 'Team Leader') {
    if (coordinatorTitle) return 'Choose either Coordinator or Team Leader, not both.';
    if (!responsibilities.length || responsibilities.some(department => !hrResponsibilityDepartments.includes(department)) ||
      new Set(responsibilities).size !== responsibilities.length) return 'Team Leaders require a unique list of supported responsible departments.';
  } else {
    if (responsibilities.length) return 'Only Team Leaders can receive a responsibility list.';
    if (coordinatorTitle && !hrResponsibilityDepartments.some(department => body.title === `HR Coordinator - ${department}`)) {
      return 'Coordinators require one supported responsible department.';
    }
  }
  return null;
}
