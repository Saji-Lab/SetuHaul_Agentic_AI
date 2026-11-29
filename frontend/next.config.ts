import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Proxy browser API calls to the FastAPI backend (which has no CORS). Authorization headers pass through untouched.
  async rewrites() {
    const base = process.env.NEXT_PUBLIC_API_BASE_URL?.trim().replace(/\/$/, "");
    return base ? [{ source: "/backend-api/:path*", destination: `${base}/:path*` }] : [];
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
