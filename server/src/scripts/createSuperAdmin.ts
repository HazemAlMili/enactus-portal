// server/src/scripts/createSuperAdmin.ts

// 1. MUST load env vars before any other imports
import dotenv from 'dotenv';
dotenv.config();

// 2. Now import the admin client
import { getSupabaseAdmin } from '../lib/supabaseAdmin';

async function main() {
  const email = 'admin@enactus.com';
  const password = process.env.ENACTUS_BOOTSTRAP_PASSWORD;
  if (!password || password.length < 6) {
    console.error('Missing or invalid ENACTUS_BOOTSTRAP_PASSWORD; supply an operator-held password of at least 6 characters.');
    process.exit(1);
  }
  const name = 'Enactus Super Admin';
  const role = 'super_admin';

  console.log(`🚀 Starting Super Admin Sync for: ${email}...`);
  
  if (!process.env.SUPABASE_URL || !process.env.SUPABASE_SERVICE_ROLE_KEY) {
    console.error('❌ Missing environment variables. Please check your .env file.');
    process.exit(1);
  }

  const supabase = getSupabaseAdmin();

  // 1. Check if user exists in auth
  console.log('🔍 Checking existing users list...');
  const { data: users, error: listError } = await supabase.auth.admin.listUsers();
  if (listError) {
    console.error('❌ Failed to list users:', listError.message);
    process.exit(1);
  }

  const existingAuthUser = users.users.find(u => u.email?.toLowerCase() === email.toLowerCase());

  let userId: string;

  if (existingAuthUser) {
    console.log(`🔄 Auth user '${email}' already exists. Updating credentials...`);
    const { data: updated, error: updateError } = await supabase.auth.admin.updateUserById(
      existingAuthUser.id,
      { 
        password: password,
        email_confirm: true,
        user_metadata: { name, role }
      }
    );

    if (updateError) {
      console.error('❌ Failed to update auth user:', updateError.message);
      process.exit(1);
    }
    userId = updated.user.id;
    console.log('✅ Auth user updated successfully.');
  } else {
    console.log(`✨ User '${email}' not found. Creating new account...`);
    const { data: created, error: createError } = await supabase.auth.admin.createUser({
      email: email,
      password: password,
      email_confirm: true,
      user_metadata: { name, role }
    });

    if (createError) {
      console.error('❌ Failed to create auth user:', createError.message);
      process.exit(1);
    }
    userId = created.user.id;
    console.log('✅ Auth user created successfully.');
  }

  // 2. Ensure profile exists and has correct role
  console.log('📝 Syncing profile in database (public.profiles)...');
  const { data: profile, error: profileError } = await supabase
    .from('profiles')
    .upsert({
      id: userId,
      email: email,
      name: name,
      role: role,
      department: 'IT',
      position: 'Member', // Must match 'user_position' enum
      title: 'System Root',
      is_test: false
    })
    .select()
    .single();

  if (profileError) {
    console.error('❌ Failed to sync profile:', profileError.message);
    console.error('Code:', profileError.code);
    console.error('Hint:', profileError.hint);
    process.exit(1);
  }

  console.log('🏁 SUPER ADMIN READY! Role:', profile.role);
  console.log('🔐 Use the operator-supplied bootstrap password. No password is logged.');
  process.exit(0);
}

main().catch(err => {
  console.error('💥 UNCAUGHT ERROR:', err);
  process.exit(1);
});
