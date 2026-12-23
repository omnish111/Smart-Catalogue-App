import dns from 'node:dns/promises';
import net from 'node:net';
import { MAX_IMAGE_BYTES, type AllowedImageMimeType } from '../config/constants';
import { AppError } from './appError';
import { assertValidImageBuffer } from './fileValidation';

const MAX_REDIRECTS = 3;
const FETCH_TIMEOUT_MS = 10000;

export function isPrivateOrReservedIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0) return true; // 0.0.0.0/8 "this network"
  if (a === 10) return true; // 10.0.0.0/8 RFC1918
  if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
  if (a === 127) return true; // 127.0.0.0/8 loopback
  if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local & cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
  if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24
  if (a === 192 && b === 0 && parts[2] === 2) return true; // TEST-NET-1
  if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
  if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
  if (a === 198 && b === 51 && parts[2] === 100) return true; // TEST-NET-2
  if (a === 203 && b === 0 && parts[2] === 113) return true; // TEST-NET-3
  if (a >= 224) return true; // multicast & reserved
  return false;
}

export function isPrivateOrReservedIpv6(ip: string): boolean {
  const normalized = ip.toLowerCase();
  if (normalized === '::' || normalized === '::1') return true;
  // IPv4-mapped IPv6 e.g. ::ffff:127.0.0.1 or ::ffff:7f00:1
  const mappedPrefix = '::ffff:';
  if (normalized.startsWith(mappedPrefix)) {
    const rest = normalized.slice(mappedPrefix.length);
    if (net.isIPv4(rest)) {
      return isPrivateOrReservedIpv4(rest);
    }
    const hexMatch = /^([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(rest);
    if (hexMatch) {
      const high = parseInt(hexMatch[1], 16);
      const low = parseInt(hexMatch[2], 16);
      const ipv4 = `${(high >> 8) & 0xff}.${high & 0xff}.${(low >> 8) & 0xff}.${low & 0xff}`;
      return isPrivateOrReservedIpv4(ipv4);
    }
  }
  // fc00::/7 unique local addresses
  if (/^f[cd][0-9a-f]{2}:/.test(normalized)) return true;
  // fe80::/10 link-local
  if (/^fe[89ab][0-9a-f]:/.test(normalized)) return true;
  // ff00::/8 multicast
  if (normalized.startsWith('ff')) return true;
  return false;
}

export function isBlockedIp(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateOrReservedIpv4(ip);
  if (version === 6) return isPrivateOrReservedIpv6(ip);
  return true;
}

export function validateExternalHttpUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw AppError.badRequest('Please provide a valid image URL.', { imageUrl: 'Invalid URL format.' });
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw AppError.badRequest('Only HTTP and HTTPS image URLs are allowed.', {
      imageUrl: 'Only http:// and https:// URLs are permitted.',
    });
  }

  if (parsed.username || parsed.password) {
    throw AppError.badRequest('Image URLs with embedded credentials are not allowed.', {
      imageUrl: 'Remove credentials from the URL.',
    });
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw AppError.badRequest('Image URL must point to a public host.', {
      imageUrl: 'Private or local addresses are blocked.',
    });
  }

  if (net.isIP(hostname) !== 0 && isBlockedIp(hostname)) {
    throw AppError.badRequest('Image URL must point to a public IP address.', {
      imageUrl: 'Private or reserved IP addresses are blocked.',
    });
  }

  return parsed;
}

export async function assertHostnameResolvesPublic(url: URL): Promise<void> {
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(hostname) !== 0) {
    if (isBlockedIp(hostname)) {
      throw AppError.badRequest('Image URL resolves to a restricted IP address.', {
        imageUrl: 'Private or reserved IP addresses are blocked.',
      });
    }
    return;
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = await dns.lookup(hostname, { all: true, verbatim: true });
  } catch {
    throw AppError.badRequest('Unable to resolve the image URL hostname.', {
      imageUrl: 'Hostname could not be resolved.',
    });
  }

  if (!records.length || records.some((record) => isBlockedIp(record.address))) {
    throw AppError.badRequest('Image URL resolves to a private or restricted network address.', {
      imageUrl: 'Private or reserved IP addresses are blocked.',
    });
  }
}

export async function fetchSafeExternalImage(
  rawUrl: string,
  options?: { maxBytes?: number; timeoutMs?: number },
): Promise<{ buffer: Buffer; mimeType: AllowedImageMimeType; resolvedUrl: string }> {
  const maxBytes = options?.maxBytes ?? MAX_IMAGE_BYTES;
  const timeoutMs = options?.timeoutMs ?? FETCH_TIMEOUT_MS;

  let currentUrl = validateExternalHttpUrl(rawUrl);

  for (let attempt = 0; attempt <= MAX_REDIRECTS; attempt++) {
    await assertHostnameResolvesPublic(currentUrl);

    let response: Response;
    try {
      response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          Accept: 'image/jpeg,image/png,image/webp;q=0.9,*/*;q=0.1',
          'User-Agent': 'CatalogueApp-ImageFetcher/1.0',
        },
      });
    } catch (err) {
      if (err instanceof Error && (err.name === 'TimeoutError' || err.name === 'AbortError')) {
        throw AppError.gatewayTimeout('Timed out downloading the source image URL.');
      }
      throw AppError.badGateway('Failed to download the source image URL.', 'IMAGE_FETCH_FAILED', err);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location || attempt === MAX_REDIRECTS) {
        throw AppError.badRequest('Image URL redirected too many times or had an invalid redirect.');
      }
      currentUrl = validateExternalHttpUrl(new URL(location, currentUrl).toString());
      continue;
    }

    if (!response.ok) {
      throw AppError.badGateway(
        `Source image server returned HTTP ${response.status}.`,
        'IMAGE_FETCH_FAILED',
      );
    }

    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader) {
      const contentLength = Number(contentLengthHeader);
      if (Number.isFinite(contentLength) && contentLength > maxBytes) {
        throw AppError.payloadTooLarge('Remote image exceeds the 5 MB size limit.');
      }
    }

    const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
    if (contentType && !contentType.startsWith('image/')) {
      throw AppError.badRequest(
        'The provided URL does not point to a supported image (JPEG, PNG, or WebP).',
        undefined,
        'INVALID_FILE_TYPE',
      );
    }

    // Stream with hard byte cap so chunked responses can't exhaust memory.
    const reader = response.body?.getReader();
    if (!reader) {
      throw AppError.badGateway('Remote image response had an empty body.', 'IMAGE_FETCH_FAILED');
    }

    const chunks: Uint8Array[] = [];
    let total = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => undefined);
        throw AppError.payloadTooLarge('Remote image exceeds the 5 MB size limit.');
      }
      chunks.push(value);
    }

    const buffer = Buffer.concat(chunks);
    const mimeType = assertValidImageBuffer(buffer, contentType?.startsWith('image/') ? contentType : undefined);
    return { buffer, mimeType, resolvedUrl: currentUrl.toString() };
  }

  throw AppError.badRequest('Image URL redirected too many times.');
}
