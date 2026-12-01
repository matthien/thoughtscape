// Embed mode: the mat running inside Matt's portfolio's iframe.
//
// Two ways in. `/embed` is the cut-down "mini" mat the portfolio frames today
// (no ruler, no search, URL never changes). `?embed=1` works on any canvas
// page (/, /film/<slug>, /book/<slug>) and only drops search, keeping
// everything else. Both count as embed mode for the ready signal below.

/** Sites allowed to frame the mat, and the only origins the ready signal is
 *  ever posted to. Used by next.config.ts for `frame-ancestors` too, so the
 *  two lists can't drift apart. localhost/127.0.0.1:4321 are the portfolio's
 *  Astro dev server; the vercel.app hosts are its deployments before the
 *  domain is attached. */
export const EMBED_ORIGINS = [
  "https://matthewthien.com",
  "https://www.matthewthien.com",
  "http://localhost:4321",
  "http://127.0.0.1:4321",
  "https://portfolio-two-weld.vercel.app",
  "https://portfolio-two-weld-k6slk65dbf.vercel.app",
];

export const EMBED_PARAM = "embed";

/** `?embed=1` on the current URL. Client-only. */
export function hasEmbedParam(): boolean {
  return new URLSearchParams(window.location.search).get(EMBED_PARAM) === "1";
}

/** Adds `?embed=1` to an internal path when embed mode is on, so moving
 *  between the canvas and reviews (and reloading) stays in embed mode. */
export function withEmbedParam(path: string, embed: boolean): string {
  return embed ? `${path}?${EMBED_PARAM}=1` : path;
}

export type EmbedMessage = { type: "thoughtscape:painted" } | { type: "thoughtscape:ready" };

/**
 * Posts a message to the framing page, once per page load per type. Sent to
 * each allowed origin separately and never to "*": the browser only delivers
 * a message whose target origin matches the parent, so a page outside the
 * list never receives it. Where the browser exposes the parent's origin
 * (location.ancestorOrigins, Chrome and Safari) only that one is tried, which
 * avoids a console error for each origin that doesn't match.
 */
export function postToParent(message: EmbedMessage): void {
  if (window.parent === window) return;
  const w = window as unknown as { __thoughtscapeSent?: Set<string> };
  w.__thoughtscapeSent ??= new Set();
  const sent = w.__thoughtscapeSent;
  if (sent.has(message.type)) return;
  // "painted" normally goes first, from the inline script in the layout. If
  // the canvas hydrates before that script's after-paint callback runs, send
  // it here so the parent always sees painted before ready.
  if (message.type === "thoughtscape:ready") postToParent({ type: "thoughtscape:painted" });
  sent.add(message.type);

  const parentOrigin = window.location.ancestorOrigins?.[0];
  const targets = parentOrigin
    ? EMBED_ORIGINS.filter((origin) => origin === parentOrigin)
    : EMBED_ORIGINS;
  for (const origin of targets) {
    try {
      window.parent.postMessage(message, origin);
    } catch {
      // A mismatched origin is dropped by the browser; nothing to do.
    }
  }
}

/**
 * Inline <head> script, run before the first paint. In embed mode it marks
 * <html data-embed> (CSS hides the search hint from the very first frame,
 * before React has loaded) and, once the server-rendered mat has painted,
 * posts "thoughtscape:painted" with the same rules as postToParent.
 */
export const EMBED_HEAD_SCRIPT = `(function(){try{
var embed=location.pathname==="/embed"||new URLSearchParams(location.search).get(${JSON.stringify(EMBED_PARAM)})==="1";
if(!embed)return;
document.documentElement.setAttribute("data-embed","");
if(window.parent===window)return;
var origins=${JSON.stringify(EMBED_ORIGINS)};
function send(){var s=window.__thoughtscapeSent||(window.__thoughtscapeSent=new Set());
if(s.has("thoughtscape:painted"))return;s.add("thoughtscape:painted");
var p=location.ancestorOrigins&&location.ancestorOrigins[0];
origins.forEach(function(o){if(p&&o!==p)return;try{window.parent.postMessage({type:"thoughtscape:painted"},o)}catch(e){}})}
function afterPaint(){requestAnimationFrame(function(){setTimeout(send,0)})}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",afterPaint);else afterPaint();
}catch(e){}})();`;
