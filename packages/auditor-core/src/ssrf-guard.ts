import type { LookupAddress } from "node:dns";
import { lookup as nodeDnsLookup } from "node:dns";

import { isIpInAnyCidr, parseIp } from "@aitrafficgravity/bot-registry";
import { utf8ByteLength } from "@aitrafficgravity/shared";
import { Agent, fetch as undiciFetch } from "undici";

export const DEFAULT_AUDITOR_UA =
  "AITrafficGravity-Auditor/1.0 (+https://aitrafficgravity.com/auditor)";
export const DEFAULT_FETCH_TIMEOUT_MS = 8_000;
export const DEFAULT_MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB
export const DEFAULT_MAX_REDIRECTS = 3;

const BLOCKED_CIDRS: readonly string[] = [
  "0.0.0.0/8",
  "10.0.0.0/8",
  "100.64.0.0/10",
  "127.0.0.0/8",
  "169.254.0.0/16",
  "172.16.0.0/12",
  "192.0.0.0/24",
  "192.0.2.0/24",
  "192.168.0.0/16",
  "198.18.0.0/15",
  "224.0.0.0/4",
  "240.0.0.0/4",
  "::/128",
  "::1/128",
  "fc00::/7",
  "fe80::/10",
  "ff00::/8",
];

export class SsrfError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsrfError";
  }
}

export type SafeDnsResolver = (hostname: string) => Promise<LookupAddress[]>;

export type NodeLookupCallback = (
  err: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

export interface SafeFetchOptions {
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  userAgent?: string;
  resolver?: SafeDnsResolver;
  /** Optional custom fetch transport strictly for isolated unit tests. */
  fetchImpl?: (url: string, init: RequestInit) => Promise<Response>;
}

export interface SafeFetchResult {
  url: string;
  status: number;
  headers: Headers;
  body: string;
  bytesRead: number;
}

function normalizeIpCandidate(raw: string): string {
  let candidate = raw.trim();
  if (candidate.startsWith("[") && candidate.endsWith("]")) {
    candidate = candidate.slice(1, -1);
  }
  const zoneIndex = candidate.indexOf("%");
  if (zoneIndex !== -1) {
    candidate = candidate.slice(0, zoneIndex);
  }
  return candidate;
}

/**
 * Checks whether an IP address falls inside any private, loopback, link-local,
 * CGNAT, multicast, ULA, or metadata CIDR (including IPv4-mapped IPv6 forms
 * such as `::ffff:127.0.0.1` and `::ffff:169.254.169.254`). Fails closed on
 * malformed IP strings.
 */
export function isBlockedIp(rawIp: string): boolean {
  const cleaned = normalizeIpCandidate(rawIp);
  const parsed = parseIp(cleaned);
  if (parsed === null) {
    return true;
  }
  return isIpInAnyCidr(cleaned, BLOCKED_CIDRS);
}

/**
 * Validates and normalizes an outbound audit URL:
 * - Allows strictly `http:` and `https:`
 * - Rejects embedded credentials (`user:pass@host`)
 * - Strips URL fragments (`#...`)
 * - Rejects `localhost`, `*.localhost`, and blocked IP literals immediately
 */
export function sanitizeAuditUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SsrfError(`Invalid URL: "${rawUrl}".`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfError(`Blocked URL protocol "${parsed.protocol}". Only http/https are allowed.`);
  }

  if (parsed.username.length > 0 || parsed.password.length > 0) {
    throw new SsrfError("Embedded URL credentials are not allowed.");
  }

  parsed.hash = "";

  const hostLower = parsed.hostname.toLowerCase();
  if (hostLower === "localhost" || hostLower.endsWith(".localhost")) {
    throw new SsrfError(`Blocked hostname "${parsed.hostname}".`);
  }

  const normalizedHost = normalizeIpCandidate(hostLower);
  if (parseIp(normalizedHost) !== null && isBlockedIp(normalizedHost)) {
    throw new SsrfError(`Blocked private or reserved IP address "${parsed.hostname}".`);
  }

  return parsed;
}

function defaultDnsResolver(hostname: string): Promise<LookupAddress[]> {
  return new Promise((resolve, reject) => {
    nodeDnsLookup(hostname, { all: true, verbatim: true }, (err, addresses) => {
      if (err) {
        reject(err);
        return;
      }
      resolve(addresses);
    });
  });
}

/**
 * Builds an IP-pinning lookup callback for `undici`'s `Agent({ connect: { lookup } })`.
 * Validates EVERY resolved address before handing the pinned IP directly to the
 * socket, eliminating DNS-rebinding TOCTOU races.
 */
