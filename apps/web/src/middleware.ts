import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';

const PRIVATE = ['/admin', '/teacher', '/student', '/parent', '/platform'];

/** Signed-out visitors never see a private page flash: no session cookie means straight to /login.
 *  The cookie's validity is checked by the API on every call; this is only the cheap first gate. */
export function middleware(req: NextRequest) {
  const path = req.nextUrl.pathname;
  const isPrivate = PRIVATE.some((p) => path === p || path.startsWith(p + '/'));
  if (isPrivate && !req.cookies.get('refresh_token') && !req.cookies.get('access_token')) {
    const url = req.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/admin/:path*', '/teacher/:path*', '/student/:path*', '/parent/:path*', '/platform/:path*'] };
