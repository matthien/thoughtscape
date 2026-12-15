"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { MediaEntry } from "@/lib/types";
import { EMPTY_FILTER, isFilterActive, matchesFilter, type MediaFilter } from "@/lib/filter";
import {
  computeZoomTransform,
  animateValue,
  easeOutCubic,
  lerp,
  rotationFor,
  slugify,
  detailPath,
  cardWorldHeight,
  isStacked,
  CARD_W,
  CARD_H,
} from "@/lib/detailLayout";
import { TITLE_POS, GRID_TILE_URL, centerPan, gridRect } from "@/lib/mat";
import { hasEmbedParam, postToParent, withEmbedParam } from "@/lib/embed";
import Card, { type CardDeal } from "./Card";
import DetailsView from "./DetailsView";
import Ruler from "./Ruler";
import SearchSpotlight from "./SearchSpotlight";
import styles from "./Canvas.module.css";

const OPEN_CLOSE_DURATION = 700;
// A book's cover height / width before its <img> has reported in: a typical
// trade paperback (x1.56), used only for the search panel's thumbnails.
const BOOK_FALLBACK_HEIGHT = CARD_W * 1.56;
const NAVIGATE_DURATION = 450;
const MIN_ZOOM = 0.4;
const MAX_ZOOM = 2.5;

type Phase = "idle" | "animating" | "details";
type Transform = { x: number; y: number; scale: number };

// Deal-in: on the first load, the cards in view are dealt onto the mat from
// the centre outward, each once its poster has loaded.
const DEAL_STEP_MS = 70;
const DEAL_MAX_DELAY_MS = 900;
// A poster slower than this (or failed) is dealt in anyway, with its
// placeholder, so one slow image can't hold up the deal.
const DEAL_IMAGE_TIMEOUT_MS = 1500;
// A card's footprint for "is it in the first screenful": the boosted
// poster plus its star row.
const CARD_FOOTPRINT = { w: CARD_W * 1.15, h: CARD_H * 1.15 + 24 };
// Before the viewport is known (the server render), posters within this
// distance of the title are fetched eagerly at high priority: a 1440x900
// screen, counting cards that straddle its edges. The rest load through the
// preload zone below.
const EAGER_REACH = { x: 800, y: 580 };
// Preload zone. The browser's own lazy-loading can't see cards coming here:
// the mat is a clipped box moved by a transform, so Chrome only counts a
// poster as "near" once it's actually on screen (measured 2026-12-07: 6s
// after load, 3 of the 79 posters just off screen had loaded). So once the
// first screenful is in, the canvas fetches everything within
// PRELOAD_SCREENS screens of the view itself, nearest first, a few at a time,
// and the zone follows the camera as you pan and zoom -- the way map tiles
// load. A card, once preloaded, stays loaded.
const PRELOAD_SCREENS = 2;
// How many cards join the zone per step, and how often. Small steps keep
// the nearest posters at the front of the browser's queue.
const PRELOAD_BATCH = 6;
const PRELOAD_STEP_MS = 120;
// Wait for the camera to settle before re-planning the zone, so a pan in
// progress doesn't re-sort the queue every frame.
const PRELOAD_SETTLE_MS = 150;
// Past this zoom, cards ask for their full-size image (see cardImageSizes).
const SHARP_ZOOM = 1.15;

// Set after the canvas first mounts in this page load. A remount (in-app
// navigation, e.g. back from admin via the router) doesn't replay the deal.
let canvasHasMounted = false;
function markCanvasMounted() {
  canvasHasMounted = true;
}

const clock = () => performance.now();

