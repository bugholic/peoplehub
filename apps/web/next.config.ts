import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Workspace package that ships TypeScript source.
  transpilePackages: ["@peoplehub/shared"],
  experimental: {
    agentUpgrade: "security",
  },
  /* config options here */
  // Cache Components / PPR assumes a static shell; this app is entirely
  // behind auth (cookies() everywhere), so there's nothing to prerender.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    return [{ source: "/settings", destination: "/configure-peopleshub", permanent: false }];
  },
};

export default nextConfig;