export function createPinnedSafeLookup(resolver: SafeDnsResolver = defaultDnsResolver) {
  return function pinnedSafeLookup(
    hostname: string,
    options: { all?: boolean } | number | undefined,
    callback: NodeLookupCallback,
  ): void {
    const returnAll = typeof options === "object" && options?.all === true;

    resolver(hostname)
      .then((addresses) => {
        if (!addresses || addresses.length === 0) {
          callback(new SsrfError(`DNS resolution returned no addresses for "${hostname}".`), "");
          return;
        }

        for (const entry of addresses) {
          if (isBlockedIp(entry.address)) {
            callback(
              new SsrfError(
                `Blocked DNS resolution for "${hostname}" to reserved/private IP "${entry.address}".`,
              ),
              "",
            );
            return;
          }
        }

        if (returnAll) {
          callback(null, addresses);
          return;
        }

        const first = addresses[0];
        if (!first) {
          callback(new SsrfError(`No valid IP address for "${hostname}".`), "");
          return;
        }
        callback(null, first.address, first.family);
      })
      .catch((error: unknown) => {
        const err = error instanceof Error ? error : new Error(String(error));
        callback(err, "");
      });
  };
}

async function readBodyWithCap(
  response: Response,
  maxBytes: number,
): Promise<{ body: string; bytesRead: number }> {
  const contentLengthHeader = response.headers.get("content-length");
  if (contentLengthHeader) {
    const declared = Number(contentLengthHeader);
    if (Number.isFinite(declared) && declared > maxBytes) {
      throw new SsrfError(
        `Response Content-Length (${declared} bytes) exceeds cap of ${maxBytes} bytes.`,
      );
    }
  }

  if (!response.body) {
    return { body: "", bytesRead: 0 };
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }
    totalBytes += value.byteLength;
    if (totalBytes > maxBytes) {
      await reader.cancel();
      throw new SsrfError(`Response body exceeded maximum allowed size of ${maxBytes} bytes.`);
    }
    chunks.push(value);
  }

  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }

  const body = new TextDecoder().decode(merged);
  return { body, bytesRead: utf8ByteLength(body) };
}

function isRedirectStatus(status: number): boolean {
  return status === 301 || status === 302 || status === 303 || status === 307 || status === 308;
}

/**
 * Performs an SSRF-hardened outbound HTTP fetch:
 * - Custom `undici` Agent with IP-pinned `connect.lookup` (zero TOCTOU DNS rebinding)
 * - Manual redirect chasing (max 3 hops), re-validating every redirect URL
 * - Honest `AITrafficGravity-Auditor/1.0` User-Agent by default
 * - 8s AbortSignal timeout and hard 2 MB streamed body cap
 */
export async function safeFetch(
  rawUrl: string,
  options: SafeFetchOptions = {},
): Promise<SafeFetchResult> {
  const timeoutMs = options.timeoutMs ?? DEFAULT_FETCH_TIMEOUT_MS;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BODY_BYTES;
  const maxRedirects = options.maxRedirects ?? DEFAULT_MAX_REDIRECTS;
  const userAgent = options.userAgent ?? DEFAULT_AUDITOR_UA;

  const agent = options.fetchImpl
    ? null
    : new Agent({
        connect: {
          lookup: createPinnedSafeLookup(options.resolver) as never,
        },
      });

  let currentUrl = sanitizeAuditUrl(rawUrl);

  try {
    for (let hop = 0; hop <= maxRedirects; hop += 1) {
      const requestHeaders: Record<string, string> = {
        "user-agent": userAgent,
        ...options.headers,
      };

      let response: Response;
      if (options.fetchImpl) {
        response = await options.fetchImpl(currentUrl.toString(), {
          method: "GET",
          headers: requestHeaders,
          redirect: "manual",
          signal: AbortSignal.timeout(timeoutMs),
        });
      } else {
        const undiciRes = await undiciFetch(currentUrl.toString(), {
          method: "GET",
          headers: requestHeaders,
          redirect: "manual",
          signal: AbortSignal.timeout(timeoutMs),
          dispatcher: agent ?? undefined,
        });
        response = undiciRes as unknown as Response;
      }

      if (isRedirectStatus(response.status)) {
        const location = response.headers.get("location");
        if (!location) {
          return {
            url: currentUrl.toString(),
            status: response.status,
            headers: response.headers,
            body: "",
            bytesRead: 0,
          };
        }
        if (hop >= maxRedirects) {
          throw new SsrfError(`Exceeded maximum redirect limit of ${maxRedirects} hops.`);
        }
        currentUrl = sanitizeAuditUrl(new URL(location, currentUrl).toString());
        continue;
      }

      const { body, bytesRead } = await readBodyWithCap(response, maxBytes);
      return {
        url: currentUrl.toString(),
        status: response.status,
        headers: response.headers,
        body,
        bytesRead,
      };
    }

    throw new SsrfError(`Exceeded maximum redirect limit of ${maxRedirects} hops.`);
  } finally {
    if (agent) {
      await agent.close();
    }
  }
}