/** The world-space centre of a card, for ordering the deal. */
function cardCenter(entry: MediaEntry) {
  return { x: entry.x + CARD_FOOTPRINT.w / 2, y: entry.y + CARD_FOOTPRINT.h / 2 };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export default function Canvas({
  entries,
  mini = false,
  renderedAt,
}: {
  entries: MediaEntry[];
  /** When the server rendered the page (ms). The NEW badges are worked out
   *  from this, not the visitor's clock, so the cached HTML and hydration
   *  always agree. */
  renderedAt?: number;
  /**
   * The cut-down mat shown at /embed, framed on Matt's portfolio. Hides the
   * ruler and search, and leaves the URL alone (see syncUrl). Off by default,
   * so every other page renders exactly as before.
   */
  mini?: boolean;
}) {
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [dragging, setDragging] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  // 0 = fully at the canvas, 1 = fully settled on the detail view. Drives
  // the selected card's tilt-to-flat and the detail text's fade/slide in,
  // independent of the camera's own x/y/scale tween.
  const [t, setT] = useState(0);
  const [animTransform, setAnimTransform] = useState<Transform>({ x: 0, y: 0, scale: 1 });
  // How far the stacked (phone) review page is scrolled. The poster is a
  // card on the mat, not part of the page, so the camera moves up by this
  // much to keep it scrolling with the text below it. Always 0 side by side.
  const [detailScroll, setDetailScroll] = useState(0);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  // The "centered" pan target reset-view glides to. State (not a ref) since
  // it's read during render to decide whether to show the reset button.
  const [homePan, setHomePan] = useState({ x: 0, y: 0 });
  // Book covers aren't a uniform 2:3 like movie posters, so the detail-zoom
  // camera math can't assume a fixed card height for them. Each book reports
  // its real rendered height here once its cover image loads (see
  // Card's onBookHeightKnown); computeZoomTransform falls back to the movie
  // height for the brief window before that.
  const [bookHeights, setBookHeights] = useState<Record<string, number>>({});

  // Search/filter (SearchSpotlight). Filtering never moves a card: non-matches just fade in
  // place (see Card's filteredOut), so the hand arrangement stays intact.
  // `matches` is one boolean per entry, in the same order as `entries`.
  const [filter, setFilter] = useState<MediaFilter>(EMPTY_FILTER);
  // No search on phones yet (below the stacked-review width): it has no
  // phone design. A filter set before the window narrowed into that range
  // is ignored there, so no card stays faded with no way to clear it; it
  // comes back with the search if the window widens again.
  const phoneWidth = isStacked(viewport.w);
  const filterActive = !phoneWidth && isFilterActive(filter);
  const matches = useMemo(
    () => entries.map((e) => !filterActive || matchesFilter(e, filter)),
    [entries, filter, filterActive]
  );
  // Whether the search panel is open. It's only shown while the mat is idle
  // (see the render). Opening a result leaves it set, so the panel hides
  // during the detail view and returns when you leave it.
  const [searchOpen, setSearchOpen] = useState(false);

  // Embed mode (?embed=1 or the /embed mini mat): no search, URL changes
  // keep the parameter, and the parent page is told when the mat is ready.
  // Read after mount, since the server render is shared (and cached).
  const [embed, setEmbed] = useState(mini);
  const embedRef = useRef(mini);

  // Once zoomed in past SHARP_ZOOM, every card asks for its full-size image
  // and keeps it (no switching back on zoom out).
  const [sharp, setSharp] = useState(false);
  if (!sharp && zoom > SHARP_ZOOM) setSharp(true);

  // Deal-in. While `dealing`, a card with no entry in `deal` is held back
  // ("pending"); a number deals it in after that many ms; "show" shows it
  // with no animation (cards outside the first screenful).
  const [dealing, setDealing] = useState(() => !canvasHasMounted);
  const [deal, setDeal] = useState<Record<string, number | "show">>({});
  const dealPlanRef = useRef<{ start: number; slots: Map<string, number> } | null>(null);
  const dealReleasedRef = useRef(new Set<string>());
  // Images that finished before the plan existed (cached, or loaded from
  // the server HTML before hydration).
  const dealEarlyRef = useRef(new Set<string>());

  const viewportRef = useRef<HTMLDivElement>(null);
  const dragOrigin = useRef({ x: 0, y: 0 });
  const panOrigin = useRef({ x: 0, y: 0 });
  // The canvas camera (pan + wheel zoom) as it was when a detail view
  // opened, so closing restores it exactly.
  const fromCameraRef = useRef<Transform>({ x: 0, y: 0, scale: 1 });
  const cancelAnimRef = useRef<(() => void) | null>(null);

  // Latest values for the non-React wheel listener. Written in an effect
  // (not during render) so refs stay an escape hatch, not a render input.
  const liveRef = useRef({ pan: { x: 0, y: 0 }, zoom: 1, phase: "idle" as Phase });
  useEffect(() => {
    liveRef.current = { pan, zoom, phase };
  });

  // Cards inside the preload zone (see PRELOAD_SCREENS). Grows only.
  const [preloaded, setPreloaded] = useState<ReadonlySet<string>>(() => new Set());
  // Set once every card in the first screenful has been dealt (its poster
  // arrived, or DEAL_IMAGE_TIMEOUT_MS passed), or straight away when there
  // is no deal. Preloading waits for it so background fetches never compete
  // with what's on screen.
  const [firstScreenIn, setFirstScreenIn] = useState(false);
  useEffect(() => {
    if (!firstScreenIn || viewport.w === 0) return;
    let step: ReturnType<typeof setInterval> | undefined;
    const settle = setTimeout(() => {
      // The view in world coordinates (world = (screen - pan) / zoom),
      // grown by PRELOAD_SCREENS screens on every side.
      const w = viewport.w / zoom;
      const h = viewport.h / zoom;
      const left = -pan.x / zoom - w * PRELOAD_SCREENS;
      const top = -pan.y / zoom - h * PRELOAD_SCREENS;
      const right = left + w * (1 + 2 * PRELOAD_SCREENS);
      const bottom = top + h * (1 + 2 * PRELOAD_SCREENS);
      const centre = { x: (-pan.x + viewport.w / 2) / zoom, y: (-pan.y + viewport.h / 2) / zoom };
      const queue = entries
        .filter((e) => !preloaded.has(e.id))
        .filter((e) => e.x + CARD_FOOTPRINT.w > left && e.x < right && e.y + CARD_FOOTPRINT.h > top && e.y < bottom)
        .map((e) => {
          const c = cardCenter(e);
          return { id: e.id, d: Math.hypot(c.x - centre.x, c.y - centre.y) };
        })
        .sort((a, b) => a.d - b.d)
        .map((q) => q.id);
      if (queue.length === 0) return;
      const release = () => {
        const batch = queue.splice(0, PRELOAD_BATCH);
        setPreloaded((prev) => new Set([...prev, ...batch]));
        if (queue.length === 0) clearInterval(step);
      };
      release();
      if (queue.length > 0) step = setInterval(release, PRELOAD_STEP_MS);
    }, PRELOAD_SETTLE_MS);
    return () => {
      clearTimeout(settle);
      clearInterval(step);
    };
    // `preloaded` is read, not reacted to: re-planning on every release
    // would restart the queue each step.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstScreenIn, pan, zoom, viewport, entries]);

  function signalReady() {
    if (embedRef.current) postToParent({ type: "thoughtscape:ready" });
  }

  function releaseCard(id: string) {
    const plan = dealPlanRef.current;
    const slot = plan?.slots.get(id);
    if (!plan || slot === undefined || dealReleasedRef.current.has(id)) return;
    dealReleasedRef.current.add(id);
    // Keep the centre-outward rhythm: a card whose poster arrives early
    // still waits for its turn; one that arrives late goes straight away.
    const delay = prefersReducedMotion()
      ? 0
      : Math.max(0, Math.round(plan.start + slot - clock()));
    setDeal((prev) => ({ ...prev, [id]: delay }));
    if (dealReleasedRef.current.size === 1) signalReady();
    if (dealReleasedRef.current.size === plan.slots.size) setFirstScreenIn(true);
  }

  function onCardImageReady(id: string) {
    if (!dealing) return;
    if (!dealPlanRef.current) dealEarlyRef.current.add(id);
    else releaseCard(id);
  }

  useLayoutEffect(() => {
    const home = centerPan();
    // centerPan() reads window size, so it can only run post-mount; that
    // makes this setState-in-an-effect unavoidable (same pattern as
    // AdminCanvas's centerPan() call).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHomePan(home);
    fromCameraRef.current = { ...home, scale: 1 };
    setPan(home);
    setViewport({ w: window.innerWidth, h: window.innerHeight });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Plans the deal-in, in the same frame the camera is first centred (still
  // before the first paint after hydration). Only on the first load, and not
  // when the page opens straight onto a review (/film/<slug>), whose cards
  // are simply shown.
  useLayoutEffect(() => {
    markCanvasMounted();
    const isEmbed = mini || hasEmbedParam();
    embedRef.current = isEmbed;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEmbed(isEmbed);

    const deepLink = !mini && /^\/(film|book)\/.+/.test(window.location.pathname);
    if (!dealing || deepLink) {
      setDealing(false);
      setFirstScreenIn(true);
      signalReady();
      return;
    }

    const home = centerPan();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const inView: MediaEntry[] = [];
    const show: Record<string, "show"> = {};
    for (const e of entries) {
      const left = e.x + home.x;
      const top = e.y + home.y;
      const visible =
        left < vw && left + CARD_FOOTPRINT.w > 0 && top < vh && top + CARD_FOOTPRINT.h > 0;
      if (visible) inView.push(e);
      else show[e.id] = "show";
    }
    // Centre outward: nearest the middle of the mat (the title) first.
    const distance = (e: MediaEntry) => {
      const c = cardCenter(e);
      return Math.hypot(c.x - TITLE_POS.x, c.y - TITLE_POS.y);
    };
    inView.sort((a, b) => distance(a) - distance(b));
    dealPlanRef.current = {
      start: clock(),
      slots: new Map(inView.map((e, rank) => [e.id, Math.min(rank * DEAL_STEP_MS, DEAL_MAX_DELAY_MS)])),
    };
    setDeal(show);

    if (inView.length === 0) {
      setFirstScreenIn(true);
      signalReady();
      return;
    }
    dealEarlyRef.current.forEach(releaseCard);
    const timeout = window.setTimeout(
      () => inView.forEach((e) => releaseCard(e.id)),
      DEAL_IMAGE_TIMEOUT_MS
    );
    return () => window.clearTimeout(timeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Resizing the window keeps whatever was at viewport center anchored
  // there: the pan shifts by half the size delta, and the home position
  // is recomputed so reset-view still means "title centered".
  useEffect(() => {
    let prev = { w: window.innerWidth, h: window.innerHeight };
    function onResize() {
      const next = { w: window.innerWidth, h: window.innerHeight };
      const dx = (next.w - prev.w) / 2;
      const dy = (next.h - prev.h) / 2;
      prev = next;
      setHomePan(centerPan());
      fromCameraRef.current = {
        x: fromCameraRef.current.x + dx,
        y: fromCameraRef.current.y + dy,
        scale: fromCameraRef.current.scale,
      };
      setPan((p) => ({ x: p.x + dx, y: p.y + dy }));
      setViewport(next);
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Wheel zoom, anchored at the cursor so the point under the mouse stays
  // put. Attached manually because React's synthetic wheel handlers are
  // passive and can't preventDefault. Rather than stepping per tick, each
  // tick retargets a short eased glide (same curve as the click-to-detail
  // camera), so successive ticks accumulate into one smooth motion.
  const zoomTargetRef = useRef<Transform | null>(null);
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    function onWheel(e: WheelEvent) {
      if (liveRef.current.phase !== "idle") return;
      // The search overlay sits over the mat; scrolling there shouldn't
      // zoom the mat underneath it.
      if ((e.target as Element | null)?.closest?.("[data-search]")) return;
      e.preventDefault();

      // Accumulate onto the in-flight target (if any), not the live value.
      const base = zoomTargetRef.current ?? {
        ...liveRef.current.pan,
        scale: liveRef.current.zoom,
      };
      // Trackpad pinch gestures arrive as wheel events with ctrlKey set, but
      // their deltaY is on a much smaller scale than a regular scroll's —
      // boost sensitivity for that case (same fix d3-zoom uses).
      const sensitivity = e.ctrlKey ? 0.015 : 0.0015;
      const nextZoom = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, base.scale * Math.exp(-e.deltaY * sensitivity))
      );
      if (nextZoom === base.scale) return;
      // Keep the world point under the cursor fixed:
      // screen = pan + world * zoom  =>  world = (cursor - pan) / zoom
      const worldX = (e.clientX - base.x) / base.scale;
      const worldY = (e.clientY - base.y) / base.scale;
      const target: Transform = {
        x: e.clientX - worldX * nextZoom,
        y: e.clientY - worldY * nextZoom,
        scale: nextZoom,
      };
      zoomTargetRef.current = target;

      if (prefersReducedMotion()) {
        setPan({ x: target.x, y: target.y });
        setZoom(target.scale);
        zoomTargetRef.current = null;
        return;
      }

      const from = { ...liveRef.current.pan, scale: liveRef.current.zoom };
      cancelAnimRef.current?.();
      cancelAnimRef.current = animateValue(
        250,
        (eased) => {
          setPan({ x: lerp(from.x, target.x, eased), y: lerp(from.y, target.y, eased) });
          setZoom(lerp(from.scale, target.scale, eased));
        },
        () => {
          setPan({ x: target.x, y: target.y });
          setZoom(target.scale);
          zoomTargetRef.current = null;
        },
        // Each tick continues motion already underway (like a flick release),
        // so ease-out (no slow ramp-up) tracks continuous scrolling instead
        // of feeling perpetually a beat behind.
        easeOutCubic
      );
    }
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  // Keeps the address bar in step with the detail view (/film/<slug>).
  // Skipped in mini mode: inside an iframe, history entries land in the
  // host page's tab, so the portfolio's Back button would step through cards
  // instead of leaving the page, and closing a card would send the frame to
  // "/" (the full site).
  //
  // ?embed=1 does update the URL, keeping the parameter so a reload (or the
  // review's own link) stays in embed mode. It always replaces rather than
  // pushes, for the same reason mini mode stays still: inside the iframe,
  // pushed entries would land in the portfolio tab's history.
  function syncUrl(mode: "push" | "replace", state: unknown, url: string) {
    if (mini) return;
    if (embed) window.history.replaceState(state, "", withEmbedParam(url, true));
    else if (mode === "push") window.history.pushState(state, "", url);
    else window.history.replaceState(state, "", url);
  }

  // Deep-linking: /film/<slug> (movies) or /book/<slug> (books) opens
  // straight into the detail view (no camera to animate from on a fresh
  // load), and the browser's back/forward buttons are kept in sync via
  // popstate. The canvas itself is never unmounted for any of this -- it's
  // all just state. Mini mode never touches the URL, so it has nothing to
  // read back.
  useEffect(() => {
    if (mini) return;
    function applyFromPath() {
      const match = window.location.pathname.match(/^\/(film|book)\/(.+)$/);
      const mediaType = match?.[1] === "book" ? "book" : "movie";
      const idx = match
        ? entries.findIndex((e) => e.media_type === mediaType && slugify(e.title) === match[2])
        : -1;
      cancelAnimRef.current?.();
      if (idx !== -1) {
        setSelectedIndex(idx);
        setPhase("details");
        setT(1);
      } else {
        setSelectedIndex(null);
        setPhase("idle");
        setT(0);
        setPan({ x: fromCameraRef.current.x, y: fromCameraRef.current.y });
        setZoom(fromCameraRef.current.scale);
      }
    }
    applyFromPath();
    window.addEventListener("popstate", applyFromPath);
    return () => window.removeEventListener("popstate", applyFromPath);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries]);

  function flyTo(
    from: Transform,
    to: Transform,
    fromT: number,
    toT: number,
    duration: number,
    onDone: () => void
  ) {
    cancelAnimRef.current?.();
    setPhase("animating");
    setAnimTransform(from);
    setT(fromT);
    cancelAnimRef.current = animateValue(
      duration,
      (eased) => {
        setAnimTransform({
          x: lerp(from.x, to.x, eased),
          y: lerp(from.y, to.y, eased),
          scale: lerp(from.scale, to.scale, eased),
        });
        setT(lerp(fromT, toT, eased));
      },
      () => {
        setAnimTransform(to);
        setT(toT);
        onDone();
      }
    );
  }

  function openDetails(i: number) {
    if (phase !== "idle") return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const entry = entries[i];
    zoomTargetRef.current = null;
    fromCameraRef.current = { x: pan.x, y: pan.y, scale: zoom };
    setSelectedIndex(i);
    syncUrl("push", { selectedIndex: i }, detailPath(entry));

    const from: Transform = { x: pan.x, y: pan.y, scale: zoom };
    const to = computeZoomTransform(entry.x, entry.y, vw, vh, cardWorldHeight(entry, bookHeights[entry.id]));

    if (prefersReducedMotion()) {
      setAnimTransform(to);
      setT(1);
      setPhase("details");
      return;
    }
    flyTo(from, to, 0, 1, OPEN_CLOSE_DURATION, () => setPhase("details"));
  }

  function closeDetails() {
    if (selectedIndex === null) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const entry = entries[selectedIndex];
    syncUrl("push", null, "/");

    const from = computeZoomTransform(entry.x, entry.y, vw, vh, cardWorldHeight(entry, bookHeights[entry.id]));
    // Zoom out from where the poster is on screen now, scrolled or not.
    from.y -= detailScroll;
    setDetailScroll(0);
    const to: Transform = { ...fromCameraRef.current };

    function settle() {
      setPhase("idle");
      setSelectedIndex(null);
      setPan({ x: to.x, y: to.y });
      setZoom(to.scale);
    }

    if (prefersReducedMotion()) {
      setT(0);
      settle();
      return;
    }
    flyTo(from, to, 1, 0, OPEN_CLOSE_DURATION, settle);
  }

  function navigateToIndex(newIndex: number) {
    if (selectedIndex === null || newIndex === selectedIndex) return;
    if (newIndex < 0 || newIndex >= entries.length) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const fromEntry = entries[selectedIndex];
    const toEntry = entries[newIndex];
    syncUrl("replace", { selectedIndex: newIndex }, detailPath(toEntry));

    const from = computeZoomTransform(
      fromEntry.x,
      fromEntry.y,
      vw,
      vh,
      cardWorldHeight(fromEntry, bookHeights[fromEntry.id])
    );
    from.y -= detailScroll;
    setDetailScroll(0);
    const to = computeZoomTransform(
      toEntry.x,
      toEntry.y,
      vw,
      vh,
      cardWorldHeight(toEntry, bookHeights[toEntry.id])
    );
    setSelectedIndex(newIndex);

    if (prefersReducedMotion()) {
      setAnimTransform(to);
      setPhase("details");
      return;
    }
    flyTo(from, to, 1, 1, NAVIGATE_DURATION, () => setPhase("details"));
  }

  // Arrow navigation is spatial, not chronological: from the open card,
  // each arrow flies to the nearest card whose x lies in that direction.
  // With a filter on, it only steps between cards that match it.
  function nearestIndex(dir: -1 | 1): number | null {
    if (selectedIndex === null) return null;
    const cur = entries[selectedIndex];
    let best: number | null = null;
    let bestDist = Infinity;
    entries.forEach((e, i) => {
      if (i === selectedIndex || !matches[i]) return;
      const dx = e.x - cur.x;
      if (dx * dir <= 0) return;
      const dist = Math.hypot(dx, e.y - cur.y);
      if (dist < bestDist) {
        bestDist = dist;
        best = i;
      }
    });
    return best;
  }

  // Reset glides home (pan and zoom both) with the same easing as the
  // detail zoom, rather than snapping.
  function resetView() {
    const from = { x: pan.x, y: pan.y, scale: zoom };
    const to = { ...homePan, scale: 1 };
    zoomTargetRef.current = null;
    if (prefersReducedMotion()) {
      setPan({ x: to.x, y: to.y });
      setZoom(1);
      return;
    }
    cancelAnimRef.current?.();
    cancelAnimRef.current = animateValue(
      600,
      (eased) => {
        setPan({ x: lerp(from.x, to.x, eased), y: lerp(from.y, to.y, eased) });
        setZoom(lerp(from.scale, to.scale, eased));
      },
      () => {
        setPan({ x: to.x, y: to.y });
        setZoom(1);
      }
    );
  }

  // Recent pointer velocity so releasing a drag mid-motion glides to a
  // stop (decelerating tail of the same easing family) instead of halting.
  const velocityRef = useRef({ vx: 0, vy: 0, t: 0 });
  const lastMoveRef = useRef<{ x: number; y: number; t: number } | null>(null);

  // Two-finger pinch zoom for touch screens (the wheel handler above covers
  // mouse wheels and trackpad pinch). Fingers on the mat, by pointer id:
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  // While pinching: the zoom and finger spread when the pinch began, and the
  // world point under the fingers' midpoint, which is kept under it (the
  // same anchoring as wheel zoom, so moving both fingers also pans).
  const pinchRef = useRef<{ dist: number; zoom: number; worldX: number; worldY: number } | null>(
    null
  );
  // The camera as last set by a drag or pinch. liveRef only catches up after
  // React renders, which can be a move or two behind a fast gesture.
  const gestureCamRef = useRef<Transform | null>(null);

  function startPinch() {
    const [a, b] = [...pointersRef.current.values()];
    const cam = gestureCamRef.current ?? { ...liveRef.current.pan, scale: liveRef.current.zoom };
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    pinchRef.current = {
      dist: Math.max(Math.hypot(a.x - b.x, a.y - b.y), 1),
      zoom: cam.scale,
      worldX: (midX - cam.x) / cam.scale,
      worldY: (midY - cam.y) / cam.scale,
    };
    setDragging(false);
  }

  function onPointerDown(e: React.PointerEvent) {
    if (selectedIndex !== null) return;
    // Grabbing the mat interrupts any in-flight glide (reset or zoom).
    cancelAnimRef.current?.();
    zoomTargetRef.current = null;
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    (e.target as Element).setPointerCapture(e.pointerId);
    // A second finger turns the drag into a pinch; a third is ignored.
    if (pointersRef.current.size === 2) {
      startPinch();
      return;
    }
    if (pointersRef.current.size > 2) return;
    gestureCamRef.current = { ...pan, scale: zoom };
    setDragging(true);
    dragOrigin.current = { x: e.clientX, y: e.clientY };
    panOrigin.current = pan;
    lastMoveRef.current = null;
    velocityRef.current = { vx: 0, vy: 0, t: 0 };
  }

  function onPointerMove(e: React.PointerEvent) {
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    const pinch = pinchRef.current;
    if (pinch && pointersRef.current.size >= 2) {
      const [a, b] = [...pointersRef.current.values()];
      const scale = Math.min(
        MAX_ZOOM,
        Math.max(MIN_ZOOM, (pinch.zoom * Math.hypot(a.x - b.x, a.y - b.y)) / pinch.dist)
      );
      const cam = {
        x: (a.x + b.x) / 2 - pinch.worldX * scale,
        y: (a.y + b.y) / 2 - pinch.worldY * scale,
        scale,
      };
      gestureCamRef.current = cam;
      setPan({ x: cam.x, y: cam.y });
      setZoom(scale);
      return;
    }
    if (!dragging) return;
    const now = performance.now();
    const last = lastMoveRef.current;
    if (last && now > last.t) {
      velocityRef.current = {
        vx: (e.clientX - last.x) / (now - last.t),
        vy: (e.clientY - last.y) / (now - last.t),
        t: now,
      };
    }
    lastMoveRef.current = { x: e.clientX, y: e.clientY, t: now };
    const next = {
      x: panOrigin.current.x + (e.clientX - dragOrigin.current.x),
      y: panOrigin.current.y + (e.clientY - dragOrigin.current.y),
    };
    gestureCamRef.current = { ...next, scale: gestureCamRef.current?.scale ?? zoom };
    setPan(next);
  }

  function onPointerUp(e: React.PointerEvent) {
    pointersRef.current.delete(e.pointerId);
    if (pinchRef.current) {
      // Three fingers down to two: re-anchor the pinch on the two left.
      if (pointersRef.current.size >= 2) {
        startPinch();
        return;
      }
      pinchRef.current = null;
      const [rest] = [...pointersRef.current.values()];
      const cam = gestureCamRef.current;
      if (rest && cam) {
        // One finger still down: carry on panning from where it is, with
        // no jump. Lifting out of a pinch never flicks into a glide.
        dragOrigin.current = { x: rest.x, y: rest.y };
        panOrigin.current = { x: cam.x, y: cam.y };
        lastMoveRef.current = null;
        velocityRef.current = { vx: 0, vy: 0, t: 0 };
        setDragging(true);
      } else {
        gestureCamRef.current = null;
      }
      return;
    }
    if (pointersRef.current.size > 0) return;
    gestureCamRef.current = null;
    const wasDragging = dragging;
    setDragging(false);
    if (!wasDragging || prefersReducedMotion()) return;

    const { vx, vy, t: vt } = velocityRef.current;
    // Stale velocity means the hand paused before letting go — no flick.
    if (performance.now() - vt > 120) return;
    const speed = Math.hypot(vx, vy); // px/ms
    if (speed < 0.25) return;

    // Project the glide from release velocity, capped so a hard flick
    // can't launch the mat into the void.
    const distance = Math.min(speed * 320, 900);
    const from = { ...liveRef.current.pan };
    const to = {
      x: from.x + (vx / speed) * distance,
      y: from.y + (vy / speed) * distance,
    };
    cancelAnimRef.current?.();
    cancelAnimRef.current = animateValue(
      550,
      (eased) => {
        setPan({ x: lerp(from.x, to.x, eased), y: lerp(from.y, to.y, eased) });
      },
      () => setPan(to),
      easeOutCubic
    );
  }

  // Viewport comes from state (updated on resize) so the detail layout
  // and camera math re-render when the window changes size.
  const vw = viewport.w;
  const vh = viewport.h;

  let camera: Transform;
  if (phase === "idle") {
    camera = { x: pan.x, y: pan.y, scale: zoom };
  } else if (phase === "animating") {
    camera = animTransform;
  } else {
    const entry = entries[selectedIndex!];
    camera = computeZoomTransform(entry.x, entry.y, vw, vh, cardWorldHeight(entry, bookHeights[entry.id]));
    camera.y -= detailScroll;
  }

  // Reset-view control only appears once you've wandered at least half a
  // screen from the default centered view, or zoomed meaningfully away
  // from 1:1.
  const dx = pan.x - homePan.x;
  const dy = pan.y - homePan.y;
  const distance = Math.sqrt(dx * dx + dy * dy);
  const threshold = Math.min(vw, vh) / 2;
  const showReset =
    phase === "idle" && (distance > threshold || Math.abs(zoom - 1) > 0.15);

  function cardDeal(id: string): CardDeal {
    if (!dealing) return undefined;
    const state = deal[id];
    return state === undefined ? "pending" : state === "show" ? undefined : state;
  }

  // Text fades/slides in only during the last 40% of the open animation
  // (and symmetrically disappears first when closing).
  const textOpacity = Math.min(Math.max((t - 0.6) / 0.4, 0), 1);

  return (
    <div
      ref={viewportRef}
      className={`${styles.viewport} ${dragging ? styles.dragging : ""}`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      // The browser can still cancel a gesture (a system swipe, a call);
      // end the drag so the mat isn't left stuck in dragging mode.
      onPointerCancel={onPointerUp}
    >
      {/* Outside .world on purpose: the ruler is fixed to the viewport
          edges and reverses the camera to label world coordinates, rather
          than riding along with the transform. Not shown in mini mode, nor
          anywhere on a phone (below the stacked-review width): there it
          takes space a small screen can't spare. */}
      {!mini && !isStacked(vw) && (
        <Ruler
          pan={{ x: camera.x, y: camera.y }}
          scale={camera.scale}
          viewport={{ w: vw, h: vh }}
          dimmed={phase !== "idle"}
        />
      )}

      <div
        className={styles.world}
        style={{
          // Until the viewport is measured (the server render, and the first
          // paint before JavaScript runs), centre the title with CSS, which
          // is exactly where centerPan() puts it, so nothing jumps when the
          // canvas takes over.
          transform:
            vw === 0
              ? `translate(calc(50vw - ${TITLE_POS.x}px), calc(50vh - ${TITLE_POS.y}px)) scale(1)`
              : `translate(${camera.x}px, ${camera.y}px) scale(${camera.scale})`,
        }}
      >
        <div
          className={styles.grid}
          style={{
            ...gridRect(camera, camera.scale, vw, vh),
            backgroundImage: GRID_TILE_URL,
            opacity: phase === "details" ? 0.3 : 1,
          }}
        />

        <div
          className={styles.title}
          style={{
            left: TITLE_POS.x,
            top: TITLE_POS.y,
            // Fades back while a filter is on so the matches lead. The
            // detail view's deeper fade wins rather than stacking with it.
            opacity: phase === "details" ? 0.08 : filterActive ? 0.25 : 1,
          }}
        >
          <div className={styles.titleMain}>matt&#39;s thoughtscape</div>
          <div className={styles.titleSub}>
            entryway to my opinions about different forms of media
          </div>
        </div>

        {entries.map((entry, i) => {
          const isSelected = i === selectedIndex;
          // In the details view, other cards peeking in from the edges stay
          // clickable and fly the camera straight to their own detail.
          // Cards the filter hides aren't clickable in either view.
          const onClick = !matches[i]
            ? undefined
            : phase === "idle"
              ? () => openDetails(i)
              : phase === "details" && !isSelected
                ? () => navigateToIndex(i)
                : undefined;
          return (
            <Card
              key={entry.id}
              entry={entry}
              onClick={onClick}
              interactive={phase === "idle"}
              dimmed={phase === "details" && !isSelected}
              // The selected card is never faded, even if it doesn't match
              // (possible via a deep link to /film/<slug>).
              filteredOut={!matches[i] && !isSelected}
              selected={isSelected}
              rotationOverrideDeg={
                isSelected && phase !== "idle" ? lerp(rotationFor(entry.id), 0, t) : undefined
              }
              starsOpacity={isSelected && phase !== "idle" ? 1 - t : 1}
              onBookHeightKnown={(height) =>
                setBookHeights((prev) => (prev[entry.id] === height ? prev : { ...prev, [entry.id]: height }))
              }
              deal={cardDeal(entry.id)}
              now={renderedAt}
              eager={
                Math.abs(cardCenter(entry).x - TITLE_POS.x) < EAGER_REACH.x &&
                Math.abs(cardCenter(entry).y - TITLE_POS.y) < EAGER_REACH.y
              }
              preload={preloaded.has(entry.id)}
              sharp={sharp}
              onImageReady={() => onCardImageReady(entry.id)}
            />
          );
        })}
      </div>

      {/* Not shown in mini or embed mode, nor on phones (see phoneWidth),
          which also drops its "/" shortcut (the listener lives inside
          SearchSpotlight). */}
      {!embed && !phoneWidth && (
        <SearchSpotlight
          filter={filter}
          onChange={setFilter}
          open={searchOpen && phase === "idle"}
          onOpenChange={setSearchOpen}
          // Matching entries in mat order (entries arrive logged_at desc).
          // Not re-sorted by relevance.
          results={entries.flatMap((entry, index) =>
            matches[index]
              ? [
                  {
                    entry,
                    index,
                    coverRatio:
                      entry.media_type === "book"
                        ? (bookHeights[entry.id] ?? BOOK_FALLBACK_HEIGHT) / CARD_W
                        : CARD_H / CARD_W,
                  },
                ]
              : []
          )}
          onOpenResult={openDetails}
          total={entries.length}
          visible={phase === "idle"}
        />
      )}

      {phase === "idle" && (
        <button
          className={`${styles.resetButton} ${showReset ? styles.visible : ""}`}
          onClick={resetView}
        >
          reset view
        </button>
      )}

      {selectedIndex !== null &&
        (() => {
          const leftTarget = nearestIndex(-1);
          const rightTarget = nearestIndex(1);
          const selectedEntry = entries[selectedIndex];
          return (
            <DetailsView
              entry={selectedEntry}
              worldH={cardWorldHeight(selectedEntry, bookHeights[selectedEntry.id])}
              opacity={textOpacity}
              viewportW={vw}
              viewportH={vh}
              onBack={closeDetails}
              onScroll={setDetailScroll}
              onLeft={() => leftTarget !== null && navigateToIndex(leftTarget)}
              onRight={() => rightTarget !== null && navigateToIndex(rightTarget)}
              hasLeft={leftTarget !== null}
              hasRight={rightTarget !== null}
            />
          );
        })()}
    </div>
  );
}
