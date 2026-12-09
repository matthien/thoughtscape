export const CARD_W = 140;
export const CARD_H = 210;
export const POSTER_W = 320;
export const POSTER_H = 480;
export const ROW_GAP = 64;
export const TEXT_W = 360;
export const COLUMN_GAP = 8;
export const NAV_ROW_H = 32; // arrow button height: --control-height-md in globals.css

export const ZOOM_SCALE = POSTER_W / CARD_W; // 320/140, same as POSTER_H/CARD_H for movies

// Below this width the details view stacks instead of sitting side by side
// (Figma: "mobile review"). Side by side needs 744px (poster + gap + text).
export const STACK_BELOW = 768;
// Stacked layout, from the Figma "mobile review" frame (402x874): a column
// with 32px margins, the poster filling its width, 32px down to the title
// row, and "back to canvas" centered 40px off the bottom.
const STACK_SIDE = 32;
const STACK_TOP = 32;
const STACK_POSTER_GAP = 32;
// The poster tops out at this width (centered) instead of filling the
// column, so more of the review fits on screen with it.
const STACK_POSTER_MAX_W = 240;
// Space the back button takes at the bottom of the screen: its 40px
// offset + its 32px height + 24px of breathing room above it.
const STACK_TEXT_BOTTOM = 40 + 32 + 24;
// Room kept for the text when the screen is too short for a full-width
// poster: the title row (20px title + 4px gap + 16px director line = 40)
// + its 24px gap + three 20px lines of review (line heights from the type
// scale in globals.css; change them together).
// Below that the poster shrinks (and centers) rather than push the text off.
const STACK_TEXT_MIN = 40 + 24 + 60;

// A card's height on the mat, in world units at zoom 1. Movie cards are a
// fixed 140x210 (2:3). Book covers aren't uniform -- their height follows
// the cover's own aspect ratio -- so bookWorldHeight is the book's actual
// rendered height, which Canvas.tsx learns from the real <img> once it
// loads; until then it falls back to the movie height. The detail poster is
// this height times the detail zoom, so the text and nav sit against the
// real poster bottom rather than an assumed one.
export function cardWorldHeight(
  entry: { media_type: string },
  bookWorldHeight?: number
): number {
  if (entry.media_type !== "book") return CARD_H;
  return bookWorldHeight ?? CARD_H;
}

export function isStacked(viewportW: number): boolean {
  return viewportW < STACK_BELOW;
}

// Screen-space layout for the detail content. The poster's on-screen rect
// doubles as the zoom target for the camera animation, so the canvas and
// the detail line up exactly; `scale` is that zoom.
//
// Side by side (Figma "details"): a centered block of [poster | gap | text]
// with the nav row underneath, at the fixed ZOOM_SCALE (320px wide poster).
//
// Stacked (Figma "mobile review"): poster on top, centered and at most
// STACK_POSTER_MAX_W wide, text below it; a long review scrolls the whole
// page, poster included (see DetailsView). The zoom is whatever makes the
// poster that wide, capped so a short screen still shows STACK_TEXT_MIN of
// the text above the back button.
export function getDetailLayout(
  viewportW: number,
  viewportH: number,
  worldH: number = CARD_H
) {
  if (isStacked(viewportW)) {
    const columnW = viewportW - STACK_SIDE * 2;
    const byWidth = Math.min(columnW, STACK_POSTER_MAX_W) / CARD_W;
    const byHeight =
      (viewportH - STACK_TOP - STACK_POSTER_GAP - STACK_TEXT_MIN - STACK_TEXT_BOTTOM) / worldH;
    const scale = Math.max(1, Math.min(byWidth, byHeight));
    const posterW = CARD_W * scale;
    const posterH = worldH * scale;
    return {
      stacked: true,
      scale,
      posterLeft: (viewportW - posterW) / 2,
      posterTop: STACK_TOP,
      textLeft: STACK_SIDE,
      textTop: STACK_TOP + posterH + STACK_POSTER_GAP,
      textWidth: columnW,
      navTop: 0,
      navRight: 0,
    };
  }

  const posterH = worldH * ZOOM_SCALE;
  const contentW = POSTER_W + ROW_GAP + TEXT_W;
  const contentH = posterH + COLUMN_GAP + NAV_ROW_H;
  const left = viewportW / 2 - contentW / 2;
  const top = viewportH / 2 - contentH / 2;

  return {
    stacked: false,
    scale: ZOOM_SCALE,
    posterLeft: left,
    posterTop: top,
    textLeft: left + POSTER_W + ROW_GAP,
    textTop: top,
    textWidth: TEXT_W,
    navTop: top + posterH + COLUMN_GAP,
    navRight: viewportW - (left + contentW),
  };
}

// Camera transform (translate + scale) applied to the pannable world so
// that the given card's canvas position/size lands exactly on the
// detail poster rect.
export function computeZoomTransform(
  cardX: number,
  cardY: number,
  viewportW: number,
  viewportH: number,
  worldH: number = CARD_H
) {
  const { posterLeft, posterTop, scale } = getDetailLayout(viewportW, viewportH, worldH);
  return {
    x: posterLeft - cardX * scale,
    y: posterTop - cardY * scale,
    scale,
  };
}

export function slugify(title: string): string {
  return title
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

// Deep-link path prefix by media type: /film/<slug> for movies (the
// original v1 scope), /book/<slug> now that books exist too.
export function detailPath(entry: { media_type: string; title: string }): string {
  const prefix = entry.media_type === "book" ? "book" : "film";
  return `/${prefix}/${slugify(entry.title)}`;
}

export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
}

// Deceleration-only half of the same curve family — right for motion
// that's already underway when it starts (e.g. a flick release).
export function easeOutCubic(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

// Drives a single rAF loop from 0 to 1 (eased), calling onFrame each tick
// and onDone once it completes. Returns a cancel function.
export function animateValue(
  duration: number,
  onFrame: (eased: number) => void,
  onDone: () => void,
  easing: (t: number) => number = easeInOutCubic
): () => void {
  const start = performance.now();
  let raf = 0;
  let cancelled = false;

  function tick(now: number) {
    if (cancelled) return;
    const raw = Math.min((now - start) / duration, 1);
    onFrame(easing(raw));
    if (raw < 1) {
      raf = requestAnimationFrame(tick);
    } else {
      onDone();
    }
  }

  raf = requestAnimationFrame(tick);
  return () => {
    cancelled = true;
    cancelAnimationFrame(raf);
  };
}

const MAX_ROTATION_DEG = 4;

// Deterministic per-card "randomness" derived from the entry id, so the
// tilt is stable across server/client renders instead of using Math.random().
export function rotationFor(id: string): number {
  let hash = 0;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) | 0;
  }
  const unit = (hash % 1000) / 1000; // -1..1
  return unit * MAX_ROTATION_DEG;
}
