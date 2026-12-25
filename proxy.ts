import { NextRequest, NextResponse } from 'next/server';

/**
 * Request checks that apply to every page and API route:
 *   1. Block probes for source, config, environment and map files.
 *   2. Reject state-changing requests from another site (CSRF guard).
 *   3. Add a per-request Content-Security-Policy with a script nonce.
 */

const SENSITIVE_PATH =
  /^\/(?:\.env|\.git|\.next|node_modules|supabase|src|scripts)(?:\/|$)|^\/(?:package(?:-lock)?\.json|tsconfig\.json|next\.config\.(?:ts|js|mjs)|requirements\.txt|Dockerfile)(?:\/|$)/i;

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function isSameOrigin(request: NextRequest): boolean {
  const site = (request.headers.get('sec-fetch-site') || '').toLowerCase();
  if (site === 'same-origin') return true;
  if (site && site !== 'none') return false;
  const origin = request.headers.get('origin');
  if (!origin) return true;
  const host = (request.headers.get('x-forwarded-host') || request.headers.get('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  if (!host) return false;
  try {
    return new URL(origin).host.toLowerCase() === host;
  } catch {
    return false;
  }
}

function isSensitivePath(pathname: string): boolean {
  if (SENSITIVE_PATH.test(pathname) || /\.map$/i.test(pathname)) return true;
  // Block hidden files and folders, but keep /.well-known available.
  return /(?:^|\/)\.(?!well-known(?:\/|$))/.test(pathname);
}

function buildCsp(nonce: string, isDev: boolean, isHttps: boolean): string {
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    `connect-src 'self'${isDev ? ' ws: wss:' : ''}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self'",
  ];
  if (isHttps) directives.push('upgrade-insecure-requests');
  return directives.join('; ');
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (isSensitivePath(pathname)) {
    return new NextResponse('Not found', {
      status: 404,
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' },
    });
  }

  if (!SAFE_METHODS.has(request.method) && !isSameOrigin(request)) {
    return NextResponse.json(
      { error: 'This request came from another site and was blocked.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    );
  }

  const isDev = process.env.NODE_ENV !== 'production';
  const forwardedProto = (request.headers.get('x-forwarded-proto') || '').split(',')[0].trim();
  const isHttps = forwardedProto === 'https' || request.nextUrl.protocol === 'https:';
  const nonce = btoa(crypto.randomUUID());
  const csp = buildCsp(nonce, isDev, isHttps);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set('x-nonce', nonce);
  requestHeaders.set('Content-Security-Policy', csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon\\.svg).*)'],
};
