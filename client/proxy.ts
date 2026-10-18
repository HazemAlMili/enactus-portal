// client/middleware.ts
// Next.js Edge Middleware — protects /dashboard routes and prevents
// authenticated users from accessing the login page.

import { NextResponse, type NextRequest } from 'next/server';
import { createServerClient } from '@supabase/ssr';

export default async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  
  // If variables are missing, don't crash the middleware — let the page load so developers can see settings
  if (!supabaseUrl || !supabaseAnonKey) {
    console.error('❌ CRITICAL: Missing Supabase Environment Variables in Middleware!');
    return response;
  }

  const supabase = createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => request.cookies.set(name, value))
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          })
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          )
        },
      },
    }
  );

  // Refresh the session token if expired (keeps user logged in)
  const { data: { user }, error } = await supabase.auth.getUser();

  // ⚡ Fix for "Invalid Refresh Token" spam: manually clear dead cookies
  if (error && error.message.includes('Refresh Token')) {
    const supabaseCookies = request.cookies.getAll().filter(c => c.name.startsWith('sb-'));
    supabaseCookies.forEach(cookie => {
      response.cookies.set({
        name: cookie.name,
        value: '',
        maxAge: -1,
        path: '/'
      });
    });
  }

  const isDashboard = request.nextUrl.pathname.startsWith('/dashboard');

  // Redirect unauthenticated users trying to access dashboard
  if (isDashboard && !user) {
    const redirect = NextResponse.redirect(new URL('/', request.url));
    response.cookies.getAll().forEach(cookie => redirect.cookies.set(cookie));
    return redirect;
  }

  // We no longer forcefully redirect authenticated users away from the login page.
  // If they want to visit '/', let them see the login form. They can still click 'Go to Dashboard'
  // or use the normal navigation. 

  return response;
}

export const config = {
  regions: ['fra1'], // ⚡ Force to Frankfurt to fix Dubai (dxb1) build restriction
  matcher: [
    // Run on all routes except static files, images, and API routes
    '/((?!_next/static|_next/image|favicon.ico|api/).*)',
  ],
};
