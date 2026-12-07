"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { MediaEntry } from "@/lib/types";
import { rotationFor, CARD_H, CARD_W } from "@/lib/detailLayout";
import { cardImageSizes, isOptimizable } from "@/lib/images";
import StarRating from "./StarRating";
import styles from "./Card.module.css";

const NEW_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
// 22% of the fixed 140px book width, matching the curl size Matt's Figma
// exploration (node 120:78, "BOOK CARD — FINAL") uses across its three
// sample covers — verified the same ratio holds at all three card widths.
const BOOK_WIDTH = 140;
const CURL = Math.round(BOOK_WIDTH * 0.22);

// Rendered inside the poster/cover (not alongside it) so it inherits the same
// hover transform. As a sibling it stayed put while the card lifted and scaled
// out from under it, which threw off how much of the button sat past the edge.
//
// This hides the entry rather than deleting it: the row is never removed, it
// just moves to the admin shelf, so the X is styled neutrally rather than as a
// destructive control.
function HideControl({
  title,
  onHide,
}: {
  title: string;
  onHide: (from: DOMRect) => void;
}) {
  return (
    <button
      className={styles.hideButton}
      // pointerdown has to be swallowed: it would otherwise reach the poster's
      // own drag handler and the admin viewport's pan handler underneath.
      onPointerDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        // The button sits inside the poster/cover, so its parent is exactly
        // the artwork the shelf animation should fly from. Measuring it here
        // saves the canvas from reconstructing the rect out of world
        // coordinates, zoom, the 5-star size boost and book cover heights.
        const art = (e.currentTarget as HTMLElement).parentElement;
        if (art) onHide(art.getBoundingClientRect());
      }}
      title={`Hide ${title} — moves it to the shelf`}
    >
      <svg width={14} height={14} viewBox="0 0 12 12" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path
          d="M2.5 2.5L9.5 9.5M9.5 2.5L2.5 9.5"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
        />
      </svg>
    </button>
  );
}

function isRecentlySynced(entry: MediaEntry, now: number | undefined): boolean {
  return (now ?? Date.now()) - new Date(entry.created_at).getTime() < NEW_WINDOW_MS;
}

/** Where a card is in the first-load deal-in (see Canvas): held back, dealt
 *  in after a delay in ms, or (undefined) simply shown. */
export type CardDeal = "pending" | number | undefined;

/** How a card's image loads: the next/image props shared by posters and
 *  book covers. */
type ImageLoading = {
  /** In the first screenful: fetch now, at high priority. Everything else
   *  lazy-loads as it nears the viewport. */
  eager?: boolean;
  /** Inside the canvas's preload zone (see Canvas): fetch now, at low
   *  priority, so the poster is already there when it's panned into view. */
  preload?: boolean;
  /** Zoomed in or opened as the detail poster: ask for the full-size file. */
  sharp?: boolean;
  /** Called once, when the image has loaded or failed (or there is none). */
  onReady?: () => void;
};

function imageProps(url: string, width: number, { eager, preload, sharp }: ImageLoading) {
  return {
    src: url,
    sizes: cardImageSizes(width, Boolean(sharp)),
    unoptimized: !isOptimizable(url),
    loading: eager || preload ? ("eager" as const) : ("lazy" as const),
    fetchPriority: eager ? ("high" as const) : preload ? ("low" as const) : undefined,
    draggable: false,
  };
}

/** Reports readiness once: on load or error, or straight away for an image
 *  that finished before React attached its handlers (cached, or loaded from
 *  the server-rendered HTML before hydration). */
