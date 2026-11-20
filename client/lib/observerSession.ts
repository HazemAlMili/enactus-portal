import type { SupabaseClient } from '@supabase/supabase-js';
import type { User } from '@/types';

export type VerifiedObserverSession = { id: string; email: string; profile: User };
type ExpectedIdentity = { id: string; email: string };

// A typed email, JWT metadata or browser cache never proves observer authority.
// Both Auth and the protected backend must verify the same current identity.
export async function verifyObserverSession(
  auth: Pick<SupabaseClient['auth'], 'getUser'>,
  getProfile: () => Promise<User>,
  expected?: ExpectedIdentity,
): Promise<VerifiedObserverSession | null> {
  try {
    const { data, error } = await auth.getUser();
    const user = data.user;
    if (error || !user?.id || !user.email) return null;
    const profile = await getProfile();
    const email = user.email.trim().toLowerCase();
    if (profile.id !== user.id || profile.role !== 'super_admin' || profile.email?.trim().toLowerCase() !== email) return null;
    if (expected && (expected.id !== user.id || expected.email.trim().toLowerCase() !== email)) return null;
    return { id: user.id, email, profile };
  } catch {
    return null;
  }
}
