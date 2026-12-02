import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import knownPaths from '@/lib/generated/known-paths.json'
import { isUnknownPath, type KnownPaths } from '@/lib/known-paths'
import { getSupabaseEnv, warnSupabaseEnvMissing } from '@/lib/supabase/env'

// Refreshes the Supabase session cookie. Not an access check (that's lib/auth.ts). Fails open for
// the request but never grants anything: with no config or no auth server, the visitor is simply
// treated as signed out by the server components.
//
// First, a path under /lessons, /reading or /conjugation that doesn't exist gets a real 404 (Prompt
// 101): rewritten to a path no route matches, so Next answers with its not-found page and status 404
// before any page renders. Without this, such a path streams its shell with 200 + noindex the first
// time a server sees it (dynamicParams = false would fix it, but it can't be used with
// cacheComponents). See lib/known-paths.ts.
export async function proxy(request: NextRequest) {
  if (isUnknownPath(request.nextUrl.pathname, knownPaths as KnownPaths)) {
    return NextResponse.rewrite(new URL('/_unknown-path', request.url))
  }

  const env = getSupabaseEnv()
  if (!env) {
    warnSupabaseEnvMissing('proxy')
    return NextResponse.next({ request })
  }

  let supabaseResponse = NextResponse.next({ request })

  try {
    const supabase = createServerClient(env.url, env.key, {
      cookies: {
        getAll() {
          return request.cookies.getAll()
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          )

          supabaseResponse = NextResponse.next({ request })

          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options)
          )
        },
      },
    })

    await supabase.auth.getClaims()
  } catch (error) {
    console.warn('[supabase] session refresh failed in proxy:', error instanceof Error ? error.message : error)
    return NextResponse.next({ request })
  }

  return supabaseResponse
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
}