function useImageReady(onReady: (() => void) | undefined, hasImage: boolean) {
  const imgRef = useRef<HTMLImageElement>(null);
  const done = useRef(false);
  const ready = () => {
    if (done.current) return;
    done.current = true;
    onReady?.();
  };
  useEffect(() => {
    if (!hasImage || imgRef.current?.complete) ready();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { imgRef, ready };
}

// Book covers aren't a uniform 2:3 like posters, so this renders at a fixed
// width with height following the image's natural ratio (plain <img>, not a
// background-image box). The bottom-right page curl is the only cue that
// distinguishes a book from a movie card; its fold geometry is lifted
// directly from the Figma exploration frame (node 120:78) rather than
// approximated. No border — deliberate, per Matt.
//
// The corner cut needs something behind it: a flat "page" layer, plain
// cream, sitting under the cover so the mat never shows through the clip —
// that's what reads as a lifted page rather than a folded-off poster corner.
// Since the cover img fully occludes it everywhere except its own clipped
// corner, this needs no clip-path of its own.
//
// The curl SVG layers, bottom to top: a blurred dark stroke tracing the fold
// curve (contact shadow in the crook, mostly hidden under the flap fill but
// haloing onto the page layer beside it), the flap fill itself (gradient +
// its own cast-shadow filter), then a thin light stroke on the straight cut
// edge only (the paper's cut thickness catching light).
function BookCover({
  entry,
  onClick,
  onPosterPointerDown,
  onHeightKnown,
  onHide,
  image,
}: {
  entry: MediaEntry;
  onClick?: () => void;
  onPosterPointerDown?: (e: React.PointerEvent) => void;
  onHide?: (from: DOMRect) => void;
  image: ImageLoading;
  /** Reports the cover's rendered world-space height (at the fixed 140px
   *  width) once its natural size is known — the detail-view camera math
   *  needs this since, unlike movie posters, book covers aren't a uniform
   *  2:3 and their height can't be assumed. */
  onHeightKnown?: (height: number) => void;
}) {
  const gradientId = `curl-${entry.id}`;
  // A missing or failed cover shouldn't render a browser broken-image icon —
  // fall back to a plain sized placeholder (the cream page layer showing
  // through) at the same height movie posters use, matching what
  // cardWorldHeight() already assumes for books it knows nothing about.
  const [broken, setBroken] = useState(!entry.cover_url);
  useEffect(() => {
    if (broken) onHeightKnown?.(CARD_H);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [broken]);
  const { imgRef, ready } = useImageReady(image.onReady, Boolean(entry.cover_url));

  return (
    <div
      className={styles.bookWrap}
      onClick={onClick}
      onPointerDown={onPosterPointerDown}
      style={{ cursor: onPosterPointerDown ? "grab" : onClick ? "pointer" : undefined }}
    >
      <div className={styles.pageLayer} />
      {broken ? (
        <div className={styles.bookCoverFallback} style={{ height: CARD_H }} />
      ) : (
        // width/height only give the box a starting 2:3 shape; CSS sets
        // height: auto, so the cover's own ratio takes over once it loads.
        <Image
          {...imageProps(entry.cover_url!, BOOK_WIDTH, image)}
          alt=""
          ref={imgRef}
          width={BOOK_WIDTH}
          height={CARD_H}
          title={entry.title}
          className={styles.bookCover}
          style={{
            clipPath: `polygon(0 0, 100% 0, 100% calc(100% - ${CURL}px), calc(100% - ${CURL}px) 100%, 0 100%)`,
          }}
          onLoad={(e) => {
            const img = e.currentTarget;
            if (img.naturalWidth > 0) {
              onHeightKnown?.((img.naturalHeight * BOOK_WIDTH) / img.naturalWidth);
            }
            ready();
          }}
          onError={() => {
            setBroken(true);
            ready();
          }}
        />
      )}
      <svg className={styles.curl} width={CURL} height={CURL} viewBox="0 0 31 31">
        <defs>
          {/* Gradient axis runs perpendicular to the fold, from near the
              crease (dark) out toward the straight cut edge (bright) — the
              lifted tip catches light, the fold sits in its own shadow. */}
          <linearGradient
            id={gradientId}
            x1="6.64286"
            y1="2.21429"
            x2="28.7857"
            y2="24.3571"
            gradientUnits="userSpaceOnUse"
          >
            <stop offset="0" stopColor="#a89c85" />
            <stop offset="1" stopColor="#f5f0e4" />
          </linearGradient>
        </defs>
        <path className={styles.foldShadow} d="M31 0L6.82 6.82L0 31" />
        <path
          className={styles.curlFill}
          d="M0 31L31 0L6.82 6.82Z"
          fill={`url(#${gradientId})`}
        />
        {/* Inset from the true corner junctions (0,31) and (31,0) so the
            centered stroke width doesn't poke past the card's straight
            edges there. */}
        <line className={styles.curlEdge} x1="1" y1="30" x2="30" y2="1" />
      </svg>
      <div className={styles.contactShadow} />
      {onHide && <HideControl title={entry.title} onHide={onHide} />}
    </div>
  );
}

export default function Card({
  entry,
  onClick,
  onPosterPointerDown,
  interactive = true,
  dimmed = false,
  filteredOut = false,
  selected = false,
  rotationOverrideDeg,
  starsOpacity = 1,
  onBookHeightKnown,
  onHide,
  deal,
  now,
  eager,
  preload,
  sharp,
  onImageReady,
}: {
  entry: MediaEntry;
  onClick?: () => void;
  /** Admin mode: start dragging this card. Presence also switches the cursor to grab. */
  onPosterPointerDown?: (e: React.PointerEvent) => void;
  /** Set false while a zoom transition is in flight to suppress hover popovers. */
  interactive?: boolean;
  /** Fades non-selected cards once the detail view has settled. */
  dimmed?: boolean;
  /** Doesn't match the filter strip: faded in place and ignores the pointer
   *  (no hover popover, no click), so drags pass straight through to the mat. */
  filteredOut?: boolean;
  /** True whenever this card is the one being zoomed into/shown in detail — the 5-star size
   *  boost is suppressed then, since the detail zoom math assumes the base 140x210 card size. */
  selected?: boolean;
  /** Drives the selected card's tilt back to 0deg as it zooms toward the detail view. */
  rotationOverrideDeg?: number;
  /** Fades out only the star row as the selected card becomes the detail poster (the detail panel shows its own rating). The NEW badge stays. */
  starsOpacity?: number;
  /** Book-only: reports the cover's rendered world-space height once known, so the caller's
   *  detail-zoom math can target the book's actual (non-2:3) aspect ratio. */
  onBookHeightKnown?: (height: number) => void;
  /** Admin-only: when provided, a hover-revealed X sits at the card's top-left
   *  corner, which hides the entry to the shelf (never deletes it). Receives
   *  the artwork's on-screen rect so the shelf can fly the card in from where
   *  it sat. The public canvas never passes this, so the control can't appear
   *  there. */
  onHide?: (from: DOMRect) => void;
  /** First-load deal-in state, from the canvas. */
  deal?: CardDeal;
  /** The time the page was rendered, for the NEW badge. The canvas passes
   *  the server's render time so the badge can't differ between the cached
   *  HTML and hydration. Defaults to now. */
  now?: number;
  /** See ImageLoading. */
  eager?: boolean;
  preload?: boolean;
  sharp?: boolean;
  onImageReady?: () => void;
}) {
  const [hovered, setHovered] = useState(false);
  const [posterBroken, setPosterBroken] = useState(false);
  const isBook = entry.media_type === "book";
  // Books sit upright — no resting tilt (confirmed against the Figma book-card
  // exploration, where all three sample covers render at 0deg).
  const rotation = isBook ? 0 : rotationOverrideDeg ?? rotationFor(entry.id);
  const showHoverDetails = interactive && hovered;
  // The 5-star size boost is a movie-only deviation (see file header); book
  // covers stay a fixed 140px per the build brief regardless of rating.
  const boosted = !isBook && entry.rating === 5 && !selected;
  const image: ImageLoading = { eager, preload, sharp: sharp || selected, onReady: onImageReady };
  const { imgRef: posterRef, ready: posterReady } = useImageReady(
    isBook ? undefined : onImageReady,
    Boolean(entry.cover_url)
  );
  // Sized for the largest the poster is drawn at rest (the 5-star boost), so
  // the boost toggling on selection doesn't change which file is fetched.
  const posterWidth = !isBook && entry.rating === 5 ? CARD_W * 1.15 : CARD_W;

  return (
    <div
      className={styles.wrapper}
      style={{
        left: entry.x,
        top: entry.y,
        // The detail view's fade wins when both apply: it's the deeper one.
        opacity: dimmed ? 0.08 : filteredOut ? 0.15 : 1,
        // A card still waiting to be dealt in is invisible, so it lets the
        // pointer through to the mat (dragging works throughout the deal).
        pointerEvents: filteredOut || deal === "pending" ? "none" : undefined,
      }}
      onMouseEnter={() => interactive && setHovered(true)}
      onMouseLeave={() => setHovered(false)}
    >
      <div
        className={`${styles.tilt} ${onClick || onPosterPointerDown ? "" : styles.noHover}`}
        data-deal={deal === undefined ? undefined : deal === "pending" ? "pending" : "dealt"}
        style={
          {
            "--rotation": `${rotation}deg`,
            "--card-scale": boosted ? 1.15 : 1,
            ...(typeof deal === "number" && { "--deal-delay": `${deal}ms` }),
          } as React.CSSProperties
        }
      >
        {isBook ? (
          <BookCover
            entry={entry}
            onClick={onClick}
            onPosterPointerDown={onPosterPointerDown}
            onHeightKnown={onBookHeightKnown}
            onHide={onHide}
            image={image}
          />
        ) : (
          <div
            className={styles.poster}
            style={{ cursor: onPosterPointerDown ? "grab" : undefined }}
            onClick={onClick}
            onPointerDown={onPosterPointerDown}
            title={entry.title}
          >
            {/* A failed poster leaves an empty box rather than a
                broken-image icon. */}
            {entry.cover_url && !posterBroken && (
              <Image
                {...imageProps(entry.cover_url, posterWidth, image)}
                alt=""
                ref={posterRef}
                fill
                className={styles.posterImage}
                onLoad={posterReady}
                onError={() => {
                  setPosterBroken(true);
                  posterReady();
                }}
              />
            )}
            {onHide && <HideControl title={entry.title} onHide={onHide} />}
          </div>
        )}
        <div className={styles.stars} style={{ opacity: starsOpacity }}>
          <StarRating rating={entry.rating ?? 0} />
        </div>

        {isRecentlySynced(entry, now) && <div className={styles.badge}>NEW</div>}

      </div>

      <div className={`${styles.hoverDetails} ${showHoverDetails ? styles.visible : ""}`}>
        <div className={styles.hoverTitle}>{entry.title}</div>
        {entry.director ? (
          <div className={styles.hoverDirector}>Directed by {entry.director}</div>
        ) : (
          entry.author && <div className={styles.hoverDirector}>Written by {entry.author}</div>
        )}
      </div>
    </div>
  );
}
