import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Stops Next.js treating a lockfile higher up as the project root.
  outputFileTracingRoot: process.cwd(),
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
