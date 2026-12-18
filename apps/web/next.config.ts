import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    unoptimized: true,
  },
  serverExternalPackages: ["undici", "linkedom", "turndown"],
  transpilePackages: [
    "@aitrafficgravity/shared",
    "@aitrafficgravity/bot-registry",
    "@aitrafficgravity/auditor-core",
  ],
};

export default nextConfig;
