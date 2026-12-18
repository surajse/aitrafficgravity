import { utf8ByteLength } from "@aitrafficgravity/shared";
import { parseHTML } from "linkedom";
import TurndownService from "turndown";

export interface HtmlAnalysisResult {
  visible_text_chars: number;
  is_spa_shell: boolean;
  has_json_ld: boolean;
  has_canonical: boolean;
  has_open_graph: boolean;
  has_webmcp_markers: boolean;
  html_bytes: number;
  markdown_bytes: number;
  estimated_html_tokens: number;
  estimated_markdown_tokens: number;
  savings_ratio: number;
  markdown_preview: string;
}

const turndown = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
});

function estimateTokens(byteCount: number): number {
  return Math.ceil(Math.max(0, byteCount) / 4);
}

type ParsedDocument = ReturnType<typeof parseHTML>["document"];

function hasValidJsonLd(document: ParsedDocument): boolean {
  const scripts = document.querySelectorAll('script[type="application/ld+json"]');
  for (const script of scripts) {
    const raw = script.textContent?.trim() ?? "";
    if (raw.length === 0) {
      continue;
    }
    try {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return true;
      }
    } catch {
      // Ignore malformed JSON-LD blocks.
    }
  }
  return false;
}

/**
 * Pure-JS HTML-to-Markdown token estimator, semantic markup detector, and
 * SPA empty-shell detector (uses `linkedom` + `turndown`, zero headless Chrome).
 */
export function analyzeHtmlDocument(html: string): HtmlAnalysisResult {
  const htmlBytes = utf8ByteLength(html);
  const { document } = parseHTML(html);

  const hasJsonLd = hasValidJsonLd(document);
  const canonicalEl = document.querySelector('link[rel="canonical"]');
  const hasCanonical = (canonicalEl?.getAttribute("href")?.trim().length ?? 0) > 0;
  const ogMeta = document.querySelector('meta[property^="og:"]');
  const hasOpenGraph = (ogMeta?.getAttribute("content")?.trim().length ?? 0) > 0;

  const hasToolnameAttr = document.querySelector("[toolname]") !== null;
  const hasWebMcpMarkers =
    hasToolnameAttr || html.includes("modelContext") || html.includes("navigator.modelContext");

  const hasSpaMount = document.querySelector("#root, #__next, #app") !== null;

  // Strip non-visible boilerplate before calculating visible text and Markdown.
  const body = document.body ?? document.documentElement;
  for (const node of document.querySelectorAll("script, style, noscript, template")) {
    node.remove();
  }

  const visibleText = (body?.textContent ?? "").replace(/\s+/g, " ").trim();
  const visibleTextChars = visibleText.length;
  const isSpaShell = hasSpaMount && visibleTextChars < 150;

  const cleanHtml = body?.innerHTML ?? "";
  const markdown = turndown.turndown(cleanHtml).trim();
  const markdownBytes = utf8ByteLength(markdown);

  const rawSavings = htmlBytes > 0 ? (htmlBytes - markdownBytes) / htmlBytes : 0;
  const savingsRatio = Math.max(0, Math.min(1, Number(rawSavings.toFixed(4))));

  return {
    visible_text_chars: visibleTextChars,
    is_spa_shell: isSpaShell,
    has_json_ld: hasJsonLd,
    has_canonical: hasCanonical,
    has_open_graph: hasOpenGraph,
    has_webmcp_markers: hasWebMcpMarkers,
    html_bytes: htmlBytes,
    markdown_bytes: markdownBytes,
    estimated_html_tokens: estimateTokens(htmlBytes),
    estimated_markdown_tokens: estimateTokens(markdownBytes),
    savings_ratio: savingsRatio,
    markdown_preview: markdown.slice(0, 1000),
  };
}
