// server/src/scripts/verify-admin.ts
import dotenv from 'dotenv';
dotenv.config();
import { getSupabaseAdmin } from '../lib/supabaseAdmin';

async function main() {
  const email = 'admin@enactus.com';
  const supabase = getSupabaseAdmin();

  console.log(`🔍 Verifying user: ${email}...`);
  
  // 1. Check Auth User
  const { data: authUsers, error: authError } = await supabase.auth.admin.listUsers();
  const authUser = authUsers?.users.find(u => u.email === email);
  
  if (authError || !authUser) {
    console.error('❌ Auth user not found!');
  } else {
    console.log('✅ Auth User ID:', authUser.id);
  }

  // 2. Check Profile
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .select('*')
    .eq('email', email)
    .single();

  if (profileError || !profile) {
    console.error('❌ Profile not found!');
  } else {
    console.log('✅ Profile Role:', profile.role);
    console.log('✅ Profile Dept:', profile.department);
    console.log('✅ Profile Name:', profile.name);
  }
}

main();
