import net from 'node:net';
import dns from 'node:dns/promises';
import { HttpError } from './errors.js';

/** Return true only for public unicast IPv4 and IPv6 addresses. */
export function isPublicIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
    if (a === 169 && b === 254) return false; // link-local and cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a >= 224) return false; // multicast and reserved
    return true;
  }
  if (net.isIPv6(ip)) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return false;
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicIp(mapped[1]);
    const first = lower.split(':')[0];
    if (/^f[cd]/.test(first)) return false; // unique local
    if (/^fe[89ab]/.test(first)) return false; // link-local
    if (/^ff/.test(first)) return false; // multicast
    return true;
  }
  return false;
}

const BLOCKED_HOST = /^(localhost|.*\.localhost|.*\.local|.*\.internal|metadata\.google\.internal|metadata)$/i;

/**
 * Validate a URL from a paper record before the server or the PDF reader
 * opens it. Blocks local schemes, credentials, non-web ports, and local
 * hostnames. DNS resolution is checked separately in `assertSafePdfUrl`.
 */
export function assertSafePublicHttpUrl(raw: unknown, label = 'link'): URL {
  const text = String(raw || '').trim();
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    throw new HttpError(400, `This source has an invalid ${label}.`);
  }
  if (!['http:', 'https:'].includes(url.protocol)) {
    throw new HttpError(400, `This source ${label} must use http or https.`);
  }
  if (url.username || url.password) {
    throw new HttpError(400, `This source ${label} must not contain a user name or password.`);
  }
  if (url.port && url.port !== '80' && url.port !== '443') {
    throw new HttpError(400, `This source ${label} uses a port that is not allowed.`);
  }
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!host || BLOCKED_HOST.test(host)) {
    throw new HttpError(400, `This source ${label} points to a local address and is blocked.`);
  }
  if (net.isIP(host) && !isPublicIp(host)) {
    throw new HttpError(400, `This source ${label} points to a private or local address and is blocked.`);
  }
  return url;
}

/**
 * Full check for a PDF link: syntax, then DNS. Every resolved address must
 * be public. Used before PDF extraction and mirrored inside the extractor.
 */
export async function assertSafePdfUrl(raw: unknown): Promise<URL> {
  const url = assertSafePublicHttpUrl(raw, 'PDF link');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) {
    if (!isPublicIp(host)) {
      throw new HttpError(400, 'This source has a PDF link that points to a private or local address. Extraction is blocked.');
    }
    return url;
  }
  let addresses: { address: string }[] = [];
  try {
    addresses = await dns.lookup(host, { all: true, verbatim: true });
  } catch {
    throw new HttpError(400, 'The PDF link host could not be resolved. Check the source record.');
  }
  if (!addresses.length) {
    throw new HttpError(400, 'The PDF link host could not be resolved. Check the source record.');
  }
  if (addresses.some((entry) => !isPublicIp(entry.address))) {
    throw new HttpError(400, 'This source has a PDF link that points to a private or local address. Extraction is blocked.');
  }
  return url;
}
