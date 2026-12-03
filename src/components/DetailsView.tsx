"use client";

import { useEffect, useRef, useState } from "react";
import type { MediaEntry } from "@/lib/types";
import { getDetailLayout, CARD_W } from "@/lib/detailLayout";
import StarRating from "./StarRating";
import ArrowIcon from "./ArrowIcon";
import styles from "./DetailsView.module.css";

// How far (px) a sideways swipe on the cover must travel to change review.
const SWIPE_MIN = 50;

export default function DetailsView({
  entry,
  worldH,
  opacity,
  viewportW,
  viewportH,
  onBack,
  onScroll,
  onLeft,
  onRight,
  hasLeft,
  hasRight,
}: {
  entry: MediaEntry;
  /** This entry's card height on the mat (world units) -- fixed for movies,
   *  variable for books -- so the text column and nav row line up with the
   *  real poster bottom. See cardWorldHeight. */
  worldH: number;
  /** 0 (hidden, mid-zoom) to 1 (fully settled) — text fades/slides in near the end of the camera move. */
  opacity: number;
  viewportW: number;
  viewportH: number;
  onBack: () => void;
  /** Stacked (phones) only: the page's scroll offset, so the canvas can move
   *  the poster with it. */
  onScroll: (scrollTop: number) => void;
  /** Arrows fly to the spatially nearest card in that direction on the mat. */
  onLeft: () => void;
  onRight: () => void;
  hasLeft: boolean;
  hasRight: boolean;
}) {
  // Spoiler-flagged reviews start blurred and reveal on click. Keyed off the
  // entry so arrowing from one spoiler review to another re-hides it rather
  // than carrying the previous reveal over -- DetailsView isn't remounted
  // between entries, only re-rendered with a new prop.
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const spoilersHidden = entry.contains_spoilers && revealedId !== entry.id;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onBack();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onBack]);

  const { stacked, scale, posterLeft, posterTop, textLeft, textTop, textWidth, navTop, navRight } =
    getDetailLayout(viewportW, viewportH, worldH);

  // Stacked (phones) has no arrows; a sideways swipe on the cover does the
  // same thing instead: swipe left for the right arrow's card, right for the
  // left arrow's. The cover is a card on the mat under the scroller, so the
  // swipe is caught on the scroller and kept only if it started inside the
  // cover's on-screen rect (shifted up by however far the page has
  // scrolled). Vertical drags are left to the browser (touch-action: pan-y),
  // which scrolls the page and cancels the pointer, so they never count.
  const swipeRef = useRef<{ id: number; x: number; y: number } | null>(null);
  function onSwipeStart(e: React.PointerEvent<HTMLDivElement>) {
    const y = e.clientY + e.currentTarget.scrollTop;
    const onCover =
      e.clientX >= posterLeft &&
      e.clientX <= posterLeft + CARD_W * scale &&
      y >= posterTop &&
      y <= posterTop + worldH * scale;
    swipeRef.current = onCover ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
  }
  function onSwipeEnd(e: React.PointerEvent<HTMLDivElement>) {
    const start = swipeRef.current;
    swipeRef.current = null;
    if (!start || start.id !== e.pointerId) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 1.5) return;
    if (dx < 0 && hasRight) onRight();
    if (dx > 0 && hasLeft) onLeft();
  }
  // Side by side the text slides in from the right of the poster; stacked
  // (phones) it rises from below it.
  const slide = (1 - opacity) * 12;
  const slideTransform = stacked ? `translateY(${slide}px)` : `translateX(${slide}px)`;

  // No review, just a rating: no placeholder copy for the missing review,
  // just the rating rendered larger and moved below the author/director line
  // instead of squeezed into the title row (Figma:
  // book-details/finished-tag/empty-review). Drawn for books first; films
  // with a rating and no review use it too. A book with no review keeps it
  // even unrated, as before.
  const isRatingOnly =
    !entry.review_text && (entry.media_type === "book" || (entry.rating ?? 0) > 0);

  // Stacked, the poster and text scroll together as one page: the text
  // sits in a full-screen scroller, padded down to start under the poster,
  // and its scroll offset moves the canvas camera (and with it the poster).
  // Side by side, the text is placed directly next to the poster.
  const text = (
      <div
        className={`${styles.text} ${stacked ? styles.stacked : ""}`}
        style={
          stacked
            ? { opacity, transform: slideTransform }
            : {
                left: textLeft,
                top: textTop,
                width: textWidth,
                opacity,
                transform: slideTransform,
              }
        }
      >
        <div className={styles.heading}>
          <div className={styles.titleBlock}>
            <div className={styles.titleRow}>
              <div className={styles.title}>{entry.title}</div>
              {(entry.watch_count ?? 1) > 1 && (
                <div className={styles.rewatch} title={`Watched ${entry.watch_count} times`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/icons/refresh-cw.svg" width={12} height={12} alt="" />
                  <span>{entry.watch_count}</span>
                </div>
              )}
            </div>
            {entry.director ? (
              <div className={styles.director}>Directed by {entry.director}</div>
            ) : (
              entry.author && <div className={styles.director}>Written by {entry.author}</div>
            )}
          </div>
          {!isRatingOnly && <StarRating rating={entry.rating ?? 0} />}
        </div>

        {isRatingOnly && <StarRating rating={entry.rating ?? 0} size={32} />}

        {entry.review_text && (
          <div className={styles.reviewBlock}>
            <div
              className={`${styles.review} ${spoilersHidden ? styles.blurred : ""}`}
              aria-hidden={spoilersHidden || undefined}
            >
              {entry.review_text}
            </div>
            {spoilersHidden && (
              // Covers the whole blurred block so a click anywhere on it
              // reveals; a real <button> so it's focusable and Enter/Space work.
              <button
                className={styles.spoilerCover}
                onClick={() => setRevealedId(entry.id)}
              >
                <span className={styles.spoilerLabel}>
                  <span className={styles.spoilerWarn}>contains spoilers</span>
                  <span className={styles.spoilerHint}>click to reveal</span>
                </span>
              </button>
            )}
          </div>
        )}
      </div>
  );

  return (
    <>
      {stacked ? (
        <div
          // Keyed by entry so a new review starts at the top.
          key={entry.id}
          className={styles.scroller}
          style={{ paddingTop: textTop, paddingInline: textLeft }}
          onScroll={(e) => onScroll(e.currentTarget.scrollTop)}
          onPointerDown={onSwipeStart}
          onPointerUp={onSwipeEnd}
          onPointerCancel={() => (swipeRef.current = null)}
        >
          {text}
          <div className={styles.scrollFade} style={{ opacity }} />
        </div>
      ) : (
        text
      )}

      {/* The stacked (phone) layout has no prev/next arrows (Figma "mobile
          review"); back to canvas is the way out. */}
      {!stacked && (
        <div
          className={styles.navRow}
          style={{ top: navTop, right: navRight, opacity }}
        >
          <button className={styles.iconButton} onClick={onLeft} disabled={!hasLeft}>
            <ArrowIcon direction="left" />
          </button>
          <button className={styles.iconButton} onClick={onRight} disabled={!hasRight}>
            <ArrowIcon direction="right" />
          </button>
        </div>
      )}

      <button
        className={`${styles.backButton} ${stacked ? styles.stacked : ""}`}
        onClick={onBack}
        style={{ opacity }}
      >
        back to canvas
      </button>
    </>
  );
}
