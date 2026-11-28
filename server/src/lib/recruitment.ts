import { createHash, randomUUID } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { canonicalDepartment, departmentReadScope } from './departments';
import { isHRDepartmentValue } from './hrRecruitmentPolicy';
import { reportError } from './errorDiagnostics';

export class RecruitmentFailure extends Error {
  constructor(message: string, readonly status = 500, readonly operationKey?: string, readonly traceId?: string) { super(message); }
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isRecruitmentOperationKey = (key: string): boolean => uuid.test(key);
const data = (result: any) => { if (result.error) throw result.error; return result.data; };

// Called only AFTER the existing recruitment authorization and body validation.
// Auth is external to PostgreSQL. The durable journal makes ambiguous outcomes
// recoverable without deleting identities or replaying assignment inserts.
export async function recruit(supabase: SupabaseClient, actor: any, body: any, suppliedKey?: string) {
  const key = suppliedKey || randomUUID(), lease = randomUUID();
  if (!isRecruitmentOperationKey(key)) throw new RecruitmentFailure('Invalid recruitment operation key.', 400);
  if (Array.isArray(body.responsibleDepartments) && body.responsibleDepartments.some(isHRDepartmentValue)) {
    throw new RecruitmentFailure('HR cannot be assigned as a Team Leader responsibility department.', 400);
  }
  const email = body.email.toLowerCase().trim();
  const profile = {
    name: body.name, email, role: body.role || 'Member', department: body.department || null,
    team: body.team || null, position: body.position || 'Member',
    responsible_departments: body.position === 'Team Leader' && body.responsibleDepartments ? body.responsibleDepartments : [],
    title: body.title || null, is_test: actor.is_test || false,
  };
  const digest = createHash('sha256').update(JSON.stringify(profile)).digest('hex');
  let journal: any;
  let stage = 'journal_lookup';
  try {
    const prior = data(await supabase.from('recruitment_operations').select('*')
      .eq('actor_id', actor.id).eq('request_key', key).maybeSingle());
    if (!prior) {
      const existing = data(await supabase.from('profiles').select('id').eq('email', email).maybeSingle());
      if (existing) throw new RecruitmentFailure(`User with email '${email}' already exists.`, 400);
    }
    stage = 'template_snapshot';
    const templates: any[] = [];
    if (!prior && profile.department && ['Member', 'HR'].includes(profile.role)) {
      let query = supabase.from('tasks').select('*').in('department', departmentReadScope([profile.department]));
      query = actor.is_test ? query.eq('is_test', true) : query.neq('is_test', true);
      const unique = new Map<string, any>();
      for (const task of data(await query) || []) {
        if (task.team && task.team !== body.team) continue;
        if (task.target_position && task.target_position !== 'Both' && task.target_position !== profile.position) continue;
        const identity = `${task.title?.trim()}-${task.description?.trim()}`;
        if (!unique.has(identity)) unique.set(identity, task);
      }
      for (const task of unique.values()) templates.push({
        title: task.title, description: task.description, assigned_by: task.assigned_by,
        department: canonicalDepartment(task.department), team: task.team || null, score_value: task.score_value,
        task_hours: task.task_hours, target_position: task.target_position || 'Both', resources_link: task.resources_link || [],
      });
    }
    stage = 'reservation';
    journal = data(await supabase.rpc('reserve_recruitment_operation', {
      p_actor: actor.id, p_key: key, p_digest: digest, p_profile: profile,
      p_templates: templates, p_test: profile.is_test, p_lease: lease,
    }));
    const authId = journal.id; // Auth admin supports caller-supplied UUID: stable across response loss.
    stage = 'auth_identity';
    let lookup = await supabase.auth.admin.getUserById(authId);
    let authUser = lookup.data?.user;
    if (lookup.error && lookup.error.status !== 404) throw lookup.error;
    if (!authUser) {
      if (journal.state !== 'reserved') throw new Error('Recorded identity missing; manual reconciliation required');
      try {
        const created = await supabase.auth.admin.createUser({
          id: authId, email, password: body.password, email_confirm: true,
          ban_duration: '876000h', user_metadata: { name: body.name, role: body.role },
          app_metadata: { recruitment_operation: journal.id },
        });
        if (created.error) throw created.error;
        authUser = created.data.user;
      } catch (creationError) {
        // A timeout may follow a successful Auth commit. Read the predetermined UUID.
        const reconciled = await supabase.auth.admin.getUserById(authId);
        if (reconciled.error || !reconciled.data.user) throw creationError;
        authUser = reconciled.data.user;
      }
    }
    if (authUser?.id !== authId || authUser?.email?.toLowerCase() !== email ||
        authUser?.app_metadata?.recruitment_operation !== journal.id) throw new Error('Auth identity marker mismatch');
    const banned = () => !!(authUser as any).banned_until && Date.parse((authUser as any).banned_until) > Date.now();
    if (journal.state === 'completed') {
      if (banned()) throw new Error('Completed account status changed; do not reactivate automatically');
      return data(await supabase.from('profiles').select('*').eq('id', authId).single());
    }
    if (!['finalized', 'completed'].includes(journal.state)) {
      if (!banned()) throw new Error('Incomplete account is not blocked; manual reconciliation required');
      stage = 'auth_checkpoint';
      const recorded = data(await supabase.from('recruitment_operations')
        .update({ auth_user_id: authId, state: 'auth_created', updated_at: new Date().toISOString() })
        .eq('id', journal.id).eq('lease_token', lease).select().maybeSingle());
      if (!recorded) throw new Error('Recruitment lease changed');
    }
    stage = 'finalization';
    const finalized = data(await supabase.rpc('finalize_recruitment_operation', {
      p_operation: journal.id, p_lease: lease, p_auth_user: authId,
    }));
    // Never unban before all profile/assignment writes have committed.
    stage = 'activation';
    const held = data(await supabase.from('recruitment_operations').select('lease_until')
      .eq('id', journal.id).eq('lease_token', lease).maybeSingle());
    if (!held || Date.parse(held.lease_until) <= Date.now()) throw new Error('Recruitment lease expired');
    if (banned()) {
      try { data(await supabase.auth.admin.updateUserById(authId, { ban_duration: 'none' })); }
      catch (activationError) {
        const reconciled = await supabase.auth.admin.getUserById(authId);
        if (reconciled.error || !reconciled.data.user) throw activationError;
        authUser = reconciled.data.user;
        if (banned()) throw activationError;
      }
    }
    stage = 'completion';
    const completed = data(await supabase.from('recruitment_operations')
      .update({ state: 'completed', updated_at: new Date().toISOString() })
      .eq('id', journal.id).eq('lease_token', lease).select('id').maybeSingle());
    if (!completed) throw new Error('Recruitment completion needs reconciliation');
    return finalized;
  } catch (error) {
    if (journal && journal.state !== 'completed') {
      // Release only our lease; never steal another worker's job or erase its state.
      try {
        const released = await supabase.from('recruitment_operations').update({ lease_until: new Date().toISOString() })
          .eq('id', journal.id).eq('lease_token', lease);
        if (released.error) reportError('recruitment.lease_release', released.error, stage);
      } catch (releaseError) { reportError('recruitment.lease_release', releaseError, stage); }
    }
    if (error instanceof RecruitmentFailure) throw error;
    const traceId = reportError('recruitment.failure', error, stage);
    throw new RecruitmentFailure('Recruitment incomplete. Retry the same operation; account identity is retained.', 500, key, traceId);
  }
}
