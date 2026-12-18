import type { BotCategory } from "@aitrafficgravity/shared";

export interface BotDefinition {
  id: string;
  name: string;
  vendor: string;
  category: BotCategory;
  /** Case-insensitive substrings matched against HTTP User-Agent. Empty for robots.txt-only tokens. */
  user_agent_patterns: readonly string[];
  robots_txt_token: string;
  /**
   * When true, this token exists ONLY as a robots.txt policy directive and MUST
   * NEVER match an HTTP User-Agent header (e.g., Google-Extended).
   */
  robots_txt_only: boolean;
  /** Authoritative vendor JSON feed URL for dynamic IP/CIDR synchronization. */
  official_ip_feed_url?: string;
  /** Vendor reverse-DNS verification suffix when no static JSON CIDR feed is published. */
  reverse_dns_suffix?: string;
  supports_ed25519_rfc9421: boolean;
  /**
   * Documented seed CIDR prefixes only. Entries with an official_ip_feed_url or
   * reverse_dns_suffix leave this empty so callers supply dynamically synced CIDRs
   * via cidrsByBot rather than relying on stale hardcoded guesses.
   */
  default_cidrs: readonly string[];
}

/**
 * Canonical open registry of AI crawlers, search/RAG indexers, and user-action
 * fetchers. More-specific User-Agent tokens precede shorter tokens where needed.
 */
