// Poster and cover hosts that next/image resizes and re-encodes. next.config.ts
// builds `images.remotePatterns` from this list. A cover from any other host
// is shown as-is (unoptimized), since next/image refuses unlisted hosts.
export const IMAGE_HOSTS = ["a.ltrbxd.com", "assets.hardcover.app"];

export function isOptimizable(url: string): boolean {
  try {
    const { protocol, hostname } = new URL(url);
    return protocol === "https:" && IMAGE_HOSTS.includes(hostname);
  } catch {
    return false;
  }
}

/**
 * The CSS width a card's image is drawn at, for next/image's `sizes`. At rest
 * that's the card itself (140px, or 161px for a boosted 5-star poster), so a
 * 2x screen gets a ~384px-wide file instead of the 600px original. Zoomed in
 * (wheel zoom goes to 2.5x) or opened as the 320px detail poster, the same
 * card needs up to 2.5x that, which asks for the full-size original; the
 * browser keeps showing the small one until the big one has loaded.
 */
export function cardImageSizes(cardWidth: number, sharp: boolean): string {
  return `${Math.round(cardWidth * (sharp ? 2.5 : 1))}px`;
}
