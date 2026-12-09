import { NextResponse, type NextRequest } from 'next/server'
import { finishSignInFromLink } from '@/server/auth/callback'

export const dynamic = 'force-dynamic'

/** Supabase magic links and email confirmations land here (docs/SUPABASE.md). */
export async function GET(request: NextRequest) {
  const next = await finishSignInFromLink(request.nextUrl.searchParams.get('code'))
  return NextResponse.redirect(new URL(next, request.nextUrl.origin))
}