export const BOT_REGISTRY: readonly BotDefinition[] = [
  {
    id: "gptbot",
    name: "GPTBot",
    vendor: "OpenAI",
    category: "training_crawler",
    user_agent_patterns: ["gptbot"],
    robots_txt_token: "GPTBot",
    robots_txt_only: false,
    official_ip_feed_url: "https://openai.com/gptbot.json",
    supports_ed25519_rfc9421: false,
    default_cidrs: [],
  },
  {
    id: "oai-searchbot",
    name: "OAI-SearchBot",
    vendor: "OpenAI",
    category: "search_rag_indexer",
    user_agent_patterns: ["oai-searchbot"],
    robots_txt_token: "OAI-SearchBot",
    robots_txt_only: false,
    official_ip_feed_url: "https://openai.com/searchbot.json",
    supports_ed25519_rfc9421: false,
    default_cidrs: [],
  },
  {
    id: "chatgpt-user",
    name: "ChatGPT-User",
    vendor: "OpenAI",
    category: "user_action_fetcher",
    user_agent_patterns: ["chatgpt-user"],
    robots_txt_token: "ChatGPT-User",
    robots_txt_only: false,
    official_ip_feed_url: "https://openai.com/chatgpt-user.json",
    supports_ed25519_rfc9421: false,
    default_cidrs: [],
  },
  {
    id: "claude-searchbot",
    name: "Claude-SearchBot",
    vendor: "Anthropic",
    category: "search_rag_indexer",
    user_agent_patterns: ["claude-searchbot"],
    robots_txt_token: "Claude-SearchBot",
    robots_txt_only: false,
    supports_ed25519_rfc9421: false,
    default_cidrs: ["160.79.104.0/21", "153.61.208.0/20"],
  },
  {
    id: "claude-user",
    name: "Claude-User",
    vendor: "Anthropic",
    category: "user_action_fetcher",
    user_agent_patterns: ["claude-user"],
    robots_txt_token: "Claude-User",
    robots_txt_only: false,
    supports_ed25519_rfc9421: false,
    default_cidrs: ["160.79.104.0/21", "153.61.208.0/20"],
  },
  {
    id: "claudebot",
    name: "ClaudeBot",
    vendor: "Anthropic",
    category: "training_crawler",
    user_agent_patterns: ["claudebot"],
    robots_txt_token: "ClaudeBot",
    robots_txt_only: false,
    supports_ed25519_rfc9421: false,
    default_cidrs: ["160.79.104.0/21", "153.61.208.0/20"],
  },
  {
    id: "perplexity-user",
    name: "Perplexity-User",
    vendor: "Perplexity",
    category: "user_action_fetcher",
    user_agent_patterns: ["perplexity-user"],
    robots_txt_token: "Perplexity-User",
    robots_txt_only: false,
    official_ip_feed_url: "https://www.perplexity.ai/perplexity-user.json",
    supports_ed25519_rfc9421: false,
    default_cidrs: [],
  },
  {
    id: "perplexitybot",
    name: "PerplexityBot",
    vendor: "Perplexity",
    category: "search_rag_indexer",
    user_agent_patterns: ["perplexitybot"],
    robots_txt_token: "PerplexityBot",
    robots_txt_only: false,
    official_ip_feed_url: "https://www.perplexity.ai/perplexitybot.json",
    supports_ed25519_rfc9421: false,
    default_cidrs: [],
  },
  {
    id: "googleother",
    name: "GoogleOther",
    vendor: "Google",
    category: "training_crawler",
    user_agent_patterns: ["googleother"],
    robots_txt_token: "GoogleOther",
    robots_txt_only: false,
    official_ip_feed_url:
      "https://developers.google.com/static/crawling/ipranges/common-crawlers.json",
    reverse_dns_suffix: ".googlebot.com",
    supports_ed25519_rfc9421: false,
    default_cidrs: [],
  },
  {
    id: "googlebot",
    name: "Googlebot",
    vendor: "Google",
    category: "search_rag_indexer",
    user_agent_patterns: ["googlebot"],
    robots_txt_token: "Googlebot",
    robots_txt_only: false,
    official_ip_feed_url:
      "https://developers.google.com/static/crawling/ipranges/common-crawlers.json",
    reverse_dns_suffix: ".googlebot.com",
    supports_ed25519_rfc9421: false,
    default_cidrs: [],
  },
  {
    id: "google-extended",
    name: "Google-Extended",
    vendor: "Google",
    category: "training_crawler",
    user_agent_patterns: [],
    robots_txt_token: "Google-Extended",
    robots_txt_only: true,
    supports_ed25519_rfc9421: false,
    default_cidrs: [],
  },
  {
    id: "bingbot",
    name: "Bingbot",
    vendor: "Microsoft",
    category: "search_rag_indexer",
    user_agent_patterns: ["bingbot"],
    robots_txt_token: "Bingbot",
    robots_txt_only: false,
    official_ip_feed_url: "https://www.bing.com/toolbox/bingbot.json",
    reverse_dns_suffix: ".search.msn.com",
    supports_ed25519_rfc9421: false,
    default_cidrs: [],
  },
  {
    id: "applebot-extended",
    name: "Applebot-Extended",
    vendor: "Apple",
    category: "training_crawler",
    user_agent_patterns: ["applebot-extended"],
    robots_txt_token: "Applebot-Extended",
    robots_txt_only: false,
    reverse_dns_suffix: ".applebot.apple.com",
    supports_ed25519_rfc9421: false,
    default_cidrs: [],
  },
  {
    id: "meta-externalagent",
    name: "Meta-ExternalAgent",
    vendor: "Meta",
    category: "training_crawler",
    user_agent_patterns: ["meta-externalagent"],
    robots_txt_token: "Meta-ExternalAgent",
    robots_txt_only: false,
    supports_ed25519_rfc9421: false,
    default_cidrs: [],
  },
];

const BY_ID = new Map<string, BotDefinition>(BOT_REGISTRY.map((bot) => [bot.id, bot]));
const BY_ROBOTS_TOKEN = new Map<string, BotDefinition>(
  BOT_REGISTRY.map((bot) => [bot.robots_txt_token.toLowerCase(), bot]),
);

export function getBotById(id: string): BotDefinition | null {
  return BY_ID.get(id.toLowerCase()) ?? null;
}

export function getBotByRobotsToken(token: string): BotDefinition | null {
  return BY_ROBOTS_TOKEN.get(token.trim().toLowerCase()) ?? null;
}
