import type { VercelRequest, VercelResponse } from "@vercel/node";
import * as cheerio from "cheerio";
import { performance } from "node:perf_hooks";
import { resolve4, resolve6 } from "node:dns/promises";
import net from "node:net";

type CheckStatus = "pass" | "warning" | "fail";

type SeoCheck = {
  status: CheckStatus;
  message: string;
  value?: string;
};

type ScanResponseSuccess = {
  success: true;
  data: {
    url: string;
    scannedAt: string;
    score: number;
    checks: Record<string, SeoCheck>;
  };
};

type ScanResponseError = {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

const FETCH_TIMEOUT_MS = 12_000;
const MAX_HTML_BYTES = 5 * 1024 * 1024; // 5MB
const USER_AGENT =
  "SEOReadinessChecker/1.0 (+https://vercel.com) Mozilla/5.0 (compatible; SEOReadinessCheckerBot/1.0)";

function json(res: VercelResponse, status: number, payload: ScanResponseSuccess | ScanResponseError) {
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Access-Control-Allow-Origin", "*");
  return res.status(status).json(payload);
}

function normalizeUrl(input: string): URL | null {
  const raw = (input || "").trim();
  if (!raw) return null;

  try {
    const u = new URL(raw);
    if (!/^https?:$/.test(u.protocol)) return null;
    return u;
  } catch {
    try {
      const u = new URL(`https://${raw}`);
      if (!/^https?:$/.test(u.protocol)) return null;
      return u;
    } catch {
      return null;
    }
  }
}

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split(".").map((p) => Number(p));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return true;

  const [a, b] = parts;

  if (a === 127) return true; // loopback
  if (a === 10) return true; // private
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 168) return true; // private
  if (a === 169 && b === 254) return true; // link-local
  if (a === 0) return true; // 0.0.0.0/8
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // multicast/reserved

  return false;
}

