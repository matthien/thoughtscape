export const TITLE_POS = { x: 775, y: 480 };

// Grid rendered as a single tiled SVG image rather than stacked CSS
// gradients: hard-stop gradient lines rasterize inconsistently across
// device pixel ratios (invisible on some displays, overly heavy on
// others at fractional zoom/scaling). A baked vector tile scales the
// same way a normal image does, so it stays visible everywhere.
export const GRID_TILE_URL = (() => {
  // Opaque, so translucent lines don't double up (and brighten) where they
  // cross. Minor is what rgba(150,152,158,0.07) produced on the #19191b mat;
  // major is the button grey (#2B2B2E), a hair brighter than the 0.12 mix it
  // replaced. These are the --grid-minor / --grid-major tokens (gray-600 /
  // gray-500): CSS variables can't reach inside an image, so they're
  // repeated here. Keep them in step with globals.css and Figma.
  const major = "#2b2b2e";
  const minor = "#222224";
  const minorOffsets = [40, 80, 120, 160];
  const minorLines = minorOffsets
    .map(
      (o) =>
        `<rect x="${o}" y="0" width="1" height="200" fill="${minor}"/>` +
        `<rect x="0" y="${o}" width="200" height="1" fill="${minor}"/>`
    )
    .join("");
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200">` +
    `<rect x="0" y="0" width="1.5" height="200" fill="${major}"/>` +
    `<rect x="0" y="0" width="200" height="1.5" fill="${major}"/>` +
    minorLines +
    `</svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
})();

// The grid div's bounds, in world px, for the current camera: the part of
// the world on screen plus GRID_SLACK on every side, snapped outward to
// GRID_SNAP. The grid follows the camera this way rather than being one
// fixed box, so it never runs out however far you pan or zoom out.
// Snapping keeps every line on a world multiple of 200 (GRID_SNAP is a
// multiple of the tile) and means the box only moves every 2000px of pan,
// not every frame. The slack also covers the first paint, before the
// viewport is measured (vw/vh still 0).
const GRID_SNAP = 2000;
const GRID_SLACK = 2000;
export function gridRect(
  pan: { x: number; y: number },
  scale: number,
  vw: number,
  vh: number
) {
  const left = Math.floor((-pan.x / scale - GRID_SLACK) / GRID_SNAP) * GRID_SNAP;
  const top = Math.floor((-pan.y / scale - GRID_SLACK) / GRID_SNAP) * GRID_SNAP;
  const right = Math.ceil(((vw - pan.x) / scale + GRID_SLACK) / GRID_SNAP) * GRID_SNAP;
  const bottom = Math.ceil(((vh - pan.y) / scale + GRID_SLACK) / GRID_SNAP) * GRID_SNAP;
  return { left, top, width: right - left, height: bottom - top };
}

// Home view puts the title copy dead-center in the viewport (Matt's
// explicit call after trying bounding-box centering, which drifted with
// asymmetric card arrangements).
export function centerPan() {
  return {
    x: window.innerWidth / 2 - TITLE_POS.x,
    y: window.innerHeight / 2 - TITLE_POS.y,
  };
}
