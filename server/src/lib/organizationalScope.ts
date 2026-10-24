// P1 owner-approved target boundary: existing backend roster scope, with HR Head
// restricted to HR for sensitive resources. This does not grant action eligibility.
type ScopeProfile = {
  id: string; role?: string; department?: string | null; email?: string | null;
  title?: string | null; position?: string | null;
  responsible_departments?: string[] | null; is_test?: boolean | null;
};

export function isInOrganizationalScope(actor: ScopeProfile, target: ScopeProfile): boolean {
  if (actor.is_test !== target.is_test) return false;
  if (actor.role === 'super_admin') return true;
  // getUsers does not expose super_admin profiles to non-root callers.
  if (target.role === 'super_admin') return false;
  if (actor.role === 'Head' || actor.role === 'Vice Head') return target.department === actor.department;
  if (actor.role === 'Operation Director') return ['PR','FR','Logistics','PM'].includes(target.department || '');
  if (actor.role === 'Creative Director') return ['Marketing','Multi-Media','Presentation','Organization'].includes(target.department || '');
  if (actor.role === 'HR') {
    const match=(actor.email || '').match(/^hr-(.+)@/);
    if (!match) return true;
    const token=match[1].toUpperCase().replace('MULTIMEDIA','Multi-Media');
    const departments=['IT','HR','PM','PR','FR','Logistics','Organization','Marketing','Multi-Media','Presentation'];
    const normalized=(text: string)=>text.replace(/[^a-zA-Z]/g,'').toLowerCase();
    const department=departments.find(value=>normalized(value)===normalized(token)) || token;
    return target.department===department;
  }
  if (actor.role === 'Member') {
    if (actor.department === 'HR' && actor.position === 'Team Leader' && actor.responsible_departments?.length) {
      return target.id===actor.id || actor.responsible_departments.includes(target.department || '');
    }
    if (actor.department === 'HR' && actor.title?.startsWith('HR Coordinator')) {
      const department=actor.title.split(' - ')[1];
      return target.id===actor.id || !!department && target.department===department;
    }
    return target.id===actor.id;
  }
  return actor.role === 'General President' || actor.role === 'Vice President';
}
