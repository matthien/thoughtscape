import type { NextConfig } from "next";
import { EMBED_ORIGINS, EMBED_PARAM } from "./src/lib/embed";
import { IMAGE_HOSTS } from "./src/lib/images";

// Only the portfolio may frame the mat (see EMBED_ORIGINS). Never loosened
// to "*": any other site trying to frame it gets a blocked frame.
const frameAncestors = {
  key: "Content-Security-Policy",
  value: `frame-ancestors 'self' ${EMBED_ORIGINS.join(" ")}`,
};

const nextConfig: NextConfig = {
  // Hide the floating "N" dev-tools indicator; compile/runtime errors
  // still surface as overlays.
  devIndicators: false,

  images: {
    // Posters and covers are resized and re-encoded (WebP) by next/image.
    // Card.tsx falls back to the original URL for any host not listed in
    // IMAGE_HOSTS, so a new source never breaks the mat.
    remotePatterns: IMAGE_HOSTS.map((hostname) => ({ protocol: "https" as const, hostname })),
    // Posters never change at a given URL (Letterboxd versions them with
    // ?v=), so the optimized copies can be kept for a long time.
    minimumCacheTTL: 60 * 60 * 24 * 30,
  },

  async headers() {
    return [
      // The mini mat the portfolio frames today.
      { source: "/embed", headers: [frameAncestors] },
      // ?embed=1 on any canvas page: /, /film/<slug>, /book/<slug>. Every
      // other request's headers are unchanged.
      {
        source: "/:path*",
        has: [{ type: "query", key: EMBED_PARAM, value: "1" }],
        headers: [frameAncestors],
      },
    ];
  },
};

export default nextConfig;
