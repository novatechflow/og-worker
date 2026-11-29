// novatechflow Open Graph card Worker.
// GET /card?title=...&topic=...  ->  1200x630 PNG
import { ImageResponse } from "workers-og";
import interBold from "./fonts/Inter-Bold.ttf";
import interSemiBold from "./fonts/Inter-SemiBold.ttf";
import interMedium from "./fonts/Inter-Medium.ttf";

const W = 1200;
const H = 630;
const PAD = 80;

const COLORS = {
  bg: "#1e1e1e",
  text: "#f5f6f3",
  muted: "#9a9e97",
  gray: "#5f5f5f",
  green: "#87c23f",
  teal: "#68c7b3",
  orange: "#faaf18",
};

// Topic chips. Unknown topics are dropped instead of rendered.
const TOPICS = {
  "kafka and streaming": { label: "Kafka and Streaming", color: COLORS.orange },
  "data and ai platforms": { label: "Data and AI Platforms", color: COLORS.teal },
  "open source tools": { label: "Open Source Tools", color: COLORS.green },
  "science": { label: "Science", color: "#8fb3ff" },
};

const MARK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="100" height="100"><g fill="none" stroke-width="5.5"><path d="M44 2.75 H2.75 V44" stroke="${COLORS.gray}"/><path d="M56 2.75 H97.25 V44" stroke="${COLORS.green}"/><path d="M2.75 56 V97.25 H44" stroke="${COLORS.teal}"/><path d="M97.25 56 V97.25 H56" stroke="${COLORS.gray}"/></g><g fill="${COLORS.orange}"><rect x="30" y="24" width="42" height="5" rx="0.5"/><rect x="35" y="47.5" width="32" height="5" rx="0.5"/><rect x="28" y="71" width="45" height="5" rx="0.5"/></g></svg>`;
const MARK_URI = "data:image/svg+xml;base64," + btoa(MARK_SVG);

const MAX_TITLE = 140;
// Bump to invalidate every cached card after a design change.
const CARD_VERSION = "1";

function clean(s, max) {
  return String(s || "")
    .normalize("NFC")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

// Greedy word wrap with an average glyph width estimate for Inter Bold.
function wrap(text, fontSize, maxWidth) {
  const avg = fontSize * 0.52;
  const perLine = Math.max(8, Math.floor(maxWidth / avg));
  const words = text.split(" ");
  const lines = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? cur + " " + w : w;
    if (next.length <= perLine) cur = next;
    else {
      if (cur) lines.push(cur);
      cur = w.length > perLine ? w.slice(0, perLine - 1) + "-" : w;
    }
  }
  if (cur) lines.push(cur);
  return { lines, perLine };
}

function fitTitle(title) {
  const maxWidth = W - PAD * 2;
  for (const size of [76, 68, 62, 56, 50]) {
    const { lines } = wrap(title, size, maxWidth);
    if (lines.length <= 3) return { size, text: lines.join(" ") };
  }
  // Still too long at the smallest size: cut to three lines with an ellipsis.
  const size = 50;
  const { lines } = wrap(title, size, maxWidth);
  let last = lines[2].replace(/[\s,.;:!?-]+$/, "");
  return { size, text: [lines[0], lines[1], last + "\u2026"].join(" ") };
}

const el = (type, style, children) => ({ type, props: { style, children } });

function card(title, topic) {
  const { size, text } = fitTitle(title);
  const header = el("div", { display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%" }, [
    el("div", { display: "flex", alignItems: "center" }, [
      { type: "img", props: { src: MARK_URI, width: 64, height: 64, style: { width: 64, height: 64 } } },
      el("div", { display: "flex", marginLeft: 20, fontSize: 34, fontWeight: 700, color: COLORS.text, letterSpacing: -0.5 }, "novatechflow"),
    ]),
    topic
      ? el("div", {
          display: "flex", alignItems: "center", fontSize: 22, fontWeight: 600, color: topic.color,
          border: `2px solid ${topic.color}`, borderRadius: 999, padding: "8px 20px",
        }, topic.label)
      : el("div", { display: "flex" }, ""),
  ]);
  const body = el("div", {
    display: "block", lineClamp: 3, fontSize: size, fontWeight: 700, color: COLORS.text, lineHeight: 1.14,
    letterSpacing: -1, width: W - PAD * 2,
  }, text);
  const footer = el("div", { display: "flex", alignItems: "center" }, [
    el("div", { display: "flex", width: 56, height: 4, backgroundColor: COLORS.teal }, ""),
    el("div", { display: "flex", marginLeft: 20, fontSize: 26, fontWeight: 500, color: COLORS.muted }, "novatechflow.com"),
  ]);
  return el("div", {
    display: "flex", flexDirection: "column", justifyContent: "space-between",
    width: W, height: H, padding: PAD, backgroundColor: COLORS.bg, fontFamily: "Inter",
  }, [header, body, footer]);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405 });
    }
    if (url.pathname !== "/card" && url.pathname !== "/card.png") {
      return new Response("Not found", { status: 404 });
    }

    const title = clean(url.searchParams.get("title"), MAX_TITLE) || "novatechflow";
    const topic = TOPICS[clean(url.searchParams.get("topic"), 40).toLowerCase()] || null;

    // Normalized cache key so equivalent URLs share one cached PNG.
    const keyUrl = new URL("https://og.novatechflow.com/card");
    keyUrl.searchParams.set("v", CARD_VERSION);
    keyUrl.searchParams.set("title", title);
    if (topic) keyUrl.searchParams.set("topic", topic.label);
    const cacheKey = new Request(keyUrl.toString(), { method: "GET" });
    const cache = caches.default;
    const hit = await cache.match(cacheKey);
    if (hit) return request.method === "HEAD" ? new Response(null, hit) : hit;

    try {
      const rendered = new ImageResponse(card(title, topic), {
        width: W,
        height: H,
        fonts: [
          { name: "Inter", data: interMedium, weight: 500, style: "normal" },
          { name: "Inter", data: interSemiBold, weight: 600, style: "normal" },
          { name: "Inter", data: interBold, weight: 700, style: "normal" },
        ],
      });
      const png = await rendered.arrayBuffer();
      if (!png.byteLength) throw new Error("empty render");
      const res = new Response(png, {
        headers: {
          "Content-Type": "image/png",
          "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
          "X-Content-Type-Options": "nosniff",
        },
      });
      ctx.waitUntil(cache.put(cacheKey, res.clone()));
      return request.method === "HEAD" ? new Response(null, res) : res;
    } catch (err) {
      // Fall back to the static default card if rendering fails.
      return Response.redirect(env.DEFAULT_CARD_URL, 302);
    }
  },
};
