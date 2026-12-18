import type { BotVerificationTier } from "@aitrafficgravity/shared";

import { isIpInAnyCidr } from "./cidr.js";
import type { BotDefinition } from "./registry.js";
import { BOT_REGISTRY } from "./registry.js";

export interface ClassifyBotRequestInput {
  userAgent: string;
  clientIp?: string | null;
  cidrsByBot?: Readonly<Record<string, readonly string[]>>;
  ed25519Verified?: boolean;
}

export interface BotClassification {
  bot: BotDefinition;
  verification_tier: BotVerificationTier;
  spoof_suspected: boolean;
}

/**
 * Matches an HTTP User-Agent string against the registry while strictly skipping
 * robots.txt-only policy directives (e.g., Google-Extended always returns null).
 */
export function matchBotByUserAgent(userAgent: string): BotDefinition | null {
  const normalized = userAgent.trim().toLowerCase();
  if (normalized.length === 0) {
    return null;
  }

  for (const bot of BOT_REGISTRY) {
    if (bot.robots_txt_only) {
      continue;
    }
    for (const pattern of bot.user_agent_patterns) {
      if (normalized.includes(pattern)) {
        return bot;
      }
    }
  }

  return null;
}

/**
 * Classifies an incoming request using the 3-tier verification model:
 * 1. verified_crypto (Ed25519 RFC 9421 verified upstream)
 * 2. verified_ip (source IP matches active CIDR list)
 * 3. self_declared_unverified (UA match without matching IP; flags spoof_suspected
 *    when an IP was supplied and the bot has a non-empty CIDR list)
 */
export function classifyBotRequest(input: ClassifyBotRequestInput): BotClassification | null {
  const bot = matchBotByUserAgent(input.userAgent);
  if (bot === null) {
    return null;
  }

  if (input.ed25519Verified === true) {
    return {
      bot,
      verification_tier: "verified_crypto",
      spoof_suspected: false,
    };
  }

  const activeCidrs = input.cidrsByBot?.[bot.id] ?? bot.default_cidrs;
  const clientIp = input.clientIp?.trim() ?? "";

  if (clientIp.length > 0 && activeCidrs.length > 0) {
    if (isIpInAnyCidr(clientIp, activeCidrs)) {
      return {
        bot,
        verification_tier: "verified_ip",
        spoof_suspected: false,
      };
    }
    return {
      bot,
      verification_tier: "self_declared_unverified",
      spoof_suspected: true,
    };
  }

  return {
    bot,
    verification_tier: "self_declared_unverified",
    spoof_suspected: false,
  };
}
