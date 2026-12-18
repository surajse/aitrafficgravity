import { describe, expect, it } from "vitest";

import {
  BOT_REGISTRY,
  classifyBotRequest,
  getBotById,
  getBotByRobotsToken,
  isIpInAnyCidr,
  isIpInCidr,
  matchBotByUserAgent,
  parseCidr,
  parseIp,
} from "./index.js";

describe("CIDR IPv4 matcher", () => {
  it("matches exact /32, /24 boundaries, and /0 wildcard", () => {
    expect(isIpInCidr("192.0.2.10", "192.0.2.10/32")).toBe(true);
    expect(isIpInCidr("192.0.2.11", "192.0.2.10/32")).toBe(false);

    expect(isIpInCidr("160.79.104.0", "160.79.104.0/21")).toBe(true);
    expect(isIpInCidr("160.79.111.255", "160.79.104.0/21")).toBe(true);
    expect(isIpInCidr("160.79.112.0", "160.79.104.0/21")).toBe(false);
    expect(isIpInCidr("160.79.103.255", "160.79.104.0/21")).toBe(false);

    expect(isIpInCidr("203.0.113.42", "0.0.0.0/0")).toBe(true);
  });

  it("rejects malformed IPv4 strings and out-of-range prefixes", () => {
    expect(parseIp("256.0.0.1")).toBeNull();
    expect(parseIp("192.0.2")).toBeNull();
    expect(parseIp("01.2.3.4")).toBeNull();
    expect(parseIp("192.0.2.1/24")).toBeNull();
    expect(parseIp("")).toBeNull();

    expect(parseCidr("192.0.2.0/33")).toBeNull();
    expect(parseCidr("192.0.2.0/-1")).toBeNull();
    expect(parseCidr("192.0.2.0")).toBeNull();
    expect(isIpInCidr("not-an-ip", "192.0.2.0/24")).toBe(false);
    expect(isIpInCidr("192.0.2.1", "invalid/24")).toBe(false);
  });
});

describe("CIDR IPv6 & mapped IPv4 matcher", () => {
  it("handles compressed IPv6, ::1/128, and prefix boundaries", () => {
    expect(isIpInCidr("::1", "::1/128")).toBe(true);
    expect(isIpInCidr("::2", "::1/128")).toBe(false);

    expect(isIpInCidr("2001:db8::1", "2001:0db8:0000:0000::/32")).toBe(true);
    expect(isIpInCidr("2001:db8:ffff:ffff:ffff:ffff:ffff:ffff", "2001:db8::/32")).toBe(true);
    expect(isIpInCidr("2001:db9::1", "2001:db8::/32")).toBe(false);
    expect(isIpInCidr("2001:DB8::42", "::/0")).toBe(true);
  });

  it("matches IPv4-mapped IPv6 addresses against IPv4 and scoped IPv6 CIDRs safely", () => {
    expect(isIpInCidr("::ffff:192.0.2.42", "192.0.2.0/24")).toBe(true);
    expect(isIpInCidr("::FFFF:192.0.2.42", "192.0.2.0/24")).toBe(true);
    expect(isIpInCidr("::ffff:198.51.100.1", "192.0.2.0/24")).toBe(false);

    expect(isIpInCidr("192.0.2.42", "::ffff:192.0.2.0/120")).toBe(true);
    expect(isIpInCidr("192.0.2.42", "::/0")).toBe(false);
  });

  it("rejects malformed IPv6 addresses and invalid prefixes", () => {
    expect(parseIp("2001:::1")).toBeNull();
    expect(parseIp("2001:db8:1:2:3:4:5:6:7")).toBeNull();
    expect(parseIp("2001:db8::zzzz")).toBeNull();
    expect(parseCidr("2001:db8::/129")).toBeNull();
    expect(isIpInAnyCidr("2001:db8::1", ["192.0.2.0/24", "2001:db8::/32"])).toBe(true);
  });
});

