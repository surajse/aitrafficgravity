import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

import {
  AuditDomainInputSchema,
  CheckRobotsInputSchema,
  EstimateMarkdownInputSchema,
  GenerateCollectorInputSchema,
  handleAuditDomain,
  handleCheckRobotsPolicy,
  handleEstimateMarkdownSavings,
  handleGenerateCollectorMiddleware,
} from "./tools.js";

export function createGravityMcpServer(): McpServer {
  const server = new McpServer({
    name: "aitrafficgravity-mcp",
    version: "1.5.0",
  });

  server.registerTool(
    "audit_domain",
    {
      description:
        "Runs an SSRF-hardened AI readiness audit on a public http(s) URL and returns the deterministic 0-100 Gravity Readiness Score report.",
      inputSchema: AuditDomainInputSchema,
    },
    async (args) => {
      try {
        const report = await handleAuditDomain(args);
        return {
          content: [{ type: "text", text: JSON.stringify(report, null, 2) }],
        };
      } catch (error) {
        const message = error instanceof Error ? error.message : "Audit failed.";
        return {
          content: [{ type: "text", text: `Audit error: ${message}` }],
          isError: true,
        };
      }
    },
  );

  server.registerTool(
    "generate_collector_middleware",
    {
      description:
        "Generates MIT-licensed TypeScript telemetry middleware respecting stateless Edge waitUntil() vs Node.js micro-batching.",
      inputSchema: GenerateCollectorInputSchema,
    },
    async (args) => {
      const snippet = handleGenerateCollectorMiddleware(args);
      return {
        content: [{ type: "text", text: JSON.stringify(snippet, null, 2) }],
      };
    },
  );

  server.registerTool(
    "check_robots_policy",
    {
      description:
        "Analyzes robots.txt for AI crawler permissions (marking Google-Extended strictly as a policy-only directive).",
      inputSchema: CheckRobotsInputSchema,
    },
    async (args) => {
      const analysis = handleCheckRobotsPolicy(args);
      return {
        content: [{ type: "text", text: JSON.stringify(analysis, null, 2) }],
      };
    },
  );

  server.registerTool(
    "estimate_markdown_savings",
    {
      description:
        "Estimates HTML-to-Markdown token savings, detects empty SPA shells, and checks JSON-LD/canonical/OpenGraph/WebMCP signals.",
      inputSchema: EstimateMarkdownInputSchema,
    },
    async (args) => {
      const estimate = handleEstimateMarkdownSavings(args);
      return {
        content: [{ type: "text", text: JSON.stringify(estimate, null, 2) }],
      };
    },
  );

  return server;
}
