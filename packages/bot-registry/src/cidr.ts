const IPV4_BITS = 32n;
const IPV6_BITS = 128n;
const IPV4_MAPPED_PREFIX = 0xffffn << 32n;
const IPV4_MAPPED_MASK = 0xffffffff_ffffffff_ffffffff_00000000n;

export type ParsedIp =
  | { family: 4; value: bigint }
  | { family: 6; value: bigint; isIpv4Mapped: boolean; ipv4Value: bigint | null };

export interface ParsedCidr {
  family: 4 | 6;
  network: bigint;
  mask: bigint;
  prefixLength: number;
}

const DECIMAL_OCTET_REGEX = /^(?:0|[1-9][0-9]{0,2})$/;
const HEX_GROUP_REGEX = /^[0-9a-fA-F]{1,4}$/;
const PREFIX_REGEX = /^(?:0|[1-9][0-9]{0,2})$/;

function buildMask(totalBits: bigint, prefixLength: number): bigint {
  const prefix = BigInt(prefixLength);
  if (prefix === 0n) {
    return 0n;
  }
  const fullMask = (1n << totalBits) - 1n;
  const hostBits = totalBits - prefix;
  return (fullMask << hostBits) & fullMask;
}

function parseIpv4ToBigInt(raw: string): bigint | null {
  const parts = raw.split(".");
  if (parts.length !== 4) {
    return null;
  }
  let value = 0n;
  for (const part of parts) {
    if (!DECIMAL_OCTET_REGEX.test(part)) {
      return null;
    }
    const octet = Number(part);
    if (octet < 0 || octet > 255) {
      return null;
    }
    value = (value << 8n) | BigInt(octet);
  }
  return value;
}

function parseIpv6Groups(segment: string): number[] | null {
  if (segment.length === 0) {
    return [];
  }
  const tokens = segment.split(":");
  const groups: number[] = [];

  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token === undefined || token.length === 0) {
      return null;
    }
    if (token.includes(".")) {
      if (i !== tokens.length - 1) {
        return null;
      }
      const ipv4 = parseIpv4ToBigInt(token);
      if (ipv4 === null) {
        return null;
      }
      groups.push(Number((ipv4 >> 16n) & 0xffffn));
      groups.push(Number(ipv4 & 0xffffn));
    } else {
      if (!HEX_GROUP_REGEX.test(token)) {
        return null;
      }
      groups.push(Number.parseInt(token, 16));
    }
  }

  return groups;
}

function parseIpv6ToBigInt(raw: string): bigint | null {
  if (!raw.includes(":")) {
    return null;
  }
  const doubleColonParts = raw.split("::");
  if (doubleColonParts.length > 2) {
    return null;
  }

  let groups: number[];
  if (doubleColonParts.length === 2) {
    const leftRaw = doubleColonParts[0] ?? "";
    const rightRaw = doubleColonParts[1] ?? "";
    const left = parseIpv6Groups(leftRaw);
    const right = parseIpv6Groups(rightRaw);
    if (left === null || right === null) {
      return null;
    }
    const missing = 8 - (left.length + right.length);
    if (missing < 1) {
      return null;
    }
    groups = [...left, ...Array<number>(missing).fill(0), ...right];
  } else {
    const parsed = parseIpv6Groups(raw);
    if (parsed === null || parsed.length !== 8) {
      return null;
    }
    groups = parsed;
  }

  if (groups.length !== 8) {
    return null;
  }

  let value = 0n;
  for (const group of groups) {
    value = (value << 16n) | BigInt(group);
  }
  return value;
}

/**
 * Pure, Edge-safe IPv4/IPv6 parser. Returns null for malformed strings or CIDR notations.
 */
export function parseIp(raw: string): ParsedIp | null {
  const input = raw.trim();
  if (input.length === 0 || input.includes("/") || /\s/.test(input)) {
    return null;
  }

  if (!input.includes(":")) {
    const ipv4 = parseIpv4ToBigInt(input);
    if (ipv4 === null) {
      return null;
    }
    return { family: 4, value: ipv4 };
  }

  const ipv6 = parseIpv6ToBigInt(input);
  if (ipv6 === null) {
    return null;
  }
  const isIpv4Mapped = (ipv6 & IPV4_MAPPED_MASK) === IPV4_MAPPED_PREFIX;
  return {
    family: 6,
    value: ipv6,
    isIpv4Mapped,
    ipv4Value: isIpv4Mapped ? ipv6 & 0xffffffffn : null,
  };
}

/**
 * Pure, Edge-safe IPv4/IPv6 CIDR parser. Rejects invalid addresses and out-of-range prefixes.
 */
export function parseCidr(raw: string): ParsedCidr | null {
  const input = raw.trim();
  const slashIndex = input.indexOf("/");
  if (slashIndex === -1 || input.indexOf("/", slashIndex + 1) !== -1) {
    return null;
  }

  const ipPart = input.slice(0, slashIndex);
  const prefixPart = input.slice(slashIndex + 1);
  if (!PREFIX_REGEX.test(prefixPart)) {
    return null;
  }

  const ip = parseIp(ipPart);
  if (ip === null) {
    return null;
  }

  const prefixLength = Number(prefixPart);
  if (ip.family === 4) {
    if (prefixLength < 0 || prefixLength > 32) {
      return null;
    }
    const mask = buildMask(IPV4_BITS, prefixLength);
    return {
      family: 4,
      network: ip.value & mask,
      mask,
      prefixLength,
    };
  }

  if (prefixLength < 0 || prefixLength > 128) {
    return null;
  }
  const mask = buildMask(IPV6_BITS, prefixLength);
  return {
    family: 6,
    network: ip.value & mask,
    mask,
    prefixLength,
  };
}

/**
 * Checks whether an IP address belongs to a single CIDR block.
 * IPv4-mapped IPv6 addresses (::ffff:a.b.c.d) match equivalent IPv4 CIDRs cleanly.
 * Plain IPv4 addresses only match IPv6 CIDRs strictly scoped inside ::ffff:0:0/96
 * (never broad blocks like ::/0).
 */
export function isIpInCidr(ip: string, cidr: string): boolean {
  const parsedIp = parseIp(ip);
  const parsedCidr = parseCidr(cidr);
  if (parsedIp === null || parsedCidr === null) {
    return false;
  }

  if (parsedCidr.family === 4) {
    if (parsedIp.family === 4) {
      return (parsedIp.value & parsedCidr.mask) === parsedCidr.network;
    }
    if (parsedIp.isIpv4Mapped && parsedIp.ipv4Value !== null) {
      return (parsedIp.ipv4Value & parsedCidr.mask) === parsedCidr.network;
    }
    return false;
  }

  if (parsedIp.family === 6) {
    return (parsedIp.value & parsedCidr.mask) === parsedCidr.network;
  }

  // Plain IPv4 compared against an IPv6 CIDR strictly inside ::ffff:0:0/96
  if (
    parsedCidr.prefixLength >= 96 &&
    (parsedCidr.network & IPV4_MAPPED_MASK) === IPV4_MAPPED_PREFIX
  ) {
    const mapped = IPV4_MAPPED_PREFIX | parsedIp.value;
    return (mapped & parsedCidr.mask) === parsedCidr.network;
  }

  return false;
}

export function isIpInAnyCidr(ip: string, cidrs: readonly string[]): boolean {
  for (const cidr of cidrs) {
    if (isIpInCidr(ip, cidr)) {
      return true;
    }
  }
  return false;
}
