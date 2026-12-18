import type { RobotsBotStatus } from "@aitrafficgravity/shared";
import { GOOGLE_EXTENDED_POLICY_NOTE } from "@aitrafficgravity/shared";

export const CORE_AUDIT_BOTS = [
  "GPTBot",
  "OAI-SearchBot",
  "ClaudeBot",
  "PerplexityBot",
  "Googlebot",
] as const;

export const SEARCH_BOTS = new Set(["oai-searchbot", "perplexitybot", "googlebot"]);
export const TRAINING_BOTS = new Set(["gptbot", "claudebot", "google-extended"]);

interface RobotsRule {
  allow: boolean;
  pattern: string;
}

interface RobotsGroup {
  agents: string[];
  rules: RobotsRule[];
}

export interface RobotsAnalysis {
  reachable: boolean;
  content_signal_present: boolean;
  google_extended_note: string;
  bots: RobotsBotStatus[];
  has_explicit_search_vs_training_split: boolean;
  blanket_blocks_search_bots: boolean;
}

function parseRobotsGroups(content: string): RobotsGroup[] {
  const groups: RobotsGroup[] = [];
  let current: RobotsGroup | null = null;
  let lastDirectiveWasAgent = false;

  for (const rawLine of content.split(/\r?\n/)) {
    const uncommented = rawLine.split("#")[0]?.trim() ?? "";
    if (uncommented.length === 0) {
      continue;
    }

    const colonIdx = uncommented.indexOf(":");
    if (colonIdx === -1) {
      continue;
    }

    const field = uncommented.slice(0, colonIdx).trim().toLowerCase();
    const value = uncommented.slice(colonIdx + 1).trim();

    if (field === "user-agent") {
      if (!current || !lastDirectiveWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      if (value.length > 0) {
        current.agents.push(value.toLowerCase());
      }
      lastDirectiveWasAgent = true;
      continue;
    }

    lastDirectiveWasAgent = false;
    if (!current) {
      continue;
    }

    if (field === "allow") {
      current.rules.push({ allow: true, pattern: value });
    } else if (field === "disallow") {
      current.rules.push({ allow: false, pattern: value });
    }
  }

  return groups;
}

function evaluatePath(rules: readonly RobotsRule[], path: string): boolean {
  let bestLength = -1;
  let bestAllow = true;

  for (const rule of rules) {
    if (rule.pattern === "") {
      // Empty Disallow allows everything and does not outrank explicit rules.
      continue;
    }
    const matches =
      rule.pattern === "/" ||
      path.startsWith(rule.pattern) ||
      (rule.pattern.endsWith("$") && path === rule.pattern.slice(0, -1));

    if (!matches) {
      continue;
    }

    const len = rule.pattern.length;
    if (len > bestLength || (len === bestLength && rule.allow)) {
      bestLength = len;
      bestAllow = rule.allow;
    }
  }

  return bestAllow;
}

function findMatchingRules(
  groups: readonly RobotsGroup[],
  botToken: string,
): { rules: RobotsRule[]; hasSpecificGroup: boolean } {
  const tokenLower = botToken.toLowerCase();
  const specificRules: RobotsRule[] = [];
  const wildcardRules: RobotsRule[] = [];

  for (const group of groups) {
    if (group.agents.includes(tokenLower)) {
      specificRules.push(...group.rules);
    } else if (group.agents.includes("*")) {
      wildcardRules.push(...group.rules);
    }
  }

  if (specificRules.length > 0) {
    return { rules: specificRules, hasSpecificGroup: true };
  }
  return { rules: wildcardRules, hasSpecificGroup: false };
}

/**
 * Deterministic RFC 9309-aligned robots.txt analyzer for AI crawlers.
 * Evaluates 5 core bots + `Google-Extended` (explicitly marked `policy_only: true`).
 */
export function analyzeRobotsTxt(
  robotsTxt: string | null,
  reachable: boolean,
  contentSignalHeaderPresent: boolean,
): RobotsAnalysis {
  if (!reachable || robotsTxt === null) {
    return {
      reachable: false,
      content_signal_present: contentSignalHeaderPresent,
      google_extended_note: GOOGLE_EXTENDED_POLICY_NOTE,
      bots: [
        ...CORE_AUDIT_BOTS.map((bot) => ({
          bot,
          allowed: true,
          policy_only: false,
        })),
        {
          bot: "Google-Extended",
          allowed: true,
          policy_only: true,
          note: GOOGLE_EXTENDED_POLICY_NOTE,
        },
      ],
      has_explicit_search_vs_training_split: false,
      blanket_blocks_search_bots: false,
    };
  }

  const groups = parseRobotsGroups(robotsTxt);
  const bots: RobotsBotStatus[] = [];
  let hasSpecificSearchRule = false;
  let hasSpecificTrainingRule = false;
  let blockedSearchCount = 0;

  for (const botName of CORE_AUDIT_BOTS) {
    const match = findMatchingRules(groups, botName);
    const allowed = evaluatePath(match.rules, "/");
    const lower = botName.toLowerCase();

    if (SEARCH_BOTS.has(lower)) {
      if (match.hasSpecificGroup) {
        hasSpecificSearchRule = true;
      }
      if (!allowed) {
        blockedSearchCount += 1;
      }
    }
    if (TRAINING_BOTS.has(lower) && match.hasSpecificGroup) {
      hasSpecificTrainingRule = true;
    }

    bots.push({
      bot: botName,
      allowed,
      policy_only: false,
    });
  }

  const geMatch = findMatchingRules(groups, "Google-Extended");
  if (geMatch.hasSpecificGroup) {
    hasSpecificTrainingRule = true;
  }
  bots.push({
    bot: "Google-Extended",
    allowed: evaluatePath(geMatch.rules, "/"),
    policy_only: true,
    note: GOOGLE_EXTENDED_POLICY_NOTE,
  });

  const blanketBlocksSearch = blockedSearchCount === SEARCH_BOTS.size;
  const hasExplicitSplit =
    (hasSpecificSearchRule || hasSpecificTrainingRule) && !blanketBlocksSearch;

  return {
    reachable: true,
    content_signal_present: contentSignalHeaderPresent,
    google_extended_note: GOOGLE_EXTENDED_POLICY_NOTE,
    bots,
    has_explicit_search_vs_training_split: hasExplicitSplit,
    blanket_blocks_search_bots: blanketBlocksSearch,
  };
}
