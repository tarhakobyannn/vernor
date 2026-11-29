import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page in Vernor is personal and live (jobs, signatures, payments), so we use classic
  // request-time rendering instead of the experimental Cache Components mode.
  cacheComponents: false,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  experimental: {
    serverActions: { bodySizeLimit: "2mb" },
  },
};

export default nextConfig;