function isPrivateIpv6(ip: string): boolean {
  const v = ip.toLowerCase();
  if (v === "::1") return true; // loopback
  if (v.startsWith("fc") || v.startsWith("fd")) return true; // ULA
  if (v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb")) return true; // link-local
  if (v === "::") return true; // unspecified
  return false;
}

function isBlockedHostname(hostname: string): boolean {
  const h = hostname.toLowerCase().trim();

  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (h.endsWith(".local")) return true;

  const ipType = net.isIP(h);
  if (ipType === 4) return isPrivateIpv4(h);
  if (ipType === 6) return isPrivateIpv6(h);

  return false;
}

async function resolvesToPrivateIp(hostname: string): Promise<boolean> {
  const h = hostname.toLowerCase().trim();
  if (!h) return true;
  if (isBlockedHostname(h)) return true;

  const dnsTimeoutMs = 2000;
  const withTimeout = async <T,>(p: Promise<T>): Promise<T> => {
    return await Promise.race([
      p,
      new Promise<T>((_, rej) => setTimeout(() => rej(new Error("DNS_TIMEOUT")), dnsTimeoutMs)),
    ]);
  };

  try {
    const [aRecords, aaaaRecords] = await Promise.allSettled([
      withTimeout(resolve4(h)),
      withTimeout(resolve6(h)),
    ]);

    const ips: string[] = [];
    if (aRecords.status === "fulfilled") ips.push(...aRecords.value);
    if (aaaaRecords.status === "fulfilled") ips.push(...aaaaRecords.value);

    if (ips.length === 0) {
      return false;
    }

    for (const ip of ips) {
      const ipType = net.isIP(ip);
      if (ipType === 4 && isPrivateIpv4(ip)) return true;
      if (ipType === 6 && isPrivateIpv6(ip)) return true;
    }

    return false;
  } catch {
    return false;
  }
}

function pointsForStatus(status: CheckStatus): number {
  if (status === "pass") return 1;
  if (status === "warning") return 0.5;
  return 0;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function makeCheck(status: CheckStatus, message: string, value?: string): SeoCheck {
  const check: SeoCheck = { status, message };
  if (value !== undefined) check.value = value;
  return check;
}

function getMetaContent($: cheerio.CheerioAPI, name: string): string | null {
  const v =
    $(`meta[name="${name}"]`).attr("content") ??
    $(`meta[name="${name.toLowerCase()}"]`).attr("content") ??
    $(`meta[name="${name.toUpperCase()}"]`).attr("content");
  return v ? v.trim() : null;
}

function getMetaProperty($: cheerio.CheerioAPI, property: string): string | null {
  const v =
    $(`meta[property="${property}"]`).attr("content") ??
    $(`meta[property="${property.toLowerCase()}"]`).attr("content") ??
    $(`meta[property="${property.toUpperCase()}"]`).attr("content");
  return v ? v.trim() : null;
}

function safeTrim(s: string | null | undefined): string {
  return (s ?? "").trim();
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method === "OPTIONS") {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return json(res, 405, {
      success: false,
      error: { code: "METHOD_NOT_ALLOWED", message: "Use POST for /api/scan." },
    });
  }

  let body: any = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return json(res, 400, {
        success: false,
        error: { code: "INVALID_JSON", message: "Request body must be valid JSON." },
      });
    }
  }

  const inputUrl = safeTrim(body?.url);
  if (!inputUrl) {
    return json(res, 400, {
      success: false,
      error: { code: "MISSING_URL", message: 'Missing required field "url".' },
    });
  }

  const url = normalizeUrl(inputUrl);
  if (!url) {
    return json(res, 400, {
      success: false,
      error: { code: "INVALID_URL", message: "Please provide a valid http(s) URL." },
    });
  }

  const blocked = await resolvesToPrivateIp(url.hostname);
  if (blocked) {
    return json(res, 400, {
      success: false,
      error: {
        code: "BLOCKED_HOST",
        message: "This host is not allowed. Please scan a public website URL.",
      },
    });
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  let html = "";
  let finalUrl = url.toString();
  let statusCode = 0;
  let contentType = "";
  let loadTimeMs = 0;

  try {
    const start = performance.now();
    const response = await fetch(url.toString(), {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        "user-agent": USER_AGENT,
        accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "accept-language": "en-US,en;q=0.9",
      },
    });
    loadTimeMs = performance.now() - start;

    statusCode = response.status;
    finalUrl = response.url || finalUrl;
    contentType = (response.headers.get("content-type") || "").toLowerCase();

    if (statusCode === 403) {
      return json(res, 403, {
        success: false,
        error: {
          code: "FORBIDDEN",
          message:
            "The target website blocked the request (403). Try a different URL or scan from a permitted environment.",
          details: { status: statusCode, finalUrl },
        },
      });
    }

    if (statusCode >= 400 && statusCode < 500) {
      return json(res, 400, {
        success: false,
        error: {
          code: "UPSTREAM_CLIENT_ERROR",
          message: `The target website returned HTTP ${statusCode}.`,
          details: { status: statusCode, finalUrl },
        },
      });
    }

    if (statusCode >= 500) {
      return json(res, 502, {
        success: false,
        error: {
          code: "UPSTREAM_SERVER_ERROR",
          message: `The target website returned HTTP ${statusCode}.`,
          details: { status: statusCode, finalUrl },
        },
      });
    }

    const contentLength = response.headers.get("content-length");
    if (contentLength) {
      const bytes = Number(contentLength);
      if (!Number.isNaN(bytes) && bytes > MAX_HTML_BYTES) {
        return json(res, 413, {
          success: false,
          error: {
            code: "RESPONSE_TOO_LARGE",
            message: "The page is too large to scan safely.",
            details: { maxBytes: MAX_HTML_BYTES, bytes },
          },
        });
      }
    }

    const buf = await response.arrayBuffer();
    if (buf.byteLength > MAX_HTML_BYTES) {
      return json(res, 413, {
        success: false,
        error: {
          code: "RESPONSE_TOO_LARGE",
          message: "The page is too large to scan safely.",
          details: { maxBytes: MAX_HTML_BYTES, bytes: buf.byteLength },
        },
      });
    }

    html = Buffer.from(buf).toString("utf8");
  } catch (err: any) {
    const isAbort =
      err?.name === "AbortError" || String(err?.message || "").toLowerCase().includes("aborted");

    if (isAbort) {
      return json(res, 504, {
        success: false,
        error: {
          code: "TIMEOUT",
          message: `Request timed out after ${Math.round(FETCH_TIMEOUT_MS / 1000)}s.`,
        },
      });
    }

    return json(res, 502, {
      success: false,
      error: {
        code: "NETWORK_ERROR",
        message: "Failed to fetch the target website.",
        details: { error: String(err?.message || err) },
      },
    });
  } finally {
    clearTimeout(timeout);
  }

  const $ = cheerio.load(html);

  const checks: Record<string, SeoCheck> = {};

  const titleText = safeTrim($("title").first().text());
  if (!titleText) {
    checks.title = makeCheck("fail", "Missing <title> tag.");
  } else {
    const len = titleText.length;
    if (len >= 30 && len <= 60) {
      checks.title = makeCheck("pass", "Title length is within 30–60 characters.", `${len} chars`);
    } else {
      checks.title = makeCheck(
        "warning",
        "Title exists but is outside the recommended 30–60 character range.",
        `${len} chars`
      );
    }
  }

  const metaDesc = getMetaContent($, "description");
  if (!metaDesc) {
    checks.metaDescription = makeCheck("fail", 'Missing meta description: <meta name="description">.');
  } else {
    const len = metaDesc.length;
    if (len >= 120 && len <= 160) {
      checks.metaDescription = makeCheck(
        "pass",
        "Meta description length is within 120–160 characters.",
        `${len} chars`
      );
    } else {
      checks.metaDescription = makeCheck(
        "warning",
        "Meta description exists but is outside the recommended 120–160 character range.",
        `${len} chars`
      );
    }
  }

  const viewport = getMetaContent($, "viewport");
  checks.viewport = viewport
    ? makeCheck("pass", "Viewport meta tag is present.", viewport)
    : makeCheck("warning", 'Missing viewport: <meta name="viewport">.');

  const canonical = safeTrim($('link[rel="canonical"]').attr("href"));
  if (!canonical) {
    checks.canonical = makeCheck("warning", 'Missing canonical: <link rel="canonical" href="...">.');
  } else {
    let status: CheckStatus = "pass";
    let msg = "Canonical tag is present.";
    try {
      const cu = new URL(canonical, finalUrl);
      if (!/^https?:$/.test(cu.protocol)) {
        status = "warning";
        msg = "Canonical exists but uses a non-http(s) URL.";
      } else if (!/^[a-z]+:\/\//i.test(canonical)) {
        status = "warning";
        msg = "Canonical exists but is relative; absolute URLs are recommended.";
      }
    } catch {
      status = "warning";
      msg = "Canonical tag exists but the URL is invalid.";
    }
    checks.canonical = makeCheck(status, msg, canonical);
  }

  const robots = getMetaContent($, "robots");
  if (!robots) {
    checks.robots = makeCheck("warning", 'Missing robots meta tag: <meta name="robots" content="...">.');
  } else {
    const r = robots.toLowerCase();
    if (r.includes("noindex")) {
      checks.robots = makeCheck("fail", "Robots meta contains noindex (page may not be indexable).", robots);
    } else if (r.includes("nofollow")) {
      checks.robots = makeCheck("warning", "Robots meta contains nofollow (links may not be followed).", robots);
    } else {
      checks.robots = makeCheck("pass", "Robots meta tag is present and index-friendly.", robots);
    }
  }

  const charset =
    safeTrim($("meta[charset]").attr("charset")) ||
    safeTrim($('meta[http-equiv="Content-Type"]').attr("content")) ||
    safeTrim($('meta[http-equiv="content-type"]').attr("content"));

  if (!charset) {
    checks.charset = makeCheck("warning", "Missing charset declaration (UTF-8 recommended).");
  } else {
    const lower = charset.toLowerCase();
    if (lower.includes("utf-8") || lower === "utf8" || lower === "utf-8") {
      checks.charset = makeCheck("pass", "Charset is set to UTF-8.", charset);
    } else {
      checks.charset = makeCheck("warning", "Charset is present but not UTF-8.", charset);
    }
  }

  const lang = safeTrim($("html").attr("lang"));
  checks.language = lang
    ? makeCheck("pass", "Language attribute is present on <html>.", lang)
    : makeCheck("warning", 'Missing language attribute: <html lang="...">.');

  const ogTitle = getMetaProperty($, "og:title");
  const ogDescription = getMetaProperty($, "og:description");
  const ogImage = getMetaProperty($, "og:image");
  const ogUrl = getMetaProperty($, "og:url");
  const ogType = getMetaProperty($, "og:type");

  checks.ogTitle = ogTitle
    ? makeCheck("pass", "Open Graph og:title is present.", ogTitle)
    : makeCheck("warning", "Missing Open Graph og:title.");
  checks.ogDescription = ogDescription
    ? makeCheck("pass", "Open Graph og:description is present.", ogDescription)
    : makeCheck("warning", "Missing Open Graph og:description.");
  checks.ogImage = ogImage
    ? makeCheck("pass", "Open Graph og:image is present.", ogImage)
    : makeCheck("warning", "Missing Open Graph og:image.");
  checks.ogUrl = ogUrl
    ? makeCheck("pass", "Open Graph og:url is present.", ogUrl)
    : makeCheck("warning", "Missing Open Graph og:url.");
  checks.ogType = ogType
    ? makeCheck("pass", "Open Graph og:type is present.", ogType)
    : makeCheck("warning", "Missing Open Graph og:type.");

  const twCard = getMetaContent($, "twitter:card");
  const twTitle = getMetaContent($, "twitter:title");
  const twDesc = getMetaContent($, "twitter:description");
  const twImage = getMetaContent($, "twitter:image");

  checks.twitterCard = twCard
    ? makeCheck("pass", "Twitter card tag is present (twitter:card).", twCard)
    : makeCheck("warning", "Missing Twitter card tag (twitter:card).");
  checks.twitterTitle = twTitle
    ? makeCheck("pass", "Twitter title tag is present (twitter:title).", twTitle)
    : makeCheck("warning", "Missing Twitter title tag (twitter:title).");
  checks.twitterDescription = twDesc
    ? makeCheck("pass", "Twitter description tag is present (twitter:description).", twDesc)
    : makeCheck("warning", "Missing Twitter description tag (twitter:description).");
  checks.twitterImage = twImage
    ? makeCheck("pass", "Twitter image tag is present (twitter:image).", twImage)
    : makeCheck("warning", "Missing Twitter image tag (twitter:image).");

  const h1Count = $("h1").length;
  if (h1Count === 0) {
    checks.h1 = makeCheck("fail", "No H1 found. Add a clear primary heading (H1).", "0");
  } else {
    checks.h1 = makeCheck("pass", "H1 is present.", String(h1Count));
  }

  if (h1Count === 1) {
    checks.multipleH1 = makeCheck("pass", "Exactly one H1 found (recommended).", "1");
  } else if (h1Count > 1) {
    checks.multipleH1 = makeCheck(
      "warning",
      "Multiple H1 tags found. Consider using a single primary H1.",
      String(h1Count)
    );
  } else {
    checks.multipleH1 = makeCheck("fail", "No H1 found (cannot validate single H1 best practice).", "0");
  }

  const headingEls = $("h1,h2,h3,h4,h5,h6").toArray();
  const levels = headingEls
    .map((el) => {
      const tag = (el.tagName || "").toLowerCase();
      const n = Number(tag.replace("h", ""));
      return Number.isFinite(n) ? n : 0;
    })
    .filter((n) => n >= 1 && n <= 6);

  let jumps = 0;
  for (let i = 1; i < levels.length; i++) {
    const prev = levels[i - 1];
    const curr = levels[i];
    if (curr - prev > 1) jumps++;
  }

  if (levels.length === 0) {
    checks.headingHierarchy = makeCheck(
      "warning",
      "No headings found (H1–H6). Consider adding structured headings."
    );
  } else if (jumps === 0) {
    checks.headingHierarchy = makeCheck(
      "pass",
      "Heading hierarchy looks consistent (no level jumps detected).",
      `headings: ${levels.length}`
    );
  } else {
    checks.headingHierarchy = makeCheck(
      "warning",
      "Heading hierarchy has level jumps (e.g., H1 → H3). Consider using sequential heading levels.",
      `jumps: ${jumps}`
    );
  }

  const isHttps = url.protocol === "https:";
  checks.https = isHttps
    ? makeCheck("pass", "URL uses HTTPS.")
    : makeCheck("fail", "URL is not HTTPS. HTTPS is strongly recommended.");

  const ldScripts = $('script[type="application/ld+json"]').toArray();
  if (ldScripts.length === 0) {
    checks.structuredData = makeCheck(
      "warning",
      "No JSON-LD structured data found (schema.org recommended).",
      "0 scripts"
    );
  } else {
    let parsedOk = 0;
    let parsedFail = 0;
    for (const s of ldScripts) {
      const raw = safeTrim($(s).text());
      if (!raw) continue;
      try {
        JSON.parse(raw);
        parsedOk++;
      } catch {
        parsedFail++;
      }
    }

    if (parsedOk > 0 && parsedFail === 0) {
      checks.structuredData = makeCheck(
        "pass",
        "JSON-LD structured data found and appears valid JSON.",
        `${ldScripts.length} scripts`
      );
    } else if (parsedOk > 0) {
      checks.structuredData = makeCheck(
        "warning",
        "JSON-LD structured data found, but some blocks are not valid JSON.",
        `valid: ${parsedOk}, invalid: ${parsedFail}`
      );
    } else {
      checks.structuredData = makeCheck(
        "warning",
        "JSON-LD structured data found but none could be parsed as valid JSON.",
        `invalid: ${parsedFail}`
      );
    }
  }

  const imgs = $("img").toArray();
  if (imgs.length === 0) {
    checks.imageAlts = makeCheck("warning", "No images found; alt attribute check not applicable.");
  } else {
    let missing = 0;
    for (const img of imgs) {
      const alt = safeTrim($(img).attr("alt"));
      if (!alt) missing++;
    }
    const ratio = missing / imgs.length;
    if (missing === 0) {
      checks.imageAlts = makeCheck("pass", "All images have alt attributes.", `${imgs.length}/${imgs.length}`);
    } else if (ratio <= 0.2) {
      checks.imageAlts = makeCheck(
        "warning",
        "Some images are missing alt attributes. Add descriptive alt text for accessibility and SEO.",
        `missing: ${missing}/${imgs.length}`
      );
    } else {
      checks.imageAlts = makeCheck(
        "fail",
        "Many images are missing alt attributes. Add descriptive alt text for accessibility and SEO.",
        `missing: ${missing}/${imgs.length}`
      );
    }
  }

  const ms = Math.round(loadTimeMs);
  if (ms <= 2500) {
    checks.pageLoadTime = makeCheck("pass", "Page load time is good (≤ 2.5s).", `${ms} ms`);
  } else if (ms <= 4000) {
    checks.pageLoadTime = makeCheck("warning", "Page load time is moderate (2.5–4.0s).", `${ms} ms`);
  } else {
    checks.pageLoadTime = makeCheck("fail", "Page load time is slow (> 4.0s).", `${ms} ms`);
  }

  const bytes = Buffer.byteLength(html, "utf8");
  const kb = Math.round((bytes / 1024) * 10) / 10;
  if (kb <= 1500) {
    checks.pageSize = makeCheck("pass", "Page size is reasonable (≤ 1500 KB).", `${kb} KB`);
  } else if (kb <= 3000) {
    checks.pageSize = makeCheck("warning", "Page size is heavy (1500–3000 KB).", `${kb} KB`);
  } else {
    checks.pageSize = makeCheck("fail", "Page size is very heavy (> 3000 KB).", `${kb} KB`);
  }

  // Score
  const keys = Object.keys(checks);
  const total = keys.length || 1;
  const earned = keys.reduce((sum, k) => sum + pointsForStatus(checks[k].status), 0);
  const rawScore = (earned / total) * 100;
  const score = clamp(Math.round(rawScore), 0, 100);

  const scannedAt = new Date().toISOString();

  return json(res, 200, {
    success: true,
    data: {
      url: url.toString(),
      scannedAt,
      score,
      checks,
    },
  });
}