describe("BOT_REGISTRY & Google-Extended guard", () => {
  it("contains all required canonical bots", () => {
    const requiredIds = [
      "gptbot",
      "oai-searchbot",
      "chatgpt-user",
      "claudebot",
      "claude-searchbot",
      "claude-user",
      "perplexitybot",
      "perplexity-user",
      "googlebot",
      "googleother",
      "bingbot",
      "applebot-extended",
      "meta-externalagent",
      "google-extended",
    ];
    for (const id of requiredIds) {
      expect(getBotById(id), `Missing bot id: ${id}`).not.toBeNull();
    }
    expect(BOT_REGISTRY.length).toBeGreaterThanOrEqual(requiredIds.length);
  });

  it("marks Google-Extended robots_txt_only and NEVER matches it as a User-Agent", () => {
    const entry = getBotByRobotsToken("Google-Extended");
    expect(entry).not.toBeNull();
    expect(entry?.robots_txt_only).toBe(true);
    expect(entry?.user_agent_patterns).toEqual([]);

    expect(matchBotByUserAgent("Mozilla/5.0 (compatible; Google-Extended/1.0)")).toBeNull();
    expect(
      classifyBotRequest({
        userAgent: "Google-Extended",
        clientIp: "66.249.66.1",
        ed25519Verified: true,
      }),
    ).toBeNull();
  });

  it("matches specific bot User-Agents without prefix shadowing", () => {
    expect(matchBotByUserAgent("Mozilla/5.0 (compatible; Claude-SearchBot/1.0)")?.id).toBe(
      "claude-searchbot",
    );
    expect(matchBotByUserAgent("Mozilla/5.0 (compatible; Claude-User/1.0)")?.id).toBe(
      "claude-user",
    );
    expect(matchBotByUserAgent("Mozilla/5.0 (compatible; ClaudeBot/1.0)")?.id).toBe("claudebot");
    expect(matchBotByUserAgent("Mozilla/5.0 (compatible; OAI-SearchBot/1.0)")?.id).toBe(
      "oai-searchbot",
    );
    expect(matchBotByUserAgent("Mozilla/5.0 (compatible; Perplexity-User/1.0)")?.id).toBe(
      "perplexity-user",
    );
    expect(matchBotByUserAgent("Mozilla/5.0 (compatible; GPTBot/1.2)")?.id).toBe("gptbot");
    expect(matchBotByUserAgent("Mozilla/5.0 Chrome/131.0 Safari/537.36")).toBeNull();
  });
});

describe("classifyBotRequest 3-tier verification", () => {
  const openAiSeedCidrs = { gptbot: ["20.171.206.0/24"] };

  it("detects spoofed GPTBot User-Agent from a non-matching IP", () => {
    const result = classifyBotRequest({
      userAgent: "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)",
      clientIp: "203.0.113.99",
      cidrsByBot: openAiSeedCidrs,
    });

    expect(result).not.toBeNull();
    expect(result?.bot.id).toBe("gptbot");
    expect(result?.verification_tier).toBe("self_declared_unverified");
    expect(result?.spoof_suspected).toBe(true);
  });

  it("verifies bot by CIDR IP match (including Anthropic default_cidrs)", () => {
    const gptVerified = classifyBotRequest({
      userAgent: "GPTBot/1.2",
      clientIp: "20.171.206.42",
      cidrsByBot: openAiSeedCidrs,
    });
    expect(gptVerified?.verification_tier).toBe("verified_ip");
    expect(gptVerified?.spoof_suspected).toBe(false);

    const claudeVerified = classifyBotRequest({
      userAgent: "ClaudeBot/1.0",
      clientIp: "160.79.104.12",
    });
    expect(claudeVerified?.verification_tier).toBe("verified_ip");
    expect(claudeVerified?.spoof_suspected).toBe(false);

    const claudeSpoof = classifyBotRequest({
      userAgent: "ClaudeBot/1.0",
      clientIp: "198.51.100.12",
    });
    expect(claudeSpoof?.verification_tier).toBe("self_declared_unverified");
    expect(claudeSpoof?.spoof_suspected).toBe(true);
  });

  it("prioritizes verified_crypto (Ed25519 RFC 9421) over IP checks", () => {
    const result = classifyBotRequest({
      userAgent: "GPTBot/1.2",
      clientIp: "203.0.113.99",
      cidrsByBot: openAiSeedCidrs,
      ed25519Verified: true,
    });
    expect(result?.verification_tier).toBe("verified_crypto");
    expect(result?.spoof_suspected).toBe(false);
  });

  it("returns self_declared_unverified without spoof flag when no IP or no CIDR list is available", () => {
    const noIp = classifyBotRequest({
      userAgent: "ClaudeBot/1.0",
    });
    expect(noIp?.verification_tier).toBe("self_declared_unverified");
    expect(noIp?.spoof_suspected).toBe(false);

    const noCidrs = classifyBotRequest({
      userAgent: "Meta-ExternalAgent/1.1",
      clientIp: "198.51.100.1",
    });
    expect(noCidrs?.verification_tier).toBe("self_declared_unverified");
    expect(noCidrs?.spoof_suspected).toBe(false);
  });
});
