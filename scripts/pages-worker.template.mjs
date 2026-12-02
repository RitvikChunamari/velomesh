const COMMIT_SHA = "__VELOMESH_COMMIT__";
const RAW_BASE = "https://raw.githubusercontent.com/RitvikChunamari/velomesh/" + COMMIT_SHA + "/web";
const MANIFEST = /*__VELOMESH_MANIFEST__*/{};

const REDIRECTS = {
  "/index.html": "/",
  "/pulseledger": "/demos/pulseledger/",
  "/pulseledger/": "/demos/pulseledger/",
  "/kinetix": "/demos/kinetix/",
  "/kinetix/": "/demos/kinetix/",
  "/demos/pulseledger": "/demos/pulseledger/",
  "/demos/kinetix": "/demos/kinetix/",
};

const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "SAMEORIGIN",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Permissions-Policy": "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=()",
  "Strict-Transport-Security": "max-age=31536000; includeSubDomains; preload",
  "Cross-Origin-Opener-Policy": "same-origin",
  "Content-Security-Policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; frame-src 'self'; frame-ancestors 'self'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests",
};

function cacheControlFor(path) {
  if (path.startsWith("/fonts/") || path.startsWith("/brand/")) {
    return "public, max-age=31536000, immutable";
  }
  if (path === "/robots.txt" || path === "/sitemap.xml") {
    return "public, max-age=86400";
  }
  return "public, max-age=300, stale-while-revalidate=86400";
}

function buildHeaders(assetPath, entry, sourceTag) {
  const h = new Headers(SECURITY_HEADERS);
  h.set("Content-Type", entry.ct);
  h.set("Cache-Control", cacheControlFor(assetPath));
  h.set("ETag", '"sha256-' + entry.sha256.slice(0, 16) + '"');
  h.set("Vary", "Accept-Encoding");
  if (assetPath.startsWith("/fonts/")) {
    h.set("Access-Control-Allow-Origin", "*");
  }
  if (sourceTag) {
    h.set("X-VeloMesh-Edge", sourceTag);
  }
  return h;
}

async function sha256Hex(arrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", arrayBuffer);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export default {
  async fetch(request, env, ctx) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { ...SECURITY_HEADERS, Allow: "GET, HEAD" },
      });
    }

    const url = new URL(request.url);
    const pathname = url.pathname;

    if (REDIRECTS[pathname]) {
      const target = new URL(REDIRECTS[pathname] + url.search, url.origin);
      return Response.redirect(target.toString(), 301);
    }

    let assetPath = pathname;
    if (assetPath === "/") assetPath = "/index.html";
    else if (assetPath === "/demos/pulseledger/") assetPath = "/demos/pulseledger/index.html";
    else if (assetPath === "/demos/kinetix/") assetPath = "/demos/kinetix/index.html";

    const entry = MANIFEST[assetPath];
    if (!entry) {
      return new Response("Not Found", {
        status: 404,
        headers: { ...SECURITY_HEADERS, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
      });
    }

    const expectedEtag = '"sha256-' + entry.sha256.slice(0, 16) + '"';
    const inm = request.headers.get("If-None-Match");
    if (inm && (inm === expectedEtag || inm === "W/" + expectedEtag)) {
      return new Response(null, { status: 304, headers: buildHeaders(assetPath, entry, "ETAG-304") });
    }

    const cache = caches.default;
    const cacheKey = new Request("https://velomesh.pages.dev" + assetPath + "?rev=" + COMMIT_SHA.slice(0, 12), { method: "GET" });
    const cached = await cache.match(cacheKey);
    if (cached) {
      const headers = new Headers(cached.headers);
      headers.set("X-VeloMesh-Edge", "POP-CACHE-HIT");
      return request.method === "HEAD"
        ? new Response(null, { status: cached.status, headers })
        : new Response(cached.body, { status: cached.status, headers });
    }

    const kvKey = "v1:" + entry.sha256 + ":" + assetPath;
    let bodyBuf = null;
    let sourceTag = "KV-HIT";

    if (env.ASSETS_KV) {
      bodyBuf = await env.ASSETS_KV.get(kvKey, { type: "arrayBuffer" });
    }

    if (!bodyBuf) {
      const upstream = await fetch(RAW_BASE + assetPath, { cf: { cacheEverything: true, cacheTtl: 86400 } });
      if (!upstream.ok) {
        return new Response("Asset Origin Unavailable", { status: 502, headers: SECURITY_HEADERS });
      }
      bodyBuf = await upstream.arrayBuffer();
      const actualSha = await sha256Hex(bodyBuf);
      if (actualSha !== entry.sha256) {
        return new Response("Asset Integrity Verification Failed", { status: 502, headers: SECURITY_HEADERS });
      }
      sourceTag = "KV-SEEDED";
      if (env.ASSETS_KV) {
        ctx.waitUntil(env.ASSETS_KV.put(kvKey, bodyBuf));
      }
    }

    const headers = buildHeaders(assetPath, entry, sourceTag);
    const cacheableRes = new Response(bodyBuf, { status: 200, headers });
    ctx.waitUntil(cache.put(cacheKey, cacheableRes.clone()));

    return request.method === "HEAD"
      ? new Response(null, { status: 200, headers })
      : cacheableRes;
  },
};
