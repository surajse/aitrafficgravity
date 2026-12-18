#!/usr/bin/env node
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { createGravityMcpServer } from "./server.js";

async function main() {
  const server = createGravityMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  console.error("[aitrafficgravity-mcp] fatal:", error);
  process.exit(1);
});
