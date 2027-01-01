/*
 * ReviewFlow v1.0.1 - Fixed-interval spaced repetition calendar for Obsidian
 * Brand: HyoLabs
 * License: MIT
 *
 * Pure ES2018+ JavaScript with zero external dependencies.
 * Only the official Obsidian API (require("obsidian")) is used.
 */
"use strict";

const {
  Plugin,
  ItemView,
  PluginSettingTab,
  Setting,
  Notice,
  Modal,
  TFolder,
  requestUrl,
} = require("obsidian");

const VIEW_TYPE_REVIEWFLOW = "reviewflow-calendar";
const PLUGIN_VERSION = "1.0.1";
const SCHEMA_VERSION = 2;

/* ------------------------------------------------------------------ */
/* Store (Gumroad) license verification                                 */
/* ------------------------------------------------------------------ */
const GUMROAD_PRODUCT_ID = "WixiWacnYCV_AZOAs_I6Sg==";
const GUMROAD_LICENSE_API = "https://api.gumroad.com/v2/licenses/verify";
/*
 * Pro checkout links.
 *   BUY_URL_GLOBAL — every non-Korean language (global store, Gumroad, USD;
 *                    license key issued automatically right after checkout).
 *   BUY_URL_KO     — Korean buyers (Latpeed, KRW; license key delivered 1:1
 *                    by email from hyolabs.official@outlook.com within 24 h).
 */
const BUY_URL_GLOBAL = "https://hyolabs.gumroad.com/l/reviewflow-pro";
const BUY_URL_KO = "https://www.latpeed.com/products/6ReU5";
const PRO_BUY_URL = BUY_URL_GLOBAL; // legacy alias (same as the global store)
const SUPPORT_EMAIL = "hyolabs.official@outlook.com";

/* Checkout link for the active interface language (ko -> BUY_URL_KO, else global). */
function buyUrlForLang(lang) {
  return lang === "ko" ? BUY_URL_KO : BUY_URL_GLOBAL;
}

/* ------------------------------------------------------------------ */
/* Plan limits (Free tier)                                              */
/* ------------------------------------------------------------------ */
const FREE_TRACK_LIMIT = 1;      // 1 custom subject (+ "All" view)
const FREE_HISTORY_DAYS = 14;    // most recent 14 days of study notes visible
const FREE_QUEUE_LIMIT = 3;      // first 3 queue items usable as a trial

/* ------------------------------------------------------------------ */
/* Safety caps                                                          */
/* ------------------------------------------------------------------ */
const OVERDUE_RENDER_CAP = 200;
const UNDO_STACK_LIMIT = 30; // multi-step LIFO undo stack (persistent header button)
const PENDING_SCAN_LIMIT = 200;
const PENDING_TASK_LIMIT = 120;
const MAX_TRACKS_STORED = 100;
const MAX_FOLDERS_PER_TRACK = 50;
const MAX_TITLE_LENGTH = 200;
const PICKER_LIST_CAP = 80; // max suggestions rendered inside a modal picker list

/* ------------------------------------------------------------------ */
/* Palette - "Warm Slate & Amber" (no purple, no neon green)            */
/* ------------------------------------------------------------------ */
const PALETTE = {
  bg: "#141312",
  card: "#1D1B19",
  border: "#2E2A26",
  amber: "#E6A23C",
  sand: "#F2C97D",
  sage: "#6DA37F",
  terracotta: "#D97766",
  text: "#F0ECE6",
  muted: "#A8A095",
  dim: "#6F685F",
};

const TRACK_COLORS = [
  { id: "amber", value: "#E6A23C" },
  { id: "sand", value: "#F2C97D" },
  { id: "sage", value: "#6DA37F" },
  { id: "terracotta", value: "#D97766" },
  { id: "slate", value: "#7B9BB5" },
  { id: "ochre", value: "#C2A15B" },
  { id: "clay", value: "#B98A6E" },
  { id: "moss", value: "#8A9E62" },
];

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

const SUPPORTED_LANGUAGES = ["ko", "en", "es", "ja", "zh-CN", "zh-TW"];
const LANGUAGE_LABELS = {
  ko: "한국어",
  en: "English",
  es: "Español",
  ja: "日本語",
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
};
const LOCALE_TAGS = {
  ko: "ko-KR",
  en: "en-US",
  es: "es-ES",
  ja: "ja-JP",
  "zh-CN": "zh-CN",
  "zh-TW": "zh-TW",
};

/* ------------------------------------------------------------------ */
/* Pricing — launch special ends 2027-02-01 00:00 KST                  */
/* One currency per language: ko shows KRW only; every other language  */
/* shows US dollars, always marked US$ / USD.                          */
/* ------------------------------------------------------------------ */
const LAUNCH_PROMO_END_ISO = "2027-01-31T23:59:59+09:00";
const LAUNCH_PROMO_END_MS = Date.parse(LAUNCH_PROMO_END_ISO);
const PRICE_REGULAR = { krw: "₩14,900", usd: "US$15" };
const PRICE_LAUNCH = { krw: "₩9,900", usd: "US$10" };

/* True while the launch special is still running (through 2027-01-31 23:59:59 KST). */
function isLaunchPromoActive(nowMs = Date.now()) {
  const ms = typeof nowMs === "number" && !isNaN(nowMs) ? nowMs : Date.now();
  return ms <= LAUNCH_PROMO_END_MS;
}

/* i18n key of the Pro upgrade button for the current moment. */
function proCtaKey(nowMs) {
  return isLaunchPromoActive(nowMs) ? "pro.ctaLaunch" : "pro.cta";
}

/* Single price string for a language at a moment (ko -> KRW, else US$). */
function priceForLang(lang, nowMs) {
  const table = isLaunchPromoActive(nowMs) ? PRICE_LAUNCH : PRICE_REGULAR;
  return lang === "ko" ? table.krw : table.usd;
}

/*
 * Renders the price line in ONE currency for the active language:
 *   ko (during launch)  lifetime / launch special, ₩14,900 struck -> ₩9,900 (until date)
 *   others (launch)     Lifetime · Launch price US$15 struck -> US$10 (USD) (until date)
 * After 2027-02-01 00:00 KST the plain regular price is shown with no strikethrough:
 *   ko  regular KRW price only     others  Lifetime · US$15 (USD)
 */
function renderProPriceLine(el, lang, t, nowMs) {
  try {
    el.empty();
  } catch (err) {
    /* ignore */
  }
  const ko = lang === "ko";
  if (!isLaunchPromoActive(nowMs)) {
    el.createSpan({ cls: "rf-price-regular", text: t("pro.price.regular") });
    return el;
  }
  el.createSpan({ cls: "rf-price-label", text: t("pro.price.launch") + " " });
  el.createEl("del", { cls: "rf-price-old", text: ko ? PRICE_REGULAR.krw : PRICE_REGULAR.usd });
  el.createSpan({ cls: "rf-price-arrow", text: " → " });
  el.createSpan({ cls: "rf-price-now", text: ko ? PRICE_LAUNCH.krw : PRICE_LAUNCH.usd });
  if (!ko) el.createSpan({ cls: "rf-price-cur", text: " " + t("pro.price.usdNote") });
  el.createSpan({ cls: "rf-price-until", text: " (" + t("pro.price.until") + ")" });
  return el;
}

const BADGE_FORMATS = ["dot-keyword", "slash-year", "dot-weekday", "slash-step"];
const OVERDUE_SORT_KEYS = ["dueDate", "studyDate", "title", "step", "count"];
const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const DEFAULT_INTERVALS = [1, 3, 7, 15, 30];

const FEEDBACK_URL = "mailto:" + SUPPORT_EMAIL + "?subject=ReviewFlow%20Bug%20Report";

const CHECK_SVG =
  '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
const LOCK_SVG =
  '<svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>';
const BRAND_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"></rect><path d="M3 10h18"></path><path d="M8 3v4"></path><path d="M16 3v4"></path><polyline points="8.5 15.5 11 18 15.5 13"></polyline></svg>';

/* ------------------------------------------------------------------ */
/* Default settings                                                     */
/* ------------------------------------------------------------------ */
const DEFAULT_SETTINGS = {
  schemaVersion: SCHEMA_VERSION,
  language: "auto",
  badgeFormat: "dot-keyword",
  intervals: "1,3,7,15,30",
  showStudyDay: true,
  maxItemsPerCell: 7,
  hideCompletedInPanel: false,
  fallbackToCtime: true,
  autoStartFromDate: "",
  autoDoneThrough: "",
  overdueSortBy: "dueDate",
  overdueSortDir: "asc",
  weekStart: "sun",
  weeklyGoal: 6,
  majorHighlightColor: "#F2C97DA6",
  minorHighlightColor: "#E6A23CA6",
  tracks: [],
  licenseKey: "",
  licenseValid: false,
  licenseVerifiedAt: "",
  /* First-run language picker: false on a fresh install until the user picks
   * a language in the popup (or changes it in Settings). */
  languageSelected: false,
};

/* ------------------------------------------------------------------ */
/* Small utilities                                                      */
/* ------------------------------------------------------------------ */
function nfc(s) {
  const str = s == null ? "" : String(s);
  try {
    return str.normalize("NFC");
  } catch (err) {
    return str;
  }
}

function pad2(n) {
  return String(Math.floor(Number(n) || 0)).padStart(2, "0");
}

function clamp(n, lo, hi) {
  const v = Number(n);
  if (!Number.isFinite(v)) return lo;
  return Math.min(hi, Math.max(lo, v));
}

function toInt(v, fallback) {
  const n = typeof v === "number" ? v : parseInt(String(v == null ? "" : v), 10);
  return Number.isFinite(n) ? n : fallback;
}

function isPlainObject(v) {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function deepClone(v) {
  try {
    return JSON.parse(JSON.stringify(v));
  } catch (err) {
    return Array.isArray(v) ? v.slice() : Object.assign({}, v);
  }
}

function safeErrorMessage(err) {
  try {
    const msg = err && err.message ? err.message : String(err == null ? "unknown error" : err);
    return String(msg).slice(0, 200);
  } catch (e) {
    return "unknown error";
  }
}

function escapeHtml(s) {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/* Drops a leading emoji accent (and its space) from a display label, e.g.
 * "📝 Today's reviews" -> "Today's reviews" so sub-labels never repeat the icon. */
function stripEmojiPrefix(s) {
  return String(s == null ? "" : s).replace(/^[\p{Extended_Pictographic}\uFE0F\u200D]+\s*/u, "");
}

/*
 * ReviewFlow system notes (00_ plan note, 99_ guide) are never review material.
 * Generated notes carry NO YAML frontmatter, so they are recognised by name:
 * anything whose file name starts with "00_" or "99_" stays out of reviews.
 * Manual `review_exclude: true` frontmatter is still honoured when present.
 */
function isSystemNoteBasename(basename) {
  return /^(00|99)_/.test(nfc(basename));
}

function openExternalUrl(url) {
  const target = String(url == null ? "" : url);
  if (!target) return false;
  try {
    if (window && typeof window.open === "function") {
      window.open(target, "_blank");
      return true;
    }
  } catch (err) {
    console.error("[ReviewFlow] open url failed", err);
  }
  return false;
}

/*
 * Copy text with the async Clipboard API when available and fall back to a
 * hidden textarea + execCommand("copy") for older Electron/webviews.
 * Resolves true only when a copy path reported success.
 */
async function copyTextToClipboard(text) {
  const value = String(text == null ? "" : text);
  if (!value) return false;
  try {
    const nav = (window && window.navigator) || (typeof navigator !== "undefined" ? navigator : null);
    if (nav && nav.clipboard && typeof nav.clipboard.writeText === "function") {
      await nav.clipboard.writeText(value);
      return true;
    }
  } catch (err) {
    /* fall through to the DOM fallback */
  }
  try {
    if (typeof document !== "undefined" && document && typeof document.createElement === "function" && document.body) {
      const ta = document.createElement("textarea");
      ta.value = value;
      ta.setAttribute("readonly", "true");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      if (typeof ta.select === "function") ta.select();
      const ok = typeof document.execCommand === "function" ? document.execCommand("copy") : false;
      document.body.removeChild(ta);
      return Boolean(ok);
    }
  } catch (err) {
    /* ignore */
  }
  return false;
}

function normalizeColor(v) {
  const s = String(v == null ? "" : v).trim();
  if (!s) return "";
  return HEX_COLOR_RE.test(s) ? s : "";
}

/* ------------------------------------------------------------------ */
/* ISO date helpers (local calendar days, no timezone drift)            */
/* ------------------------------------------------------------------ */
const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

function toIsoDate(d) {
  const dt = d instanceof Date && !Number.isNaN(d.getTime()) ? d : new Date();
  return `${dt.getFullYear()}-${pad2(dt.getMonth() + 1)}-${pad2(dt.getDate())}`;
}

function parseIsoDate(iso) {
  const m = ISO_DATE_RE.exec(String(iso == null ? "" : iso).trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const da = Number(m[3]);
  const d = new Date(y, mo - 1, da);
  if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== da) return null;
  return d;
}

function addDaysIso(iso, days) {
  const d = parseIsoDate(iso);
  if (!d) return null;
  d.setDate(d.getDate() + Number(days));
  return toIsoDate(d);
}

function diffDays(fromIso, toIso) {
  const a = parseIsoDate(fromIso);
  const b = parseIsoDate(toIso);
  if (!a || !b) return 0;
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

function isValidIso(iso) {
  return Boolean(parseIsoDate(iso));
}

/* ------------------------------------------------------------------ */
/* Study-date extraction from filenames                                 */
/*   1. YYYY-MM-DD / YYYY.MM.DD                                         */
/*   2. YY.MM.DD(weekday)  (also multiple dates in one filename)        */
/*   3. YY-MM-DD                                                        */
/*   4. YYMMDD (6 compact digits)                                       */
/* All regexes are linear-time (no nested quantifiers).                 */
/* ------------------------------------------------------------------ */
const RE_DATE_FULL = /(\d{4})[.\-](\d{1,2})[.\-](\d{1,2})/g;
const RE_DATE_YY_DOT = /(\d{2})\.(\d{1,2})\.(\d{1,2})\.?\s*[(（]/g;
const RE_DATE_YY_DASH = /(\d{2})-(\d{1,2})-(\d{1,2})/g;
const RE_DATE_COMPACT = /(\d{2})(\d{2})(\d{2})/g;

function isDigitChar(ch) {
  return ch >= "0" && ch <= "9";
}

function extractStudyDatesFromTitle(title) {
  const s = nfc(title);
  if (!s) return [];
  const hits = [];
  const addHit = (index, year, month, day, endIndex) => {
    if (month < 1 || month > 12 || day < 1 || day > 31) return;
    const before = index > 0 ? s.charAt(index - 1) : "";
    const after = endIndex < s.length ? s.charAt(endIndex) : "";
    if (isDigitChar(before) || isDigitChar(after)) return;
    const d = new Date(year, month - 1, day);
    if (d.getFullYear() !== year || d.getMonth() !== month - 1 || d.getDate() !== day) return;
    hits.push({ index, iso: toIsoDate(d) });
  };
  let m;
  RE_DATE_FULL.lastIndex = 0;
  while ((m = RE_DATE_FULL.exec(s)) !== null) {
    if (m[0].length === 0) { RE_DATE_FULL.lastIndex += 1; continue; }
    const y = Number(m[1]);
    if (y < 1900 || y > 2200) continue;
    addHit(m.index, y, Number(m[2]), Number(m[3]), m.index + m[0].length);
  }
  RE_DATE_YY_DOT.lastIndex = 0;
  while ((m = RE_DATE_YY_DOT.exec(s)) !== null) {
    if (m[0].length === 0) { RE_DATE_YY_DOT.lastIndex += 1; continue; }
    const y = Number(m[1]);
    if (y < 20) continue;
    addHit(m.index, 2000 + y, Number(m[2]), Number(m[3]), m.index + m[0].length);
  }
  RE_DATE_YY_DASH.lastIndex = 0;
  while ((m = RE_DATE_YY_DASH.exec(s)) !== null) {
    if (m[0].length === 0) { RE_DATE_YY_DASH.lastIndex += 1; continue; }
    const y = Number(m[1]);
    if (y < 20) continue;
    const before = m.index > 0 ? s.charAt(m.index - 1) : "";
    const after = m.index + m[0].length < s.length ? s.charAt(m.index + m[0].length) : "";
    if (before === "-" || after === "-" || before === "." || after === ".") continue;
    addHit(m.index, 2000 + y, Number(m[2]), Number(m[3]), m.index + m[0].length);
  }
  RE_DATE_COMPACT.lastIndex = 0;
  while ((m = RE_DATE_COMPACT.exec(s)) !== null) {
    if (m[0].length === 0) { RE_DATE_COMPACT.lastIndex += 1; continue; }
    const y = Number(m[1]);
    if (y < 20) continue;
    const before = m.index > 0 ? s.charAt(m.index - 1) : "";
    const after = m.index + m[0].length < s.length ? s.charAt(m.index + m[0].length) : "";
    if (isDigitChar(before) || isDigitChar(after)) continue;
    if (before === "." || before === "-" || before === "/" || after === "." || after === "-" || after === "/") continue;
    addHit(m.index, 2000 + y, Number(m[2]), Number(m[3]), m.index + m[0].length);
  }
  hits.sort((a, b) => a.index - b.index);
  const out = [];
  const seen = new Set();
  for (const h of hits) {
    if (!seen.has(h.iso)) {
      seen.add(h.iso);
      out.push(h.iso);
    }
  }
  return out;
}

/* Short keyword from a note basename: strips dates, weekday parens and separators. */
function stripDateParts(basename) {
  let s = nfc(basename);
  s = s.replace(/(\d{4})[.\-](\d{1,2})[.\-](\d{1,2})/g, " ");
  s = s.replace(/(\d{2})\.(\d{1,2})\.(\d{1,2})\.?\s*[(（][^)）]{0,12}[)）]?/g, " ");
  s = s.replace(/(\d{2})-(\d{1,2})-(\d{1,2})/g, " ");
  s = s.replace(/(^|[^\d])\d{6}(?=[^\d]|$)/g, "$1 ");
  s = s.replace(/^[\s,._\-–—·]+/, "");
  s = s.replace(/[\s,._\-–—·]+$/, "");
  s = s.replace(/^[\s,._\-–—·]+/, "");
  s = s.replace(/[\s,._\-–—·]+$/, "");
  s = s.replace(/\s{2,}/g, " ");
  return s.trim();
}

function shortTitleFromBasename(basename, fallback) {
  const stripped = stripDateParts(basename);
  if (stripped) return stripped;
  return nfc(fallback == null ? basename : fallback).trim();
}

/* ------------------------------------------------------------------ */
/* Obsidian-native <mark> heading coloring (no extra plugin needed)     */
/* ------------------------------------------------------------------ */
function formatHighlightedHeading(title, majorColor, minorColor) {
  const raw = String(title == null ? "" : title).trim();
  if (!raw) return raw;
  const cMaj = normalizeColor(majorColor);
  const cMin = normalizeColor(minorColor);
  if (!cMaj && !cMin) return raw;
  const wrap = (txt, color) => {
    const safe = escapeHtml(txt);
    if (!color || !safe) return safe;
    return `<mark style="background: ${color};">${safe}</mark>`;
  };
  // Pattern 1: "Prefix  Major  (circled number)  Minor"
  const m1 = /^(.+?)\s+([^\s①-⑳\u2460-\u24FF]+)\s+([①-⑳\u2460-\u24FF])\s+(.+)$/.exec(raw);
  if (m1) {
    return `${escapeHtml(m1[1])} ${wrap(m1[2], cMaj)} ${escapeHtml(m1[3])} ${wrap(m1[4], cMin)}`;
  }
  // Pattern 2: "Major  (circled number)  Minor"
  const m2 = /^([^\s①-⑳\u2460-\u24FF]+)\s+([①-⑳\u2460-\u24FF])\s+(.+)$/.exec(raw);
  if (m2) {
    return `${wrap(m2[1], cMaj)} ${escapeHtml(m2[2])} ${wrap(m2[3], cMin)}`;
  }
  // Pattern 3: "Major · Minor" or "Major / Minor" (slash needs surrounding spaces
  // so HTML-like text such as "</script>" is never split)
  const m3 = /^(.+?)\s*·\s*(.+)$/.exec(raw) || /^(.+?)\s+\/\s+(.+)$/.exec(raw);
  if (m3) {
    const dot = /·/.test(raw) ? "·" : "/";
    return `${wrap(m3[1], cMaj)} ${escapeHtml(dot)} ${wrap(m3[2], cMin)}`;
  }
  // Fallback: whole title in the major color.
  if (cMaj) return wrap(raw, cMaj);
  return wrap(raw, cMin);
}

/* ------------------------------------------------------------------ */
/* Intervals, paths, done-key normalization                             */
/* ------------------------------------------------------------------ */
/* True when the setting text holds at least one usable positive day interval.
 * "0" only means "show the study day", so it never counts on its own. */
function hasUsableIntervals(str) {
  const parts = String(str == null ? "" : str).split(/[,\s]+/);
  for (const part of parts) {
    if (!part) continue;
    const n = parseInt(part, 10);
    if (!Number.isNaN(n) && n >= 1 && n <= 3650) return true;
  }
  return false;
}

function parseIntervals(str, includeDayZero) {
  const out = [];
  const seen = new Set();
  const parts = String(str == null ? "" : str).split(/[,\s]+/);
  for (const part of parts) {
    if (!part) continue;
    const n = parseInt(part, 10);
    if (!Number.isNaN(n) && n >= 1 && n <= 3650 && !seen.has(n)) {
      seen.add(n);
      out.push(n);
    }
  }
  out.sort((a, b) => a - b);
  /* A text with no positive day (empty, "daily", "abc", "0") falls back to the
   * standard schedule. Checking the positive days matters: when showStudyDay
   * adds the day-0 entry the list is never empty, which used to turn a bad
   * setting into [0] and quietly forced every note to "review once on the
   * study day". */
  if (!out.length) {
    return includeDayZero ? [0].concat(DEFAULT_INTERVALS) : DEFAULT_INTERVALS.slice();
  }
  return includeDayZero ? [0].concat(out) : out;
}

function parseLineList(str) {
  return String(str == null ? "" : str)
    .split(/\r?\n/)
    .map((s) => nfc(s).trim().replace(/^\/+|\/+$/g, ""))
    .filter(Boolean);
}

function folderMatches(filePath, prefix) {
  const p = nfc(filePath);
  const f = nfc(prefix);
  if (!f) return false;
  return p === f || p.indexOf(f + "/") === 0;
}

/* ------------------------------------------------------------------ */
/* Vault folder / note suggestions for the subject modal                */
/* ------------------------------------------------------------------ */
function isFolderLike(f) {
  if (!f || typeof f !== "object") return false;
  if (f.isFolder === true) return true;
  if (Array.isArray(f.children)) return true;
  try {
    if (typeof TFolder === "function" && f instanceof TFolder) return true;
  } catch (err) {
    /* ignore */
  }
  return false;
}

function normalizeFolderPath(p) {
  return nfc(String(p == null ? "" : p))
    .trim()
    .replace(/^\/+|\/+$/g, "");
}

function listVaultFolders(app) {
  const out = [];
  const seen = new Set();
  const addPath = (raw) => {
    const p = normalizeFolderPath(raw);
    if (!p) return;
    if (!seen.has(p)) {
      seen.add(p);
      out.push(p);
    }
    const parts = p.split("/").filter(Boolean);
    for (let i = 1; i < parts.length; i++) {
      const anc = parts.slice(0, i).join("/");
      if (!seen.has(anc)) {
        seen.add(anc);
        out.push(anc);
      }
    }
  };
  try {
    const vault = app && app.vault;
    if (!vault) return out;
    let all = null;
    if (typeof vault.getAllLoadedFiles === "function") {
      try {
        all = vault.getAllLoadedFiles();
      } catch (err) {
        all = null;
      }
    }
    if (Array.isArray(all)) {
      for (const f of all) {
        if (!isFolderLike(f)) continue;
        try {
          if (typeof f.isRoot === "function" && f.isRoot()) continue;
        } catch (err) {
          /* ignore */
        }
        addPath(f && f.path);
      }
    } else {
      /* Fallback: walk folder children from the vault root when available */
      let root = null;
      try {
        if (typeof vault.getRoot === "function") root = vault.getRoot();
      } catch (err) {
        root = null;
      }
      if (!root) {
        try {
          root = vault.getAbstractFileByPath("/");
        } catch (err) {
          root = null;
        }
      }
      if (root && Array.isArray(root.children)) {
        const stack = root.children.slice();
        while (stack.length) {
          const cur = stack.pop();
          if (!isFolderLike(cur)) continue;
          addPath(cur && cur.path);
          if (Array.isArray(cur.children)) for (const c of cur.children) stack.push(c);
        }
      }
    }
  } catch (err) {
    /* ignore */
  }
  out.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  return out;
}

function listVaultMarkdownFiles(app) {
  const out = [];
  const seen = new Set();
  try {
    const vault = app && app.vault;
    if (!vault || typeof vault.getMarkdownFiles !== "function") return out;
    const files = vault.getMarkdownFiles() || [];
    for (const f of files) {
      const p = nfc(f && f.path != null ? f.path : "").trim();
      if (!p || seen.has(p)) continue;
      seen.add(p);
      out.push(p);
    }
  } catch (err) {
    /* ignore */
  }
  out.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
  return out;
}

function vaultFolderExists(app, folderPath) {
  try {
    const p = normalizeFolderPath(folderPath);
    if (!p) return false;
    const vault = app && app.vault;
    if (!vault || typeof vault.getAbstractFileByPath !== "function") return false;
    return isFolderLike(vault.getAbstractFileByPath(p));
  } catch (err) {
    return false;
  }
}

function normalizeDoneKeys(val) {
  const out = [];
  const pushItem = (raw) => {
    const s = String(raw == null ? "" : raw).trim();
    if (!s) return;
    if (/^\d{4}-\d{2}-\d{2}:\d+$/.test(s) || /^\d+$/.test(s)) out.push(s);
  };
  if (Array.isArray(val)) val.forEach(pushItem);
  else if (typeof val === "number") pushItem(val);
  else if (typeof val === "string" && val.trim()) val.split(/[,\s]+/).forEach(pushItem);
  return out;
}

function serializeDoneKeys(set) {
  return Array.from(set)
    .map((k) => String(k))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

function normalizeSnoozeMap(val) {
  const out = {};
  if (isPlainObject(val)) {
    for (const key of Object.keys(val)) {
      const iso = String(val[key] == null ? "" : val[key]).trim().slice(0, 10);
      if (parseIsoDate(iso)) out[String(key)] = iso;
    }
  }
  return out;
}

/* Line-span helper: maps line index -> [start, end) offsets, preserving EOLs. */
function mapLineSpans(text) {
  const src = String(text == null ? "" : text);
  const spans = [];
  let start = 0;
  for (let i = 0; i < src.length; i++) {
    if (src.charCodeAt(i) === 10) {
      let end = i;
      if (end > start && src.charCodeAt(end - 1) === 13) end -= 1;
      spans.push({ start, end });
      start = i + 1;
    }
  }
  spans.push({ start, end: src.length });
  return spans;
}

/*
 * Flips exactly one unchecked checkbox line ("- [ ] " -> "- [x] ") and leaves
 * every other byte of the note untouched. Returns null when the line cannot be
 * found or is not an unchecked task line.
 */
function flipCheckboxInText(text, lineIndex, expectedRaw) {
  const src = String(text == null ? "" : text);
  const spans = mapLineSpans(src);
  const lineAt = (i) => {
    const sp = spans[i];
    return sp ? src.slice(sp.start, sp.end) : null;
  };
  let idx = -1;
  if (typeof lineIndex === "number" && lineIndex >= 0 && lineIndex < spans.length && expectedRaw != null && lineAt(lineIndex) === expectedRaw) {
    idx = lineIndex;
  }
  if (idx === -1 && expectedRaw != null) {
    for (let i = 0; i < spans.length; i++) {
      if (lineAt(i) === expectedRaw) { idx = i; break; }
    }
  }
  if (idx === -1 && typeof lineIndex === "number" && lineIndex >= 0 && lineIndex < spans.length) {
    const ln = lineAt(lineIndex);
    if (ln && /^\s*[-*+]\s*\[\s\]\s+/.test(ln)) idx = lineIndex;
  }
  if (idx === -1) return null;
  const original = lineAt(idx);
  const replaced = original.replace(/^(\s*[-*+]\s*)\[\s\]/, "$1[x]");
  if (replaced === original) return null;
  const sp = spans[idx];
  return src.slice(0, sp.start) + replaced + src.slice(sp.end);
}

/*
 * Returns the checked form of an unchecked task line ("- [ ] x" -> "- [x] x"),
 * used to remember exactly what to undo. Null when the line is not a task.
 */
function checkedLineOf(rawLine) {
  const s = String(rawLine == null ? "" : rawLine);
  if (!/^\s*[-*+]\s*\[\s\]/.test(s)) return null;
  return s.replace(/^(\s*[-*+]\s*)\[\s\]/, "$1[x]");
}

/*
 * Undo helper: flips exactly one checked task line back ("- [x] " -> "- [ ] ")
 * and leaves every other byte of the note untouched. Matches the line index
 * when that line still equals the checked line we wrote, otherwise searches for
 * the exact checked line, and finally falls back to flipping the line at the
 * index when it is a checked task line. Returns null when nothing matches.
 */
function unflipCheckboxInText(text, lineIndex, expectedCheckedRaw) {
  const src = String(text == null ? "" : text);
  const spans = mapLineSpans(src);
  const lineAt = (i) => {
    const sp = spans[i];
    return sp ? src.slice(sp.start, sp.end) : null;
  };
  let idx = -1;
  if (
    typeof lineIndex === "number" &&
    lineIndex >= 0 &&
    lineIndex < spans.length &&
    expectedCheckedRaw != null &&
    lineAt(lineIndex) === expectedCheckedRaw
  ) {
    idx = lineIndex;
  }
  if (idx === -1 && expectedCheckedRaw != null) {
    for (let i = 0; i < spans.length; i++) {
      if (lineAt(i) === expectedCheckedRaw) {
        idx = i;
        break;
      }
    }
  }
  if (idx === -1 && typeof lineIndex === "number" && lineIndex >= 0 && lineIndex < spans.length) {
    const ln = lineAt(lineIndex);
    if (ln && /^\s*[-*+]\s*\[[xX]\]\s+/.test(ln)) idx = lineIndex;
  }
  if (idx === -1) return null;
  const original = lineAt(idx);
  const replaced = original.replace(/^(\s*[-*+]\s*)\[[xX]\]/, "$1[ ]");
  if (replaced === original) return null;
  const sp = spans[idx];
  return src.slice(0, sp.start) + replaced + src.slice(sp.end);
}

/*
 * Shows an Obsidian Notice with a clickable undo button. Obsidian's Notice
 * accepts a DocumentFragment, so the button sits inside the toast itself.
 * Without a DOM (unit tests / plain JS) it falls back to a text Notice that
 * still carries the same message and undo label.
 */
function showUndoNotice(message, undoLabel, onUndo, durationMs) {
  const timeout = toInt(durationMs, 6000) || 6000;
  try {
    if (typeof document !== "undefined" && document && typeof document.createDocumentFragment === "function") {
      const frag = document.createDocumentFragment();
      const span = document.createElement("span");
      span.className = "rf-notice-text";
      span.textContent = String(message);
      frag.appendChild(span);
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rf-notice-undo-btn";
      btn.textContent = String(undoLabel);
      frag.appendChild(btn);
      const notice = new Notice(frag, timeout);
      let busy = false;
      btn.addEventListener("click", async () => {
        if (busy) return;
        busy = true;
        btn.disabled = true;
        try {
          if (typeof onUndo === "function") await onUndo();
        } catch (err) {
          console.error("[ReviewFlow] undo action failed", err);
        }
        try {
          if (notice && typeof notice.hide === "function") notice.hide();
        } catch (err) {
          /* ignore */
        }
      });
      return notice;
    }
  } catch (err) {
    console.error("[ReviewFlow] undo notice with DOM failed, using text notice", err);
  }
  return new Notice(String(message) + " " + String(undoLabel), timeout);
}

/* ------------------------------------------------------------------ */
/* Queue (checklist note) parsing                                       */
/* ------------------------------------------------------------------ */
function parseQueueText(text) {
  const src = String(text == null ? "" : text);
  const lines = src.split(/\r?\n/);
  const items = [];
  let currentGroup = null;
  let hasExplicitHeaders = false;
  for (let i = 0; i < lines.length; i++) {
    const ln = lines[i];
    const hm = /^##\s+(.+)$/.exec(ln);
    if (hm) {
      hasExplicitHeaders = true;
      currentGroup = hm[1].trim();
      continue;
    }
    const tm = /^(\s*)[-*+]\s*\[([ xX])\]\s+(.+)$/.exec(ln);
    if (tm) {
      const done = tm[2].toLowerCase() === "x";
      const raw = tm[3].trim();
      const parts = raw.split("|");
      let title = parts[0].trim();
      let subRaw = parts.slice(1).join("|").trim();
      /* A pasted table row ("| subject | hours |") starts with a pipe: the first
       * piece is empty. Fall back to the whole raw text as the title so the
       * item never has an empty title (which would stop the queue for good). */
      if (!title) {
        title = raw.trim();
        subRaw = "";
      }
      const tasks = subRaw
        ? subRaw.split(/\s*[·,]\s*/).map((s) => s.trim()).filter(Boolean)
        : [];
      items.push({
        lineIndex: i,
        done,
        raw,
        title,
        tasks,
        groupName: currentGroup,
      });
    }
  }
  const doneCount = items.filter((x) => x.done).length;
  const next = items.find((x) => !x.done) || null;
  return { lines, items, done: doneCount, total: items.length, next, hasExplicitHeaders };
}

function groupQueueItems(parsed, goalDays, t) {
  const groups = [];
  const goal = clamp(toInt(goalDays, 6), 1, 7);
  if (parsed.hasExplicitHeaders) {
    let cur = null;
    for (const it of parsed.items) {
      const rawName = it.groupName || "";
      if (!cur || cur.rawName !== rawName) {
        cur = {
          rawName,
          name: rawName || t("weekly.week", { n: groups.length + 1 }),
          items: [],
        };
        groups.push(cur);
      }
      cur.items.push(it);
    }
    return groups;
  }
  for (let i = 0; i < parsed.items.length; i += goal) {
    groups.push({
      rawName: "",
      name: t("weekly.week", { n: Math.floor(i / goal) + 1 }),
      items: parsed.items.slice(i, i + goal),
    });
  }
  return groups;
}

/* ------------------------------------------------------------------ */
/* Bulk paste -> study plan items ("+ Add items" dialog)               */
/* ------------------------------------------------------------------ */
function parseBulkQueueLines(rawText) {
  const src = String(rawText == null ? "" : rawText);
  const out = [];
  const lines = src.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    let line = String(lines[i]).trim();
    if (!line) continue;
    if (/^>/.test(line)) continue; // blockquote / callout line
    if (/^(?:-{3,}|\*{3,}|_{3,})$/.test(line.replace(/\s+/g, ""))) continue; // horizontal rule
    /* Markdown table separator row: "|---|---|", "| --- | --- |", "|:---|---:|".
     * Whitespace is dropped first so spaced tables (ChatGPT / Obsidian) match too. */
    const tableSep = line.replace(/\s+/g, "");
    if (/^\|?(?::?-{3,}:?)(?:\|:?-{3,}:?)*\|?$/.test(tableSep)) continue;
    if (/^(`{3,}|~{3,})/.test(line)) continue; // code fence
    if (/^#{1,6}\s/.test(line)) continue; // markdown heading
    let guard = 0;
    let changed = true;
    while (changed && guard < 8) {
      changed = false;
      guard += 1;
      const before = line;
      line = line.replace(/^[-*+]\s*\[[ xX]\]\s*/, "");
      if (line === before) line = line.replace(/^\[[ xX]\]\s*/, "");
      if (line === before) line = line.replace(/^[\u25A1\u2610\u2611]\s*/, "");
      if (line === before) line = line.replace(/^[\u2022\u00B7]\s*/, "");
      if (line === before) line = line.replace(/^[-*+]\s+/, "");
      if (line === before) line = line.replace(/^\d{1,3}\s*[.):]\s+/, "");
      if (line !== before) changed = true;
      line = line.trim();
    }
    /* A "|" inside a study-plan line is parsed as "title | tasks" (and a
     * leading pipe leaves the title empty), so pasted table rows keep their
     * text but use the full-width bar instead: "| subject | hours |" -> "｜ subject ｜ hours ｜". */
    const title = line.replace(/\|/g, "｜").replace(/\s+/g, " ").trim();
    if (title) out.push(title);
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* i18n dictionaries (ko / en / es / ja / zh-CN / zh-TW)               */
/* Every visible string comes from these dictionaries.                 */
/* ------------------------------------------------------------------ */
const KO_DICT = {
  "app.name": "ReviewFlow",
  "ribbon.tooltip": "ReviewFlow 캘린더",
  "cmd.open": "ReviewFlow 캘린더 열기",
  "cmd.addToday": "현재 노트를 오늘 복습으로 시작",
  "cmd.exclude": "현재 노트를 복습에서 제외",
  "notice.addedToday": "\"{{title}}\" 노트를 오늘({{date}}) 복습으로 시작했어요.",
  "notice.excluded": "\"{{title}}\" 노트를 복습에서 제외했어요.",
  "notice.noActiveFile": "먼저 노트를 하나 열어 주세요.",
  "top.startToday": "오늘부터 복습",
  "top.startTodayTooltip": "열려 있는 노트를 오늘부터 복습에 넣어요 (파일명에 날짜가 없어도 돼요)",
  "nav.prev": "이전 달",
  "nav.next": "다음 달",
  "nav.today": "오늘",
  "tab.all": "전체",
  "tab.add": "과목 추가",
  "tab.addLockPro": "과목 추가 · Pro",
  "panel.today": "오늘",
  "panel.hideDone": "완료 숨김",
  "panel.showAll": "전체 표시",
  "panel.sectionToday": "📝 오늘의 복습",
  "panel.scope": "{{label}} ({{count}})",
  "panel.scopeTrack": "{{track}} · {{label}} ({{count}})",
  "panel.emptyNoReviews": "예정된 복습이 없어요.",
  "panel.emptyAllDone": "이 날짜의 복습을 모두 마쳤어요.",
  "panel.calendarEntryTooltip": "[{{track}}] {{label}} · {{step}} · 노트 {{count}}개",
  "panel.more": "+{{count}}",
  "overdue.title": "⏳ 밀린 복습 ({{count}})",
  "overdue.moveAll": "전부 오늘로",
  "overdue.moveAllPro": "전부 오늘로 · Pro",
  "overdue.more": "외 {{count}}건 더 있어요",
  "sort.label": "정렬",
  "sort.dueDate": "복습일순",
  "sort.studyDate": "학습일순",
  "sort.title": "이름순",
  "sort.step": "단계순 (D+)",
  "sort.count": "노트 개수순",
  "sort.asc": "↑ 오름차순",
  "sort.desc": "↓ 내림차순",
  "card.check": "{{label}} 완료 체크",
  "card.openTooltip": "{{title}} 열기",
  "card.snooze": "오늘로",
  "card.snoozeTooltip": "이 복습을 오늘로 옮기기",
  "card.step": "D+{{n}}",
  "card.late": "{{n}}일 지남",
  "badge.day0": "당일",
  "notice.batchDone": "완료: {{label}}",
  "notice.batchUndone": "완료 해제: {{label}}",
  "notice.snoozed": "오늘로 옮겼어요: {{label}}",
  "notice.snoozedMany": "밀린 복습 {{count}}건을 오늘로 옮겼어요.",
  "notice.frontmatterFailed": "{{title}} 노트 속성을 바꾸지 못했어요.",
  "notice.openFailed": "노트를 열지 못했어요.",
  "notice.taskChecked": "원본 노트에 완료 체크했어요.",
  "notice.taskCheckFailed": "체크 항목을 바꾸지 못했어요. 노트가 바뀌었는지 확인해 주세요.",
  "notice.renderError": "ReviewFlow 화면을 그리는 중 문제가 생겼어요.",
  "notice.renderErrorDetail": "노트는 안전해요. ReviewFlow 탭을 닫았다가 다시 열어 보세요.",
  "notice.actionFailed": "작업을 끝내지 못했어요: {{message}}",
  "notice.queuePro": "무료 플랜은 진도 목록 첫 {{limit}}개까지 쓸 수 있어요. 진도 목록을 더 쓰려면 Pro로 업그레이드해 주세요.",
  "notice.weeklyPro": "주차별 진도는 Pro 기능이에요.",
  "notice.bulkPro": "‘전부 오늘로’는 Pro 기능이에요. 하나씩 오늘로 옮기거나 Pro로 업그레이드해 주세요.",
  "notice.sortPro": "밀린 복습 정렬은 Pro 기능이에요.",
  "notice.trackLimit": "무료 플랜은 과목 {{limit}}개까지예요. 과목을 더 만들려면 Pro로 업그레이드해 주세요.",
  "notice.pendingPro": "실시간 할 일 체크리스트는 Pro 기능이에요.",
  "notice.autoDonePro": "기준일까지 한 번에 완료하기는 Pro 기능이에요.",
  "notice.weeklySettingsPro": "주간 목표 설정은 Pro 기능이에요.",
  "notice.queueStarted": "\"{{title}}\" 오늘 복습 노트를 만들었어요.",
  "notice.queueCreateFailed": "노트를 만들지 못했어요: {{error}}",
  "notice.queueUpdateFailed": "노트는 만들었지만 진도 목록 파일은 바꾸지 못했어요.",
  "queue.next": "📋 {{track}} · 다음 진도",
  "queue.weekly": "주차별 보기",
  "queue.open": "진도 목록 열기",
  "queue.start": "+ 오늘 진도 시작",
  "queue.complete": "진도 목록을 끝까지 마쳤어요!",
  "queue.missing": "진도 목록 파일을 찾지 못했어요: {{path}}",
  "queue.loading": "진도 목록을 불러오는 중…",
  "queue.empty": "진도 목록 파일에 체크 항목이 없어요.",
  "queue.freeTrial": "무료 체험 · 진도 목록 {{used}}/{{limit}}개 사용",
  "queue.freeTrialFull": "무료 체험을 다 썼어요 · 진도 목록 전체는 Pro로",
  "queue.week": "이번 주 ({{range}}) {{done}}/{{goal}}일",
  "queue.weekTooltip": "주차별 진도 열기",
  "pending.title": "✅ 남은 할 일 ({{count}})",
  "pending.check": "원본 노트에 완료 체크",
  "pending.open": "{{title}} 열기",
  "pending.locked": "실시간 할 일 체크리스트는 Pro 기능이에요.",
  "pending.empty": "이 과목 노트에 열린 체크 항목이 없어요.",
  "pending.loading": "노트를 살펴보는 중…",
  "pending.more": "+{{count}}개 더",
  "free.history": "무료 플랜은 최근 {{days}}일 기록만 보여요 · 오래된 노트 {{count}}개는 볼트에 그대로 있어요.",
  "free.historyCta": "Pro로 업그레이드",
  "badge.pro": "Pro",
  "badge.free": "Free",
  "weekly.title": "📊 {{track}} · 주차별 진도",
  "weekly.openQueue": "진도 목록 열기",
  "weekly.summary": "전체 {{done}}/{{total}} 완료 ({{pct}}%)",
  "weekly.empty": "진도 목록에 항목이 없어요.",
  "weekly.missing": "진도 목록 파일을 찾지 못했어요: {{path}}",
  "weekly.week": "{{n}}주차",
  "weekly.inProgress": "진행 중",
  "weekly.complete": "완료",
  "weekly.count": "{{done}}/{{total}}",
  "weekly.goal": "이번 주 {{done}}/{{goal}}일",
  "weekly.rangeSun": "일~토",
  "weekly.rangeMon": "월~일",
  "weekly.close": "닫기",
  "weekly.targetNote": "주간 목표 {{goal}}일",
  "trackModal.title": "➕ 과목 추가",
  "trackModal.name": "과목 이름",
  "trackModal.nameDesc": "과목 이름을 정해 주세요.\n예: 국어, 영어, 수학, 사회, 과학, NCS",
  "trackModal.namePlaceholder": "예: 수학",
  "trackModal.folders": "이 과목 공부 노트를 모아 둔 폴더 (한 줄에 하나)",
  "trackModal.foldersDesc": "이 폴더(하위 폴더 포함) 안에 있는 노트만 복습에 떠요.\n일기장 폴더는 빼 두면 섞이지 않아요.\n예: 공부/수학",
  "trackModal.foldersPlaceholder": "공부/수학",
  "trackModal.queue": "진도 목록 노트 (선택)",
  "trackModal.queueDesc": "앞으로 배울 목차를 진도 목록 노트에 체크리스트로 적어 두면,\n'+ 오늘 진도 시작'을 누를 때마다 위에서부터 하나씩 오늘 노트를 만들어 줘요.\n예: - [ ] 4. 나눗셈 기초",
  "trackModal.queuePlaceholder": "공부/수학/진도 목록.md",
  "trackModal.color": "색상",
  "trackModal.add": "과목 추가",
  "trackModal.cancel": "취소",
  "trackModal.needName": "과목 이름을 입력해 주세요.",
  "trackModal.needFolder": "폴더 경로를 하나 이상 입력해 주세요.",
  "trackModal.added": "\"{{name}}\" 과목을 추가했어요.",
  "color.amber": "호박",
  "color.sand": "모래",
  "color.sage": "세이지",
  "color.terracotta": "테라코타",
  "color.slate": "슬레이트 블루",
  "color.ochre": "오커",
  "color.clay": "클레이",
  "color.moss": "모스",
  "confirm.title": "🗑️ 과목을 삭제할까요?",
  "confirm.deleteTrack": "ReviewFlow에서 \"{{name}}\" 과목을 뺄까요? 노트 파일은 건드리지 않아요.",
  "confirm.delete": "삭제",
  "confirm.cancel": "취소",
  "confirm.deleted": "\"{{name}}\" 과목을 뺐어요.",
  "onboarding.title": "ReviewFlow에 오신 걸 환영해요",
  "onboarding.subtitle": "공부한 노트를 1 · 3 · 7 · 15 · 30일 뒤에 자동으로 다시 챙겨 줘요.",
  "onboarding.step1.title": "📚 1. 과목 하나 만들기",
  "onboarding.step1.desc": "공부 노트를 모아 둘 폴더 하나만 고르면(예: 공부/수학) 날짜별로 자동 정리돼요.",
  "onboarding.step2.title": "🔔 2. 알아서 복습 알림",
  "onboarding.step2.desc": "어제·3일·7일·15일·30일 전에 본 노트가 오늘 할 일에 자동으로 떠요.",
  "onboarding.step3.title": "📋 3. 진도 목록 (선택)",
  "onboarding.step3.desc": "목차 체크리스트(예: 1. 덧셈, 2. 뺄셈…)를 진도 목록으로 이어 두면 하루에 하나씩 오늘 노트를 만들어 줘요.",
  "onboarding.addFirst": "+ 첫 과목 추가",
  "onboarding.freeNote": "무료 플랜: 과목 1개 · 최근 14일 기록 · 진도 목록 첫 3개.\n날짜가 없는 노트는 생성일로 자동 인식해요.",
  "settings.title": "ReviewFlow 설정",
  "settings.lang.heading": "🌐 언어와 표시",
  "settings.lang.name": "언어",
  "settings.lang.desc": "자동은 Obsidian 인터페이스 언어를 따라가요.",
  "settings.lang.auto": "자동 (Obsidian 언어)",
  "settings.badge.name": "날짜 배지 형식",
  "settings.badge.desc": "달력 칸과 복습 카드에 보이는 날짜 라벨 형식.",
  "settings.badge.dot-keyword": "12.22 · 키워드 (기본)",
  "settings.badge.slash-year": "26/12/22",
  "settings.badge.dot-weekday": "12.22 화 (요일)",
  "settings.badge.slash-step": "12/22 · D+7",
  "settings.schedule.heading": "⏰ 복습 일정",
  "settings.intervals.name": "복습 간격 (일)",
  "settings.intervals.desc": "쉼표로 구분해 입력하세요.\n기본값: 1,3,7,15,30",
  "settings.intervals.invalid": "유효한 일수가 없어요. 1,3,7,15,30처럼 1 이상의 숫자를 쉼표로 구분해 입력해 주세요. (지금 값은 그대로 유지돼요)",
  "settings.showDay.name": "0일차(학습 당일)도 표시",
  "settings.showDay.desc": "노트를 공부한 당일에 같은 날 복습을 하나 더 넣어요.",
  "settings.maxCell.name": "달력 칸당 최대 표시 수",
  "settings.maxCell.desc": "넘치면 +N으로 줄여 보여요 (1~12).",
  "settings.hideDone.name": "완료한 카드 숨기기",
  "settings.hideDone.desc": "오른쪽 패널에서 체크한 묶음을 숨겨요.",
  "settings.fallbackCtime.name": "날짜가 없으면 노트 생성일 사용 (기본 켜짐)",
  "settings.fallbackCtime.desc": "파일명에도 속성에도 날짜가 없어도 노트가 달력에 바로 나타나요.\n끄면 날짜를 직접 넣은 노트만 모아요.",
  "settings.subjects.heading": "📚 과목",
  "settings.subjects.usageFree": "{{count}}개 설정됨 · 무료 플랜은 첫 과목만 사용",
  "settings.subjects.usagePro": "{{count}}개 설정됨 · Pro 플랜: 무제한",
  "settings.subjects.add": "+ 과목 추가",
  "settings.subjects.delete": "삭제",
  "settings.subjects.foldersNone": "폴더 미지정",
  "settings.subjects.queue": "진도 목록: {{path}}",
  "settings.subjects.limit": "무료 플랜은 과목 1개까지예요. 과목을 더 만들려면 Pro로 업그레이드해 주세요.",
  "settings.history.heading": "🗂️ 기록과 완료",
  "settings.startFrom.name": "이 날짜부터 복습 표시",
  "settings.startFrom.desc": "YYYY-MM-DD.\n비워 두면 전부 보여요.",
  "settings.startFrom.placeholder": "2026-01-01",
  "settings.autoDone.name": "이 날짜까지 예정된 복습을 완료로 (Pro)",
  "settings.autoDone.desc": "YYYY-MM-DD.\n노트는 바꾸지 않는 기준선이에요.",
  "settings.persist.name": "노트 속성에 완료 저장",
  "settings.persist.desc": "기준일까지의 완료 단계를 각 노트의 review_done 속성에 적어요. (Pro)",
  "settings.persist.button": "노트에 저장",
  "settings.persist.needDate": "먼저 기준일을 YYYY-MM-DD로 입력해 주세요.",
  "settings.persist.done": "완료 {{count}}건을 노트 속성에 저장했어요.",
  "settings.weekly.heading": "🎯 주간 목표",
  "settings.weekStart.name": "한 주의 시작 (Pro)",
  "settings.weekStart.sun": "일요일 (일~토)",
  "settings.weekStart.mon": "월요일 (월~일)",
  "settings.weeklyGoal.name": "주간 목표 일수 (Pro)",
  "settings.weeklyGoal.desc": "진도 표시에 쓰는 주당 목표 공부일 (1~7).",
  "settings.highlight.heading": "🖍️ 새 진도 노트 제목 형광펜",
  "settings.highlight.major": "큰 범위 색 (Pro)",
  "settings.highlight.majorDesc": "옵시디언 기본 지원 · 별도 플러그인 필요 없음.\n예: #F2C97DA6 · 비우면 끔.",
  "settings.highlight.minor": "작은 범위 색 (Pro)",
  "settings.highlight.minorDesc": "16진수 색.\n예: #E6A23CA6 · 비우면 끔.",
  "settings.highlight.placeholder": "#F2C97DA6",
  "settings.proHint": "Pro 기능이에요.",
  "settings.license.heading": "🔑 라이선스",
  "settings.license.free": "현재 플랜: Free",
  "settings.license.pro": "현재 플랜: Pro — 감사해요!",
  "settings.license.keyName": "라이선스 키",
  "settings.license.keyDesc": "평생 라이선스 — 정가 ₩14,900 (출시 특가 ₩9,900, 2027.01.31까지).\n결제 후 받은 라이선스 키(XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX)를 붙여넣어 주세요.",
  "settings.license.placeholder": "XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX",
  "settings.license.activate": "등록",
  "settings.license.deactivate": "해제",
  "settings.license.reverify": "다시 확인",
  "settings.license.freeNote": "무료 플랜은 과목 1개 · 최근 14일 기록 · 진도 목록 첫 3개까지 쓸 수 있어요. Pro로 업그레이드하면 과목 무제한 · 전체 복습 기록 · 진도 목록 무제한 · 주차별 보기 · 실시간 할 일 체크리스트를 모두 쓸 수 있어요.",
  "settings.license.devNote": "키는 등록·다시 확인을 누를 때만 Gumroad 라이선스 서버(api.gumroad.com)로 전송돼요.\n문의: hyolabs.official@outlook.com",
  "settings.license.verifiedAt": "Gumroad 확인일 {{date}} · 확인된 키는 오프라인에서도 Pro가 유지돼요.",
  "settings.feedback.name": "💬 버그 신고 · 의견 보내기",
  "settings.feedback.desc": "버그나 불편한 점을 이메일로 알려 주세요.\n문제를 재현하는 방법을 적어 주시면 큰 도움이 돼요.",
  "settings.feedback.button": "버그 신고 메일 보내기",
  "notice.settingsLoadFailed": "저장된 설정을 읽지 못해 기본값으로 시작해요.",
  "notice.settingsSaveFailed": "ReviewFlow 설정을 저장하지 못했어요.",
  "notice.keyFormat": "키 형식이 맞지 않아요. Gumroad 라이선스 키(XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX)를 넣어 주세요.",
  "notice.keyInvalid": "이 라이선스 키는 유효하지 않아요.",
  "notice.keyActivated": "Pro가 활성화됐어요 — 감사해요!",
  "notice.keyReverified": "라이선스를 다시 확인했어요. Pro가 그대로 유지돼요.",
  "notice.keyDeactivated": "라이선스를 해제했어요. 무료 플랜으로 돌아왔어요.",
  "notice.licenseRemoteError": "키를 온라인으로 확인하지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.",
  "note.todayTasks": "오늘 할 일",
  "note.memo": "오답 · 핵심 메모",
  "note.defaultTask1": "핵심 내용 정리",
  "note.defaultTask2": "문제 풀기",
  "note.defaultTask3": "오답 체크",
  "error.title": "⚠️ ReviewFlow가 화면을 그리지 못했어요",
  "error.body": "노트는 안전해요. ReviewFlow 탭을 닫았다가 다시 열어 보세요.",
  "weekday.sun": "일",
  "weekday.mon": "월",
  "weekday.tue": "화",
  "weekday.wed": "수",
  "weekday.thu": "목",
  "weekday.fri": "금",
  "weekday.sat": "토",
  "pro.badge": "★ Pro",
  "pro.badgeTooltip": "ReviewFlow Pro — 업그레이드 안내",
  "pro.cta": "Pro 업그레이드 (₩14,900)",
  "pro.modal.title": "✨ ReviewFlow Pro 기능",
  "pro.modal.limitTitle": "✨ Pro 전용 기능이에요",
  "pro.modal.subtitle": "무료 기능은 그대로, Pro에서는 더 많은 기능을 쓸 수 있어요.",
  "pro.modal.benefit1": "과목 무제한 — 원하는 만큼 과목 탭 추가",
  "pro.modal.benefit2": "전체 복습 기록 보기 (무료는 최근 14일만 표시)",
  "pro.modal.benefit3": "진도 목록 무제한 — 무료는 3개까지",
  "pro.modal.benefit4": "밀린 복습 한 번에 오늘로 옮기기 · 정렬 5가지",
  "pro.modal.benefit5": "주차별 진도표 · 노트별 안 끝난 할 일 한곳에 모아 체크",
  "pro.modal.benefit6": "노트 제목 형광펜 (별도 플러그인 불필요) · 지난 복습 한꺼번에 완료 처리",
  "pro.modal.close": "나중에",
  "pro.modal.note": "결제 후 받은 라이선스 키를 [설정 → 라이선스]에 입력하면 Pro 버전이 활성화돼요.",
  "settings.plan.heading": "💳 요금제",
  "settings.plan.freeTitle": "무료 플랜 사용 중",
  "settings.plan.freeDesc": "Pro 기능 : 과목 무제한 · 전체 복습 기록 · 진도 목록 무제한 · 밀린 복습 한 번에 옮기기 · 주차별 진도 · 제목 형광펜",
  "settings.plan.proTitle": "Pro 플랜 사용 중",
  "settings.plan.proDesc": "모든 Pro 기능을 마음껏 쓰고 있어요. 이용해 주셔서 감사해요!",
  "settings.plan.priceNote": "Gumroad · Latpeed 결제",
  "settings.feedback.emailLabel": "지원 이메일",
  "settings.feedback.copy": "복사",
  "notice.emailCopied": "이메일 주소를 복사했어요: {{email}}",
  "notice.emailCopyFailed": "복사하지 못했어요. 직접 선택해 복사해 주세요: {{email}}",
  "trackModal.editTitle": "✏️ 과목 수정",
  "trackModal.save": "저장",
  "trackModal.saved": "\"{{name}}\" 과목을 저장했어요.",
  "trackModal.folderPick": "+ 폴더 선택",
  "trackModal.folderFilter": "폴더 검색…",
  "trackModal.folderEmpty": "볼트에 아직 폴더가 없어요. 아래에 직접 입력해 주세요.",
  "trackModal.folderMore": "… 외 {{count}}개 더 — 검색어를 입력해 좁혀 보세요",
  "trackModal.folderMissing": "폴더가 아직 볼트에 없어요 — 나중에 만들어도 자동 인식돼요: {{paths}}",
  "trackModal.queuePick": "+ 노트 선택",
  "trackModal.queueFilter": "노트 검색…",
  "trackModal.queueEmpty": "볼트에 마크다운 노트가 없어요. 경로를 직접 입력해 주세요.",
  "trackModal.queueMore": "… 외 {{count}}개 더 — 검색어를 입력해 좁혀 보세요",
  "trackModal.queueMissing": "진도 목록 노트가 아직 볼트에 없어요 — 나중에 만들어도 자동으로 연결돼요: {{path}}",
  "settings.subjects.edit": "수정",
  "settings.subjects.exampleName": "예시 폴더 만들기",
  "settings.subjects.exampleDesc": "수학 예시 노트 3개와 진도 목록, 사용법 안내를 만들어 ReviewFlow를 10초 만에 체험해 보세요.\n다 보면 폴더째 지우면 끝이에요.",
  "settings.subjects.exampleButton": "예시 폴더 만들기",
  "onboarding.tryExample": "예시 폴더로 먼저 체험하기",
  "onboarding.tryExampleHint": "'ReviewFlow 예시 수학' 폴더에 진짜 공부 노트 3개랑 진도 목록을 만들어 드려요.\n다 보면 폴더째 지우면 끝!",
  "notice.exampleExists": "이미 예시 폴더가 있어요: {{folder}} · 기존 파일은 그대로 두었어요.",
  "notice.exampleReady": "예시 폴더 \"{{folder}}\"에 파일 {{count}}개를 만들고 과목을 추가했어요. 오늘 복습이 바로 시작돼요.",
  "notice.exampleFolderOnly": "예시 폴더만 만들었어요. 기존 과목은 유지했고, 무료 플랜은 1개 과목만 쓸 수 있어요.",
  "notice.exampleCreated": "예시 폴더 \"{{folder}}\"에 없는 파일 {{count}}개를 만들었어요.",
  "notice.exampleFailed": "예시 폴더를 만들지 못했어요: {{error}}",
  "example.folderName": "ReviewFlow 예시 수학",
  "example.trackName": "수학 (예시)",
  "example.guideFile": "99_사용법 안내.md",
  "example.guideBody": "# 🧭 사용법 안내\n\n> [!info] 안내\n> 이 폴더는 ReviewFlow를 10초 만에 체험해 보려고 만든 수학 예시예요.\n\n---\n\n## 📋 이 폴더의 파일\n\n- **1. 덧셈 · 2. 뺄셈 · 3. 곱셈** — 7일 · 3일 · 1일 전에 공부한 예시 노트예요. 오늘의 복습에 바로 떠요.\n- **00_진도 목록.md** — 앞으로 배울 목차(4~6)예요. '+ 오늘 진도 시작'을 누르면 위에서부터 하나씩 오늘 노트를 만들어요.\n- **99_사용법 안내.md** — 이 안내 노트예요. `00_`·`99_`로 시작하는 노트라서 복습에서 빠져요.\n\n---\n\n## 🚀 다 보면\n\n'ReviewFlow 예시 수학' 폴더를 통째로 지우고, 설정 → 과목에서 '수학 (예시)'를 삭제하면 끝이에요.",
  "example.note1.title": "1. 덧셈",
  "example.note1.body": "📅 {{date}}\n\n# 📘 1. 덧셈\n\n> [!info] 예시 안내\n> 7일 전에 공부한 예시 노트예요.\n> 오늘 **7일차 복습**에 자동으로 떠요.\n\n---\n\n## 📝 오늘 배운 것\n\n- 2 + 3 = 5\n- 4 + 5 = 9\n\n---\n\n## ✅ 헷갈린 부분\n\n- [ ] 덧셈 3문제 풀기",
  "example.note2.title": "2. 뺄셈",
  "example.note2.body": "📅 {{date}}\n\n# 📘 2. 뺄셈\n\n> [!info] 예시 안내\n> 3일 전에 공부한 예시 노트예요.\n> 오늘 **3일차 복습**에 자동으로 떠요.\n\n---\n\n## 📝 오늘 배운 것\n\n- 7 - 3 = 4\n- 9 - 5 = 4\n\n---\n\n## ✅ 헷갈린 부분\n\n- [ ] 뺄셈 3문제 풀기",
  "example.note3.title": "3. 곱셈",
  "example.note3.body": "📅 {{date}}\n\n# 📘 3. 곱셈\n\n> [!info] 예시 안내\n> 어제 공부한 예시 노트예요.\n> 오늘 **1일차 복습**에 자동으로 떠요.\n\n---\n\n## 📝 오늘 배운 것\n\n- 2 × 3 = 6\n- 3 × 4 = 12\n\n---\n\n## ✅ 헷갈린 부분\n\n- [ ] 구구단 2단 외우기",
  "example.queueFile": "00_진도 목록.md",
  "example.queueHeading": "📋 진도 목록",
  "example.queueItem1": "- [ ] 4. 나눗셈 기초",
  "example.queueItem2": "- [ ] 5. 큰 수 덧셈",
  "example.queueItem3": "- [ ] 6. 구구단 복습",
  "notice.undo": "되돌리기",
  "notice.taskUndone": "원래대로 되돌렸어요.",
  "notice.taskUndoFailed": "되돌리지 못했어요. 노트가 바뀌었는지 확인해 주세요.",
  "pro.ctaLaunch": "Pro 업그레이드 (₩9,900)",
  "pro.price.regular": "평생 이용 · ₩14,900",
  "pro.price.launch": "평생 이용 · 출시 특가",
  "pro.price.until": "2027.01.31까지",
  "queue.defaultFile": "진도 목록.md",
  "queue.bulkAdd": "+ 진도 추가",
  "queue.bulkAddTooltip": "진도 목록에 항목을 한 번에 여러 개 추가",
  "queue.noQueue": "아직 진도 목록 노트가 없어요. '+ 진도 추가'로 바로 만들 수 있어요.",
  "queue.bulkAdded": "진도 목록에 {{count}}개 항목을 추가했어요.",
  "queue.fileCreated": "진도 목록 노트를 만들었어요: {{path}}",
  "queue.autoNote": "> [!info] 사용 안내\n> 앞으로 공부할 내용을 적어 두는 곳이에요.\n> ReviewFlow 화면 오른쪽 패널에서 **+ 오늘 진도 시작**을 누르면 오늘 노트가 자동으로 만들어져요.",
  "bulkQueue.title": "➕ 진도 항목 추가",
  "bulkQueue.desc": "목차나 교재 차례, ChatGPT가 정리한 목록을 한 줄에 하나씩 붙여넣으세요.\n번호나 글머리 기호(-, •, 1.)는 자동으로 정리돼요.",
  "bulkQueue.placeholder": "1. 덧셈과 뺄셈\n• 곱셈과 나눗셈\n분수와 소수",
  "bulkQueue.previewCount": "총 {{count}}개 항목이 추가됩니다",
  "bulkQueue.previewEmpty": "추가할 항목이 없어요. 한 줄에 하나씩 입력해 주세요.",
  "bulkQueue.previewMore": "… 외 {{count}}개 더",
  "bulkQueue.add": "추가",
  "bulkQueue.cancel": "취소",
  "trackModal.autoQueue.name": "진도 목록 노트 자동 만들기",
  "trackModal.autoQueue.desc": "비워 둔 채 켜 두면 이 폴더 안에 '진도 목록.md' 파일을 자동으로 만들어 연결해요.",
  "example.queueCallout": "> [!info] 예시 안내\n> 앞으로 공부할 내용을 적어 두는 곳이에요.\n> ReviewFlow 화면 오른쪽 패널에서 **+ 오늘 진도 시작**을 누르면 오늘 노트가 자동으로 만들어져요.",
  "pro.price.usdNote": "(USD)",
  "undo.button": "↩ 되돌리기",
  "undo.buttonCount": "↩ 되돌리기 ({{count}})",
  "undo.tooltip": "마지막 작업: {{label}} 취소",
  "undo.tooltipEmpty": "되돌릴 작업이 없어요",
  "undo.label.batchDone": "{{label}} 완료",
  "undo.label.batchUndone": "{{label}} 완료 해제",
  "undo.label.snooze": "{{label}} 오늘로 옮기기",
  "undo.label.snoozeMany": "밀린 복습 {{count}}건 오늘로 옮기기",
  "undo.label.persistDone": "지난 복습 {{count}}건 완료 처리",
  "undo.label.taskChecked": "{{text}} 체크",
  "undo.label.taskCheckedPlain": "할 일 체크",
  "undo.label.startReview": "{{title}} 오늘부터 복습",
  "undo.label.exclude": "{{title}} 복습에서 제외",
  "undo.label.queueAdd": "진도 {{count}}개 추가",
  "notice.undoHint": " · 상단 ↩ 되돌리기 가능",
  "notice.undone": "되돌렸어요: {{label}}",
  "notice.undoFailed": "되돌리지 못했어요. 노트가 바뀌었는지 확인해 주세요.",
  "notice.highlightPro": "노트 제목 형광펜은 Pro 기능이에요.",
  "langSelect.title": "🌐 Language / 언어",
  "langSelect.desc": "ReviewFlow에서 사용할 언어를 선택하세요.\n설정에서 언제든 바꿀 수 있어요.",
  "langSelect.confirm": "이 언어로 시작",
  "langSelect.krw": "₩ KRW",
  "langSelect.usd": "USD"
};

const EN_DICT = {
  "app.name": "ReviewFlow",
  "ribbon.tooltip": "ReviewFlow calendar",
  "cmd.open": "Open ReviewFlow calendar",
  "cmd.addToday": "Start review of the current note today",
  "cmd.exclude": "Exclude the current note from review",
  "notice.addedToday": "Started today's review of \"{{title}}\" ({{date}}).",
  "notice.excluded": "Excluded \"{{title}}\" from review.",
  "notice.noActiveFile": "Open a note first.",
  "top.startToday": "Start today",
  "top.startTodayTooltip": "Add the open note to today's review (no date in the filename needed)",
  "nav.prev": "Previous month",
  "nav.next": "Next month",
  "nav.today": "Today",
  "tab.all": "All",
  "tab.add": "Add subject",
  "tab.addLockPro": "Add subject · Pro",
  "panel.today": "Today",
  "panel.hideDone": "Hide done",
  "panel.showAll": "Show all",
  "panel.sectionToday": "📝 Today's reviews",
  "panel.scope": "{{label}} ({{count}})",
  "panel.scopeTrack": "{{track}} · {{label}} ({{count}})",
  "panel.emptyNoReviews": "No reviews scheduled.",
  "panel.emptyAllDone": "Everything for this day is done.",
  "panel.calendarEntryTooltip": "[{{track}}] {{label}} · {{step}} · {{count}} note(s)",
  "panel.more": "+{{count}}",
  "overdue.title": "⏳ Overdue ({{count}})",
  "overdue.moveAll": "Move all to today",
  "overdue.moveAllPro": "Move all to today · Pro",
  "overdue.more": "+{{count}} more overdue reviews",
  "sort.label": "Sort",
  "sort.dueDate": "Due date",
  "sort.studyDate": "Study date",
  "sort.title": "Name",
  "sort.step": "Step (D+)",
  "sort.count": "Note count",
  "sort.asc": "↑ Ascending",
  "sort.desc": "↓ Descending",
  "card.check": "Mark {{label}} as done",
  "card.openTooltip": "Open {{title}}",
  "card.snooze": "Today",
  "card.snoozeTooltip": "Move this review to today",
  "card.step": "D+{{n}}",
  "card.late": "{{n}}d late",
  "badge.day0": "Study day",
  "notice.batchDone": "Checked off: {{label}}",
  "notice.batchUndone": "Unchecked: {{label}}",
  "notice.snoozed": "Moved to today: {{label}}",
  "notice.snoozedMany": "Moved {{count}} overdue review(s) to today.",
  "notice.frontmatterFailed": "Couldn't update the note properties for {{title}}.",
  "notice.openFailed": "Couldn't open the note.",
  "notice.taskChecked": "Checked off in the original note.",
  "notice.taskCheckFailed": "Couldn't update the checklist line — the note may have changed.",
  "notice.renderError": "ReviewFlow ran into a problem while drawing the view.",
  "notice.renderErrorDetail": "Your notes are safe. Try closing and reopening the ReviewFlow tab.",
  "notice.actionFailed": "Something went wrong: {{message}}",
  "notice.queuePro": "The Free plan includes the first {{limit}} study plan items. Unlock Pro for the full study plan.",
  "notice.weeklyPro": "Weekly progress is a Pro feature.",
  "notice.bulkPro": "Move all to today is a Pro feature. Snooze items one by one, or unlock Pro.",
  "notice.sortPro": "Overdue sorting is a Pro feature.",
  "notice.trackLimit": "The Free plan includes {{limit}} subject. Unlock Pro for unlimited subjects.",
  "notice.pendingPro": "The live task checklist is a Pro feature.",
  "notice.autoDonePro": "Bulk completion through a date is a Pro feature.",
  "notice.weeklySettingsPro": "Weekly goal settings are a Pro feature.",
  "notice.queueStarted": "Created today's note for \"{{title}}\".",
  "notice.queueCreateFailed": "Couldn't create the note: {{error}}",
  "notice.queueUpdateFailed": "The note was created, but the study plan file couldn't be updated.",
  "queue.next": "📋 {{track}} · Next up",
  "queue.weekly": "Weekly",
  "queue.open": "Open study plan",
  "queue.start": "+ Start today's lesson",
  "queue.complete": "Every study plan item is done!",
  "queue.missing": "Study plan file not found: {{path}}",
  "queue.loading": "Loading study plan…",
  "queue.empty": "No checklist items in the study plan file.",
  "queue.freeTrial": "Free trial · {{used}}/{{limit}} study plan items used",
  "queue.freeTrialFull": "Free trial used up · Unlock Pro for the full study plan",
  "queue.week": "This week ({{range}}) {{done}}/{{goal}} days",
  "queue.weekTooltip": "Open weekly progress",
  "pending.title": "✅ Open tasks ({{count}})",
  "pending.check": "Check off in the original note",
  "pending.open": "Open {{title}}",
  "pending.locked": "The live task checklist is a Pro feature.",
  "pending.empty": "No open checklist items in this subject's notes.",
  "pending.loading": "Scanning notes…",
  "pending.more": "+{{count}} more",
  "free.history": "Free plan shows the last {{days}} days of history · {{count}} older note(s) stay in your vault.",
  "free.historyCta": "Unlock Pro",
  "badge.pro": "Pro",
  "badge.free": "Free",
  "weekly.title": "📊 {{track}} · Weekly progress",
  "weekly.openQueue": "Open study plan",
  "weekly.summary": "{{done}}/{{total}} done ({{pct}}%)",
  "weekly.empty": "The study plan has no items yet.",
  "weekly.missing": "Study plan file not found: {{path}}",
  "weekly.week": "Week {{n}}",
  "weekly.inProgress": "In progress",
  "weekly.complete": "Done",
  "weekly.count": "{{done}}/{{total}}",
  "weekly.goal": "{{done}}/{{goal}} days this week",
  "weekly.rangeSun": "Sun–Sat",
  "weekly.rangeMon": "Mon–Sun",
  "weekly.close": "Close",
  "weekly.targetNote": "Weekly target {{goal}} days",
  "trackModal.title": "➕ Add a subject",
  "trackModal.name": "Subject name",
  "trackModal.nameDesc": "Give this subject a name.\nExample: Korean, English, Math, Social Studies, Science, NCS",
  "trackModal.namePlaceholder": "e.g. Math",
  "trackModal.folders": "Folders that hold this subject's study notes (one per line)",
  "trackModal.foldersDesc": "Only notes inside this folder (including subfolders) show up for review.\nLeave out your diary folder so it doesn't get mixed in.\nExample: Study/Math",
  "trackModal.foldersPlaceholder": "Study/Math",
  "trackModal.queue": "Study plan note (optional)",
  "trackModal.queueDesc": "Write the table of contents for what you'll study next in a study plan note as a checklist.\nEach press of '+ Start today's lesson' turns the next item into today's note.\ne.g. - [ ] 4. Division Basics",
  "trackModal.queuePlaceholder": "Study/Math/Study Plan.md",
  "trackModal.color": "Color",
  "trackModal.add": "Add subject",
  "trackModal.cancel": "Cancel",
  "trackModal.needName": "Please enter a subject name.",
  "trackModal.needFolder": "Please enter at least one folder path.",
  "trackModal.added": "Added subject \"{{name}}\".",
  "color.amber": "Amber",
  "color.sand": "Sand",
  "color.sage": "Sage",
  "color.terracotta": "Terracotta",
  "color.slate": "Slate blue",
  "color.ochre": "Ochre",
  "color.clay": "Clay",
  "color.moss": "Moss",
  "confirm.title": "🗑️ Delete subject?",
  "confirm.deleteTrack": "Remove \"{{name}}\" from ReviewFlow? Your notes stay untouched.",
  "confirm.delete": "Delete",
  "confirm.cancel": "Cancel",
  "confirm.deleted": "Removed \"{{name}}\".",
  "onboarding.title": "Welcome to ReviewFlow",
  "onboarding.subtitle": "Notes you study come back automatically after 1 · 3 · 7 · 15 · 30 days.",
  "onboarding.step1.title": "📚 1. Create one subject",
  "onboarding.step1.desc": "Pick just one folder for your study notes (e.g. Study/Math) and they're sorted by date automatically.",
  "onboarding.step2.title": "🔔 2. Reviews show up on their own",
  "onboarding.step2.desc": "Notes you read yesterday, 3, 7, 15 or 30 days ago appear in Today automatically.",
  "onboarding.step3.title": "📋 3. Study plan (optional)",
  "onboarding.step3.desc": "Link a table-of-contents checklist (e.g. 1. Addition, 2. Subtraction…) and one new note is created each day.",
  "onboarding.addFirst": "+ Add your first subject",
  "onboarding.freeNote": "Free plan: 1 subject, the last 14 days of history, and the first 3 study plan items.\nUndated notes use their creation date automatically.",
  "settings.title": "ReviewFlow settings",
  "settings.lang.heading": "🌐 Language & display",
  "settings.lang.name": "Language",
  "settings.lang.desc": "Auto follows Obsidian's interface language.",
  "settings.lang.auto": "Auto (Obsidian language)",
  "settings.badge.name": "Date badge format",
  "settings.badge.desc": "How dates read in calendar cells and review cards.",
  "settings.badge.dot-keyword": "12.22 · Keyword (default)",
  "settings.badge.slash-year": "26/12/22",
  "settings.badge.dot-weekday": "12.22 Tue (weekday)",
  "settings.badge.slash-step": "12/22 · D+7",
  "settings.schedule.heading": "⏰ Review schedule",
  "settings.intervals.name": "Review intervals (days)",
  "settings.intervals.desc": "Comma-separated.\nDefault: 1,3,7,15,30",
  "settings.intervals.invalid": "No valid day interval. Enter numbers of 1 or more separated by commas, e.g. 1,3,7,15,30. (Your previous value is kept.)",
  "settings.showDay.name": "Include day 0 (study day)",
  "settings.showDay.desc": "Adds a same-day review on the day the note was studied.",
  "settings.maxCell.name": "Max entries per calendar cell",
  "settings.maxCell.desc": "Overflow collapses into +N (1–12).",
  "settings.hideDone.name": "Hide completed cards",
  "settings.hideDone.desc": "Hide checked batches in the side panel.",
  "settings.fallbackCtime.name": "Use the note's creation date when no date is found (default on)",
  "settings.fallbackCtime.desc": "Notes without a filename or property date still show up on the calendar.\nTurn this off to only collect notes with explicit dates.",
  "settings.subjects.heading": "📚 Subjects",
  "settings.subjects.usageFree": "{{count}} configured · Free plan uses the first subject only",
  "settings.subjects.usagePro": "{{count}} configured · Pro plan: unlimited",
  "settings.subjects.add": "+ Add subject",
  "settings.subjects.delete": "Delete",
  "settings.subjects.foldersNone": "No folders set",
  "settings.subjects.queue": "Study plan: {{path}}",
  "settings.subjects.limit": "Free plan includes 1 subject. Unlock Pro to add more.",
  "settings.history.heading": "🗂️ History & completion",
  "settings.startFrom.name": "Start showing reviews from",
  "settings.startFrom.desc": "YYYY-MM-DD.\nLeave empty to show everything.",
  "settings.startFrom.placeholder": "2026-01-01",
  "settings.autoDone.name": "Treat reviews due on/before this date as done (Pro)",
  "settings.autoDone.desc": "YYYY-MM-DD.\nA soft cutoff — no note gets modified.",
  "settings.persist.name": "Write completion into note properties",
  "settings.persist.desc": "Saves done steps for reviews up to the cutoff into each note's review_done property. (Pro)",
  "settings.persist.button": "Save to notes",
  "settings.persist.needDate": "Enter a cutoff date first (YYYY-MM-DD).",
  "settings.persist.done": "Saved {{count}} completion(s) to note properties.",
  "settings.weekly.heading": "🎯 Weekly goal",
  "settings.weekStart.name": "Week starts on (Pro)",
  "settings.weekStart.sun": "Sunday (Sun–Sat)",
  "settings.weekStart.mon": "Monday (Mon–Sun)",
  "settings.weeklyGoal.name": "Weekly goal — days (Pro)",
  "settings.weeklyGoal.desc": "Target study days per week shown in the counter (1–7).",
  "settings.highlight.heading": "🖍️ Heading highlight for new lesson notes",
  "settings.highlight.major": "Major color (Pro)",
  "settings.highlight.majorDesc": "Works out of the box in Obsidian — no extra plugin needed.\nExample: #F2C97DA6 · empty disables.",
  "settings.highlight.minor": "Minor color (Pro)",
  "settings.highlight.minorDesc": "Hex color.\nExample: #E6A23CA6 · empty disables.",
  "settings.highlight.placeholder": "#F2C97DA6",
  "settings.proHint": "Pro feature.",
  "settings.license.heading": "🔑 License",
  "settings.license.free": "Current plan: Free",
  "settings.license.pro": "Current plan: Pro — thank you!",
  "settings.license.keyName": "License key",
  "settings.license.keyDesc": "Lifetime license — regular US$15 (launch price US$10 until Jan 31, 2027).\nPaste the license key from your Gumroad receipt (XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX).",
  "settings.license.placeholder": "XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX",
  "settings.license.activate": "Activate",
  "settings.license.deactivate": "Deactivate",
  "settings.license.reverify": "Re-verify",
  "settings.license.freeNote": "Free includes 1 subject, the last 14 days of history, and the first 3 study plan items. Upgrade to Pro for unlimited subjects, full review history, unlimited study plan, the weekly progress view, and the live task checklist.",
  "settings.license.devNote": "Your key is sent to Gumroad's license API (api.gumroad.com) only when you press Activate or Re-verify.\nSupport: hyolabs.official@outlook.com",
  "settings.license.verifiedAt": "Verified with Gumroad on {{date}} · a verified key stays Pro offline.",
  "settings.feedback.name": "💬 Report a bug / Send feedback",
  "settings.feedback.desc": "Email us what felt off or broke.\nSteps to reproduce help a lot.",
  "settings.feedback.button": "Send bug report email",
  "notice.settingsLoadFailed": "Couldn't read saved settings — using safe defaults.",
  "notice.settingsSaveFailed": "Couldn't save ReviewFlow settings.",
  "notice.keyFormat": "That key doesn't look right. Gumroad license keys look like XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX.",
  "notice.keyInvalid": "This license key isn't valid.",
  "notice.keyActivated": "Pro unlocked — thank you!",
  "notice.keyReverified": "License re-verified. Pro stays active.",
  "notice.keyDeactivated": "License removed. You're back on the Free plan.",
  "notice.licenseRemoteError": "Couldn't verify the key online. Check your connection and try again.",
  "note.todayTasks": "Today's tasks",
  "note.memo": "Corrections & key notes",
  "note.defaultTask1": "Review the key ideas",
  "note.defaultTask2": "Work through practice questions",
  "note.defaultTask3": "Check mistakes",
  "error.title": "⚠️ ReviewFlow couldn't draw this view",
  "error.body": "Your notes are safe. Try closing and reopening the ReviewFlow tab.",
  "weekday.sun": "Sun",
  "weekday.mon": "Mon",
  "weekday.tue": "Tue",
  "weekday.wed": "Wed",
  "weekday.thu": "Thu",
  "weekday.fri": "Fri",
  "weekday.sat": "Sat",
  "pro.badge": "★ Pro",
  "pro.badgeTooltip": "ReviewFlow Pro — upgrade info",
  "pro.cta": "Upgrade to Pro (US$15)",
  "pro.modal.title": "✨ ReviewFlow Pro features",
  "pro.modal.limitTitle": "✨ This is a Pro feature",
  "pro.modal.subtitle": "Free stays as it is — Pro adds the rest.",
  "pro.modal.benefit1": "Unlimited subjects — add as many tabs as you need",
  "pro.modal.benefit2": "See your full review history (Free shows the last 14 days)",
  "pro.modal.benefit3": "Unlimited study plan — 3 items on Free",
  "pro.modal.benefit4": "Move all overdue reviews to today at once · 5 sort options",
  "pro.modal.benefit5": "Weekly progress chart · every note's open tasks gathered in one place",
  "pro.modal.benefit6": "Note title highlighter (no extra plugin needed) · mark past reviews done in one go",
  "pro.modal.close": "Not now",
  "pro.modal.note": "After checkout, paste the license key from your Gumroad receipt in Settings → License.",
  "settings.plan.heading": "💳 Plan",
  "settings.plan.freeTitle": "You're on the Free plan",
  "settings.plan.freeDesc": "Pro features: unlimited subjects · full review history · unlimited study plan · move all overdue reviews at once · weekly progress · title highlighter",
  "settings.plan.proTitle": "You're on Pro",
  "settings.plan.proDesc": "All Pro features are unlocked. Thank you!",
  "settings.plan.priceNote": "Gumroad · Latpeed checkout",
  "settings.feedback.emailLabel": "Support email",
  "settings.feedback.copy": "Copy",
  "notice.emailCopied": "Email address copied: {{email}}",
  "notice.emailCopyFailed": "Couldn't copy automatically. Please select and copy the address: {{email}}",
  "trackModal.editTitle": "✏️ Edit subject",
  "trackModal.save": "Save",
  "trackModal.saved": "Saved \"{{name}}\".",
  "trackModal.folderPick": "+ Pick folder",
  "trackModal.folderFilter": "Filter folders…",
  "trackModal.folderEmpty": "No folders in this vault yet. Type a path below.",
  "trackModal.folderMore": "… +{{count}} more — type to narrow the list",
  "trackModal.folderMissing": "Not in the vault yet — it will be picked up once you create it: {{paths}}",
  "trackModal.queuePick": "+ Pick note",
  "trackModal.queueFilter": "Filter notes…",
  "trackModal.queueEmpty": "No Markdown notes in this vault yet. Type a path below.",
  "trackModal.queueMore": "… +{{count}} more — type to narrow the list",
  "trackModal.queueMissing": "This study plan note isn't in the vault yet — it will link up once you create it: {{path}}",
  "settings.subjects.edit": "Edit",
  "settings.subjects.exampleName": "Create example folder",
  "settings.subjects.exampleDesc": "Create 3 math example notes, a study plan and a how-to guide to try ReviewFlow in 10 seconds.\nWhen you're done, just delete the folder.",
  "settings.subjects.exampleButton": "Create example folder",
  "onboarding.tryExample": "Try it with an example folder",
  "onboarding.tryExampleHint": "'ReviewFlow Example Math' gets 3 real practice notes and a study plan.\nWhen you're done, just delete the folder!",
  "notice.exampleExists": "The example folder already exists: {{folder}} · Existing files were left untouched.",
  "notice.exampleReady": "Created {{count}} files in \"{{folder}}\" and added the subject. Today's reviews are ready.",
  "notice.exampleFolderOnly": "Example folder created. Your existing subject was kept — the Free plan allows 1 subject.",
  "notice.exampleCreated": "Created {{count}} missing files in \"{{folder}}\".",
  "notice.exampleFailed": "Couldn't create the example folder: {{error}}",
  "example.folderName": "ReviewFlow Example Math",
  "example.trackName": "Math (Example)",
  "example.guideFile": "99_How To Use.md",
  "example.guideBody": "# 🧭 How to use\n\n> [!info] Guide\n> This folder is a small math example for trying ReviewFlow in 10 seconds.\n\n---\n\n## 📋 Files in this folder\n\n- **1. Addition · 2. Subtraction · 3. Multiplication** — example notes studied 7, 3 and 1 days ago. Today's reviews show up right away.\n- **00_Study Plan.md** — what to study next (4–6). Press '+ Start today's lesson' and the top item becomes today's note.\n- **99_How To Use.md** — this guide. Notes starting with `00_` or `99_` never appear in reviews.\n\n---\n\n## 🚀 When you're done\n\nDelete the whole 'ReviewFlow Example Math' folder and remove 'Math (Example)' in Settings → Subjects.",
  "example.note1.title": "1. Addition",
  "example.note1.body": "📅 {{date}}\n\n# 📘 1. Addition\n\n> [!info] Example note\n> A note studied 7 days ago.\n> It comes back today as your **day 7 review**.\n\n---\n\n## 📝 What I learned\n\n- 2 + 3 = 5\n- 4 + 5 = 9\n\n---\n\n## ✅ Still fuzzy\n\n- [ ] Solve 3 addition problems",
  "example.note2.title": "2. Subtraction",
  "example.note2.body": "📅 {{date}}\n\n# 📘 2. Subtraction\n\n> [!info] Example note\n> A note studied 3 days ago.\n> It comes back today as your **day 3 review**.\n\n---\n\n## 📝 What I learned\n\n- 7 - 3 = 4\n- 9 - 5 = 4\n\n---\n\n## ✅ Still fuzzy\n\n- [ ] Solve 3 subtraction problems",
  "example.note3.title": "3. Multiplication",
  "example.note3.body": "📅 {{date}}\n\n# 📘 3. Multiplication\n\n> [!info] Example note\n> A note studied yesterday.\n> It comes back today as your **day 1 review**.\n\n---\n\n## 📝 What I learned\n\n- 2 × 3 = 6\n- 3 × 4 = 12\n\n---\n\n## ✅ Still fuzzy\n\n- [ ] Memorize the 2 times table",
  "example.queueFile": "00_Study Plan.md",
  "example.queueHeading": "📋 Study Plan",
  "example.queueItem1": "- [ ] 4. Division Basics",
  "example.queueItem2": "- [ ] 5. Adding Big Numbers",
  "example.queueItem3": "- [ ] 6. Times Tables Review",
  "notice.undo": "Undo",
  "notice.taskUndone": "Undone — the task is back on your list.",
  "notice.taskUndoFailed": "Couldn't undo — the note may have changed.",
  "pro.ctaLaunch": "Upgrade to Pro (US$10)",
  "pro.price.regular": "Lifetime · US$15 (USD)",
  "pro.price.launch": "Lifetime · Launch price",
  "pro.price.until": "until Jan 31, 2027",
  "queue.defaultFile": "Study Plan.md",
  "queue.bulkAdd": "+ Add items",
  "queue.bulkAddTooltip": "Add several study plan items at once",
  "queue.noQueue": "No study plan note yet. Press '+ Add items' to create one right now.",
  "queue.bulkAdded": "Added {{count}} items to the study plan.",
  "queue.fileCreated": "Created the study plan note: {{path}}",
  "queue.autoNote": "> [!info] How to use\n> Write down what you'll study next here.\n> Press **+ Start today's lesson** in the ReviewFlow right panel and today's note is created for you.",
  "bulkQueue.title": "➕ Add study plan items",
  "bulkQueue.desc": "Paste a syllabus, a book's table of contents, or a list from ChatGPT — one item per line.\nNumbers and bullets (-, •, 1.) are cleaned up automatically.",
  "bulkQueue.placeholder": "1. Addition and subtraction\n• Multiplication and division\nFractions and decimals",
  "bulkQueue.previewCount": "{{count}} items will be added",
  "bulkQueue.previewEmpty": "Nothing to add yet. Type one item per line above.",
  "bulkQueue.previewMore": "… and {{count}} more",
  "bulkQueue.add": "Add",
  "bulkQueue.cancel": "Cancel",
  "trackModal.autoQueue.name": "Create the study plan note automatically",
  "trackModal.autoQueue.desc": "Leave the path blank and turn this on: ReviewFlow creates 'Study Plan.md' inside this folder and links it automatically.",
  "example.queueCallout": "> [!info] Example guide\n> Write down what you'll study next here.\n> Press **+ Start today's lesson** in the ReviewFlow right panel and today's note is created for you.",
  "pro.price.usdNote": "(USD)",
  "undo.button": "↩ Undo",
  "undo.buttonCount": "↩ Undo ({{count}})",
  "undo.tooltip": "Last action: undo “{{label}}”",
  "undo.tooltipEmpty": "Nothing to undo",
  "undo.label.batchDone": "Complete {{label}}",
  "undo.label.batchUndone": "Uncheck {{label}}",
  "undo.label.snooze": "Move {{label}} to today",
  "undo.label.snoozeMany": "Move {{count}} overdue reviews to today",
  "undo.label.persistDone": "Mark {{count}} past reviews done",
  "undo.label.taskChecked": "Check “{{text}}”",
  "undo.label.taskCheckedPlain": "Check a task",
  "undo.label.startReview": "Start reviewing {{title}} today",
  "undo.label.exclude": "Exclude {{title}} from reviews",
  "undo.label.queueAdd": "Add {{count}} plan items",
  "notice.undoHint": " · undo from ↩ at the top",
  "notice.undone": "Undone: {{label}}",
  "notice.undoFailed": "Couldn't undo — the note may have changed.",
  "notice.highlightPro": "Note title highlighter is a Pro feature.",
  "langSelect.title": "🌐 Language",
  "langSelect.desc": "Choose the language for ReviewFlow.\nYou can change it anytime in Settings.",
  "langSelect.confirm": "Continue",
  "langSelect.krw": "₩ KRW",
  "langSelect.usd": "USD"
};

const JA_DICT = {
  "app.name": "ReviewFlow",
  "ribbon.tooltip": "ReviewFlow カレンダー",
  "cmd.open": "ReviewFlow カレンダーを開く",
  "cmd.addToday": "現在のノートを今日の復習として開始",
  "cmd.exclude": "現在のノートを復習から除外",
  "notice.addedToday": "「{{title}}」を今日（{{date}}）の復習に追加しました。",
  "notice.excluded": "「{{title}}」を復習から除外しました。",
  "notice.noActiveFile": "先にノートを開いてください。",
  "top.startToday": "今日から復習",
  "top.startTodayTooltip": "開いているノートを今日の復習に追加します（ファイル名に日付がなくても大丈夫）",
  "nav.prev": "前の月",
  "nav.next": "次の月",
  "nav.today": "今日",
  "tab.all": "すべて",
  "tab.add": "科目を追加",
  "tab.addLockPro": "科目を追加 · Pro",
  "panel.today": "今日",
  "panel.hideDone": "完了を隠す",
  "panel.showAll": "すべて表示",
  "panel.sectionToday": "📝 今日の復習",
  "panel.scope": "{{label}}（{{count}}）",
  "panel.scopeTrack": "{{track}} · {{label}}（{{count}}）",
  "panel.emptyNoReviews": "予定された復習はありません。",
  "panel.emptyAllDone": "この日の復習はすべて完了しました。",
  "panel.calendarEntryTooltip": "[{{track}}] {{label}} · {{step}} · ノート{{count}}件",
  "panel.more": "+{{count}}",
  "overdue.title": "⏳ 期限切れの復習（{{count}}）",
  "overdue.moveAll": "すべて今日へ",
  "overdue.moveAllPro": "すべて今日へ · Pro",
  "overdue.more": "他 {{count}}件あります",
  "sort.label": "並び順",
  "sort.dueDate": "復習日順",
  "sort.studyDate": "学習日順",
  "sort.title": "名前順",
  "sort.step": "ステップ順（D+）",
  "sort.count": "ノート数順",
  "sort.asc": "↑ 昇順",
  "sort.desc": "↓ 降順",
  "card.check": "{{label}} を完了にする",
  "card.openTooltip": "{{title}} を開く",
  "card.snooze": "今日へ",
  "card.snoozeTooltip": "この復習を今日に移動",
  "card.step": "D+{{n}}",
  "card.late": "{{n}}日超過",
  "badge.day0": "学習日",
  "notice.batchDone": "完了：{{label}}",
  "notice.batchUndone": "完了を取り消し：{{label}}",
  "notice.snoozed": "今日に移動しました：{{label}}",
  "notice.snoozedMany": "期限切れの復習 {{count}}件を今日に移動しました。",
  "notice.frontmatterFailed": "{{title}} のプロパティを更新できませんでした。",
  "notice.openFailed": "ノートを開けませんでした。",
  "notice.taskChecked": "元のノートにチェックを付けました。",
  "notice.taskCheckFailed": "チェック項目を更新できませんでした。ノートが変わった可能性があります。",
  "notice.renderError": "ReviewFlow の表示中に問題が発生しました。",
  "notice.renderErrorDetail": "ノートは安全です。ReviewFlow タブを閉じて開き直してください。",
  "notice.actionFailed": "処理を完了できませんでした：{{message}}",
  "notice.queuePro": "無料プランは進度リストの最初の{{limit}}件まで使えます。全体は Pro で解除できます。",
  "notice.weeklyPro": "週別の進捗は Pro 機能です。",
  "notice.bulkPro": "「すべて今日へ」は Pro 機能です。1件ずつ移動するか、Pro を解除してください。",
  "notice.sortPro": "期限切れの並び替えは Pro 機能です。",
  "notice.trackLimit": "無料プランは科目{{limit}}件までです。科目を増やすには Pro を解除してください。",
  "notice.pendingPro": "リアルタイムのタスク一覧は Pro 機能です。",
  "notice.autoDonePro": "基準日までの一括完了は Pro 機能です。",
  "notice.weeklySettingsPro": "週間目標の設定は Pro 機能です。",
  "notice.queueStarted": "「{{title}}」の今日の復習ノートを作成しました。",
  "notice.queueCreateFailed": "ノートを作成できませんでした：{{error}}",
  "notice.queueUpdateFailed": "ノートは作成しましたが、進度リストファイルを更新できませんでした。",
  "queue.next": "📋 {{track}} · 次の項目",
  "queue.weekly": "週別",
  "queue.open": "進度リストを開く",
  "queue.start": "+ 今日の項目を開始",
  "queue.complete": "進度リストの項目はすべて完了しました！",
  "queue.missing": "進度リストファイルが見つかりません：{{path}}",
  "queue.loading": "進度リストを読み込み中…",
  "queue.empty": "進度リストファイルにチェック項目がありません。",
  "queue.freeTrial": "無料体験 · 進度リスト {{used}}/{{limit}}件使用",
  "queue.freeTrialFull": "無料体験を使い切りました · 全体は Pro で",
  "queue.week": "今週（{{range}}）{{done}}/{{goal}}日",
  "queue.weekTooltip": "週別の進捗を開く",
  "pending.title": "✅ 残りのタスク（{{count}}）",
  "pending.check": "元のノートにチェックを付ける",
  "pending.open": "{{title}} を開く",
  "pending.locked": "リアルタイムのタスク一覧は Pro 機能です。",
  "pending.empty": "この科目のノートに未完了のチェック項目はありません。",
  "pending.loading": "ノートを確認中…",
  "pending.more": "他 {{count}}件",
  "free.history": "無料プランは直近{{days}}日の履歴のみ表示します · 古いノート{{count}}件は保管庫にそのままあります。",
  "free.historyCta": "Pro を解除",
  "badge.pro": "Pro",
  "badge.free": "Free",
  "weekly.title": "📊 {{track}} · 週別の進捗",
  "weekly.openQueue": "進度リストを開く",
  "weekly.summary": "全体 {{done}}/{{total}} 完了（{{pct}}%）",
  "weekly.empty": "進度リストに項目がありません。",
  "weekly.missing": "進度リストファイルが見つかりません：{{path}}",
  "weekly.week": "第{{n}}週",
  "weekly.inProgress": "進行中",
  "weekly.complete": "完了",
  "weekly.count": "{{done}}/{{total}}",
  "weekly.goal": "今週 {{done}}/{{goal}}日",
  "weekly.rangeSun": "日〜土",
  "weekly.rangeMon": "月〜日",
  "weekly.close": "閉じる",
  "weekly.targetNote": "週間目標 {{goal}}日",
  "trackModal.title": "➕ 科目を追加",
  "trackModal.name": "科目名",
  "trackModal.nameDesc": "科目の名前を決めてください。\n例：国語、英語、数学、社会、理科、NCS",
  "trackModal.namePlaceholder": "例：数学",
  "trackModal.folders": "この科目の勉強ノートをまとめるフォルダ（1行に1つ）",
  "trackModal.foldersDesc": "このフォルダ（サブフォルダ含む）の中のノートだけが復習に表示されます。\n日記のフォルダは外しておくと混ざりません。\n例：勉強/数学",
  "trackModal.foldersPlaceholder": "勉強/数学",
  "trackModal.queue": "進度リストノート（任意）",
  "trackModal.queueDesc": "これから学ぶ目次を進度リストノートにチェックリストとして書いておきます。\n「+ 今日の項目を開始」を押すと、上から順番に1日1つずつ今日のノートを作ります。\n例：- [ ] 4. わり算の基本",
  "trackModal.queuePlaceholder": "勉強/数学/進度リスト.md",
  "trackModal.color": "色",
  "trackModal.add": "科目を追加",
  "trackModal.cancel": "キャンセル",
  "trackModal.needName": "科目名を入力してください。",
  "trackModal.needFolder": "フォルダパスを1つ以上入力してください。",
  "trackModal.added": "科目「{{name}}」を追加しました。",
  "color.amber": "アンバー",
  "color.sand": "サンド",
  "color.sage": "セージ",
  "color.terracotta": "テラコッタ",
  "color.slate": "スレートブルー",
  "color.ochre": "オーカー",
  "color.clay": "クレイ",
  "color.moss": "モス",
  "confirm.title": "🗑️ 科目を削除しますか？",
  "confirm.deleteTrack": "ReviewFlow から「{{name}}」を外しますか？ノートファイルはそのままです。",
  "confirm.delete": "削除",
  "confirm.cancel": "キャンセル",
  "confirm.deleted": "「{{name}}」を外しました。",
  "onboarding.title": "ReviewFlow へようこそ",
  "onboarding.subtitle": "勉強したノートを 1 · 3 · 7 · 15 · 30 日後に自動でまた見返せるようにします。",
  "onboarding.step1.title": "📚 1. 科目をひとつ作る",
  "onboarding.step1.desc": "勉強ノートをまとめるフォルダをひとつ選ぶだけ（例：勉強/数学）。日付ごとに自動で整理されます。",
  "onboarding.step2.title": "🔔 2. 復習はおまかせ",
  "onboarding.step2.desc": "昨日・3日・7日・15日・30日前に見たノートが、今日やることに自動で出てきます。",
  "onboarding.step3.title": "📋 3. 進度リスト（任意）",
  "onboarding.step3.desc": "目次のチェックリスト（例：1. たし算、2. ひき算…）をつないでおくと、1日1つずつ今日のノートを作ります。",
  "onboarding.addFirst": "+ 最初の科目を追加",
  "onboarding.freeNote": "無料プラン：科目1件・直近14日の履歴・進度リストの最初の3件。\n日付のないノートは作成日で自動認識します。",
  "settings.title": "ReviewFlow 設定",
  "settings.lang.heading": "🌐 言語と表示",
  "settings.lang.name": "言語",
  "settings.lang.desc": "自動は Obsidian の表示言語に合わせます。",
  "settings.lang.auto": "自動（Obsidian の言語）",
  "settings.badge.name": "日付バッジ形式",
  "settings.badge.desc": "カレンダーのマスと復習カードに表示する日付ラベルの形式。",
  "settings.badge.dot-keyword": "12.22 · キーワード（既定）",
  "settings.badge.slash-year": "26/12/22",
  "settings.badge.dot-weekday": "12.22 火（曜日）",
  "settings.badge.slash-step": "12/22 · D+7",
  "settings.schedule.heading": "⏰ 復習スケジュール",
  "settings.intervals.name": "復習間隔（日）",
  "settings.intervals.desc": "カンマ区切りで入力。\n既定値：1,3,7,15,30",
  "settings.intervals.invalid": "有効な日数がありません。1,3,7,15,30 のように 1 以上の数字をカンマ区切りで入力してください。（現在の値はそのまま保持されます）",
  "settings.showDay.name": "0日目（学習日）も表示",
  "settings.showDay.desc": "学習した当日にも同じ日の復習をもう1件追加します。",
  "settings.maxCell.name": "カレンダー1マスの最大表示数",
  "settings.maxCell.desc": "超えた分は +N にまとめます（1〜12）。",
  "settings.hideDone.name": "完了したカードを隠す",
  "settings.hideDone.desc": "右パネルでチェック済みのまとまりを隠します。",
  "settings.fallbackCtime.name": "日付がないノートは作成日を使用（既定オン）",
  "settings.fallbackCtime.desc": "ファイル名にもプロパティにも日付がなくてもカレンダーに表示されます。\nオフにすると日付を明示したノートだけを集めます。",
  "settings.subjects.heading": "📚 科目",
  "settings.subjects.usageFree": "{{count}}件設定済み · 無料プランは最初の科目のみ使用",
  "settings.subjects.usagePro": "{{count}}件設定済み · Pro プラン：無制限",
  "settings.subjects.add": "+ 科目を追加",
  "settings.subjects.delete": "削除",
  "settings.subjects.foldersNone": "フォルダ未指定",
  "settings.subjects.queue": "進度リスト：{{path}}",
  "settings.subjects.limit": "無料プランは科目1件までです。増やすには Pro を解除してください。",
  "settings.history.heading": "🗂️ 履歴と完了",
  "settings.startFrom.name": "この日から復習を表示",
  "settings.startFrom.desc": "YYYY-MM-DD。\n空欄ですべて表示します。",
  "settings.startFrom.placeholder": "2026-01-01",
  "settings.autoDone.name": "この日までの復習を完了として扱う（Pro）",
  "settings.autoDone.desc": "YYYY-MM-DD。\nノートは変更しない基準線です。",
  "settings.persist.name": "完了をノートのプロパティに保存",
  "settings.persist.desc": "基準日までの完了ステップを各ノートの review_done プロパティに書き込みます。（Pro）",
  "settings.persist.button": "ノートに保存",
  "settings.persist.needDate": "先に基準日を YYYY-MM-DD で入力してください。",
  "settings.persist.done": "完了 {{count}}件をノートのプロパティに保存しました。",
  "settings.weekly.heading": "🎯 週間目標",
  "settings.weekStart.name": "週の始まり（Pro）",
  "settings.weekStart.sun": "日曜日（日〜土）",
  "settings.weekStart.mon": "月曜日（月〜日）",
  "settings.weeklyGoal.name": "週間目標の日数（Pro）",
  "settings.weeklyGoal.desc": "進捗カウンターに使う週あたりの目標学習日数（1〜7）。",
  "settings.highlight.heading": "🖍️ 新しいノートの見出しマーカー",
  "settings.highlight.major": "大項目の色（Pro）",
  "settings.highlight.majorDesc": "Obsidian 標準対応・別のプラグインは不要。\n例：#F2C97DA6 · 空欄で無効。",
  "settings.highlight.minor": "小項目の色（Pro）",
  "settings.highlight.minorDesc": "16進カラー。\n例：#E6A23CA6 · 空欄で無効。",
  "settings.highlight.placeholder": "#F2C97DA6",
  "settings.proHint": "Pro 機能です。",
  "settings.license.heading": "🔑 ライセンス",
  "settings.license.free": "現在のプラン：Free",
  "settings.license.pro": "現在のプラン：Pro — ありがとうございます！",
  "settings.license.keyName": "ライセンスキー",
  "settings.license.keyDesc": "買い切りライセンス — 通常 US$15（発売記念価格 US$10、2027年1月31日まで）。\nGumroad のレシートにあるライセンスキー（XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX）を貼り付けてください。",
  "settings.license.placeholder": "XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX",
  "settings.license.activate": "登録",
  "settings.license.deactivate": "解除",
  "settings.license.reverify": "再確認",
  "settings.license.freeNote": "無料プランは科目1件・直近14日の履歴・進度リストの最初の3件まで使えます。Pro にアップグレードすると、科目無制限・全期間の復習履歴・進度リストは無制限・週別の進捗・リアルタイムのタスク一覧がすべて使えます。",
  "settings.license.devNote": "キーは登録・再確認を押したときだけ Gumroad のライセンス API（api.gumroad.com）に送信されます。\nお問い合わせ：hyolabs.official@outlook.com",
  "settings.license.verifiedAt": "Gumroad 確認日 {{date}} · 確認済みのキーはオフラインでも Pro を維持します。",
  "settings.feedback.name": "💬 バグ報告・フィードバック",
  "settings.feedback.desc": "不具合や気になる点をメールでお知らせください。\n再現手順があると助かります。",
  "settings.feedback.button": "バグ報告メールを送る",
  "notice.settingsLoadFailed": "保存された設定を読めなかったため、既定値で開始します。",
  "notice.settingsSaveFailed": "ReviewFlow の設定を保存できませんでした。",
  "notice.keyFormat": "キーの形式が正しくありません。Gumroad のライセンスキー（XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX）を入力してください。",
  "notice.keyInvalid": "このライセンスキーは無効です。",
  "notice.keyActivated": "Pro を解除しました — ありがとうございます！",
  "notice.keyReverified": "ライセンスを再確認しました。Pro を維持します。",
  "notice.keyDeactivated": "ライセンスを解除しました。Free プランに戻ります。",
  "notice.licenseRemoteError": "キーをオンラインで確認できませんでした。接続を確認して、もう一度お試しください。",
  "note.todayTasks": "今日のタスク",
  "note.memo": "間違い・要点メモ",
  "note.defaultTask1": "要点をまとめる",
  "note.defaultTask2": "問題を解く",
  "note.defaultTask3": "間違いを確認する",
  "error.title": "⚠️ ReviewFlow が画面を描画できませんでした",
  "error.body": "ノートは安全です。ReviewFlow タブを閉じて開き直してください。",
  "weekday.sun": "日",
  "weekday.mon": "月",
  "weekday.tue": "火",
  "weekday.wed": "水",
  "weekday.thu": "木",
  "weekday.fri": "金",
  "weekday.sat": "土",
  "pro.badge": "★ Pro",
  "pro.badgeTooltip": "ReviewFlow Pro — アップグレードのご案内",
  "pro.cta": "Pro にアップグレード（US$15）",
  "pro.modal.title": "✨ ReviewFlow Pro の機能",
  "pro.modal.limitTitle": "✨ Pro の機能です",
  "pro.modal.subtitle": "無料の機能はそのまま、Pro でさらに使えるようになります。",
  "pro.modal.benefit1": "科目は無制限 — 好きなだけ科目タブを追加",
  "pro.modal.benefit2": "全期間の復習履歴を見る（無料は直近14日まで表示）",
  "pro.modal.benefit3": "進度リストは無制限 — 無料は3件まで",
  "pro.modal.benefit4": "遅れた復習をまとめて今日へ · 並べ替え5種類",
  "pro.modal.benefit5": "週別の進捗表 · ノートごとの未完了タスクを1か所にまとめてチェック",
  "pro.modal.benefit6": "ノートの見出しマーカー（別のプラグイン不要） · 過去の復習をまとめて完了",
  "pro.modal.close": "今はしない",
  "pro.modal.note": "お支払い後に届くライセンスキーを 設定 → ライセンス に貼り付けると有効になります。",
  "settings.plan.heading": "💳 プラン",
  "settings.plan.freeTitle": "現在は Free プランです",
  "settings.plan.freeDesc": "Pro 機能：科目無制限 · 全期間の復習履歴 · 進度リストは無制限 · 遅れた復習をまとめて今日へ · 週別の進捗 · 見出しマーカー",
  "settings.plan.proTitle": "Pro プランをご利用中です",
  "settings.plan.proDesc": "Pro のすべての機能が有効です。ありがとうございます！",
  "settings.plan.priceNote": "Gumroad・Latpeed 決済",
  "settings.feedback.emailLabel": "サポートメール",
  "settings.feedback.copy": "コピー",
  "notice.emailCopied": "メールアドレスをコピーしました：{{email}}",
  "notice.emailCopyFailed": "自動でコピーできませんでした。選択してコピーしてください：{{email}}",
  "trackModal.editTitle": "✏️ 科目を編集",
  "trackModal.save": "保存",
  "trackModal.saved": "「{{name}}」科目を保存しました。",
  "trackModal.folderPick": "+ フォルダを選択",
  "trackModal.folderFilter": "フォルダを検索…",
  "trackModal.folderEmpty": "ボルトにフォルダがまだありません。下に直接入力してください。",
  "trackModal.folderMore": "… 他 {{count}} 件 — 検索して絞り込めます",
  "trackModal.folderMissing": "フォルダがまだボルトにありません — 後で作っても自動で認識されます: {{paths}}",
  "trackModal.queuePick": "+ ノートを選択",
  "trackModal.queueFilter": "ノートを検索…",
  "trackModal.queueEmpty": "ボルトに Markdown ノートがまだありません。パスを直接入力してください。",
  "trackModal.queueMore": "… 他 {{count}} 件 — 検索して絞り込めます",
  "trackModal.queueMissing": "進度リストノートがまだボルトにありません — 後で作っても自動でリンクされます: {{path}}",
  "settings.subjects.edit": "編集",
  "settings.subjects.exampleName": "サンプルフォルダを作成",
  "settings.subjects.exampleDesc": "数学のサンプルノート3件と進度リスト、使い方ガイドを作って、ReviewFlowを10秒で体験できます。\n見終わったらフォルダごと削除するだけです。",
  "settings.subjects.exampleButton": "サンプルフォルダを作成",
  "onboarding.tryExample": "サンプルフォルダで試してみる",
  "onboarding.tryExampleHint": "「ReviewFlow 例 数学」フォルダに本物の勉強ノート3件と進度リストを作ります。\n見終わったらフォルダごと削除するだけ！",
  "notice.exampleExists": "サンプルフォルダはすでにあります: {{folder}} · 既存のファイルはそのままです。",
  "notice.exampleReady": "サンプルフォルダ「{{folder}}」にファイル{{count}}件を作成し、科目を追加しました。今日の復習がすぐに始まります。",
  "notice.exampleFolderOnly": "サンプルフォルダだけを作成しました。既存の科目はそのままです — 無料プランは科目1件まで使えます。",
  "notice.exampleCreated": "サンプルフォルダ「{{folder}}」に不足していたファイル{{count}}件を作成しました。",
  "notice.exampleFailed": "サンプルフォルダを作成できませんでした: {{error}}",
  "example.folderName": "ReviewFlow 例 数学",
  "example.trackName": "数学 (例)",
  "example.guideFile": "99_使い方ガイド.md",
  "example.guideBody": "# 🧭 使い方ガイド\n\n> [!info] ご案内\n> このフォルダは、ReviewFlow を10秒で試せるように作った数学の例です。\n\n---\n\n## 📋 このフォルダの中身\n\n- **1. たし算 · 2. ひき算 · 3. かけ算** — 7日・3日・1日前に勉強した想定の例のノートです。今日の復習にすぐ出てきます。\n- **00_進度リスト.md** — これから勉強する目次（4〜6）です。「+ 今日の項目を開始」を押すと、上から1日1つずつ今日のノートが作られます。\n- **99_使い方ガイド.md** — このガイドです。`00_`・`99_` で始まるノートは復習に出てきません。\n\n---\n\n## 🚀 見終わったら\n\n「ReviewFlow 例 数学」フォルダをまるごと削除し、設定 → 科目 から「数学 (例)」を削除すれば終わりです。",
  "example.note1.title": "1. たし算",
  "example.note1.body": "📅 {{date}}\n\n# 📘 1. たし算\n\n> [!info] 例のご案内\n> 7日前に勉強した例のノートです。\n> 今日、**7日目の復習**に出てきます。\n\n---\n\n## 📝 学んだこと\n\n- 2 + 3 = 5\n- 4 + 5 = 9\n\n---\n\n## ✅ まだ迷うところ\n\n- [ ] たし算を3問解く",
  "example.note2.title": "2. ひき算",
  "example.note2.body": "📅 {{date}}\n\n# 📘 2. ひき算\n\n> [!info] 例のご案内\n> 3日前に勉強した例のノートです。\n> 今日、**3日目の復習**に出てきます。\n\n---\n\n## 📝 学んだこと\n\n- 7 - 3 = 4\n- 9 - 5 = 4\n\n---\n\n## ✅ まだ迷うところ\n\n- [ ] ひき算を3問解く",
  "example.note3.title": "3. かけ算",
  "example.note3.body": "📅 {{date}}\n\n# 📘 3. かけ算\n\n> [!info] 例のご案内\n> 昨日勉強した例のノートです。\n> 今日、**1日目の復習**に出てきます。\n\n---\n\n## 📝 学んだこと\n\n- 2 × 3 = 6\n- 3 × 4 = 12\n\n---\n\n## ✅ まだ迷うところ\n\n- [ ] 九九の2のだんを覚える",
  "example.queueFile": "00_進度リスト.md",
  "example.queueHeading": "📋 進度リスト",
  "example.queueItem1": "- [ ] 4. わり算の基本",
  "example.queueItem2": "- [ ] 5. 大きな数のたし算",
  "example.queueItem3": "- [ ] 6. 九九の復習",
  "notice.undo": "元に戻す",
  "notice.taskUndone": "元に戻しました。",
  "notice.taskUndoFailed": "元に戻せませんでした。ノートが変わった可能性があります。",
  "pro.ctaLaunch": "Pro にアップグレード（US$10）",
  "pro.price.regular": "買い切り · US$15 (USD)",
  "pro.price.launch": "買い切り · 発売記念価格",
  "pro.price.until": "2027年1月31日まで",
  "queue.defaultFile": "進度リスト.md",
  "queue.bulkAdd": "+ 項目を追加",
  "queue.bulkAddTooltip": "進度リストに項目をまとめて追加",
  "queue.noQueue": "まだ進度リストノートがありません。「+ 項目を追加」ですぐに作れます。",
  "queue.bulkAdded": "進度リストに {{count}} 件の項目を追加しました。",
  "queue.fileCreated": "進度リストノートを作成しました：{{path}}",
  "queue.autoNote": "> [!info] 使い方\n> これから勉強する内容をここに書いておきます。\n> ReviewFlow 画面の右パネルで **+ 今日の項目を開始** を押すと、今日のノートが自動で作られます。",
  "bulkQueue.title": "➕ 進度項目を追加",
  "bulkQueue.desc": "目次や教材の構成、ChatGPT がまとめたリストを 1 行に 1 つずつ貼り付けてください。\n番号や箇条書き（-, •, 1.）は自動で整います。",
  "bulkQueue.placeholder": "1. たし算とひき算\n• かけ算とわり算\n分数と小数",
  "bulkQueue.previewCount": "合計 {{count}} 件を追加します",
  "bulkQueue.previewEmpty": "追加する項目がありません。上に1行に1つずつ入力してください。",
  "bulkQueue.previewMore": "… 他 {{count}} 件",
  "bulkQueue.add": "追加",
  "bulkQueue.cancel": "キャンセル",
  "trackModal.autoQueue.name": "進度リストノートを自動作成",
  "trackModal.autoQueue.desc": "空欄のままオンにすると、このフォルダの中に「進度リスト.md」を自動作成してつなぎます。",
  "example.queueCallout": "> [!info] 例のご案内\n> これから勉強する内容をここに書いておきます。\n> ReviewFlow 画面の右パネルで **+ 今日の項目を開始** を押すと、今日のノートが自動で作られます。",
  "pro.price.usdNote": "(USD)",
  "undo.button": "↩ 元に戻す",
  "undo.buttonCount": "↩ 元に戻す ({{count}})",
  "undo.tooltip": "最後の操作: 「{{label}}」を元に戻す",
  "undo.tooltipEmpty": "元に戻す操作はありません",
  "undo.label.batchDone": "{{label}} を完了",
  "undo.label.batchUndone": "{{label}} の完了を取り消し",
  "undo.label.snooze": "{{label}} を今日に移動",
  "undo.label.snoozeMany": "遅れた復習 {{count}}件を今日に移動",
  "undo.label.persistDone": "過去の復習 {{count}}件を完了にする",
  "undo.label.taskChecked": "「{{text}}」をチェック",
  "undo.label.taskCheckedPlain": "タスクをチェック",
  "undo.label.startReview": "{{title}} を今日から復習",
  "undo.label.exclude": "{{title}} を復習から除外",
  "undo.label.queueAdd": "進度を {{count}}件追加",
  "notice.undoHint": " · 上の ↩ で元に戻せます",
  "notice.undone": "元に戻しました: {{label}}",
  "notice.undoFailed": "元に戻せませんでした。ノートが変わったか確認してください。",
  "notice.highlightPro": "ノート見出しマーカーは Pro の機能です。",
  "langSelect.title": "🌐 言語",
  "langSelect.desc": "ReviewFlow で使う言語を選んでください。\n設定からいつでも変更できます。",
  "langSelect.confirm": "この言語で始める",
  "langSelect.krw": "₩ KRW",
  "langSelect.usd": "USD"
};

const ZH_CN_DICT = {
  "app.name": "ReviewFlow",
  "ribbon.tooltip": "ReviewFlow 日历",
  "cmd.open": "打开 ReviewFlow 日历",
  "cmd.addToday": "从今天开始复习当前笔记",
  "cmd.exclude": "将当前笔记排除在复习之外",
  "notice.addedToday": "已将「{{title}}」加入今天（{{date}}）的复习。",
  "notice.excluded": "已将「{{title}}」排除在复习之外。",
  "notice.noActiveFile": "请先打开一篇笔记。",
  "top.startToday": "今天开始复习",
  "top.startTodayTooltip": "把当前打开的笔记加入今天的复习（文件名不需要日期）",
  "nav.prev": "上个月",
  "nav.next": "下个月",
  "nav.today": "今天",
  "tab.all": "全部",
  "tab.add": "添加科目",
  "tab.addLockPro": "添加科目 · Pro",
  "panel.today": "今天",
  "panel.hideDone": "隐藏已完成",
  "panel.showAll": "显示全部",
  "panel.sectionToday": "📝 今日复习",
  "panel.scope": "{{label}}（{{count}}）",
  "panel.scopeTrack": "{{track}} · {{label}}（{{count}}）",
  "panel.emptyNoReviews": "没有安排好的复习。",
  "panel.emptyAllDone": "这一天的复习都完成了。",
  "panel.calendarEntryTooltip": "[{{track}}] {{label}} · {{step}} · 笔记 {{count}} 篇",
  "panel.more": "+{{count}}",
  "overdue.title": "⏳ 逾期复习（{{count}}）",
  "overdue.moveAll": "全部移到今天",
  "overdue.moveAllPro": "全部移到今天 · Pro",
  "overdue.more": "还有 {{count}} 项",
  "sort.label": "排序",
  "sort.dueDate": "按复习日",
  "sort.studyDate": "按学习日",
  "sort.title": "按名称",
  "sort.step": "按阶段（D+）",
  "sort.count": "按笔记数",
  "sort.asc": "↑ 升序",
  "sort.desc": "↓ 降序",
  "card.check": "将 {{label}} 标记为完成",
  "card.openTooltip": "打开 {{title}}",
  "card.snooze": "今天",
  "card.snoozeTooltip": "把这条复习移到今天",
  "card.step": "D+{{n}}",
  "card.late": "逾期 {{n}} 天",
  "badge.day0": "学习日",
  "notice.batchDone": "已完成：{{label}}",
  "notice.batchUndone": "已取消完成：{{label}}",
  "notice.snoozed": "已移到今天：{{label}}",
  "notice.snoozedMany": "已将 {{count}} 条逾期复习移到今天。",
  "notice.frontmatterFailed": "无法更新 {{title}} 的笔记属性。",
  "notice.openFailed": "无法打开这篇笔记。",
  "notice.taskChecked": "已在原笔记中勾选完成。",
  "notice.taskCheckFailed": "无法更新这条勾选项，笔记可能已被修改。",
  "notice.renderError": "ReviewFlow 在绘制界面时出现问题。",
  "notice.renderErrorDetail": "你的笔记是安全的。请关闭并重新打开 ReviewFlow 标签页。",
  "notice.actionFailed": "操作未完成：{{message}}",
  "notice.queuePro": "免费版可使用进度列表前 {{limit}} 项。解锁 Pro 使用完整进度列表。",
  "notice.weeklyPro": "每周进度是 Pro 功能。",
  "notice.bulkPro": "「全部移到今天」是 Pro 功能。可以逐条移到今天，或解锁 Pro。",
  "notice.sortPro": "逾期排序是 Pro 功能。",
  "notice.trackLimit": "免费版最多 {{limit}} 个科目。解锁 Pro 可添加更多科目。",
  "notice.pendingPro": "实时任务清单是 Pro 功能。",
  "notice.autoDonePro": "按日期批量完成是 Pro 功能。",
  "notice.weeklySettingsPro": "每周目标设置是 Pro 功能。",
  "notice.queueStarted": "已创建「{{title}}」的今日复习笔记。",
  "notice.queueCreateFailed": "无法创建笔记：{{error}}",
  "notice.queueUpdateFailed": "笔记已创建，但无法更新进度列表文件。",
  "queue.next": "📋 {{track}} · 下一项",
  "queue.weekly": "每周",
  "queue.open": "打开进度列表",
  "queue.start": "+ 开始今天的内容",
  "queue.complete": "进度列表中的项目已全部完成！",
  "queue.missing": "找不到进度列表文件：{{path}}",
  "queue.loading": "正在加载进度列表…",
  "queue.empty": "进度列表文件中没有勾选项目。",
  "queue.freeTrial": "免费试用 · 已用进度列表 {{used}}/{{limit}} 项",
  "queue.freeTrialFull": "免费试用已用完 · 解锁 Pro 使用完整进度列表",
  "queue.week": "本周（{{range}}）{{done}}/{{goal}} 天",
  "queue.weekTooltip": "打开每周进度",
  "pending.title": "✅ 未完成任务（{{count}}）",
  "pending.check": "在原笔记中勾选完成",
  "pending.open": "打开 {{title}}",
  "pending.locked": "实时任务清单是 Pro 功能。",
  "pending.empty": "这个科目的笔记里没有未勾选的事项。",
  "pending.loading": "正在扫描笔记…",
  "pending.more": "还有 {{count}} 项",
  "free.history": "免费版只显示最近 {{days}} 天的记录 · 较旧的 {{count}} 篇笔记仍保留在你的库中。",
  "free.historyCta": "解锁 Pro",
  "badge.pro": "Pro",
  "badge.free": "Free",
  "weekly.title": "📊 {{track}} · 每周进度",
  "weekly.openQueue": "打开进度列表",
  "weekly.summary": "共 {{done}}/{{total}} 完成（{{pct}}%）",
  "weekly.empty": "进度列表中还没有项目。",
  "weekly.missing": "找不到进度列表文件：{{path}}",
  "weekly.week": "第 {{n}} 周",
  "weekly.inProgress": "进行中",
  "weekly.complete": "完成",
  "weekly.count": "{{done}}/{{total}}",
  "weekly.goal": "本周 {{done}}/{{goal}} 天",
  "weekly.rangeSun": "周日–周六",
  "weekly.rangeMon": "周一–周日",
  "weekly.close": "关闭",
  "weekly.targetNote": "每周目标 {{goal}} 天",
  "trackModal.title": "➕ 添加科目",
  "trackModal.name": "科目名称",
  "trackModal.nameDesc": "给这个科目起个名字。\n例如：语文、英语、数学、社会、科学、NCS",
  "trackModal.namePlaceholder": "例如：数学",
  "trackModal.folders": "存放这个科目学习笔记的文件夹（每行一个）",
  "trackModal.foldersDesc": "只有这个文件夹（含子文件夹）里的笔记会出现在复习里。\n把日记文件夹排除在外，就不会混进来。\n例如：学习/数学",
  "trackModal.foldersPlaceholder": "学习/数学",
  "trackModal.queue": "进度列表笔记（可选）",
  "trackModal.queueDesc": "把接下来要学的目录写成勾选清单，记在进度列表笔记里。\n每次点「+ 开始今天的内容」，都会从上往下每天生成一篇今天的笔记。\n例如：- [ ] 4. 除法基础",
  "trackModal.queuePlaceholder": "学习/数学/进度列表.md",
  "trackModal.color": "颜色",
  "trackModal.add": "添加科目",
  "trackModal.cancel": "取消",
  "trackModal.needName": "请输入科目名称。",
  "trackModal.needFolder": "请至少输入一个文件夹路径。",
  "trackModal.added": "已添加科目「{{name}}」。",
  "color.amber": "琥珀",
  "color.sand": "沙色",
  "color.sage": "鼠尾草",
  "color.terracotta": "陶土",
  "color.slate": "石板蓝",
  "color.ochre": "赭石",
  "color.clay": "陶泥",
  "color.moss": "苔绿",
  "confirm.title": "🗑️ 删除科目？",
  "confirm.deleteTrack": "从 ReviewFlow 中移除「{{name}}」？你的笔记文件不会被改动。",
  "confirm.delete": "删除",
  "confirm.cancel": "取消",
  "confirm.deleted": "已移除「{{name}}」。",
  "onboarding.title": "欢迎使用 ReviewFlow",
  "onboarding.subtitle": "学过的笔记会在 1 · 3 · 7 · 15 · 30 天后自动提醒你再看一遍。",
  "onboarding.step1.title": "📚 1. 建一个科目",
  "onboarding.step1.desc": "只要选一个放学习笔记的文件夹（例如：学习/数学），就会按日期自动整理。",
  "onboarding.step2.title": "🔔 2. 自动提醒复习",
  "onboarding.step2.desc": "昨天、3 天、7 天、15 天、30 天前看过的笔记会自动出现在今天要做的事里。",
  "onboarding.step3.title": "📋 3. 进度列表（可选）",
  "onboarding.step3.desc": "接上一份目录勾选清单（例如：1. 加法、2. 减法……），每天会自动生成一篇今天的新笔记。",
  "onboarding.addFirst": "+ 添加第一个科目",
  "onboarding.freeNote": "免费版：1 个科目 · 最近 14 天记录 · 进度列表前 3 项。\n没有日期的笔记会自动使用创建日期。",
  "settings.title": "ReviewFlow 设置",
  "settings.lang.heading": "🌐 语言与显示",
  "settings.lang.name": "语言",
  "settings.lang.desc": "自动会跟随 Obsidian 的界面语言。",
  "settings.lang.auto": "自动（Obsidian 语言）",
  "settings.badge.name": "日期标签格式",
  "settings.badge.desc": "日历格和复习卡片中日期标签的显示方式。",
  "settings.badge.dot-keyword": "12.22 · 关键词（默认）",
  "settings.badge.slash-year": "26/12/22",
  "settings.badge.dot-weekday": "12.22 周二（星期）",
  "settings.badge.slash-step": "12/22 · D+7",
  "settings.schedule.heading": "⏰ 复习安排",
  "settings.intervals.name": "复习间隔（天）",
  "settings.intervals.desc": "用逗号分隔。\n默认：1,3,7,15,30",
  "settings.intervals.invalid": "没有有效的天数。请输入 1 以上的数字并用逗号分隔，例如 1,3,7,15,30。（当前设置保持不变）",
  "settings.showDay.name": "包含第 0 天（学习当天）",
  "settings.showDay.desc": "在学习当天再加一次同日复习。",
  "settings.maxCell.name": "每个日历格最多显示",
  "settings.maxCell.desc": "超出部分折叠为 +N（1–12）。",
  "settings.hideDone.name": "隐藏已完成的卡片",
  "settings.hideDone.desc": "在右侧面板隐藏已勾选的组。",
  "settings.fallbackCtime.name": "找不到日期时使用笔记创建日期（默认开启）",
  "settings.fallbackCtime.desc": "即使文件名和属性都没有日期，笔记也会显示在日历中。\n关闭后只收集明确带日期的笔记。",
  "settings.subjects.heading": "📚 科目",
  "settings.subjects.usageFree": "已设置 {{count}} 个 · 免费版只使用第一个科目",
  "settings.subjects.usagePro": "已设置 {{count}} 个 · Pro 版：无限制",
  "settings.subjects.add": "+ 添加科目",
  "settings.subjects.delete": "删除",
  "settings.subjects.foldersNone": "未设置文件夹",
  "settings.subjects.queue": "进度列表：{{path}}",
  "settings.subjects.limit": "免费版最多 1 个科目。解锁 Pro 可添加更多。",
  "settings.history.heading": "🗂️ 记录与完成",
  "settings.startFrom.name": "从这个日期开始显示复习",
  "settings.startFrom.desc": "YYYY-MM-DD。\n留空则显示全部。",
  "settings.startFrom.placeholder": "2026-01-01",
  "settings.autoDone.name": "将此日期及之前的复习视为已完成（Pro）",
  "settings.autoDone.desc": "YYYY-MM-DD。\n只是软截止线，不会修改笔记。",
  "settings.persist.name": "将完成状态写入笔记属性",
  "settings.persist.desc": "把截止日期之前的完成阶段写入各笔记的 review_done 属性。（Pro）",
  "settings.persist.button": "保存到笔记",
  "settings.persist.needDate": "请先输入截止日期（YYYY-MM-DD）。",
  "settings.persist.done": "已把 {{count}} 条完成记录保存到笔记属性。",
  "settings.weekly.heading": "🎯 每周目标",
  "settings.weekStart.name": "一周从哪天开始（Pro）",
  "settings.weekStart.sun": "周日（周日–周六）",
  "settings.weekStart.mon": "周一（周一–周日）",
  "settings.weeklyGoal.name": "每周目标天数（Pro）",
  "settings.weeklyGoal.desc": "进度计数中每周的目标学习天数（1–7）。",
  "settings.highlight.heading": "🖍️ 新笔记的标题高亮",
  "settings.highlight.major": "主要部分颜色（Pro）",
  "settings.highlight.majorDesc": "Obsidian 原生支持，无需另装插件。\n例如：#F2C97DA6 · 留空则关闭。",
  "settings.highlight.minor": "次要部分颜色（Pro）",
  "settings.highlight.minorDesc": "十六进制颜色。\n例如：#E6A23CA6 · 留空则关闭。",
  "settings.highlight.placeholder": "#F2C97DA6",
  "settings.proHint": "Pro 功能。",
  "settings.license.heading": "🔑 许可证",
  "settings.license.free": "当前方案：Free",
  "settings.license.pro": "当前方案：Pro — 谢谢！",
  "settings.license.keyName": "许可证密钥",
  "settings.license.keyDesc": "永久许可 — 原价 US$15（首发特价 US$10，截至 2027 年 1 月 31 日）。\n请粘贴 Gumroad 收据中的许可证密钥（XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX）。",
  "settings.license.placeholder": "XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX",
  "settings.license.activate": "激活",
  "settings.license.deactivate": "解除",
  "settings.license.reverify": "重新验证",
  "settings.license.freeNote": "免费版包含 1 个科目、最近 14 天记录和进度列表前 3 项。升级到 Pro 就能解锁科目无限、完整复习记录、进度列表无限、每周进度和实时任务清单。",
  "settings.license.devNote": "只有在点击激活或重新验证时，密钥才会发送到 Gumroad 的许可证 API（api.gumroad.com）。\n联系：hyolabs.official@outlook.com",
  "settings.license.verifiedAt": "Gumroad 验证日期 {{date}} · 已验证的密钥离线也能保持 Pro。",
  "settings.feedback.name": "💬 报告问题 / 发送反馈",
  "settings.feedback.desc": "请通过邮件告诉我们哪里不方便或出错了。\n附上复现步骤会很有帮助。",
  "settings.feedback.button": "发送问题报告邮件",
  "notice.settingsLoadFailed": "无法读取已保存的设置，已使用安全默认值。",
  "notice.settingsSaveFailed": "无法保存 ReviewFlow 设置。",
  "notice.keyFormat": "密钥格式不正确。Gumroad 许可证密钥的格式为 XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX。",
  "notice.keyInvalid": "此许可证密钥无效。",
  "notice.keyActivated": "已解锁 Pro — 谢谢！",
  "notice.keyReverified": "许可证已重新验证，Pro 保持有效。",
  "notice.keyDeactivated": "已解除许可证，回到 Free 方案。",
  "notice.licenseRemoteError": "无法在线验证密钥，请检查网络连接后再试一次。",
  "note.todayTasks": "今日任务",
  "note.memo": "错题与要点笔记",
  "note.defaultTask1": "整理核心内容",
  "note.defaultTask2": "做题练习",
  "note.defaultTask3": "检查错题",
  "error.title": "⚠️ ReviewFlow 无法绘制此视图",
  "error.body": "你的笔记是安全的。请关闭并重新打开 ReviewFlow 标签页。",
  "weekday.sun": "周日",
  "weekday.mon": "周一",
  "weekday.tue": "周二",
  "weekday.wed": "周三",
  "weekday.thu": "周四",
  "weekday.fri": "周五",
  "weekday.sat": "周六",
  "pro.badge": "★ Pro",
  "pro.badgeTooltip": "ReviewFlow Pro — 升级说明",
  "pro.cta": "升级到 Pro（US$15）",
  "pro.modal.title": "✨ ReviewFlow Pro 功能",
  "pro.modal.limitTitle": "✨ 这是 Pro 功能",
  "pro.modal.subtitle": "免费功能保持不变，Pro 解锁更多。",
  "pro.modal.benefit1": "科目无限 — 想添加多少科目标签都可以",
  "pro.modal.benefit2": "查看完整复习记录（免费版只显示最近 14 天）",
  "pro.modal.benefit3": "进度列表无限 — 免费版最多 3 项",
  "pro.modal.benefit4": "逾期复习一次移到今天 · 5 种排序",
  "pro.modal.benefit5": "每周进度表 · 把各笔记里未完成的任务集中在一处勾选",
  "pro.modal.benefit6": "笔记标题高亮（无需另装插件） · 一次完成过去的复习",
  "pro.modal.close": "以后再说",
  "pro.modal.note": "付款后收到的许可证密钥，粘贴到 设置 → 许可证 即可启用。",
  "settings.plan.heading": "💳 方案",
  "settings.plan.freeTitle": "你正在使用免费版",
  "settings.plan.freeDesc": "Pro 功能：科目无限 · 完整复习记录 · 进度列表无限 · 逾期复习一次移到今天 · 每周进度 · 标题高亮",
  "settings.plan.proTitle": "你正在使用 Pro",
  "settings.plan.proDesc": "所有 Pro 功能已解锁，感谢支持！",
  "settings.plan.priceNote": "Gumroad · Latpeed 结算",
  "settings.feedback.emailLabel": "支持邮箱",
  "settings.feedback.copy": "复制",
  "notice.emailCopied": "已复制邮箱地址：{{email}}",
  "notice.emailCopyFailed": "无法自动复制，请手动选择并复制：{{email}}",
  "trackModal.editTitle": "✏️ 编辑科目",
  "trackModal.save": "保存",
  "trackModal.saved": "已保存“{{name}}”科目。",
  "trackModal.folderPick": "+ 选择文件夹",
  "trackModal.folderFilter": "搜索文件夹…",
  "trackModal.folderEmpty": "库里还没有文件夹。请在下方直接输入。",
  "trackModal.folderMore": "… 还有 {{count}} 个 — 输入关键词可缩小范围",
  "trackModal.folderMissing": "这个文件夹还不在库里 — 之后创建也会自动识别：{{paths}}",
  "trackModal.queuePick": "+ 选择笔记",
  "trackModal.queueFilter": "搜索笔记…",
  "trackModal.queueEmpty": "库里还没有 Markdown 笔记。请直接输入路径。",
  "trackModal.queueMore": "… 还有 {{count}} 个 — 输入关键词可缩小范围",
  "trackModal.queueMissing": "进度列表笔记还不在库里 — 之后创建也会自动关联：{{path}}",
  "settings.subjects.edit": "编辑",
  "settings.subjects.exampleName": "创建示例文件夹",
  "settings.subjects.exampleDesc": "生成 3 篇数学示例笔记、进度列表和使用说明，10 秒体验 ReviewFlow。\n看完后把整个文件夹删掉即可。",
  "settings.subjects.exampleButton": "创建示例文件夹",
  "onboarding.tryExample": "先用示例文件夹体验",
  "onboarding.tryExampleHint": "会在「ReviewFlow 示例 数学」文件夹里生成 3 篇真实的学习笔记和一份进度列表。\n看完把文件夹整个删掉就行！",
  "notice.exampleExists": "示例文件夹已经存在：{{folder}} · 原有文件没有动。",
  "notice.exampleReady": "已在“{{folder}}”创建 {{count}} 个文件并添加了科目。今天的复习马上开始。",
  "notice.exampleFolderOnly": "只创建了示例文件夹。原有科目保持不变 — 免费版只能使用 1 个科目。",
  "notice.exampleCreated": "在“{{folder}}”创建了缺少的 {{count}} 个文件。",
  "notice.exampleFailed": "创建示例文件夹失败：{{error}}",
  "example.folderName": "ReviewFlow 示例 数学",
  "example.trackName": "数学 (示例)",
  "example.guideFile": "99_使用说明.md",
  "example.guideBody": "# 🧭 使用说明\n\n> [!info] 说明\n> 这个文件夹是为了让你在 10 秒内体验 ReviewFlow 而准备的数学示例。\n\n---\n\n## 📋 文件夹里的内容\n\n- **1. 加法 · 2. 减法 · 3. 乘法** — 分别设定为 7 天、3 天、1 天前学过的示例笔记。今天的复习会立刻出现。\n- **00_进度列表.md** — 接下来要学的目录（4～6）。点「+ 开始今天的内容」，最上面一项会变成今天的笔记。\n- **99_使用说明.md** — 这份说明。以 `00_`、`99_` 开头的笔记不会出现在复习里。\n\n---\n\n## 🚀 看完以后\n\n把「ReviewFlow 示例 数学」文件夹整个删掉，再到 设置 → 科目 里删除「数学 (示例)」就结束了。",
  "example.note1.title": "1. 加法",
  "example.note1.body": "📅 {{date}}\n\n# 📘 1. 加法\n\n> [!info] 示例说明\n> 这是一篇 7 天前学过的示例笔记。\n> 今天会作为**第 7 天复习**自动出现。\n\n---\n\n## 📝 学到的内容\n\n- 2 + 3 = 5\n- 4 + 5 = 9\n\n---\n\n## ✅ 还不太熟的地方\n\n- [ ] 做 3 道加法题",
  "example.note2.title": "2. 减法",
  "example.note2.body": "📅 {{date}}\n\n# 📘 2. 减法\n\n> [!info] 示例说明\n> 这是一篇 3 天前学过的示例笔记。\n> 今天会作为**第 3 天复习**自动出现。\n\n---\n\n## 📝 学到的内容\n\n- 7 - 3 = 4\n- 9 - 5 = 4\n\n---\n\n## ✅ 还不太熟的地方\n\n- [ ] 做 3 道减法题",
  "example.note3.title": "3. 乘法",
  "example.note3.body": "📅 {{date}}\n\n# 📘 3. 乘法\n\n> [!info] 示例说明\n> 这是一篇昨天学过的示例笔记。\n> 今天会作为**第 1 天复习**自动出现。\n\n---\n\n## 📝 学到的内容\n\n- 2 × 3 = 6\n- 3 × 4 = 12\n\n---\n\n## ✅ 还不太熟的地方\n\n- [ ] 背 2 的乘法口诀",
  "example.queueFile": "00_进度列表.md",
  "example.queueHeading": "📋 进度列表",
  "example.queueItem1": "- [ ] 4. 除法基础",
  "example.queueItem2": "- [ ] 5. 大数加法",
  "example.queueItem3": "- [ ] 6. 乘法口诀复习",
  "notice.undo": "撤销",
  "notice.taskUndone": "已撤销，任务恢复原样。",
  "notice.taskUndoFailed": "无法撤销，笔记可能已被修改。",
  "pro.ctaLaunch": "升级到 Pro（US$10）",
  "pro.price.regular": "终身授权 · US$15 (USD)",
  "pro.price.launch": "终身授权 · 首发特价",
  "pro.price.until": "截至 2027 年 1 月 31 日",
  "queue.defaultFile": "进度列表.md",
  "queue.bulkAdd": "+ 添加条目",
  "queue.bulkAddTooltip": "一次向进度列表添加多个条目",
  "queue.noQueue": "还没有进度列表笔记。点「+ 添加条目」就能马上创建。",
  "queue.bulkAdded": "已向进度列表添加 {{count}} 个条目。",
  "queue.fileCreated": "已创建进度列表笔记：{{path}}",
  "queue.autoNote": "> [!info] 使用说明\n> 在这里写下接下来要学的内容。\n> 在 ReviewFlow 画面右侧面板点 **+ 开始今天的内容**，就会自动生成今天的笔记。",
  "bulkQueue.title": "➕ 添加进度条目",
  "bulkQueue.desc": "把大纲、教材目录或 ChatGPT 整理的清单复制后，每行一条粘贴进来。\n编号和项目符号（-, •, 1.）会自动清理。",
  "bulkQueue.placeholder": "1. 加法与减法\n• 乘法与除法\n分数与小数",
  "bulkQueue.previewCount": "将添加 {{count}} 个条目",
  "bulkQueue.previewEmpty": "还没有要添加的条目。请在上方每行输入一条。",
  "bulkQueue.previewMore": "… 还有 {{count}} 个",
  "bulkQueue.add": "添加",
  "bulkQueue.cancel": "取消",
  "trackModal.autoQueue.name": "自动创建进度列表笔记",
  "trackModal.autoQueue.desc": "路径留空并打开此项，会自动在这个文件夹里创建「进度列表.md」并关联。",
  "example.queueCallout": "> [!info] 示例说明\n> 在这里写下接下来要学的内容。\n> 在 ReviewFlow 画面右侧面板点 **+ 开始今天的内容**，就会自动生成今天的笔记。",
  "pro.price.usdNote": "(USD)",
  "undo.button": "↩ 撤销",
  "undo.buttonCount": "↩ 撤销 ({{count}})",
  "undo.tooltip": "上一步操作：撤销「{{label}}」",
  "undo.tooltipEmpty": "没有可撤销的操作",
  "undo.label.batchDone": "完成 {{label}}",
  "undo.label.batchUndone": "取消完成 {{label}}",
  "undo.label.snooze": "把 {{label}} 移到今天",
  "undo.label.snoozeMany": "把 {{count}} 条逾期复习移到今天",
  "undo.label.persistDone": "把过去 {{count}} 条复习标记为完成",
  "undo.label.taskChecked": "勾选「{{text}}」",
  "undo.label.taskCheckedPlain": "勾选任务",
  "undo.label.startReview": "从今天开始复习 {{title}}",
  "undo.label.exclude": "将 {{title}} 从复习中排除",
  "undo.label.queueAdd": "添加 {{count}} 条进度",
  "notice.undoHint": " · 可在顶部 ↩ 撤销",
  "notice.undone": "已撤销：{{label}}",
  "notice.undoFailed": "无法撤销，笔记可能已发生变化。",
  "notice.highlightPro": "笔记标题高亮是 Pro 功能。",
  "langSelect.title": "🌐 语言",
  "langSelect.desc": "请选择 ReviewFlow 使用的语言。\n之后可随时在设置中更改。",
  "langSelect.confirm": "使用此语言",
  "langSelect.krw": "₩ KRW",
  "langSelect.usd": "USD"
};

const ZH_TW_DICT = {
  "app.name": "ReviewFlow",
  "ribbon.tooltip": "ReviewFlow 行事曆",
  "cmd.open": "開啟 ReviewFlow 行事曆",
  "cmd.addToday": "從今天開始複習目前筆記",
  "cmd.exclude": "將目前筆記排除於複習之外",
  "notice.addedToday": "已將「{{title}}」加入今天（{{date}}）的複習。",
  "notice.excluded": "已將「{{title}}」排除於複習之外。",
  "notice.noActiveFile": "請先開啟一則筆記。",
  "top.startToday": "今天開始複習",
  "top.startTodayTooltip": "把目前開啟的筆記加入今天的複習（檔名不需要日期）",
  "nav.prev": "上個月",
  "nav.next": "下個月",
  "nav.today": "今天",
  "tab.all": "全部",
  "tab.add": "新增科目",
  "tab.addLockPro": "新增科目 · Pro",
  "panel.today": "今天",
  "panel.hideDone": "隱藏已完成",
  "panel.showAll": "顯示全部",
  "panel.sectionToday": "📝 今日複習",
  "panel.scope": "{{label}}（{{count}}）",
  "panel.scopeTrack": "{{track}} · {{label}}（{{count}}）",
  "panel.emptyNoReviews": "沒有排定的複習。",
  "panel.emptyAllDone": "這一天的複習都完成了。",
  "panel.calendarEntryTooltip": "[{{track}}] {{label}} · {{step}} · 筆記 {{count}} 篇",
  "panel.more": "+{{count}}",
  "overdue.title": "⏳ 逾期複習（{{count}}）",
  "overdue.moveAll": "全部移到今天",
  "overdue.moveAllPro": "全部移到今天 · Pro",
  "overdue.more": "還有 {{count}} 項",
  "sort.label": "排序",
  "sort.dueDate": "依複習日",
  "sort.studyDate": "依學習日",
  "sort.title": "依名稱",
  "sort.step": "依階段（D+）",
  "sort.count": "依筆記數",
  "sort.asc": "↑ 升冪",
  "sort.desc": "↓ 降冪",
  "card.check": "將 {{label}} 標記為完成",
  "card.openTooltip": "開啟 {{title}}",
  "card.snooze": "今天",
  "card.snoozeTooltip": "把這則複習移到今天",
  "card.step": "D+{{n}}",
  "card.late": "逾期 {{n}} 天",
  "badge.day0": "學習日",
  "notice.batchDone": "已完成：{{label}}",
  "notice.batchUndone": "已取消完成：{{label}}",
  "notice.snoozed": "已移到今天：{{label}}",
  "notice.snoozedMany": "已將 {{count}} 則逾期複習移到今天。",
  "notice.frontmatterFailed": "無法更新 {{title}} 的筆記屬性。",
  "notice.openFailed": "無法開啟這則筆記。",
  "notice.taskChecked": "已在原始筆記中勾選完成。",
  "notice.taskCheckFailed": "無法更新這條勾選項目，筆記可能已被修改。",
  "notice.renderError": "ReviewFlow 繪製畫面時發生問題。",
  "notice.renderErrorDetail": "你的筆記是安全的。請關閉再重新開啟 ReviewFlow 分頁。",
  "notice.actionFailed": "操作未完成：{{message}}",
  "notice.queuePro": "免費版可使用進度清單前 {{limit}} 項。解鎖 Pro 使用完整進度清單。",
  "notice.weeklyPro": "每週進度是 Pro 功能。",
  "notice.bulkPro": "「全部移到今天」是 Pro 功能。可以逐則移到今天，或解鎖 Pro。",
  "notice.sortPro": "逾期排序是 Pro 功能。",
  "notice.trackLimit": "免費版最多 {{limit}} 個科目。解鎖 Pro 可新增更多科目。",
  "notice.pendingPro": "即時任務清單是 Pro 功能。",
  "notice.autoDonePro": "依日期批次完成是 Pro 功能。",
  "notice.weeklySettingsPro": "每週目標設定是 Pro 功能。",
  "notice.queueStarted": "已建立「{{title}}」的今日複習筆記。",
  "notice.queueCreateFailed": "無法建立筆記：{{error}}",
  "notice.queueUpdateFailed": "筆記已建立，但無法更新進度清單檔案。",
  "queue.next": "📋 {{track}} · 下一項",
  "queue.weekly": "每週",
  "queue.open": "開啟進度清單",
  "queue.start": "+ 開始今天的內容",
  "queue.complete": "進度清單中的項目都已全部完成！",
  "queue.missing": "找不到進度清單檔案：{{path}}",
  "queue.loading": "正在載入進度清單…",
  "queue.empty": "進度清單檔案中沒有勾選項目。",
  "queue.freeTrial": "免費試用 · 已用進度清單 {{used}}/{{limit}} 項",
  "queue.freeTrialFull": "免費試用已用完 · 解鎖 Pro 使用完整進度清單",
  "queue.week": "本週（{{range}}）{{done}}/{{goal}} 天",
  "queue.weekTooltip": "開啟每週進度",
  "pending.title": "✅ 未完成任務（{{count}}）",
  "pending.check": "在原始筆記中勾選完成",
  "pending.open": "開啟 {{title}}",
  "pending.locked": "即時任務清單是 Pro 功能。",
  "pending.empty": "這個科目的筆記裡沒有未勾選的事項。",
  "pending.loading": "正在掃描筆記…",
  "pending.more": "還有 {{count}} 項",
  "free.history": "免費版只顯示最近 {{days}} 天的紀錄 · 較舊的 {{count}} 篇筆記仍保留在你的資料庫中。",
  "free.historyCta": "解鎖 Pro",
  "badge.pro": "Pro",
  "badge.free": "Free",
  "weekly.title": "📊 {{track}} · 每週進度",
  "weekly.openQueue": "開啟進度清單",
  "weekly.summary": "共 {{done}}/{{total}} 完成（{{pct}}%）",
  "weekly.empty": "進度清單中還沒有項目。",
  "weekly.missing": "找不到進度清單檔案：{{path}}",
  "weekly.week": "第 {{n}} 週",
  "weekly.inProgress": "進行中",
  "weekly.complete": "完成",
  "weekly.count": "{{done}}/{{total}}",
  "weekly.goal": "本週 {{done}}/{{goal}} 天",
  "weekly.rangeSun": "週日–週六",
  "weekly.rangeMon": "週一–週日",
  "weekly.close": "關閉",
  "weekly.targetNote": "每週目標 {{goal}} 天",
  "trackModal.title": "➕ 新增科目",
  "trackModal.name": "科目名稱",
  "trackModal.nameDesc": "替這個科目取個名字。\n例如：國文、英文、數學、社會、自然、NCS",
  "trackModal.namePlaceholder": "例如：數學",
  "trackModal.folders": "存放這個科目學習筆記的資料夾（每行一個）",
  "trackModal.foldersDesc": "只有這個資料夾（含子資料夾）裡的筆記會出現在複習裡。\n把日記資料夾排除在外，就不會混進來。\n例如：學習/數學",
  "trackModal.foldersPlaceholder": "學習/數學",
  "trackModal.queue": "進度清單筆記（選填）",
  "trackModal.queueDesc": "把接下來要學的目錄寫成勾選清單，記在進度清單筆記裡。\n每次按「+ 開始今天的內容」，都會由上往下每天產生一則今天的筆記。\n例如：- [ ] 4. 除法基礎",
  "trackModal.queuePlaceholder": "學習/數學/進度清單.md",
  "trackModal.color": "顏色",
  "trackModal.add": "新增科目",
  "trackModal.cancel": "取消",
  "trackModal.needName": "請輸入科目名稱。",
  "trackModal.needFolder": "請至少輸入一個資料夾路徑。",
  "trackModal.added": "已新增科目「{{name}}」。",
  "color.amber": "琥珀",
  "color.sand": "沙色",
  "color.sage": "鼠尾草",
  "color.terracotta": "陶土",
  "color.slate": "石板藍",
  "color.ochre": "赭石",
  "color.clay": "陶泥",
  "color.moss": "苔綠",
  "confirm.title": "🗑️ 刪除科目？",
  "confirm.deleteTrack": "從 ReviewFlow 移除「{{name}}」？你的筆記檔案不會被更動。",
  "confirm.delete": "刪除",
  "confirm.cancel": "取消",
  "confirm.deleted": "已移除「{{name}}」。",
  "onboarding.title": "歡迎使用 ReviewFlow",
  "onboarding.subtitle": "學過的筆記會在 1 · 3 · 7 · 15 · 30 天後自動提醒你再複習一遍。",
  "onboarding.step1.title": "📚 1. 建立一個科目",
  "onboarding.step1.desc": "只要選一個放學習筆記的資料夾（例如：學習/數學），就會依日期自動整理。",
  "onboarding.step2.title": "🔔 2. 自動提醒複習",
  "onboarding.step2.desc": "昨天、3 天、7 天、15 天、30 天前看過的筆記，會自動出現在今天要做的事裡。",
  "onboarding.step3.title": "📋 3. 進度清單（選填）",
  "onboarding.step3.desc": "接上一份目錄勾選清單（例如：1. 加法、2. 減法……），每天會自動產生一則今天的新筆記。",
  "onboarding.addFirst": "+ 新增第一個科目",
  "onboarding.freeNote": "免費版：1 個科目 · 最近 14 天紀錄 · 進度清單前 3 項。\n沒有日期的筆記會自動使用建立日期。",
  "settings.title": "ReviewFlow 設定",
  "settings.lang.heading": "🌐 語言與顯示",
  "settings.lang.name": "語言",
  "settings.lang.desc": "自動會跟隨 Obsidian 的介面語言。",
  "settings.lang.auto": "自動（Obsidian 語言）",
  "settings.badge.name": "日期標籤格式",
  "settings.badge.desc": "行事曆格與複習卡片中日期標籤的顯示方式。",
  "settings.badge.dot-keyword": "12.22 · 關鍵字（預設）",
  "settings.badge.slash-year": "26/12/22",
  "settings.badge.dot-weekday": "12.22 週二（星期）",
  "settings.badge.slash-step": "12/22 · D+7",
  "settings.schedule.heading": "⏰ 複習排程",
  "settings.intervals.name": "複習間隔（天）",
  "settings.intervals.desc": "以逗號分隔。\n預設：1,3,7,15,30",
  "settings.intervals.invalid": "沒有有效的天數。請輸入 1 以上的數字並以逗號分隔，例如 1,3,7,15,30。（目前設定保持不變）",
  "settings.showDay.name": "包含第 0 天（學習當天）",
  "settings.showDay.desc": "在學習當天再加一次同日複習。",
  "settings.maxCell.name": "每個行事曆格最多顯示",
  "settings.maxCell.desc": "超出部分收合成 +N（1–12）。",
  "settings.hideDone.name": "隱藏已完成的卡片",
  "settings.hideDone.desc": "在右側面板隱藏已勾選的組。",
  "settings.fallbackCtime.name": "找不到日期時使用筆記建立日期（預設開啟）",
  "settings.fallbackCtime.desc": "即使檔名和屬性都沒有日期，筆記也會顯示在行事曆中。\n關閉後只收集明確帶日期的筆記。",
  "settings.subjects.heading": "📚 科目",
  "settings.subjects.usageFree": "已設定 {{count}} 個 · 免費版只使用第一個科目",
  "settings.subjects.usagePro": "已設定 {{count}} 個 · Pro 版：無限制",
  "settings.subjects.add": "+ 新增科目",
  "settings.subjects.delete": "刪除",
  "settings.subjects.foldersNone": "未設定資料夾",
  "settings.subjects.queue": "進度清單：{{path}}",
  "settings.subjects.limit": "免費版最多 1 個科目。解鎖 Pro 可新增更多。",
  "settings.history.heading": "🗂️ 紀錄與完成",
  "settings.startFrom.name": "從這個日期開始顯示複習",
  "settings.startFrom.desc": "YYYY-MM-DD。\n留空則顯示全部。",
  "settings.startFrom.placeholder": "2026-01-01",
  "settings.autoDone.name": "將此日期及之前的複習視為已完成（Pro）",
  "settings.autoDone.desc": "YYYY-MM-DD。\n只是軟截止線，不會修改筆記。",
  "settings.persist.name": "將完成狀態寫入筆記屬性",
  "settings.persist.desc": "把截止日期之前的完成階段寫入各筆記的 review_done 屬性。（Pro）",
  "settings.persist.button": "儲存到筆記",
  "settings.persist.needDate": "請先輸入截止日期（YYYY-MM-DD）。",
  "settings.persist.done": "已把 {{count}} 筆完成紀錄儲存到筆記屬性。",
  "settings.weekly.heading": "🎯 每週目標",
  "settings.weekStart.name": "一週從哪天開始（Pro）",
  "settings.weekStart.sun": "週日（週日–週六）",
  "settings.weekStart.mon": "週一（週一–週日）",
  "settings.weeklyGoal.name": "每週目標天數（Pro）",
  "settings.weeklyGoal.desc": "進度計數中每週的目標學習天數（1–7）。",
  "settings.highlight.heading": "🖍️ 新筆記的標題螢光標記",
  "settings.highlight.major": "主要部分顏色（Pro）",
  "settings.highlight.majorDesc": "Obsidian 原生支援，不必另裝外掛。\n例如：#F2C97DA6 · 留空即關閉。",
  "settings.highlight.minor": "次要部分顏色（Pro）",
  "settings.highlight.minorDesc": "十六進位色。\n例如：#E6A23CA6 · 留空即關閉。",
  "settings.highlight.placeholder": "#F2C97DA6",
  "settings.proHint": "Pro 功能。",
  "settings.license.heading": "🔑 授權",
  "settings.license.free": "目前方案：Free",
  "settings.license.pro": "目前方案：Pro — 謝謝！",
  "settings.license.keyName": "授權金鑰",
  "settings.license.keyDesc": "永久授權 — 原價 US$15（首發特價 US$10，至 2027 年 1 月 31 日）。\n請貼上 Gumroad 收據中的授權金鑰（XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX）。",
  "settings.license.placeholder": "XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX",
  "settings.license.activate": "啟用",
  "settings.license.deactivate": "解除",
  "settings.license.reverify": "重新驗證",
  "settings.license.freeNote": "免費版包含 1 個科目、最近 14 天紀錄和進度清單前 3 項。升級到 Pro 就能解鎖科目無限、完整複習紀錄、進度清單無限、每週進度和即時任務清單。",
  "settings.license.devNote": "只有在按下啟用或重新驗證時，金鑰才會傳送到 Gumroad 的授權 API（api.gumroad.com）。\n聯絡：hyolabs.official@outlook.com",
  "settings.license.verifiedAt": "Gumroad 驗證日期 {{date}} · 已驗證的金鑰離線也能維持 Pro。",
  "settings.feedback.name": "💬 回報問題 / 傳送意見",
  "settings.feedback.desc": "請透過郵件告訴我們哪裡不方便或出錯了。\n附上重現步驟會很有幫助。",
  "settings.feedback.button": "傳送問題回報郵件",
  "notice.settingsLoadFailed": "無法讀取已儲存的設定，已使用安全的預設值。",
  "notice.settingsSaveFailed": "無法儲存 ReviewFlow 設定。",
  "notice.keyFormat": "金鑰格式不正確。Gumroad 授權金鑰的格式為 XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX。",
  "notice.keyInvalid": "此授權金鑰無效。",
  "notice.keyActivated": "已解鎖 Pro — 謝謝！",
  "notice.keyReverified": "授權金鑰已重新驗證，Pro 維持有效。",
  "notice.keyDeactivated": "已解除授權，回到 Free 方案。",
  "notice.licenseRemoteError": "無法線上驗證金鑰，請檢查網路連線後再試一次。",
  "note.todayTasks": "今日任務",
  "note.memo": "錯題與重點筆記",
  "note.defaultTask1": "整理核心內容",
  "note.defaultTask2": "做題練習",
  "note.defaultTask3": "檢查錯題",
  "error.title": "⚠️ ReviewFlow 無法繪製此檢視",
  "error.body": "你的筆記是安全的。請關閉再重新開啟 ReviewFlow 分頁。",
  "weekday.sun": "週日",
  "weekday.mon": "週一",
  "weekday.tue": "週二",
  "weekday.wed": "週三",
  "weekday.thu": "週四",
  "weekday.fri": "週五",
  "weekday.sat": "週六",
  "pro.badge": "★ Pro",
  "pro.badgeTooltip": "ReviewFlow Pro — 升級說明",
  "pro.cta": "升級到 Pro（US$15）",
  "pro.modal.title": "✨ ReviewFlow Pro 功能",
  "pro.modal.limitTitle": "✨ 這是 Pro 功能",
  "pro.modal.subtitle": "免費功能維持不變，Pro 解鎖更多。",
  "pro.modal.benefit1": "科目無限 — 想新增多少科目分頁都可以",
  "pro.modal.benefit2": "查看完整複習紀錄（免費版只顯示最近 14 天）",
  "pro.modal.benefit3": "進度清單無限 — 免費版最多 3 項",
  "pro.modal.benefit4": "逾期複習一次移到今天 · 5 種排序",
  "pro.modal.benefit5": "每週進度表 · 把各筆記裡未完成的任務集中在同一處勾選",
  "pro.modal.benefit6": "筆記標題螢光筆（不必另裝外掛） · 一次完成過去的複習",
  "pro.modal.close": "之後再說",
  "pro.modal.note": "付款後收到的授權金鑰，貼到 設定 → 授權 即可啟用。",
  "settings.plan.heading": "💳 方案",
  "settings.plan.freeTitle": "你正在使用免費版",
  "settings.plan.freeDesc": "Pro 功能：科目無限 · 完整複習紀錄 · 進度清單無限 · 逾期複習一次移到今天 · 每週進度 · 標題螢光筆",
  "settings.plan.proTitle": "你正在使用 Pro",
  "settings.plan.proDesc": "所有 Pro 功能已解鎖，感謝支持！",
  "settings.plan.priceNote": "Gumroad · Latpeed 結算",
  "settings.feedback.emailLabel": "支援信箱",
  "settings.feedback.copy": "複製",
  "notice.emailCopied": "已複製電子郵件：{{email}}",
  "notice.emailCopyFailed": "無法自動複製，請手動選取並複製：{{email}}",
  "trackModal.editTitle": "✏️ 編輯科目",
  "trackModal.save": "儲存",
  "trackModal.saved": "已儲存「{{name}}」科目。",
  "trackModal.folderPick": "+ 選擇資料夾",
  "trackModal.folderFilter": "搜尋資料夾…",
  "trackModal.folderEmpty": "庫裡還沒有資料夾。請在下方直接輸入。",
  "trackModal.folderMore": "… 還有 {{count}} 個 — 輸入關鍵字可縮小範圍",
  "trackModal.folderMissing": "這個資料夾還不在庫裡 — 之後建立也會自動辨識：{{paths}}",
  "trackModal.queuePick": "+ 選擇筆記",
  "trackModal.queueFilter": "搜尋筆記…",
  "trackModal.queueEmpty": "庫裡還沒有 Markdown 筆記。請直接輸入路徑。",
  "trackModal.queueMore": "… 還有 {{count}} 個 — 輸入關鍵字可縮小範圍",
  "trackModal.queueMissing": "進度清單筆記還不在資料庫裡 — 之後建立也會自動連結：{{path}}",
  "settings.subjects.edit": "編輯",
  "settings.subjects.exampleName": "建立範例資料夾",
  "settings.subjects.exampleDesc": "建立 3 則數學範例筆記、進度清單和使用說明，10 秒體驗 ReviewFlow。\n看完後把整個資料夾刪除即可。",
  "settings.subjects.exampleButton": "建立範例資料夾",
  "onboarding.tryExample": "先用範例資料夾體驗",
  "onboarding.tryExampleHint": "會在「ReviewFlow 範例 數學」資料夾裡建立 3 則真實的學習筆記和一份進度清單。\n看完把資料夾整個刪掉就好！",
  "notice.exampleExists": "範例資料夾已經存在：{{folder}} · 原有檔案沒有更動。",
  "notice.exampleReady": "已在「{{folder}}」建立 {{count}} 個檔案並新增科目。今天的複習馬上開始。",
  "notice.exampleFolderOnly": "只建立了範例資料夾。原有科目保持不變 — 免費版只能使用 1 個科目。",
  "notice.exampleCreated": "在「{{folder}}」建立了缺少的 {{count}} 個檔案。",
  "notice.exampleFailed": "建立範例資料夾失敗：{{error}}",
  "example.folderName": "ReviewFlow 範例 數學",
  "example.trackName": "數學 (範例)",
  "example.guideFile": "99_使用說明.md",
  "example.guideBody": "# 🧭 使用說明\n\n> [!info] 說明\n> 這個資料夾是為了讓你在 10 秒內體驗 ReviewFlow 而準備的數學範例。\n\n---\n\n## 📋 資料夾裡的內容\n\n- **1. 加法 · 2. 減法 · 3. 乘法** — 分別設定為 7 天、3 天、1 天前學過的範例筆記。今天的複習會立刻出現。\n- **00_進度清單.md** — 接下來要學的目錄（4～6）。按「+ 開始今天的內容」，最上面一項會變成今天的筆記。\n- **99_使用說明.md** — 這份說明。以 `00_`、`99_` 開頭的筆記不會出現在複習裡。\n\n---\n\n## 🚀 看完以後\n\n把「ReviewFlow 範例 數學」資料夾整個刪掉，再到 設定 → 科目 裡刪除「數學 (範例)」就結束了。",
  "example.note1.title": "1. 加法",
  "example.note1.body": "📅 {{date}}\n\n# 📘 1. 加法\n\n> [!info] 範例說明\n> 這是一則 7 天前學過的範例筆記。\n> 今天會作為**第 7 天複習**自動出現。\n\n---\n\n## 📝 學到的內容\n\n- 2 + 3 = 5\n- 4 + 5 = 9\n\n---\n\n## ✅ 還不太熟的地方\n\n- [ ] 做 3 道加法題",
  "example.note2.title": "2. 減法",
  "example.note2.body": "📅 {{date}}\n\n# 📘 2. 減法\n\n> [!info] 範例說明\n> 這是一則 3 天前學過的範例筆記。\n> 今天會作為**第 3 天複習**自動出現。\n\n---\n\n## 📝 學到的內容\n\n- 7 - 3 = 4\n- 9 - 5 = 4\n\n---\n\n## ✅ 還不太熟的地方\n\n- [ ] 做 3 道減法題",
  "example.note3.title": "3. 乘法",
  "example.note3.body": "📅 {{date}}\n\n# 📘 3. 乘法\n\n> [!info] 範例說明\n> 這是一則昨天學過的範例筆記。\n> 今天會作為**第 1 天複習**自動出現。\n\n---\n\n## 📝 學到的內容\n\n- 2 × 3 = 6\n- 3 × 4 = 12\n\n---\n\n## ✅ 還不太熟的地方\n\n- [ ] 背 2 的乘法表",
  "example.queueFile": "00_進度清單.md",
  "example.queueHeading": "📋 進度清單",
  "example.queueItem1": "- [ ] 4. 除法基礎",
  "example.queueItem2": "- [ ] 5. 大數加法",
  "example.queueItem3": "- [ ] 6. 乘法表複習",
  "notice.undo": "復原",
  "notice.taskUndone": "已復原，任務恢復原樣。",
  "notice.taskUndoFailed": "無法復原，筆記可能已被修改。",
  "pro.ctaLaunch": "升級到 Pro（US$10）",
  "pro.price.regular": "終身授權 · US$15 (USD)",
  "pro.price.launch": "終身授權 · 首發特價",
  "pro.price.until": "至 2027 年 1 月 31 日",
  "queue.defaultFile": "進度清單.md",
  "queue.bulkAdd": "+ 新增項目",
  "queue.bulkAddTooltip": "一次向進度清單新增多個項目",
  "queue.noQueue": "還沒有進度清單筆記。按「+ 新增項目」就能馬上建立。",
  "queue.bulkAdded": "已向進度清單新增 {{count}} 個項目。",
  "queue.fileCreated": "已建立進度清單筆記：{{path}}",
  "queue.autoNote": "> [!info] 使用說明\n> 在這裡寫下接下來要學的內容。\n> 在 ReviewFlow 畫面右側面板按 **+ 開始今天的內容**，就會自動產生今天的筆記。",
  "bulkQueue.title": "➕ 新增進度項目",
  "bulkQueue.desc": "把大綱、教材目錄或 ChatGPT 整理的清單複製後，每行一條貼上。\n編號和項目符號（-, •, 1.）會自動整理。",
  "bulkQueue.placeholder": "1. 加法與減法\n• 乘法與除法\n分數與小數",
  "bulkQueue.previewCount": "將新增 {{count}} 個項目",
  "bulkQueue.previewEmpty": "還沒有要新增的項目。請在上方每行輸入一條。",
  "bulkQueue.previewMore": "… 還有 {{count}} 個",
  "bulkQueue.add": "新增",
  "bulkQueue.cancel": "取消",
  "trackModal.autoQueue.name": "自動建立進度清單筆記",
  "trackModal.autoQueue.desc": "路徑留空並開啟此項，會自動在這個資料夾裡建立「進度清單.md」並連結。",
  "example.queueCallout": "> [!info] 範例說明\n> 在這裡寫下接下來要學的內容。\n> 在 ReviewFlow 畫面右側面板按 **+ 開始今天的內容**，就會自動產生今天的筆記。",
  "pro.price.usdNote": "(USD)",
  "undo.button": "↩ 復原",
  "undo.buttonCount": "↩ 復原 ({{count}})",
  "undo.tooltip": "上一步操作：復原「{{label}}」",
  "undo.tooltipEmpty": "沒有可復原的操作",
  "undo.label.batchDone": "完成 {{label}}",
  "undo.label.batchUndone": "取消完成 {{label}}",
  "undo.label.snooze": "把 {{label}} 移到今天",
  "undo.label.snoozeMany": "把 {{count}} 條逾期複習移到今天",
  "undo.label.persistDone": "把過去 {{count}} 條複習標記為完成",
  "undo.label.taskChecked": "勾選「{{text}}」",
  "undo.label.taskCheckedPlain": "勾選任務",
  "undo.label.startReview": "從今天開始複習 {{title}}",
  "undo.label.exclude": "將 {{title}} 從複習中排除",
  "undo.label.queueAdd": "新增 {{count}} 條進度",
  "notice.undoHint": " · 可在頂部 ↩ 復原",
  "notice.undone": "已復原：{{label}}",
  "notice.undoFailed": "無法復原，筆記可能已變更。",
  "notice.highlightPro": "筆記標題螢光筆是 Pro 功能。",
  "langSelect.title": "🌐 語言",
  "langSelect.desc": "請選擇 ReviewFlow 使用的語言。\n之後可隨時在設定中更改。",
  "langSelect.confirm": "使用此語言",
  "langSelect.krw": "₩ KRW",
  "langSelect.usd": "USD"
};

const ES_DICT = {
  "app.name": "ReviewFlow",
  "ribbon.tooltip": "Calendario de ReviewFlow",
  "cmd.open": "Abrir el calendario de ReviewFlow",
  "cmd.addToday": "Empezar a repasar la nota actual hoy",
  "cmd.exclude": "Excluir la nota actual del repaso",
  "notice.addedToday": "Hoy empezaste a repasar «{{title}}» ({{date}}).",
  "notice.excluded": "«{{title}}» se ha excluido del repaso.",
  "notice.noActiveFile": "Abre primero una nota.",
  "top.startToday": "Repasar desde hoy",
  "top.startTodayTooltip": "Añade la nota abierta al repaso de hoy (sin fecha en el nombre del archivo)",
  "nav.prev": "Mes anterior",
  "nav.next": "Mes siguiente",
  "nav.today": "Hoy",
  "tab.all": "Todas",
  "tab.add": "Añadir asignatura",
  "tab.addLockPro": "Añadir asignatura · Pro",
  "panel.today": "Hoy",
  "panel.hideDone": "Ocultar hechos",
  "panel.showAll": "Mostrar todo",
  "panel.sectionToday": "📝 Repasos de hoy",
  "panel.scope": "{{label}} ({{count}})",
  "panel.scopeTrack": "{{track}} · {{label}} ({{count}})",
  "panel.emptyNoReviews": "No hay repasos programados.",
  "panel.emptyAllDone": "Ya repasaste todo lo de este día.",
  "panel.calendarEntryTooltip": "[{{track}}] {{label}} · {{step}} · {{count}} nota(s)",
  "panel.more": "+{{count}}",
  "overdue.title": "⏳ Repasos atrasados ({{count}})",
  "overdue.moveAll": "Todos a hoy",
  "overdue.moveAllPro": "Todos a hoy · Pro",
  "overdue.more": "+{{count}} repasos atrasados más",
  "sort.label": "Ordenar",
  "sort.dueDate": "Fecha del repaso",
  "sort.studyDate": "Fecha de estudio",
  "sort.title": "Nombre",
  "sort.step": "Paso (D+)",
  "sort.count": "N.º de notas",
  "sort.asc": "↑ Ascendente",
  "sort.desc": "↓ Descendente",
  "card.check": "Marcar {{label}} como hecho",
  "card.openTooltip": "Abrir {{title}}",
  "card.snooze": "Hoy",
  "card.snoozeTooltip": "Mover este repaso a hoy",
  "card.step": "D+{{n}}",
  "card.late": "{{n}} días tarde",
  "badge.day0": "Día de estudio",
  "notice.batchDone": "Hecho: {{label}}",
  "notice.batchUndone": "Desmarcado: {{label}}",
  "notice.snoozed": "Movido a hoy: {{label}}",
  "notice.snoozedMany": "Se movieron {{count}} repasos atrasados a hoy.",
  "notice.frontmatterFailed": "No se pudieron actualizar las propiedades de {{title}}.",
  "notice.openFailed": "No se pudo abrir la nota.",
  "notice.taskChecked": "Marcado como hecho en la nota original.",
  "notice.taskCheckFailed": "No se pudo actualizar la línea de la lista: puede que la nota haya cambiado.",
  "notice.renderError": "ReviewFlow tuvo un problema al dibujar la vista.",
  "notice.renderErrorDetail": "Tus notas están a salvo. Cierra y vuelve a abrir la pestaña de ReviewFlow.",
  "notice.actionFailed": "Algo salió mal: {{message}}",
  "notice.queuePro": "El plan Free incluye los primeros {{limit}} elementos del plan de estudio. Mejora a Pro para usar el plan completo.",
  "notice.weeklyPro": "El progreso semanal es una función Pro.",
  "notice.bulkPro": "«Todos a hoy» es una función Pro. Mueve los repasos de uno en uno o mejora a Pro.",
  "notice.sortPro": "Ordenar los repasos atrasados es una función Pro.",
  "notice.trackLimit": "El plan Free incluye {{limit}} asignatura. Mejora a Pro para tener asignaturas ilimitadas.",
  "notice.pendingPro": "La lista de tareas en vivo es una función Pro.",
  "notice.autoDonePro": "Dar por hechos los repasos hasta una fecha es una función Pro.",
  "notice.weeklySettingsPro": "Configurar el objetivo semanal es una función Pro.",
  "notice.queueStarted": "Se creó la nota de hoy para «{{title}}».",
  "notice.queueCreateFailed": "No se pudo crear la nota: {{error}}",
  "notice.queueUpdateFailed": "La nota se creó, pero no se pudo actualizar el archivo del plan de estudio.",
  "queue.next": "📋 {{track}} · Siguiente",
  "queue.weekly": "Semana",
  "queue.open": "Abrir plan de estudio",
  "queue.start": "+ Empezar la lección de hoy",
  "queue.complete": "¡Terminaste todo el plan de estudio!",
  "queue.missing": "No se encontró el archivo del plan de estudio: {{path}}",
  "queue.loading": "Cargando plan de estudio…",
  "queue.empty": "El archivo del plan de estudio no tiene elementos marcables.",
  "queue.freeTrial": "Prueba gratis · {{used}}/{{limit}} elementos del plan usados",
  "queue.freeTrialFull": "Prueba gratis agotada · Mejora a Pro para el plan completo",
  "queue.week": "Esta semana ({{range}}) {{done}}/{{goal}} días",
  "queue.weekTooltip": "Abrir el progreso semanal",
  "pending.title": "✅ Tareas pendientes ({{count}})",
  "pending.check": "Marcar en la nota original",
  "pending.open": "Abrir {{title}}",
  "pending.locked": "La lista de tareas en vivo es una función Pro.",
  "pending.empty": "No hay tareas pendientes en las notas de esta asignatura.",
  "pending.loading": "Revisando notas…",
  "pending.more": "+{{count}} más",
  "free.history": "El plan Free muestra solo los últimos {{days}} días de historial · {{count}} nota(s) más antigua(s) siguen en tu bóveda.",
  "free.historyCta": "Mejorar a Pro",
  "badge.pro": "Pro",
  "badge.free": "Free",
  "weekly.title": "📊 {{track}} · Progreso semanal",
  "weekly.openQueue": "Abrir plan de estudio",
  "weekly.summary": "{{done}}/{{total}} hechos ({{pct}}%)",
  "weekly.empty": "El plan de estudio todavía no tiene elementos.",
  "weekly.missing": "No se encontró el archivo del plan de estudio: {{path}}",
  "weekly.week": "Semana {{n}}",
  "weekly.inProgress": "En curso",
  "weekly.complete": "Completada",
  "weekly.count": "{{done}}/{{total}}",
  "weekly.goal": "{{done}}/{{goal}} días esta semana",
  "weekly.rangeSun": "dom–sáb",
  "weekly.rangeMon": "lun–dom",
  "weekly.close": "Cerrar",
  "weekly.targetNote": "Objetivo semanal: {{goal}} días",
  "trackModal.title": "➕ Añadir asignatura",
  "trackModal.name": "Nombre de la asignatura",
  "trackModal.nameDesc": "Ponle un nombre a la asignatura.\nEjemplo: Lengua, Inglés, Matemáticas, Sociales, Ciencias, NCS",
  "trackModal.namePlaceholder": "p. ej., Matemáticas",
  "trackModal.folders": "Carpetas con las notas de estudio de esta asignatura (una por línea)",
  "trackModal.foldersDesc": "Solo las notas dentro de esta carpeta (incluidas las subcarpetas) aparecen en el repaso.\nDeja fuera la carpeta del diario para que no se mezcle.\nEjemplo: Estudio/Matemáticas",
  "trackModal.foldersPlaceholder": "Estudio/Matemáticas",
  "trackModal.queue": "Nota del plan de estudio (opcional)",
  "trackModal.queueDesc": "Escribe en una nota del plan de estudio los próximos temas del temario como lista.\nCada vez que pulsas «+ Empezar la lección de hoy», el siguiente punto se convierte en la nota de hoy.\np. ej. - [ ] 4. División básica",
  "trackModal.queuePlaceholder": "Estudio/Matemáticas/Plan de estudio.md",
  "trackModal.color": "Color",
  "trackModal.add": "Añadir asignatura",
  "trackModal.cancel": "Cancelar",
  "trackModal.needName": "Escribe un nombre para la asignatura.",
  "trackModal.needFolder": "Escribe al menos una ruta de carpeta.",
  "trackModal.added": "Se añadió la asignatura «{{name}}».",
  "color.amber": "Ámbar",
  "color.sand": "Arena",
  "color.sage": "Salvia",
  "color.terracotta": "Terracota",
  "color.slate": "Azul pizarra",
  "color.ochre": "Ocre",
  "color.clay": "Arcilla",
  "color.moss": "Musgo",
  "confirm.title": "🗑️ ¿Eliminar la asignatura?",
  "confirm.deleteTrack": "¿Quitar «{{name}}» de ReviewFlow? Tus notas no se tocarán.",
  "confirm.delete": "Eliminar",
  "confirm.cancel": "Cancelar",
  "confirm.deleted": "Se quitó «{{name}}».",
  "onboarding.title": "Te damos la bienvenida a ReviewFlow",
  "onboarding.subtitle": "Las notas que estudias vuelven solas a los 1 · 3 · 7 · 15 · 30 días.",
  "onboarding.step1.title": "📚 1. Crea una asignatura",
  "onboarding.step1.desc": "Elige solo una carpeta para tus notas de estudio (p. ej., Estudio/Matemáticas) y se ordenan por fecha automáticamente.",
  "onboarding.step2.title": "🔔 2. Los repasos llegan solos",
  "onboarding.step2.desc": "Las notas que leíste ayer o hace 3, 7, 15 o 30 días aparecen en Hoy automáticamente.",
  "onboarding.step3.title": "📋 3. Plan de estudio (opcional)",
  "onboarding.step3.desc": "Enlaza una lista de temas (p. ej., 1. Sumas, 2. Restas…) y cada día se crea una nota nueva.",
  "onboarding.addFirst": "+ Añadir tu primera asignatura",
  "onboarding.freeNote": "Plan Free: 1 asignatura, los últimos 14 días de historial y los primeros 3 elementos del plan de estudio.\nLas notas sin fecha usan su fecha de creación.",
  "settings.title": "Ajustes de ReviewFlow",
  "settings.lang.heading": "🌐 Idioma y visualización",
  "settings.lang.name": "Idioma",
  "settings.lang.desc": "Automático sigue el idioma de la interfaz de Obsidian.",
  "settings.lang.auto": "Automático (idioma de Obsidian)",
  "settings.badge.name": "Formato de la fecha en las etiquetas",
  "settings.badge.desc": "Cómo se leen las fechas en las celdas del calendario y en las tarjetas de repaso.",
  "settings.badge.dot-keyword": "12.22 · Palabra clave (predeterminado)",
  "settings.badge.slash-year": "26/12/22",
  "settings.badge.dot-weekday": "12.22 mar (día de la semana)",
  "settings.badge.slash-step": "12/22 · D+7",
  "settings.schedule.heading": "⏰ Calendario de repasos",
  "settings.intervals.name": "Intervalos de repaso (días)",
  "settings.intervals.desc": "Separados por comas.\nPredeterminado: 1,3,7,15,30",
  "settings.intervals.invalid": "No hay intervalos válidos. Escribe números de 1 o más separados por comas, p. ej. 1,3,7,15,30. (Se mantiene el valor anterior).",
  "settings.showDay.name": "Incluir el día 0 (día de estudio)",
  "settings.showDay.desc": "Añade un repaso el mismo día en que estudiaste la nota.",
  "settings.maxCell.name": "Máximo de elementos por celda del calendario",
  "settings.maxCell.desc": "Si sobran, se resumen en +N (1–12).",
  "settings.hideDone.name": "Ocultar las tarjetas completadas",
  "settings.hideDone.desc": "Oculta en el panel lateral los grupos ya marcados.",
  "settings.fallbackCtime.name": "Usar la fecha de creación de la nota si no hay fecha (activado)",
  "settings.fallbackCtime.desc": "Las notas sin fecha en el nombre ni en las propiedades también aparecen en el calendario.\nSi lo desactivas, solo se recogen las notas con fecha explícita.",
  "settings.subjects.heading": "📚 Asignaturas",
  "settings.subjects.usageFree": "{{count}} configurada(s) · El plan Free usa solo la primera asignatura",
  "settings.subjects.usagePro": "{{count}} configurada(s) · Plan Pro: ilimitadas",
  "settings.subjects.add": "+ Añadir asignatura",
  "settings.subjects.delete": "Eliminar",
  "settings.subjects.foldersNone": "Sin carpetas",
  "settings.subjects.queue": "Plan de estudio: {{path}}",
  "settings.subjects.limit": "El plan Free incluye 1 asignatura. Mejora a Pro para añadir más.",
  "settings.history.heading": "🗂️ Historial y finalización",
  "settings.startFrom.name": "Mostrar repasos a partir de",
  "settings.startFrom.desc": "AAAA-MM-DD.\nDéjalo vacío para verlo todo.",
  "settings.startFrom.placeholder": "2026-01-01",
  "settings.autoDone.name": "Dar por hechos los repasos hasta esta fecha (Pro)",
  "settings.autoDone.desc": "AAAA-MM-DD.\nEs un límite suave: no modifica ninguna nota.",
  "settings.persist.name": "Guardar la finalización en las propiedades de la nota",
  "settings.persist.desc": "Guarda los pasos hechos hasta la fecha límite en la propiedad review_done de cada nota. (Pro)",
  "settings.persist.button": "Guardar en las notas",
  "settings.persist.needDate": "Primero escribe una fecha límite (AAAA-MM-DD).",
  "settings.persist.done": "Se guardaron {{count}} finalización(es) en las propiedades de las notas.",
  "settings.weekly.heading": "🎯 Objetivo semanal",
  "settings.weekStart.name": "Inicio de la semana (Pro)",
  "settings.weekStart.sun": "Domingo (dom–sáb)",
  "settings.weekStart.mon": "Lunes (lun–dom)",
  "settings.weeklyGoal.name": "Objetivo semanal: días (Pro)",
  "settings.weeklyGoal.desc": "Días de estudio por semana que muestra el contador (1–7).",
  "settings.highlight.heading": "🖍️ Resaltado del título en nuevas notas",
  "settings.highlight.major": "Color principal (Pro)",
  "settings.highlight.majorDesc": "Compatible de serie con Obsidian, sin plugins adicionales.\nEjemplo: #F2C97DA6 · vacío lo desactiva.",
  "settings.highlight.minor": "Color secundario (Pro)",
  "settings.highlight.minorDesc": "Color hex.\nEjemplo: #E6A23CA6 · vacío lo desactiva.",
  "settings.highlight.placeholder": "#F2C97DA6",
  "settings.proHint": "Función Pro.",
  "settings.license.heading": "🔑 Licencia",
  "settings.license.free": "Plan actual: Free",
  "settings.license.pro": "Plan actual: Pro — ¡gracias!",
  "settings.license.keyName": "Clave de licencia",
  "settings.license.keyDesc": "Licencia de por vida — precio normal US$15 (precio de lanzamiento US$10 hasta el 31 de enero de 2027).\nPega la clave de licencia de tu recibo de Gumroad (XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX).",
  "settings.license.placeholder": "XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX",
  "settings.license.activate": "Activar",
  "settings.license.deactivate": "Desactivar",
  "settings.license.reverify": "Volver a verificar",
  "settings.license.freeNote": "El plan Free incluye 1 asignatura, los últimos 14 días de historial y los primeros 3 elementos del plan de estudio. Mejora a Pro para tener asignaturas ilimitadas, historial completo de repasos, plan de estudio ilimitado, progreso semanal y la lista de tareas en vivo.",
  "settings.license.devNote": "Tu clave se envía a la API de licencias de Gumroad (api.gumroad.com) solo cuando pulsas Activar o Volver a verificar.\nSoporte: hyolabs.official@outlook.com",
  "settings.license.verifiedAt": "Verificado con Gumroad el {{date}} · una clave verificada sigue en Pro sin conexión.",
  "settings.feedback.name": "💬 Informar de un error / Enviar opinión",
  "settings.feedback.desc": "Cuéntanos por correo qué falló o qué te resultó incómodo.\nLos pasos para reproducirlo ayudan mucho.",
  "settings.feedback.button": "Enviar correo de error",
  "notice.settingsLoadFailed": "No se pudo leer la configuración guardada: se usarán valores seguros.",
  "notice.settingsSaveFailed": "No se pudo guardar la configuración de ReviewFlow.",
  "notice.keyFormat": "La clave no tiene el formato esperado. Las claves de licencia de Gumroad son así: XXXXXXXX-XXXXXXXX-XXXXXXXX-XXXXXXXX.",
  "notice.keyInvalid": "Esta clave de licencia no es válida.",
  "notice.keyActivated": "Pro activado — ¡gracias!",
  "notice.keyReverified": "Licencia verificada de nuevo. Pro sigue activo.",
  "notice.keyDeactivated": "Licencia eliminada. Vuelves al plan Free.",
  "notice.licenseRemoteError": "No se pudo verificar la clave en línea. Revisa tu conexión e inténtalo de nuevo.",
  "note.todayTasks": "Tareas de hoy",
  "note.memo": "Correcciones y notas clave",
  "note.defaultTask1": "Repasar las ideas clave",
  "note.defaultTask2": "Hacer ejercicios de práctica",
  "note.defaultTask3": "Revisar los errores",
  "error.title": "⚠️ ReviewFlow no pudo dibujar esta vista",
  "error.body": "Tus notas están a salvo. Cierra y vuelve a abrir la pestaña de ReviewFlow.",
  "weekday.sun": "dom",
  "weekday.mon": "lun",
  "weekday.tue": "mar",
  "weekday.wed": "mié",
  "weekday.thu": "jue",
  "weekday.fri": "vie",
  "weekday.sat": "sáb",
  "pro.badge": "★ Pro",
  "pro.badgeTooltip": "ReviewFlow Pro — información de mejora",
  "pro.cta": "Mejorar a Pro (US$15)",
  "pro.ctaLaunch": "Mejorar a Pro (US$10)",
  "pro.modal.title": "✨ Funciones Pro de ReviewFlow",
  "pro.modal.limitTitle": "✨ Función de Pro",
  "pro.modal.subtitle": "Lo gratis se queda igual; Pro añade el resto.",
  "pro.modal.benefit1": "Asignaturas ilimitadas — añade tantas pestañas como quieras",
  "pro.modal.benefit2": "Historial completo de repasos (en Free solo se ven los últimos 14 días)",
  "pro.modal.benefit3": "Plan de estudio ilimitado — en Free, hasta 3",
  "pro.modal.benefit4": "Mover todos los repasos atrasados a hoy de una vez · 5 ordenaciones",
  "pro.modal.benefit5": "Tabla de progreso semanal · todas las tareas pendientes de tus notas en un solo sitio",
  "pro.modal.benefit6": "Resaltado del título de la nota (sin plugins extra) · dar por hechos los repasos anteriores de una vez",
  "pro.price.regular": "De por vida · US$15 (USD)",
  "pro.price.launch": "De por vida · Precio de lanzamiento",
  "pro.price.until": "hasta el 31 de enero de 2027",
  "pro.modal.close": "Ahora no",
  "pro.modal.note": "Después de pagar, pega la clave de licencia de tu recibo de Gumroad en Ajustes → Licencia y Pro quedará activado.",
  "settings.plan.heading": "💳 Plan",
  "settings.plan.freeTitle": "Estás en el plan Free",
  "settings.plan.freeDesc": "Funciones Pro: asignaturas ilimitadas · historial completo de repasos · plan de estudio ilimitado · mover los repasos atrasados de una vez · progreso semanal · resaltado de títulos",
  "settings.plan.proTitle": "Estás en Pro",
  "settings.plan.proDesc": "Todas las funciones Pro están activas. ¡Gracias!",
  "settings.plan.priceNote": "Pago con Gumroad · Latpeed",
  "settings.feedback.emailLabel": "Correo de soporte",
  "settings.feedback.copy": "Copiar",
  "notice.emailCopied": "Dirección de correo copiada: {{email}}",
  "notice.emailCopyFailed": "No se pudo copiar. Selecciona y copia la dirección manualmente: {{email}}",
  "trackModal.editTitle": "✏️ Editar asignatura",
  "trackModal.save": "Guardar",
  "trackModal.saved": "Se guardó «{{name}}».",
  "trackModal.folderPick": "+ Elegir carpeta",
  "trackModal.folderFilter": "Buscar carpetas…",
  "trackModal.folderEmpty": "Todavía no hay carpetas en esta bóveda. Escribe una ruta abajo.",
  "trackModal.folderMore": "… y {{count}} más — escribe para acotar la lista",
  "trackModal.folderMissing": "Aún no está en la bóveda; se reconocerá cuando la crees: {{paths}}",
  "trackModal.queuePick": "+ Elegir nota",
  "trackModal.queueFilter": "Buscar notas…",
  "trackModal.queueEmpty": "Todavía no hay notas Markdown en esta bóveda. Escribe una ruta abajo.",
  "trackModal.queueMore": "… y {{count}} más — escribe para acotar la lista",
  "trackModal.queueMissing": "Esta nota del plan de estudio aún no está en la bóveda; se enlazará cuando la crees: {{path}}",
  "settings.subjects.edit": "Editar",
  "settings.subjects.exampleName": "Crear carpeta de ejemplo",
  "settings.subjects.exampleDesc": "Crea 3 notas de ejemplo de matemáticas, un plan de estudio y una guía para probar ReviewFlow en 10 segundos.\nCuando termines, borra la carpeta.",
  "settings.subjects.exampleButton": "Crear carpeta de ejemplo",
  "onboarding.tryExample": "Probar con una carpeta de ejemplo",
  "onboarding.tryExampleHint": "«ReviewFlow Ejemplo Matemáticas» tendrá 3 notas de práctica y su plan de estudio.\nCuando termines, ¡borra la carpeta!",
  "notice.exampleExists": "La carpeta de ejemplo ya existe: {{folder}} · Los archivos existentes no se tocaron.",
  "notice.exampleReady": "Se crearon {{count}} archivos en «{{folder}}» y se añadió la asignatura. Los repasos de hoy ya están listos.",
  "notice.exampleFolderOnly": "Carpeta de ejemplo creada. Tu asignatura actual se mantuvo: el plan Free permite 1 asignatura.",
  "notice.exampleCreated": "Se crearon {{count}} archivos que faltaban en «{{folder}}».",
  "notice.exampleFailed": "No se pudo crear la carpeta de ejemplo: {{error}}",
  "example.folderName": "ReviewFlow Ejemplo Matemáticas",
  "example.trackName": "Matemáticas (Ejemplo)",
  "example.guideFile": "99_Guía de uso.md",
  "example.guideBody": "# 🧭 Cómo usar\n\n> [!info] Guía\n> Esta carpeta es un ejemplo de matemáticas para probar ReviewFlow en 10 segundos.\n\n---\n\n## 📋 Archivos de esta carpeta\n\n- **1. Sumas · 2. Restas · 3. Multiplicaciones** — notas de ejemplo estudiadas hace 7, 3 y 1 días. Los repasos de hoy aparecen de inmediato.\n- **00_Plan de estudio.md** — lo que estudiarás después (4 a 6). Pulsa «+ Empezar la lección de hoy» y el primer punto se convierte en la nota de hoy.\n- **99_Guía de uso.md** — esta guía. Las notas que empiezan por `00_` o `99_` nunca aparecen en los repasos.\n\n---\n\n## 🚀 Al terminar\n\nBorra la carpeta «ReviewFlow Ejemplo Matemáticas» entera y quita «Matemáticas (Ejemplo)» en Ajustes → Asignaturas.",
  "example.note1.title": "1. Sumas",
  "example.note1.body": "📅 {{date}}\n\n# 📘 1. Sumas\n\n> [!info] Nota de ejemplo\n> Nota estudiada hace 7 días.\n> Hoy vuelve como tu **repaso del día 7**.\n\n---\n\n## 📝 Lo que aprendí\n\n- 2 + 3 = 5\n- 4 + 5 = 9\n\n---\n\n## ✅ Lo que aún dudo\n\n- [ ] Resolver 3 sumas",
  "example.note2.title": "2. Restas",
  "example.note2.body": "📅 {{date}}\n\n# 📘 2. Restas\n\n> [!info] Nota de ejemplo\n> Nota estudiada hace 3 días.\n> Hoy vuelve como tu **repaso del día 3**.\n\n---\n\n## 📝 Lo que aprendí\n\n- 7 - 3 = 4\n- 9 - 5 = 4\n\n---\n\n## ✅ Lo que aún dudo\n\n- [ ] Resolver 3 restas",
  "example.note3.title": "3. Multiplicaciones",
  "example.note3.body": "📅 {{date}}\n\n# 📘 3. Multiplicaciones\n\n> [!info] Nota de ejemplo\n> Nota estudiada ayer.\n> Hoy vuelve como tu **repaso del día 1**.\n\n---\n\n## 📝 Lo que aprendí\n\n- 2 × 3 = 6\n- 3 × 4 = 12\n\n---\n\n## ✅ Lo que aún dudo\n\n- [ ] Memorizar la tabla del 2",
  "example.queueFile": "00_Plan de estudio.md",
  "example.queueHeading": "📋 Plan de estudio",
  "example.queueItem1": "- [ ] 4. División básica",
  "example.queueItem2": "- [ ] 5. Sumas grandes",
  "example.queueItem3": "- [ ] 6. Tablas de multiplicar",
  "notice.undo": "Deshacer",
  "notice.taskUndone": "Deshecho: la tarea vuelve a estar pendiente.",
  "notice.taskUndoFailed": "No se pudo deshacer: puede que la nota haya cambiado.",
  "queue.defaultFile": "Plan de estudio.md",
  "queue.bulkAdd": "+ Añadir temas",
  "queue.bulkAddTooltip": "Añadir varios temas al plan de estudio de una vez",
  "queue.noQueue": "Todavía no hay nota del plan de estudio. Pulsa «+ Añadir temas» para crearla ahora.",
  "queue.bulkAdded": "Se añadieron {{count}} temas al plan de estudio.",
  "queue.fileCreated": "Se creó la nota del plan de estudio: {{path}}",
  "queue.autoNote": "> [!info] Cómo usar\n> Aquí anotas los próximos temas que estudiarás.\n> Pulsa **+ Empezar la lección de hoy** en el panel derecho de ReviewFlow y la nota de hoy se crea sola.",
  "bulkQueue.title": "➕ Añadir temas al plan",
  "bulkQueue.desc": "Copia un temario, el índice de un libro o una lista de ChatGPT y pégala, un tema por línea.\nLas viñetas y los números (-, •, 1.) se limpian automáticamente.",
  "bulkQueue.placeholder": "1. Sumas y restas\n• Multiplicación y división\nFracciones y decimales",
  "bulkQueue.previewCount": "Se añadirán {{count}} temas",
  "bulkQueue.previewEmpty": "Aún no hay nada que añadir. Escribe un tema por línea arriba.",
  "bulkQueue.previewMore": "… y {{count}} más",
  "bulkQueue.add": "Añadir",
  "bulkQueue.cancel": "Cancelar",
  "trackModal.autoQueue.name": "Crear la nota del plan de estudio automáticamente",
  "trackModal.autoQueue.desc": "Si lo dejas vacío y activas esta opción, se crea 'Plan de estudio.md' dentro de esta carpeta y se enlaza automáticamente.",
  "example.queueCallout": "> [!info] Guía de ejemplo\n> Aquí anotas los próximos temas que estudiarás.\n> Pulsa **+ Empezar la lección de hoy** en el panel derecho de ReviewFlow y la nota de hoy se crea sola.",
  "pro.price.usdNote": "(USD)",
  "undo.button": "↩ Deshacer",
  "undo.buttonCount": "↩ Deshacer ({{count}})",
  "undo.tooltip": "Última acción: deshacer «{{label}}»",
  "undo.tooltipEmpty": "Nada que deshacer",
  "undo.label.batchDone": "Completar {{label}}",
  "undo.label.batchUndone": "Desmarcar {{label}}",
  "undo.label.snooze": "Mover {{label}} a hoy",
  "undo.label.snoozeMany": "Mover {{count}} repasos atrasados a hoy",
  "undo.label.persistDone": "Dar por hechos {{count}} repasos anteriores",
  "undo.label.taskChecked": "Marcar «{{text}}»",
  "undo.label.taskCheckedPlain": "Marcar una tarea",
  "undo.label.startReview": "Empezar a repasar {{title}} hoy",
  "undo.label.exclude": "Excluir {{title}} de los repasos",
  "undo.label.queueAdd": "Añadir {{count}} temas al plan",
  "notice.undoHint": " · deshacer arriba ↩",
  "notice.undone": "Deshecho: {{label}}",
  "notice.undoFailed": "No se pudo deshacer: puede que la nota haya cambiado.",
  "notice.highlightPro": "El resaltado del título de la nota es una función Pro.",
  "langSelect.title": "🌐 Idioma",
  "langSelect.desc": "Elige el idioma de ReviewFlow.\nPuedes cambiarlo cuando quieras en Ajustes.",
  "langSelect.confirm": "Continuar",
  "langSelect.krw": "₩ KRW",
  "langSelect.usd": "USD"
};

const TRANSLATIONS = {
  ko: KO_DICT,
  en: EN_DICT,
  es: ES_DICT,
  ja: JA_DICT,
  "zh-CN": ZH_CN_DICT,
  "zh-TW": ZH_TW_DICT,
};

function translate(lang, key, vars) {
  const dict = TRANSLATIONS[lang] || TRANSLATIONS.en;
  let s = Object.prototype.hasOwnProperty.call(dict, key)
    ? dict[key]
    : Object.prototype.hasOwnProperty.call(TRANSLATIONS.en, key)
      ? TRANSLATIONS.en[key]
      : String(key);
  if (vars && typeof vars === "object") {
    for (const k of Object.keys(vars)) {
      s = s.split("{{" + k + "}}").join(String(vars[k]));
    }
  }
  return s;
}

class I18n {
  constructor(lang) {
    this.lang = SUPPORTED_LANGUAGES.indexOf(lang) !== -1 ? lang : "en";
  }
  t(key, vars) {
    return translate(this.lang, key, vars);
  }
}

function normalizeLangTag(tag) {
  const s = String(tag == null ? "" : tag).trim().toLowerCase().replace(/_/g, "-");
  if (s.indexOf("ko") === 0) return "ko";
  if (s.indexOf("es") === 0) return "es";
  if (s.indexOf("ja") === 0) return "ja";
  if (s.indexOf("zh") === 0) {
    if (s.indexOf("tw") !== -1 || s.indexOf("hk") !== -1 || s.indexOf("hant") !== -1) return "zh-TW";
    return "zh-CN";
  }
  return "en";
}

function resolveLanguage(setting) {
  if (setting && setting !== "auto" && SUPPORTED_LANGUAGES.indexOf(setting) !== -1) return setting;
  let tag = "";
  try {
    if (window && window.localStorage && typeof window.localStorage.getItem === "function") {
      tag = window.localStorage.getItem("language") || "";
    }
  } catch (err) {
    tag = "";
  }
  if (!tag) {
    try {
      if (window && window.moment && typeof window.moment.locale === "function") {
        tag = window.moment.locale() || "";
      }
    } catch (err) {
      tag = "";
    }
  }
  return normalizeLangTag(tag);
}

function getLocaleTag(lang) {
  return LOCALE_TAGS[lang] || "en-US";
}

function intlFormat(lang, options, date) {
  try {
    const tag = getLocaleTag(lang);
    const fmt = new Intl.DateTimeFormat(tag, options);
    const out = fmt.format(date);
    return out ? String(out) : "";
  } catch (err) {
    return "";
  }
}

function weekdayShort(iso, lang) {
  const d = parseIsoDate(iso);
  if (!d) return "";
  const fromIntl = intlFormat(lang, { weekday: "short" }, d);
  if (fromIntl) return fromIntl;
  return translate(lang, "weekday." + WEEKDAY_KEYS[d.getDay()]);
}

function monthName(monthIndex, lang) {
  const d = new Date(2026, monthIndex, 1);
  const fromIntl = intlFormat(lang, { month: "long" }, d);
  if (fromIntl) return fromIntl;
  return String(monthIndex + 1);
}

function longDate(iso, lang) {
  const d = parseIsoDate(iso);
  if (!d) return String(iso == null ? "" : iso);
  const fromIntl = intlFormat(lang, { month: "long", day: "numeric", weekday: "short" }, d);
  if (fromIntl) return fromIntl;
  return iso;
}

function compactPill(iso) {
  const d = parseIsoDate(iso);
  if (!d) return "";
  return `${pad2(d.getMonth() + 1)}/${pad2(d.getDate())}`;
}

function shortMd(iso) {
  const d = parseIsoDate(iso);
  if (!d) return "";
  return `${d.getMonth() + 1}.${d.getDate()}`;
}

/*
 * The single badge formatter used by calendar cells, review cards and lists.
 * Formats (Settings -> badgeFormat):
 *   dot-keyword : 12.22 · Keyword      (default)
 *   slash-year  : 26/12/22
 *   dot-weekday : 12.22 Tue
 *   slash-step  : 12/22 · D+7  (localized study-day label for step 0)
 */
function formatBadge(studyDate, keyword, step, badgeFormat, lang) {
  const d = parseIsoDate(studyDate);
  const kw = nfc(keyword == null ? "" : keyword).trim();
  if (!d) return kw;
  const mm = pad2(d.getMonth() + 1);
  const dd = pad2(d.getDate());
  const yy = pad2(d.getFullYear() % 100);
  const fmt = BADGE_FORMATS.indexOf(badgeFormat) !== -1 ? badgeFormat : "dot-keyword";
  if (fmt === "slash-year") return `${yy}/${mm}/${dd}`;
  if (fmt === "dot-weekday") return `${mm}.${dd} ${weekdayShort(studyDate, lang)}`.trim();
  if (fmt === "slash-step") {
    const n = toInt(step, 0);
    const stepText = n > 0 ? "D+" + n : translate(lang, "badge.day0");
    return `${mm}/${dd} · ${stepText}`;
  }
  return kw ? `${mm}.${dd} · ${kw}` : `${mm}.${dd}`;
}

/* ------------------------------------------------------------------ */
/* License manager (local-first Pro key gating)                         */
/* ------------------------------------------------------------------ */
class LicenseManager {
  constructor(plugin) {
    this.plugin = plugin;
    this.pro = false;
  }

  static normalizeKey(raw) {
    return String(raw == null ? "" : raw).trim().toUpperCase();
  }

  /*
   * Gumroad license keys are four groups of 8 hex characters
   * (e.g. 6F0E4C97-B72A4E69-A11BF6C4-AF6517E7). A general store key is
   * accepted too: 8-64 chars, no whitespace, letters/digits/dashes only.
   */
  static isValidFormat(raw) {
    const key = LicenseManager.normalizeKey(raw);
    if (!key) return false;
    if (/^[A-F0-9]{8}(?:-[A-F0-9]{8}){3}$/.test(key)) return true;
    return key.length >= 8 && key.length <= 64 && /^[A-Z0-9][A-Z0-9-]*$/.test(key);
  }

  /*
   * Verify a license key against Gumroad's License Verification API.
   * Returns { valid: true } or { valid: false }.
   * Throws on network / unexpected HTTP errors so activateKey() can report
   * reason: "remote" and reverify() can keep a previously verified key.
   */
  async verifyRemote(key) {
    const res = await requestUrl({
      url: GUMROAD_LICENSE_API,
      method: "POST",
      contentType: "application/x-www-form-urlencoded",
      body: `product_id=${encodeURIComponent(GUMROAD_PRODUCT_ID)}&license_key=${encodeURIComponent(key)}&increment_uses_count=false`,
      throw: false,
    });
    const status = res && typeof res.status === "number" ? res.status : 0;
    if (status === 200) {
      let data = null;
      try {
        data = res.json != null ? res.json : res.text ? JSON.parse(res.text) : null;
      } catch (err) {
        data = null;
      }
      if (!data || data.success !== true) return { valid: false };
      const purchase = data.purchase || {};
      if (purchase.refunded || purchase.chargebacked || purchase.disputed) return { valid: false };
      return { valid: true };
    }
    // Gumroad answers 404 (success:false) for unknown / revoked keys.
    if (status === 400 || status === 404 || status === 422) return { valid: false };
    throw new Error(`Gumroad license verification failed (HTTP ${status || "unknown"})`);
  }

  /*
   * Restores the Pro flag from data.json without any network call, so an
   * already-verified buyer keeps Pro offline on every app load.
   */
  recheck() {
    const settings = this.plugin && this.plugin.settings ? this.plugin.settings : {};
    const key = LicenseManager.normalizeKey(settings.licenseKey || "");
    this.pro = settings.licenseValid === true && LicenseManager.isValidFormat(key);
    return this.pro;
  }

  isPro() {
    return this.pro === true;
  }

  async activateKey(rawKey) {
    const key = LicenseManager.normalizeKey(rawKey);
    if (!LicenseManager.isValidFormat(key)) return { ok: false, reason: "format" };
    let remote;
    try {
      remote = await this.verifyRemote(key);
    } catch (err) {
      return { ok: false, reason: "remote" };
    }
    if (!remote || remote.valid !== true) return { ok: false, reason: "invalid" };
    this.pro = true;
    this.plugin.settings.licenseKey = key;
    this.plugin.settings.licenseValid = true;
    this.plugin.settings.licenseVerifiedAt = new Date().toISOString();
    await this.plugin.saveSettings();
    this.plugin.refreshViews();
    return { ok: true, key };
  }

  /*
   * Explicit re-verification of the stored key (Settings -> Re-verify).
   * A network error preserves the current Pro state so offline use never
   * downgrades a verified buyer; a definite "invalid" answer (refunded,
   * chargebacked, disputed, unknown) revokes Pro.
   */
  async reverify() {
    const settings = this.plugin && this.plugin.settings ? this.plugin.settings : null;
    const key = settings ? LicenseManager.normalizeKey(settings.licenseKey || "") : "";
    if (!LicenseManager.isValidFormat(key)) return { ok: false, reason: "format" };
    let remote;
    try {
      remote = await this.verifyRemote(key);
    } catch (err) {
      return { ok: false, reason: "remote" };
    }
    if (remote && remote.valid === true) {
      this.pro = true;
      settings.licenseValid = true;
      settings.licenseVerifiedAt = new Date().toISOString();
      await this.plugin.saveSettings();
      this.plugin.refreshViews();
      return { ok: true, key };
    }
    this.pro = false;
    settings.licenseValid = false;
    /* A revoked key must not leave its old verification date on the Free
     * Settings screen. */
    settings.licenseVerifiedAt = "";
    await this.plugin.saveSettings();
    this.plugin.refreshViews();
    return { ok: false, reason: "invalid" };
  }

  async deactivate() {
    this.pro = false;
    if (this.plugin && this.plugin.settings) {
      this.plugin.settings.licenseKey = "";
      this.plugin.settings.licenseValid = false;
      this.plugin.settings.licenseVerifiedAt = "";
    }
    await this.plugin.saveSettings();
    this.plugin.refreshViews();
    return { ok: true };
  }
}

/* ------------------------------------------------------------------ */
/* Settings sanitizing (corrupt / partial / legacy data recovery)       */
/* ------------------------------------------------------------------ */
function sanitizeColorSetting(v, fallback) {
  if (typeof v !== "string") return fallback;
  const s = v.trim();
  if (!s) return "";
  return HEX_COLOR_RE.test(s) ? s : fallback;
}

function sanitizeTrack(raw, index) {
  if (!isPlainObject(raw)) return null;
  const name = typeof raw.name === "string" ? raw.name.trim().slice(0, 60) : "";
  if (!name) return null;
  const rawId = typeof raw.id === "string" ? raw.id.trim() : "";
  const id = (rawId || `track_${index + 1}`).replace(/[^a-zA-Z0-9_\-]/g, "_").slice(0, 64) || `track_${index + 1}`;
  const rawFolders = Array.isArray(raw.folders)
    ? raw.folders
    : typeof raw.folders === "string"
      ? raw.folders.split(/\r?\n/)
      : [];
  const folders = [];
  for (const f of rawFolders) {
    if (typeof f !== "string") continue;
    const clean = nfc(f).trim().replace(/^\/+|\/+$/g, "");
    if (clean && folders.indexOf(clean) === -1) folders.push(clean);
    if (folders.length >= MAX_FOLDERS_PER_TRACK) break;
  }
  const color = typeof raw.color === "string" && HEX_COLOR_RE.test(raw.color.trim())
    ? raw.color.trim().toUpperCase()
    : TRACK_COLORS[index % TRACK_COLORS.length].value;
  const queueFile = typeof raw.queueFile === "string" ? nfc(raw.queueFile).trim().slice(0, 300) : "";
  return { id, name, color, folders, queueFile };
}

function sanitizeSettings(raw) {
  const out = deepClone(DEFAULT_SETTINGS);
  if (!isPlainObject(raw)) return out;
  out.language = raw.language === "auto" || SUPPORTED_LANGUAGES.indexOf(raw.language) !== -1 ? raw.language : "auto";
  /* First-run language picker. Saved installs that already chose a language or
   * already have subjects skip the popup; a fresh/empty install shows it. */
  if (typeof raw.languageSelected === "boolean") {
    out.languageSelected = raw.languageSelected;
  } else {
    const hadLanguage = raw.language === "auto" || SUPPORTED_LANGUAGES.indexOf(raw.language) !== -1 ? raw.language !== "auto" : false;
    const hadTracks = Array.isArray(raw.tracks) && raw.tracks.some((x) => isPlainObject(x) && typeof x.name === "string" && x.name.trim());
    out.languageSelected = Boolean(hadLanguage || hadTracks);
  }
  out.badgeFormat = BADGE_FORMATS.indexOf(raw.badgeFormat) !== -1 ? raw.badgeFormat : "dot-keyword";
  out.intervals = typeof raw.intervals === "string" && raw.intervals.trim() && hasUsableIntervals(raw.intervals) ? raw.intervals.trim().slice(0, 200) : DEFAULT_SETTINGS.intervals;
  out.showStudyDay = typeof raw.showStudyDay === "boolean" ? raw.showStudyDay : DEFAULT_SETTINGS.showStudyDay;
  out.maxItemsPerCell = clamp(toInt(raw.maxItemsPerCell, DEFAULT_SETTINGS.maxItemsPerCell), 1, 12);
  out.hideCompletedInPanel = typeof raw.hideCompletedInPanel === "boolean" ? raw.hideCompletedInPanel : DEFAULT_SETTINGS.hideCompletedInPanel;
  out.fallbackToCtime = typeof raw.fallbackToCtime === "boolean" ? raw.fallbackToCtime : DEFAULT_SETTINGS.fallbackToCtime;
  out.autoStartFromDate = typeof raw.autoStartFromDate === "string" && isValidIso(raw.autoStartFromDate.trim()) ? raw.autoStartFromDate.trim() : "";
  out.autoDoneThrough = typeof raw.autoDoneThrough === "string" && isValidIso(raw.autoDoneThrough.trim()) ? raw.autoDoneThrough.trim() : "";
  out.overdueSortBy = OVERDUE_SORT_KEYS.indexOf(raw.overdueSortBy) !== -1 ? raw.overdueSortBy : "dueDate";
  out.overdueSortDir = raw.overdueSortDir === "desc" ? "desc" : "asc";
  out.weekStart = raw.weekStart === "mon" ? "mon" : "sun";
  out.weeklyGoal = clamp(toInt(raw.weeklyGoal, 6), 1, 7);
  out.majorHighlightColor = sanitizeColorSetting(raw.majorHighlightColor, DEFAULT_SETTINGS.majorHighlightColor);
  out.minorHighlightColor = sanitizeColorSetting(raw.minorHighlightColor, DEFAULT_SETTINGS.minorHighlightColor);
  out.licenseKey = typeof raw.licenseKey === "string" ? LicenseManager.normalizeKey(raw.licenseKey).slice(0, 64) : "";
  out.licenseValid = out.licenseKey && raw.licenseValid === true && LicenseManager.isValidFormat(out.licenseKey);
  out.licenseVerifiedAt = out.licenseValid && typeof raw.licenseVerifiedAt === "string" ? raw.licenseVerifiedAt.trim().slice(0, 40) : "";
  const rawTracks = Array.isArray(raw.tracks) ? raw.tracks : [];
  const tracks = [];
  const seenIds = new Set();
  for (let i = 0; i < rawTracks.length && tracks.length < MAX_TRACKS_STORED; i++) {
    const tr = sanitizeTrack(rawTracks[i], i);
    if (!tr) continue;
    if (seenIds.has(tr.id)) tr.id = `${tr.id}_${i}`;
    seenIds.add(tr.id);
    tracks.push(tr);
  }
  out.tracks = tracks;
  out.schemaVersion = SCHEMA_VERSION;
  return out;
}

/* ------------------------------------------------------------------ */
/* Date value helpers for frontmatter priority                          */
/* ------------------------------------------------------------------ */
function frontmatterDateValue(v) {
  if (v == null) return null;
  if (v instanceof Date) {
    return Number.isNaN(v.getTime()) ? null : toIsoDate(v);
  }
  if (typeof v === "string") {
    const s = v.trim();
    if (!s) return null;
    const head = s.slice(0, 10);
    /* A leading YYYY-MM-DD is validated strictly (parseIsoDate): an impossible
     * date such as 2027-02-29 or 2026-13-01 must return null so the filename
     * date takes over. Passing it to new Date() would silently roll it over to
     * 2027-03-01. */
    if (/^(\d{4})-(\d{2})-(\d{2})/.test(s)) return isValidIso(head) ? head : null;
    const fromTitle = extractStudyDatesFromTitle(s);
    if (fromTitle.length) return fromTitle[0];
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      const y = d.getFullYear();
      if (y >= 1900 && y <= 2200) return toIsoDate(d);
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* The plugin                                                          */
/* ------------------------------------------------------------------ */
class ReviewFlowPlugin extends Plugin {
  async onload() {
    this._queueCache = new Map();
    this._queueLoading = new Set();
    this._pendingCache = { key: "", items: [] };
    this._pendingLoading = new Set();
    this._trackSeq = 0;
    this._undoStack = [];
    this._langSelectOpen = false;
    this.lang = "en";
    this.i18n = new I18n("en");

    await this.loadSettings();

    this.license = new LicenseManager(this);
    this.license.recheck();

    /* Keep the .rf-note typography class on ReviewFlow notes at runtime
     * (no cssclasses frontmatter box in the note itself). */
    try {
      if (this.app.workspace && typeof this.app.workspace.on === "function") {
        const redecorate = () => this.decorateNoteViews();
        const refs = ["file-open", "active-leaf-change", "layout-change"].map((ev) => this.app.workspace.on(ev, redecorate));
        for (const ref of refs) {
          try {
            if (ref && typeof this.registerEvent === "function") this.registerEvent(ref);
          } catch (e) {
            /* ignore */
          }
        }
      }
    } catch (err) {
      /* ignore */
    }

    this.registerView(VIEW_TYPE_REVIEWFLOW, (leaf) => new ReviewFlowView(leaf, this));

    this.addRibbonIcon("calendar-check", this.t("ribbon.tooltip"), () => {
      try {
        this.activateView();
      } catch (err) {
        console.error("[ReviewFlow] activateView failed", err);
      }
    });

    this.addCommand({
      id: "open-calendar",
      name: this.t("cmd.open"),
      callback: () => {
        try {
          this.activateView();
        } catch (err) {
          console.error("[ReviewFlow] open-calendar failed", err);
        }
      },
    });

    this.addCommand({
      id: "start-review-today",
      name: this.t("cmd.addToday"),
      checkCallback: (checking) => {
        const file = this.getActiveFile();
        if (!file) return false;
        if (!checking) {
          this.startReviewOnActiveNote().catch((err) => console.error("[ReviewFlow] start-review-today failed", err));
        }
        return true;
      },
    });

    this.addCommand({
      id: "exclude-current-note",
      name: this.t("cmd.exclude"),
      checkCallback: (checking) => {
        const file = this.getActiveFile();
        if (!file) return false;
        if (!checking) {
          Promise.resolve()
            .then(async () => {
              let before;
              await this.app.fileManager.processFrontMatter(file, (fm) => {
                before = Object.prototype.hasOwnProperty.call(fm, "review_exclude") ? deepClone(fm.review_exclude) : undefined;
                fm.review_exclude = true;
              });
              this.pushUndo({
                kind: "exclude",
                label: this.t("undo.label.exclude", { title: file.basename || "" }),
                undo: async () => {
                  await this.app.fileManager.processFrontMatter(file, (fm) => {
                    if (before === undefined) delete fm.review_exclude;
                    else fm.review_exclude = deepClone(before);
                  });
                  return true;
                },
              });
            })
            .then(() => {
              new Notice(this.t("notice.excluded", { title: file.basename }) + this.t("notice.undoHint"));
              this.refreshViews();
            })
            .catch(() => new Notice(this.t("notice.frontmatterFailed", { title: file.basename || "" })));
        }
        return true;
      },
    });

    this.addSettingTab(new ReviewFlowSettingTab(this.app, this));
  }

  async onunload() {
    try {
      if (this.app && this.app.workspace && typeof this.app.workspace.detachLeavesOfType === "function") {
        this.app.workspace.detachLeavesOfType(VIEW_TYPE_REVIEWFLOW);
      }
    } catch (err) {
      console.error("[ReviewFlow] onunload failed", err);
    }
  }

  getActiveFile() {
    try {
      if (this.app && this.app.workspace && typeof this.app.workspace.getActiveFile === "function") {
        return this.app.workspace.getActiveFile() || null;
      }
    } catch (err) {
      /* ignore */
    }
    return null;
  }

  /* ---------------- settings & language ---------------- */
  async loadSettings() {
    let raw = null;
    let failed = false;
    try {
      raw = await this.loadData();
    } catch (err) {
      raw = null;
      failed = true;
    }
    if (typeof raw === "string") {
      try {
        raw = JSON.parse(raw);
      } catch (err) {
        raw = null;
        failed = true;
      }
    }
    if (raw != null && !isPlainObject(raw)) failed = true;
    this.settings = sanitizeSettings(raw);
    this.refreshLanguage();
    if (failed) {
      try {
        new Notice(this.t("notice.settingsLoadFailed"));
      } catch (err) {
        /* ignore */
      }
    }
  }

  async saveSettings() {
    try {
      await this.saveData(this.settings);
      return true;
    } catch (err) {
      console.error("[ReviewFlow] saveSettings failed", err);
      try {
        new Notice(this.t("notice.settingsSaveFailed"));
      } catch (e) {
        /* ignore */
      }
      return false;
    }
  }

  refreshLanguage() {
    this.lang = resolveLanguage(this.settings ? this.settings.language : "auto");
    this.i18n = new I18n(this.lang);
    return this.lang;
  }

  getLang() {
    return this.lang && SUPPORTED_LANGUAGES.indexOf(this.lang) !== -1 ? this.lang : "en";
  }

  t(key, vars) {
    try {
      if (!this.i18n) this.i18n = new I18n(resolveLanguage("auto"));
      return this.i18n.t(key, vars);
    } catch (err) {
      return String(key);
    }
  }

  /* ---------------- license / tier ---------------- */
  isPro() {
    return Boolean(this.license && this.license.isPro());
  }

  openProUpgrade(message) {
    try {
      new ProUpgradeModal(this.app, this, { message: message || "" }).open();
    } catch (err) {
      console.error("[ReviewFlow] openProUpgrade failed", err);
    }
  }

  /* ---------------- undo stack (multi-step LIFO, plugin-level) ---------------- */
  getUndoStack() {
    if (!Array.isArray(this._undoStack)) this._undoStack = [];
    return this._undoStack;
  }

  /* Adds one reversible step { kind, label, undo: async () => boolean }.
   * The stack lives on the plugin (not the view) so harmless re-renders or
   * re-opening the ReviewFlow tab never lose it. Max UNDO_STACK_LIMIT steps. */
  pushUndo(entry) {
    if (!entry || typeof entry.undo !== "function") return null;
    const stack = this.getUndoStack();
    stack.push(entry);
    while (stack.length > UNDO_STACK_LIMIT) stack.shift();
    return entry;
  }

  canUndo() {
    return this.getUndoStack().length > 0;
  }

  peekUndo() {
    const stack = this.getUndoStack();
    return stack.length ? stack[stack.length - 1] : null;
  }

  /* Undoes the latest step only; earlier steps stay on the stack. */
  async undoLast() {
    const stack = this.getUndoStack();
    const entry = stack.pop();
    if (!entry) return false;
    let ok = false;
    try {
      ok = Boolean(await entry.undo());
    } catch (err) {
      console.error("[ReviewFlow] undo failed", err);
      ok = false;
    }
    if (ok) {
      new Notice(entry.label ? this.t("notice.undone", { label: entry.label }) : this.t("notice.taskUndone"));
    } else {
      /* Put the step back so a failed undo (file busy, note changed, ...)
       * never costs the user the rest of the undo history. */
      stack.push(entry);
      new Notice(this.t("notice.undoFailed"));
    }
    this.refreshViews();
    return ok;
  }

  /* ---------------- first-run language picker ---------------- */
  async setLanguageFromPicker(lang) {
    const next = SUPPORTED_LANGUAGES.indexOf(lang) !== -1 ? lang : "en";
    this.settings.language = next;
    this.settings.languageSelected = true;
    this.refreshLanguage();
    await this.saveSettings();
    this.refreshViews();
    return next;
  }

  /* Opens the Language selection popup once on a fresh install (when the view
   * is opened and no language has been chosen yet). Dismissing it leaves
   * languageSelected=false so the app stays usable and the popup returns next
   * time the ReviewFlow view is opened. */
  maybeOpenLanguageSelect() {
    try {
      if (!this.settings || this.settings.languageSelected !== false) return false;
      if (this._langSelectOpen) return false;
      this._langSelectOpen = true;
      new LanguageSelectModal(this.app, this).open();
      return true;
    } catch (err) {
      this._langSelectOpen = false;
      console.error("[ReviewFlow] LanguageSelectModal failed", err);
      return false;
    }
  }

  /* ---------------- runtime .rf-note class (no cssclasses frontmatter) ---------------- */
  /* A note is styled with .rf-note when it sits inside any tracked subject
   * folder (00_ plan notes and 99_ guides included) or is a subject's plan note. */
  isReviewFlowNotePath(path) {
    const p = nfc(String(path == null ? "" : path)).trim();
    if (!p) return false;
    for (const tr of this.getAllTracks()) {
      if (tr && tr.queueFile && nfc(String(tr.queueFile).trim()) === p) return true;
      const folders = Array.isArray(tr.folders) ? tr.folders : [];
      for (const f of folders) {
        const fn = nfc(f).replace(/\/+$/, "");
        if (fn && folderMatches(p, fn)) return true;
      }
    }
    return false;
  }

  decorateMarkdownView(view, on) {
    if (!view) return;
    const els = [];
    try {
      if (view.contentEl) els.push(view.contentEl);
      if (view.containerEl) els.push(view.containerEl);
      if (view.contentEl && typeof view.contentEl.querySelectorAll === "function") {
        const found = view.contentEl.querySelectorAll(
          ".markdown-preview-view, .markdown-rendered, .markdown-source-view, .markdown-preview-container, .inline-title, .cm-editor"
        );
        for (let i = 0; i < found.length; i++) els.push(found[i]);
      }
    } catch (err) {
      /* ignore */
    }
    if (on) {
      const tracked = Array.isArray(view._rfNoteEls) ? view._rfNoteEls : [];
      for (const el of els) {
        if (!el) continue;
        if (typeof el.addClass === "function") el.addClass("rf-note");
        else if (el.classList && typeof el.classList.add === "function") el.classList.add("rf-note");
        if (tracked.indexOf(el) === -1) tracked.push(el);
      }
      view._rfNoteEls = tracked;
    } else {
      const tracked = Array.isArray(view._rfNoteEls) ? view._rfNoteEls : [];
      for (const el of tracked) {
        if (!el) continue;
        if (typeof el.removeClass === "function") el.removeClass("rf-note");
        else if (el.classList && typeof el.classList.remove === "function") el.classList.remove("rf-note");
      }
      view._rfNoteEls = [];
    }
  }

  /* Applies / removes .rf-note on every open Markdown leaf based on its file. */
  decorateNoteViews() {
    try {
      const leaves = this.app.workspace.getLeavesOfType("markdown") || [];
      for (const leaf of leaves) {
        const view = leaf && leaf.view;
        if (!view || !view.file) continue;
        this.decorateMarkdownView(view, this.isReviewFlowNotePath(view.file.path));
      }
    } catch (err) {
      /* ignore */
    }
  }

  /* ---------------- tracks ---------------- */
  getAllTracks() {
    try {
      return Array.isArray(this.settings.tracks) ? this.settings.tracks : [];
    } catch (err) {
      return [];
    }
  }

  /* Tracks the UI may use: Free plan is limited to the first subject. */
  getTracks() {
    const all = this.getAllTracks();
    if (this.isPro()) return all;
    return all.slice(0, FREE_TRACK_LIMIT);
  }

  nextTrackId() {
    this._trackSeq = (this._trackSeq || 0) + 1;
    return `track_${Date.now().toString(36)}_${this._trackSeq}`;
  }

  async addTrack(track) {
    if (!this.isPro() && this.getAllTracks().length >= FREE_TRACK_LIMIT) {
      /* Locked action: always the upgrade checkout modal, never a dead-end toast. */
      this.openProUpgrade(this.t("notice.trackLimit", { limit: FREE_TRACK_LIMIT }));
      return false;
    }
    const clean = sanitizeTrack(track, this.getAllTracks().length);
    if (!clean) {
      new Notice(this.t("trackModal.needName"));
      return false;
    }
    const list = this.getAllTracks().slice();
    list.push(clean);
    this.settings.tracks = list;
    await this.saveSettings();
    this.refreshViews();
    return true;
  }

  async removeTrack(id) {
    const list = this.getAllTracks().filter((tr) => tr.id !== id);
    this.settings.tracks = list;
    await this.saveSettings();
    this.refreshViews();
  }

  /*
   * Updates a subject in place. The track id never changes, and nothing in
   * the vault (notes, review_done, review_snooze) is touched. Editing is
   * allowed on the Free plan too (the 1-subject limit only gates adding).
   */
  async updateTrack(id, patch) {
    const list = this.getAllTracks().slice();
    const idx = list.findIndex((tr) => tr && tr.id === id);
    if (idx === -1) return false;
    const prev = list[idx];
    const merged = Object.assign({}, prev, patch, { id: prev.id });
    const clean = sanitizeTrack(merged, idx);
    if (!clean) {
      new Notice(this.t("trackModal.needName"));
      return false;
    }
    clean.id = prev.id;
    list[idx] = clean;
    this.settings.tracks = list;
    this._pendingCache = { key: "", items: [] };
    await this.saveSettings();
    this.refreshViews();
    return true;
  }

  /* ---------------- built-in example folder (10-second trial) ---------------- */
  exampleFolderName() {
    const raw = String(this.t("example.folderName") || "").trim();
    return raw || "ReviewFlow Example";
  }

  exampleDatedFileName(iso, title) {
    const d = parseIsoDate(iso);
    if (!d) return `${title}.md`;
    const yy = pad2(d.getFullYear() % 100);
    const mm = pad2(d.getMonth() + 1);
    const dd = pad2(d.getDate());
    const wd = weekdayShort(iso, this.getLang());
    return `${yy}.${mm}.${dd}${wd ? "(" + wd + ")" : ""} ${title}.md`;
  }

  /* Human date line used at the top of every ReviewFlow study note:
   * "YYYY-MM-DD (weekday)". Sits ABOVE the H1 so the open note reads as a clean
   * two-line header: 📅 date, then 📘 title. */
  noteDateLine(iso) {
    const wd = weekdayShort(iso, this.getLang());
    return wd ? `${iso} (${wd})` : String(iso);
  }

  /* Standard study-plan note body. ReviewFlow notes carry NO YAML frontmatter
   * (no YAML properties box); the .rf-note typography class is applied at runtime by
   * decorateNoteViews() and 00_/99_ notes are kept out of reviews by name. */
  buildQueueNoteContent(calloutKey, checklist) {
    const parts = [
      `# ${this.t("example.queueHeading")}`,
      "",
      String(this.t(calloutKey) || "").trim(),
      "",
      "---",
    ];
    const body = parts.join("\n");
    return checklist ? `${body}\n\n${checklist}\n` : `${body}\n`;
  }

  buildExampleEntries(todayIso) {
    const base = isValidIso(todayIso) ? todayIso : toIsoDate(new Date());
    const folder = this.exampleFolderName();
    const entries = [];
    entries.push({
      path: `${folder}/${this.t("example.guideFile")}`,
      content: `${this.t("example.guideBody")}\n`,
    });
    const offsets = [7, 3, 1];
    for (let n = 1; n <= 3; n++) {
      const title = this.t("example.note" + n + ".title");
      const iso = addDaysIso(base, -offsets[n - 1]);
      const body = String(this.t("example.note" + n + ".body") || "").replace(/\{\{date\}\}/g, this.noteDateLine(iso));
      entries.push({
        path: `${folder}/${this.exampleDatedFileName(iso, title)}`,
        content: `${body}\n`,
      });
    }
    const checklist = [this.t("example.queueItem1"), this.t("example.queueItem2"), this.t("example.queueItem3")].join("\n");
    entries.push({
      path: `${folder}/${this.t("example.queueFile")}`,
      content: this.buildQueueNoteContent("example.queueCallout", checklist),
    });
    return entries;
  }

  async createExampleFolder() {
    try {
      const todayIso = toIsoDate(new Date());
      const folder = this.exampleFolderName();
      const entries = this.buildExampleEntries(todayIso);
      await this.ensureFolder(folder);
      let created = 0;
      let skipped = 0;
      for (const ent of entries) {
        try {
          if (this.app.vault.getAbstractFileByPath(ent.path)) {
            skipped += 1;
            continue;
          }
          await this.app.vault.create(ent.path, ent.content);
          created += 1;
        } catch (err) {
          /* the file may have appeared in the meantime - never overwrite */
          skipped += 1;
        }
      }
      const queuePath = `${folder}/${this.t("example.queueFile")}`;
      const tracks = this.getAllTracks();
      const covered = tracks.some(
        (tr) => Array.isArray(tr.folders) && tr.folders.some((f) => normalizeFolderPath(f) === folder)
      );
      let trackAdded = false;
      if (!covered && (tracks.length === 0 || this.isPro())) {
        trackAdded = await this.addTrack({
          id: this.nextTrackId(),
          name: this.t("example.trackName") || folder,
          color: TRACK_COLORS[2].value,
          folders: [folder],
          queueFile: queuePath,
        });
      }
      this.refreshViews();
      if (created > 0) {
        if (trackAdded) new Notice(this.t("notice.exampleReady", { folder, count: created }));
        else if (!covered && tracks.length > 0 && !this.isPro()) new Notice(this.t("notice.exampleFolderOnly"));
        else new Notice(this.t("notice.exampleCreated", { folder, count: created }));
      } else if (trackAdded) {
        new Notice(this.t("notice.exampleReady", { folder, count: entries.length }));
      } else {
        new Notice(this.t("notice.exampleExists", { folder }));
      }
      return { folder, created, skipped, trackAdded, entries };
    } catch (err) {
      console.error("[ReviewFlow] createExampleFolder failed", err);
      try {
        new Notice(this.t("notice.exampleFailed", { error: safeErrorMessage(err) }));
      } catch (e) {
        /* ignore */
      }
      return { folder: "", created: 0, skipped: 0, trackAdded: false, entries: [] };
    }
  }

  /* ---------------- schedule ---------------- */
  getIntervals() {
    return parseIntervals(this.settings.intervals, this.settings.showStudyDay);
  }

  formatBadgeLabel(studyDate, keyword, step) {
    return formatBadge(studyDate, keyword, step, this.settings.badgeFormat, this.getLang());
  }

  /* Muted date line on review cards (top line of the two-line card header).
   * Honors the badge format setting but never carries the keyword — the title
   * gets its own bold line below. */
  formatCardDate(studyDate, step, badgeFormat, lang) {
    const d = parseIsoDate(studyDate);
    if (!d) return nfc(studyDate == null ? "" : studyDate);
    const mm = pad2(d.getMonth() + 1);
    const dd = pad2(d.getDate());
    const yy = pad2(d.getFullYear() % 100);
    const fmt = BADGE_FORMATS.indexOf(badgeFormat) !== -1 ? badgeFormat : "dot-keyword";
    if (fmt === "slash-year") return `${yy}/${mm}/${dd}`;
    if (fmt === "dot-weekday") return `${mm}.${dd} ${weekdayShort(studyDate, lang)}`.trim();
    if (fmt === "slash-step") {
      const n = toInt(step, 0);
      const stepText = n > 0 ? "D+" + n : translate(lang, "badge.day0");
      return `${mm}/${dd} · ${stepText}`;
    }
    return `${mm}.${dd}`;
  }

  /* ---------------- views ---------------- */
  async activateView() {
    const workspace = this.app.workspace;
    let leaf = workspace.getLeavesOfType(VIEW_TYPE_REVIEWFLOW)[0];
    if (!leaf) {
      leaf = workspace.getLeaf("tab");
      await leaf.setViewState({ type: VIEW_TYPE_REVIEWFLOW, active: true });
    }
    if (typeof workspace.revealLeaf === "function") workspace.revealLeaf(leaf);
  }

  refreshViews() {
    try {
      const leaves = this.app.workspace.getLeavesOfType(VIEW_TYPE_REVIEWFLOW) || [];
      for (const leaf of leaves) {
        try {
          if (leaf && leaf.view && typeof leaf.view.render === "function") leaf.view.render();
        } catch (err) {
          console.error("[ReviewFlow] view refresh failed", err);
        }
      }
    } catch (err) {
      /* ignore */
    }
    /* Track folders may have changed — refresh the runtime .rf-note class too. */
    this.decorateNoteViews();
  }

  /* ---------------- safe file access ---------------- */
  async safeRead(file) {
    try {
      if (!file) return null;
      if (typeof this.app.vault.cachedRead === "function") {
        const out = await this.app.vault.cachedRead(file);
        return typeof out === "string" ? out : null;
      }
      const out2 = await this.app.vault.read(file);
      return typeof out2 === "string" ? out2 : null;
    } catch (err) {
      return null;
    }
  }

  async ensureFolder(folderPath) {
    const parts = nfc(folderPath).split("/").filter(Boolean);
    let cur = "";
    for (const p of parts) {
      cur = cur ? `${cur}/${p}` : p;
      try {
        if (!this.app.vault.getAbstractFileByPath(cur)) {
          await this.app.vault.createFolder(cur);
        }
      } catch (err) {
        /* folder may already exist (race) - safe to ignore */
      }
    }
  }

  /* ---------------- review collection ---------------- */
  matchTrack(pathNfc, fm, tracks) {
    const fmTrack = String((fm && (fm.review_track || fm.track)) || "").trim();
    if (fmTrack) {
      const lower = nfc(fmTrack).toLowerCase();
      const hit = tracks.find((tr) => tr.id === fmTrack || nfc(tr.name).toLowerCase() === lower);
      if (hit) return hit;
    }
    let best = null;
    let bestLen = -1;
    for (const tr of tracks) {
      const folders = Array.isArray(tr.folders) ? tr.folders : [];
      for (const f of folders) {
        const fn = nfc(f).replace(/\/+$/, "");
        if (fn && folderMatches(pathNfc, fn) && fn.length > bestLen) {
          best = tr;
          bestLen = fn.length;
        }
      }
    }
    return best;
  }

  /*
   * Collects all review items for the active (tier-gated) tracks.
   * Study-date priority (zero template required):
   *   1. frontmatter review_start / study_date / date
   *   2. filename date (YYYY-MM-DD, YYYY.MM.DD, YY.MM.DD(wd), YY-MM-DD, YYMMDD, multi-date)
   *   3. file creation date when settings.fallbackToCtime is on (default on)
   */
  collectReviewItems() {
    const tracks = this.getTracks();
    const out = [];
    if (!tracks.length) return out;
    let intervals = DEFAULT_INTERVALS.slice();
    try {
      intervals = this.getIntervals();
    } catch (err) {
      intervals = DEFAULT_INTERVALS.slice();
    }
    const minDate = isValidIso(this.settings.autoStartFromDate) ? this.settings.autoStartFromDate : "";
    const doneThrough = this.isPro() && isValidIso(this.settings.autoDoneThrough) ? this.settings.autoDoneThrough : "";
    const queuePaths = new Set();
    for (const tr of tracks) {
      if (tr && tr.queueFile) {
        const qp = nfc(String(tr.queueFile).trim());
        if (qp) queuePaths.add(qp);
      }
    }
    let files = [];
    try {
      files = this.app.vault.getMarkdownFiles() || [];
    } catch (err) {
      files = [];
    }
    for (const file of files) {
      try {
        const pathNfc = nfc(file.path);
        if (queuePaths.has(pathNfc)) continue;
        const cache = this.app.metadataCache.getFileCache(file);
        const fm = (cache && cache.frontmatter) || {};
        if (fm.review_exclude === true || fm.review_exclude === "true") continue;
        const explicitlyEnabled = fm.review_enabled === true || fm.review_enabled === "true";
        /* 00_ plan notes and 99_ guides stay out of reviews by name (generated
         * notes carry no frontmatter). Manual review_enabled: true still wins. */
        if (isSystemNoteBasename(file.basename) && !explicitlyEnabled) continue;
        let matchedTrack = this.matchTrack(pathNfc, fm, tracks);
        if (!matchedTrack) {
          if (!explicitlyEnabled) continue;
          matchedTrack = tracks[0];
          if (!matchedTrack) continue;
        }

        let studyDates = [];
        const fmDate = frontmatterDateValue(fm.review_start) || frontmatterDateValue(fm.study_date) || frontmatterDateValue(fm.date);
        if (fmDate) studyDates = [fmDate];
        if (!studyDates.length) studyDates = extractStudyDatesFromTitle(file.basename);
        if (!studyDates.length && this.settings.fallbackToCtime) {
          const rawCt = file.stat && file.stat.ctime;
          const ct = rawCt instanceof Date ? rawCt.getTime() : Number(rawCt);
          if (Number.isFinite(ct) && ct > 0) studyDates = [toIsoDate(new Date(ct))];
        }
        if (!studyDates.length) continue;

        const doneSet = new Set(normalizeDoneKeys(fm.review_done));
        const snoozeMap = normalizeSnoozeMap(fm.review_snooze);
        const title = nfc(file.basename).slice(0, MAX_TITLE_LENGTH);
        const shortTitle = shortTitleFromBasename(title);
        const trackColor = matchedTrack.color || PALETTE.amber;
        const multi = studyDates.length > 1;

        for (const studyDate of studyDates) {
          for (const step of intervals) {
            const baseDue = addDaysIso(studyDate, step);
            if (!baseDue) continue;
            const doneKey = `${studyDate}:${step}`;
            const legacyKey = String(step);
            const dueDate = snoozeMap[doneKey] || snoozeMap[legacyKey] || baseDue;
            if (minDate && dueDate < minDate) continue;
            const isDone =
              doneSet.has(doneKey) ||
              (!multi && doneSet.has(legacyKey)) ||
              Boolean(doneThrough && dueDate <= doneThrough);
            out.push({
              file,
              title,
              shortTitle,
              trackId: matchedTrack.id,
              trackName: matchedTrack.name,
              trackColor,
              studyDate,
              step,
              dueDate,
              doneKey,
              done: isDone,
            });
          }
        }
      } catch (err) {
        console.error("[ReviewFlow] skipped note", err);
      }
    }
    return out;
  }

  /* Free tier: only the most recent FREE_HISTORY_DAYS of study notes are visible. */
  applyHistoryWindow(items, todayIso) {
    if (this.isPro()) {
      return { items: items.slice(), hiddenItems: 0, hiddenNotes: 0, limited: false, cutoffIso: null, days: FREE_HISTORY_DAYS };
    }
    const cutoffIso = addDaysIso(todayIso, -(FREE_HISTORY_DAYS - 1)) || todayIso;
    const visible = [];
    let hiddenItems = 0;
    const hiddenFiles = new Set();
    for (const it of items) {
      if (it.studyDate >= cutoffIso) {
        visible.push(it);
      } else {
        hiddenItems += 1;
        hiddenFiles.add(nfc(it.file && it.file.path ? it.file.path : it.title));
      }
    }
    return {
      items: visible,
      hiddenItems,
      hiddenNotes: hiddenFiles.size,
      limited: hiddenNotesCount(hiddenFiles) > 0,
      cutoffIso,
      days: FREE_HISTORY_DAYS,
    };
  }

  /* key: `${trackId}|${studyDate}` -> number of fully completed steps */
  buildProgressMap(items, intervals) {
    const stepMap = new Map();
    for (const it of items) {
      const key = `${it.trackId}|${it.studyDate}`;
      let m = stepMap.get(key);
      if (!m) {
        m = new Map();
        stepMap.set(key, m);
      }
      let s = m.get(it.step);
      if (!s) {
        s = { any: false, allDone: true };
        m.set(it.step, s);
      }
      s.any = true;
      if (!it.done) s.allDone = false;
    }
    const out = new Map();
    for (const entry of stepMap.entries()) {
      const key = entry[0];
      const m = entry[1];
      let doneSteps = 0;
      for (const step of intervals) {
        const s = m.get(step);
        if (s && s.allDone) doneSteps += 1;
      }
      out.set(key, doneSteps);
    }
    return out;
  }

  groupIntoBatches(items) {
    const map = new Map();
    for (const it of items) {
      const key = `${it.dueDate}|${it.studyDate}|${it.step}|${it.trackId}`;
      let b = map.get(key);
      if (!b) {
        b = {
          key,
          dueDate: it.dueDate,
          studyDate: it.studyDate,
          step: it.step,
          trackId: it.trackId,
          trackName: it.trackName,
          trackColor: it.trackColor,
          shortTitle: it.shortTitle || it.title,
          items: [],
          allDone: true,
        };
        map.set(key, b);
      }
      b.items.push(it);
      if (!it.done) b.allDone = false;
    }
    return Array.from(map.values());
  }

  /* ---------------- frontmatter writes (non-destructive) ---------------- */
  /* Marks/unmarks every review step in a card. One call = ONE undo step that
   * restores each note's exact previous `review_done` value. */
  async setBatchDone(items, done) {
    if (!Array.isArray(items)) return;
    const snapshots = [];
    for (const it of items) {
      try {
        await this.app.fileManager.processFrontMatter(it.file, (fm) => {
          const hadPrev = Object.prototype.hasOwnProperty.call(fm, "review_done");
          const prev = hadPrev ? deepClone(fm.review_done) : undefined;
          const set = new Set(normalizeDoneKeys(fm.review_done));
          const key = it.doneKey || `${it.studyDate}:${it.step}`;
          const legacy = String(it.step);
          if (done) {
            set.add(key);
            set.delete(legacy);
          } else {
            set.delete(key);
            set.delete(legacy);
          }
          const arr = serializeDoneKeys(set);
          if (arr.length) fm.review_done = arr;
          else delete fm.review_done;
          snapshots.push({ file: it.file, hadPrev, prev });
        });
      } catch (err) {
        console.error("[ReviewFlow] setBatchDone failed", err);
        new Notice(this.t("notice.frontmatterFailed", { title: it.shortTitle || it.title || "" }));
      }
    }
    if (!snapshots.length) return;
    const first = items[0] || {};
    const title = first.shortTitle || first.title || "";
    const label = done ? this.t("undo.label.batchDone", { label: title }) : this.t("undo.label.batchUndone", { label: title });
    this.pushUndo({
      kind: "batchDone",
      label,
      undo: async () => {
        let any = false;
        for (const snap of snapshots) {
          try {
            await this.app.fileManager.processFrontMatter(snap.file, (fm) => {
              if (snap.hadPrev) fm.review_done = deepClone(snap.prev);
              else delete fm.review_done;
            });
            any = true;
          } catch (err) {
            console.error("[ReviewFlow] undo setBatchDone failed", err);
          }
        }
        return any;
      },
    });
  }

  /* Moves review steps to a date (single "today" move or the bulk move-all).
   * One call = ONE undo step restoring each note's previous `review_snooze`. */
  async snoozeItems(items, targetIso, opts) {
    if (!Array.isArray(items) || !parseIsoDate(targetIso)) return;
    const byFile = new Map();
    for (const it of items) {
      if (!byFile.has(it.file)) byFile.set(it.file, []);
      byFile.get(it.file).push(it);
    }
    const snapshots = [];
    for (const entry of byFile.entries()) {
      const file = entry[0];
      const list = entry[1];
      try {
        await this.app.fileManager.processFrontMatter(file, (fm) => {
          const hadPrev = Object.prototype.hasOwnProperty.call(fm, "review_snooze");
          const prev = hadPrev ? deepClone(fm.review_snooze) : undefined;
          const map = normalizeSnoozeMap(fm.review_snooze);
          for (const it of list) map[`${it.studyDate}:${it.step}`] = targetIso;
          fm.review_snooze = map;
          snapshots.push({ file, hadPrev, prev });
        });
      } catch (err) {
        console.error("[ReviewFlow] snoozeItems failed", err);
        new Notice(this.t("notice.frontmatterFailed", { title: (list[0] && list[0].shortTitle) || "" }));
      }
    }
    if (!snapshots.length) return;
    const first = items[0] || {};
    const label =
      (opts && opts.label) ||
      this.t("undo.label.snooze", { label: first.shortTitle || first.title || "" });
    this.pushUndo({
      kind: "snooze",
      label,
      undo: async () => {
        let any = false;
        for (const snap of snapshots) {
          try {
            await this.app.fileManager.processFrontMatter(snap.file, (fm) => {
              if (snap.hadPrev) fm.review_snooze = deepClone(snap.prev);
              else delete fm.review_snooze;
            });
            any = true;
          } catch (err) {
            console.error("[ReviewFlow] undo snoozeItems failed", err);
          }
        }
        return any;
      },
    });
  }

  /* Marks every review due on/before cutoff as done. ONE undo step restores
   * each note's exact previous `review_done` value. */
  async persistDoneThrough(cutoffIso) {
    if (!this.isPro()) {
      this.openProUpgrade(this.t("notice.autoDonePro"));
      return 0;
    }
    if (!isValidIso(cutoffIso)) return 0;
    const items = this.collectReviewItems();
    const byFile = new Map();
    for (const it of items) {
      if (it.dueDate <= cutoffIso) {
        if (!byFile.has(it.file)) byFile.set(it.file, []);
        byFile.get(it.file).push(it);
      }
    }
    let count = 0;
    const snapshots = [];
    for (const entry of byFile.entries()) {
      const file = entry[0];
      const list = entry[1];
      try {
        await this.app.fileManager.processFrontMatter(file, (fm) => {
          const hadPrev = Object.prototype.hasOwnProperty.call(fm, "review_done");
          const prev = hadPrev ? deepClone(fm.review_done) : undefined;
          const beforeCount = count;
          const set = new Set(normalizeDoneKeys(fm.review_done));
          for (const it of list) {
            const key = it.doneKey || `${it.studyDate}:${it.step}`;
            const legacy = String(it.step);
            if (!set.has(key)) {
              set.add(key);
              count += 1;
            }
            set.delete(legacy);
          }
          const arr = serializeDoneKeys(set);
          if (arr.length) fm.review_done = arr;
          else delete fm.review_done;
          if (count !== beforeCount) snapshots.push({ file, hadPrev, prev });
        });
      } catch (err) {
        console.error("[ReviewFlow] persistDoneThrough failed", err);
        new Notice(this.t("notice.frontmatterFailed", { title: (file && file.basename) || "" }));
      }
    }
    if (count > 0 && snapshots.length) {
      this.pushUndo({
        kind: "persistDone",
        label: this.t("undo.label.persistDone", { count }),
        undo: async () => {
          let any = false;
          for (const snap of snapshots) {
            try {
              await this.app.fileManager.processFrontMatter(snap.file, (fm) => {
                if (snap.hadPrev) fm.review_done = deepClone(snap.prev);
                else delete fm.review_done;
              });
              any = true;
            } catch (err) {
              console.error("[ReviewFlow] undo persistDoneThrough failed", err);
            }
          }
          return any;
        },
      });
    }
    return count;
  }

  /* ---------------- "Start today" command / button ---------------- */
  async startReviewOnActiveNote() {
    const file = this.getActiveFile();
    if (!file) {
      new Notice(this.t("notice.noActiveFile"));
      return false;
    }
    const todayIso = toIsoDate(new Date());
    try {
      let before = null;
      await this.app.fileManager.processFrontMatter(file, (fm) => {
        const snap = {};
        for (const k of ["review_start", "review_enabled", "review_exclude"]) {
          snap[k] = Object.prototype.hasOwnProperty.call(fm, k) ? deepClone(fm[k]) : undefined;
        }
        before = snap;
        fm.review_start = todayIso;
        fm.review_enabled = true;
        delete fm.review_exclude;
      });
      this.pushUndo({
        kind: "startReview",
        label: this.t("undo.label.startReview", { title: file.basename || "" }),
        undo: async () => {
          await this.app.fileManager.processFrontMatter(file, (fm) => {
            for (const k of ["review_start", "review_enabled", "review_exclude"]) {
              if (before && before[k] !== undefined) fm[k] = deepClone(before[k]);
              else delete fm[k];
            }
          });
          return true;
        },
      });
      new Notice(this.t("notice.addedToday", { title: file.basename, date: todayIso }) + this.t("notice.undoHint"));
      this.refreshViews();
      return true;
    } catch (err) {
      console.error("[ReviewFlow] startReviewOnActiveNote failed", err);
      new Notice(this.t("notice.frontmatterFailed", { title: file.basename || "" }));
      return false;
    }
  }

  /* ---------------- study queue ---------------- */
  getQueueState(track) {
    try {
      if (!track || !track.queueFile) return null;
      const path = nfc(String(track.queueFile).trim());
      if (!path) return null;
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!file) {
        return { missing: true, loading: false, path, items: [], next: null, done: 0, total: 0 };
      }
      const mtime = (file.stat && file.stat.mtime) || 0;
      const cached = this._queueCache.get(path);
      if (cached && cached.mtime === mtime) return cached.state;
      if (!this._queueLoading.has(path)) {
        this._queueLoading.add(path);
        this.safeRead(file)
          .then((text) => {
            this._queueLoading.delete(path);
            if (text == null) return;
            const parsed = parseQueueText(text);
            const state = {
              missing: false,
              loading: false,
              path,
              items: parsed.items,
              next: parsed.next,
              done: parsed.done,
              total: parsed.total,
              hasExplicitHeaders: parsed.hasExplicitHeaders,
            };
            const prev = this._queueCache.get(path);
            this._queueCache.set(path, { mtime, state });
            if (!prev || prev.mtime !== mtime) this.refreshViews();
          })
          .catch(() => {
            this._queueLoading.delete(path);
          });
      }
      if (cached) return cached.state;
      return { missing: false, loading: true, path, items: [], next: null, done: 0, total: 0 };
    } catch (err) {
      return { missing: true, loading: false, path: "", items: [], next: null, done: 0, total: 0 };
    }
  }

  async startNextFromQueue(track, todayIso) {
    try {
      if (!track || !track.queueFile) return false;
      const queuePath = nfc(String(track.queueFile).trim());
      if (!queuePath) return false;
      const qFile = this.app.vault.getAbstractFileByPath(queuePath);
      if (!qFile) {
        new Notice(this.t("queue.missing", { path: queuePath }));
        return false;
      }
      let text = null;
      try {
        text = await this.app.vault.read(qFile);
      } catch (err) {
        text = null;
      }
      if (typeof text !== "string") {
        new Notice(this.t("queue.missing", { path: queuePath }));
        return false;
      }
      const parsed = parseQueueText(text);
      const next = parsed.next;
      if (!next || !next.title) {
        new Notice(parsed.total ? this.t("queue.complete") : this.t("queue.empty"));
        return false;
      }
      if (!this.isPro() && parsed.done >= FREE_QUEUE_LIMIT) {
        /* Locked action: open the upgrade checkout modal directly. */
        this.openProUpgrade(this.t("notice.queuePro", { limit: FREE_QUEUE_LIMIT }));
        return false;
      }
      const d = parseIsoDate(todayIso);
      if (!d) return false;
      const yy = pad2(d.getFullYear() % 100);
      const mm = pad2(d.getMonth() + 1);
      const dd = pad2(d.getDate());
      const wd = weekdayShort(todayIso, this.getLang());
      const safeTitle =
        String(next.title)
          .replace(/[\\/:*?"<>|#^\[\]]/g, "-")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 120) || "lesson";
      const rawFolder = track.folders && track.folders[0] ? nfc(track.folders[0]) : "";
      const targetFolder = rawFolder.replace(/^\/+|\/+$/g, "");
      const baseName = `${yy}.${mm}.${dd}${wd ? "(" + wd + ")" : ""} ${safeTitle}`;
      let notePath = (targetFolder ? targetFolder + "/" : "") + baseName + ".md";
      let suffix = 2;
      while (this.app.vault.getAbstractFileByPath(notePath) && suffix < 100) {
        notePath = (targetFolder ? targetFolder + "/" : "") + `${baseName} (${suffix}).md`;
        suffix += 1;
      }
      if (targetFolder) await this.ensureFolder(targetFolder);

      const tasks = next.tasks && next.tasks.length
        ? next.tasks
        : [this.t("note.defaultTask1"), this.t("note.defaultTask2"), this.t("note.defaultTask3")];
      const checklist = tasks.map((x) => `- [ ] ${x}`).join("\n");
      const useHighlight =
        this.isPro() && Boolean(normalizeColor(this.settings.majorHighlightColor) || normalizeColor(this.settings.minorHighlightColor));
      const headingText = useHighlight
        ? formatHighlightedHeading(next.title, this.settings.majorHighlightColor, this.settings.minorHighlightColor)
        : next.title;
      /* No YAML frontmatter: the note opens with the clean two-line header
       * (📅 date above 📘 title) and gets .rf-note at runtime instead. */
      const body = [
        `📅\u2002${this.noteDateLine(todayIso)}`,
        "",
        `# 📘\u2002${headingText}`,
        "",
        "---",
        "",
        `## ✅\u2002${this.t("note.todayTasks")}`,
        "",
        checklist,
        "",
        "---",
        "",
        `## 📝\u2002${this.t("note.memo")}`,
        "",
        "- ",
        "",
      ].join("\n");

      let newFile;
      try {
        newFile = await this.app.vault.create(notePath, body);
      } catch (err) {
        new Notice(this.t("notice.queueCreateFailed", { error: safeErrorMessage(err) }));
        return false;
      }

      try {
        const updated = flipCheckboxInText(text, next.lineIndex, null) || flipCheckboxQueueLine(text, next.lineIndex);
        if (updated != null) await this.app.vault.modify(qFile, updated);
      } catch (err) {
        console.error("[ReviewFlow] queue update failed", err);
        new Notice(this.t("notice.queueUpdateFailed"));
      }

      this._queueCache.delete(queuePath);
      this._pendingCache = { key: "", items: [] };
      try {
        await this.app.workspace.getLeaf("tab").openFile(newFile);
      } catch (err) {
        /* opening is best-effort */
      }
      new Notice(this.t("notice.queueStarted", { title: next.title }));
      this.refreshViews();
      return true;
    } catch (err) {
      console.error("[ReviewFlow] startNextFromQueue failed", err);
      new Notice(this.t("notice.actionFailed", { message: safeErrorMessage(err) }));
      return false;
    }
  }

  defaultQueueFileName() {
    const raw = String(this.t("queue.defaultFile") || "").trim();
    return raw || "Study Plan.md";
  }

  /* Creates a fresh study-plan note only when it does not exist yet.
   * Existing notes are never overwritten. Returns { ok, created, path }. */
  async ensureQueueNote(queuePath) {
    const path = nfc(String(queuePath == null ? "" : queuePath)).trim().replace(/^\/+|\/+$/g, "");
    if (!path) return { ok: false, created: false, path: "" };
    try {
      const existing = this.app.vault.getAbstractFileByPath(path);
      if (existing) return { ok: true, created: false, path };
      const dir = path.split("/").slice(0, -1).join("/");
      if (dir) await this.ensureFolder(dir);
      const content = this.buildQueueNoteContent("queue.autoNote", "");
      await this.app.vault.create(path, content);
      this._queueCache.delete(path);
      return { ok: true, created: true, path };
    } catch (err) {
      console.error("[ReviewFlow] ensureQueueNote failed", err);
      return { ok: false, created: false, path };
    }
  }

  /* Appends checklist items to a subject's study-plan note. When the subject
   * has no plan note yet (or the file is missing on disk) the note is created
   * with the standard heading and wired to the subject. Existing items are
   * never modified or removed. */
  async appendQueueItems(track, titles) {
    try {
      if (!track) return false;
      const list = (Array.isArray(titles) ? titles : [])
        .map((x) => String(x == null ? "" : x).replace(/\s+/g, " ").trim())
        .filter(Boolean);
      if (!list.length) return false;
      const prevQueueFile = nfc(String(track.queueFile || "").trim());
      let queuePath = prevQueueFile;
      let linkTrack = false;
      if (!queuePath) {
        const rawFolder = track.folders && track.folders[0] ? nfc(track.folders[0]) : "";
        const folder = rawFolder.replace(/^\/+|\/+$/g, "");
        queuePath = (folder ? folder + "/" : "") + this.defaultQueueFileName();
        linkTrack = true;
      }
      const checklist = list.map((title) => `- [ ] ${title}`).join("\n");
      const freshNote = () => this.buildQueueNoteContent("queue.autoNote", checklist);
      const file = this.app.vault.getAbstractFileByPath(queuePath);
      let prevText = null;
      let createdNew = false;
      if (file) {
        let text = null;
        try {
          text = await this.app.vault.read(file);
        } catch (err) {
          text = null;
        }
        if (typeof text !== "string") text = "";
        prevText = text;
        let next;
        if (!text.trim()) {
          next = freshNote();
        } else {
          next = text.replace(/\s+$/, "") + "\n\n" + checklist + "\n";
        }
        await this.app.vault.modify(file, next);
        const fileRef = file;
        const before = prevText;
        this.pushUndo({
          kind: "queueAdd",
          label: this.t("undo.label.queueAdd", { count: list.length }),
          undo: async () => {
            await this.app.vault.modify(fileRef, before);
            this._queueCache.delete(queuePath);
            this._pendingCache = { key: "", items: [] };
            this.refreshViews();
            return true;
          },
        });
      } else {
        const dir = queuePath.split("/").slice(0, -1).join("/");
        if (dir) await this.ensureFolder(dir);
        const made = await this.app.vault.create(queuePath, freshNote());
        createdNew = true;
        if (made) {
          const queueTrackId = track.id;
          this.pushUndo({
            kind: "queueAdd",
            label: this.t("undo.label.queueAdd", { count: list.length }),
            undo: async () => {
              try {
                const fm = this.app.fileManager;
                if (fm && typeof fm.trashFile === "function") await fm.trashFile(made);
                else if (typeof this.app.vault.delete === "function") await this.app.vault.delete(made);
                else return false;
                /* The subject was just pointed at this new plan note — forget
                 * it again so the panel does not keep looking for a trashed
                 * file (original value restored: "" for a subject without one). */
                try {
                  if (queueTrackId) {
                    const cur = this.getAllTracks().find((tr) => tr && tr.id === queueTrackId);
                    if (cur && nfc(String(cur.queueFile || "").trim()) === queuePath) {
                      await this.updateTrack(queueTrackId, { queueFile: prevQueueFile });
                    }
                  } else if (track && nfc(String(track.queueFile || "").trim()) === queuePath) {
                    track.queueFile = prevQueueFile;
                  }
                } catch (err) {
                  console.error("[ReviewFlow] undo queueFile restore failed", err);
                }
                this._queueCache.delete(queuePath);
                this._pendingCache = { key: "", items: [] };
                this.refreshViews();
                return true;
              } catch (err) {
                console.error("[ReviewFlow] undo queue note create failed", err);
                return false;
              }
            },
          });
        }
      }
      if (linkTrack) {
        if (track.id) await this.updateTrack(track.id, Object.assign({}, track, { queueFile: queuePath }));
        else track.queueFile = queuePath;
      }
      this._queueCache.delete(queuePath);
      this._pendingCache = { key: "", items: [] };
      this.refreshViews();
      new Notice(this.t("queue.bulkAdded", { count: list.length }) + this.t("notice.undoHint"));
      return true;
    } catch (err) {
      console.error("[ReviewFlow] appendQueueItems failed", err);
      new Notice(this.t("notice.actionFailed", { message: safeErrorMessage(err) }));
      return false;
    }
  }

  computeWeeklyProgress(track, todayIso) {
    const goal = clamp(toInt(this.settings.weeklyGoal, 6), 1, 7);
    const today = parseIsoDate(todayIso);
    if (!today || !track) {
      return { done: 0, goal, startIso: todayIso, endIso: todayIso, rangeLabel: "", weekStart: "sun" };
    }
    const weekStart = this.settings.weekStart === "mon" ? "mon" : "sun";
    const back = weekStart === "mon" ? (today.getDay() + 6) % 7 : today.getDay();
    const start = new Date(today.getFullYear(), today.getMonth(), today.getDate() - back);
    const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    const startIso = toIsoDate(start);
    const endIso = toIsoDate(end);
    const rangeLabel = `${shortMd(startIso)}–${shortMd(endIso)}`;
    // Count distinct study dates inside the current week using the same
    // 3-tier date recognition as the calendar (frontmatter / filename / ctime).
    const unique = new Set();
    try {
      const items = this.collectReviewItems();
      for (const it of items) {
        if (it.trackId !== track.id) continue;
        if (it.studyDate >= startIso && it.studyDate <= endIso) unique.add(it.studyDate);
      }
    } catch (err) {
      /* ignore */
    }
    return { done: unique.size, goal, startIso, endIso, rangeLabel, weekStart };
  }

  /* ---------------- live pending tasks (Pro) ---------------- */
  getPendingCandidates(track) {
    const queuePath = track && track.queueFile ? nfc(String(track.queueFile).trim()) : "";
    const folders = ((track && track.folders) || []).map((f) => nfc(f).replace(/\/+$/, "")).filter(Boolean);
    let files = [];
    try {
      files = this.app.vault.getMarkdownFiles() || [];
    } catch (err) {
      files = [];
    }
    const out = [];
    for (const f of files) {
      try {
        const pn = nfc(f.path);
        if (queuePath && pn === queuePath) continue;
        if (!folders.some((fd) => folderMatches(pn, fd))) continue;
        /* 00_ plan notes and 99_ guides (no frontmatter) never leak their
         * checklist lines into the live pending list. */
        if (isSystemNoteBasename(f.basename)) continue;
        /* Manual review_exclude: true is still honoured. */
        const cache = this.app.metadataCache && typeof this.app.metadataCache.getFileCache === "function"
          ? this.app.metadataCache.getFileCache(f)
          : null;
        const fm = (cache && cache.frontmatter) || {};
        if (fm.review_exclude === true || fm.review_exclude === "true") continue;
        out.push(f);
      } catch (err) {
        /* skip */
      }
    }
    out.sort((a, b) => {
      const ma = (a.stat && a.stat.mtime) || 0;
      const mb = (b.stat && b.stat.mtime) || 0;
      if (mb !== ma) return mb - ma;
      return nfc(a.path).localeCompare(nfc(b.path));
    });
    return out.slice(0, PENDING_SCAN_LIMIT);
  }

  pendingKeyFor(track, files) {
    const sig = files.map((f) => `${nfc(f.path)}:${(f.stat && f.stat.mtime) || 0}`).join("|");
    return `${track.id}|${sig}`;
  }

  getPendingTasks(track) {
    try {
      if (!track) return [];
      const files = this.getPendingCandidates(track);
      const key = this.pendingKeyFor(track, files);
      if (this._pendingCache && this._pendingCache.key === key) return this._pendingCache.items;
      if (!this._pendingLoading.has(key)) {
        this._pendingLoading.add(key);
        const jobs = files.map((file) =>
          this.safeRead(file).then((text) => {
            if (typeof text !== "string" || !text) return [];
            try {
              const dates = extractStudyDatesFromTitle(file.basename);
              const studyDate = dates.length ? dates[0] : "";
              const lines = text.split(/\r?\n/);
              const res = [];
              for (let i = 0; i < lines.length; i++) {
                if (!/^\s*[-*+]\s*\[\s\]\s+/.test(lines[i])) continue;
                const m = /^\s*[-*+]\s*\[\s\]\s+(.+)$/.exec(lines[i]);
                if (!m) continue;
                res.push({
                  file,
                  studyDate,
                  lineIndex: i,
                  rawText: lines[i],
                  text: m[1].trim().slice(0, MAX_TITLE_LENGTH),
                });
              }
              return res;
            } catch (err) {
              return [];
            }
          })
        );
        Promise.all(jobs)
          .then((groups) => {
            this._pendingLoading.delete(key);
            const flat = [];
            for (const g of groups) {
              for (const it of g) {
                if (flat.length < PENDING_TASK_LIMIT) flat.push(it);
              }
            }
            const prev = this._pendingCache;
            this._pendingCache = { key, items: flat };
            if (!prev || prev.key !== key) this.refreshViews();
          })
          .catch(() => {
            this._pendingLoading.delete(key);
          });
      }
      if (this._pendingCache && this._pendingCache.key === key) return this._pendingCache.items;
      return [];
    } catch (err) {
      return [];
    }
  }

  isPendingLoading(track) {
    try {
      if (!track) return false;
      const files = this.getPendingCandidates(track);
      return this._pendingLoading.has(this.pendingKeyFor(track, files));
    } catch (err) {
      return false;
    }
  }

  async toggleTaskLine(file, lineIndex, expectedRaw) {
    try {
      if (!file) return false;
      let text = null;
      try {
        text = await this.app.vault.read(file);
      } catch (err) {
        text = null;
      }
      if (typeof text !== "string") {
        new Notice(this.t("notice.taskCheckFailed"));
        return false;
      }
      const updated = flipCheckboxInText(text, lineIndex, expectedRaw);
      if (updated == null) {
        new Notice(this.t("notice.taskCheckFailed"));
        return false;
      }
      await this.app.vault.modify(file, updated);
      this._pendingCache = { key: "", items: [] };
      const checkedRaw = checkedLineOf(expectedRaw);
      const taskText = String(expectedRaw || "")
        .replace(/^\s*[-*+]\s*\[\s*\]\s+/, "")
        .trim()
        .slice(0, 60);
      const label = taskText
        ? this.t("undo.label.taskChecked", { text: taskText })
        : this.t("undo.label.taskCheckedPlain");
      this.pushUndo({
        kind: "taskCheck",
        label,
        undo: async () => {
          try {
            const now = await this.app.vault.read(file);
            if (typeof now !== "string") return false;
            const back = unflipCheckboxInText(now, lineIndex, checkedRaw);
            if (back == null) return false;
            await this.app.vault.modify(file, back);
            this._pendingCache = { key: "", items: [] };
            this.refreshViews();
            return true;
          } catch (err) {
            console.error("[ReviewFlow] undo task check failed", err);
            return false;
          }
        },
      });
      this.refreshViews();
      /* Plain notice + hint: the persistent header undo button is the undo control. */
      new Notice(this.t("notice.taskChecked") + this.t("notice.undoHint"));
      return true;
    } catch (err) {
      console.error("[ReviewFlow] toggleTaskLine failed", err);
      new Notice(this.t("notice.taskCheckFailed"));
      return false;
    }
  }

  /* Undo for a task checked off from the pending list: "- [x]" -> "- [ ]". */
  async undoTaskLine(file, lineIndex, expectedCheckedRaw) {
    try {
      if (!file) return false;
      let text = null;
      try {
        text = await this.app.vault.read(file);
      } catch (err) {
        text = null;
      }
      if (typeof text !== "string") {
        new Notice(this.t("notice.taskUndoFailed"));
        return false;
      }
      const updated = unflipCheckboxInText(text, lineIndex, expectedCheckedRaw);
      if (updated == null) {
        new Notice(this.t("notice.taskUndoFailed"));
        return false;
      }
      await this.app.vault.modify(file, updated);
      this._pendingCache = { key: "", items: [] };
      this.refreshViews();
      new Notice(this.t("notice.taskUndone"));
      return true;
    } catch (err) {
      console.error("[ReviewFlow] undoTaskLine failed", err);
      new Notice(this.t("notice.taskUndoFailed"));
      return false;
    }
  }
}

function hiddenNotesCount(set) {
  return set && typeof set.size === "number" ? set.size : 0;
}

/* Queue line flip: flip the next unchecked line even when the raw text differs slightly. */
function flipCheckboxQueueLine(text, lineIndex) {
  const src = String(text == null ? "" : text);
  const spans = mapLineSpans(src);
  if (typeof lineIndex !== "number" || lineIndex < 0 || lineIndex >= spans.length) return null;
  const sp = spans[lineIndex];
  const original = src.slice(sp.start, sp.end);
  const replaced = original.replace(/^(\s*[-*+]\s*)\[\s\]/, "$1[x]");
  if (replaced === original) return null;
  return src.slice(0, sp.start) + replaced + src.slice(sp.end);
}

/* ------------------------------------------------------------------ */
/* The main calendar view                                               */
/* ------------------------------------------------------------------ */
class ReviewFlowView extends ItemView {
  constructor(leaf, plugin) {
    super(leaf);
    this.plugin = plugin;
    const now = new Date();
    this.viewYear = now.getFullYear();
    this.viewMonth = now.getMonth();
    this.selectedDate = toIsoDate(now);
    this.highlightedKey = null;
    this.activeTrackId = "all";
    this.refreshTimer = null;
  }

  getViewType() {
    return VIEW_TYPE_REVIEWFLOW;
  }

  getDisplayText() {
    return "ReviewFlow";
  }

  getIcon() {
    return "calendar-check";
  }

  async onOpen() {
    const register = (ref) => {
      try {
        if (ref && typeof this.registerEvent === "function") this.registerEvent(ref);
      } catch (err) {
        /* ignore */
      }
    };
    try {
      if (this.app.metadataCache && typeof this.app.metadataCache.on === "function") {
        register(this.app.metadataCache.on("changed", () => this.scheduleRender()));
      }
    } catch (err) {
      /* ignore */
    }
    try {
      if (this.app.vault && typeof this.app.vault.on === "function") {
        register(this.app.vault.on("create", () => this.scheduleRender()));
        register(this.app.vault.on("delete", () => this.scheduleRender()));
        register(this.app.vault.on("rename", () => this.scheduleRender()));
        register(this.app.vault.on("modify", () => this.scheduleRender()));
      }
    } catch (err) {
      /* ignore */
    }
    /* Fresh install: ask for the language BEFORE the onboarding card. */
    try {
      this.plugin.maybeOpenLanguageSelect();
    } catch (err) {
      /* ignore */
    }
    this.render();
  }

  async onClose() {
    if (this.refreshTimer) {
      try {
        window.clearTimeout(this.refreshTimer);
      } catch (err) {
        /* ignore */
      }
      this.refreshTimer = null;
    }
  }

  scheduleRender() {
    try {
      if (this.refreshTimer) window.clearTimeout(this.refreshTimer);
      this.refreshTimer = window.setTimeout(() => {
        this.refreshTimer = null;
        this.render();
      }, 180);
    } catch (err) {
      /* ignore */
    }
  }

  jumpToToday() {
    const now = new Date();
    this.viewYear = now.getFullYear();
    this.viewMonth = now.getMonth();
    this.selectedDate = toIsoDate(now);
    this.highlightedKey = null;
    this.render();
  }

  getContentEl() {
    try {
      if (this.containerEl && this.containerEl.children && this.containerEl.children.length > 1) {
        return this.containerEl.children[1] || null;
      }
    } catch (err) {
      /* ignore */
    }
    return null;
  }

  render() {
    const container = this.getContentEl();
    if (!container) return;
    try {
      container.empty();
      this.renderInner(container);
    } catch (err) {
      console.error("[ReviewFlow] render failed", err);
      try {
        container.empty();
        this.renderError(container);
      } catch (err2) {
        console.error("[ReviewFlow] renderError failed", err2);
      }
    }
  }

  renderError(container) {
    const t = (k, v) => this.plugin.t(k, v);
    const root = container.createDiv({ cls: "rf-root rf-error" });
    const card = root.createDiv({ cls: "rf-error-card" });
    card.createEl("h2", { cls: "rf-error-title", text: t("error.title") });
    card.createEl("p", { cls: "rf-error-body", text: t("error.body") });
  }

  handleAddTrackClick() {
    const plugin = this.plugin;
    if (!plugin.isPro() && plugin.getAllTracks().length >= FREE_TRACK_LIMIT) {
      /* Locked action: the upgrade checkout modal directly (no toast). */
      plugin.openProUpgrade(plugin.t("notice.trackLimit", { limit: FREE_TRACK_LIMIT }));
      return;
    }
    new TrackModal(this.app, plugin, {
      onSaved: (newTrackId) => {
        if (newTrackId) this.activeTrackId = newTrackId;
        this.render();
      },
    }).open();
  }

  openSettingsTab() {
    try {
      const setting = this.app.setting;
      if (setting && typeof setting.open === "function" && typeof setting.openTabById === "function") {
        setting.open();
        setting.openTabById(this.plugin.manifest.id);
      }
    } catch (err) {
      /* ignore */
    }
  }

  renderOnboarding(root) {
    const t = (k, v) => this.plugin.t(k, v);
    const wrap = root.createDiv({ cls: "rf-onboarding" });
    const card = wrap.createDiv({ cls: "rf-onboarding-card" });
    const mark = card.createDiv({ cls: "rf-onboarding-mark" });
    mark.innerHTML = BRAND_SVG;
    card.createEl("h2", { cls: "rf-onboarding-title", text: t("onboarding.title") });
    card.createEl("p", { cls: "rf-onboarding-subtitle", text: t("onboarding.subtitle") });
    const steps = card.createDiv({ cls: "rf-onboarding-steps" });
    for (const n of [1, 2, 3]) {
      const step = steps.createDiv({ cls: "rf-onboarding-step" });
      step.createDiv({ cls: "rf-onboarding-step-title", text: t("onboarding.step" + n + ".title") });
      step.createDiv({ cls: "rf-onboarding-step-desc", text: t("onboarding.step" + n + ".desc") });
    }
    const btnRow = card.createDiv({ cls: "rf-onboarding-actions" });
    const btn = btnRow.createEl("button", { cls: "rf-onboarding-btn", text: t("onboarding.addFirst") });
    btn.onclick = () => {
      new TrackModal(this.app, this.plugin, {
        onSaved: (trackId) => {
          this.activeTrackId = trackId || "all";
          this.render();
        },
      }).open();
    };
    const exampleBtn = btnRow.createEl("button", {
      cls: "rf-onboarding-example-btn",
      text: t("onboarding.tryExample"),
    });
    exampleBtn.onclick = async () => {
      try {
        await this.plugin.createExampleFolder();
      } catch (err) {
        console.error("[ReviewFlow] example folder failed", err);
      }
      this.activeTrackId = "all";
      this.render();
    };
    card.createDiv({ cls: "rf-onboarding-example-hint", text: t("onboarding.tryExampleHint") });
    card.createDiv({ cls: "rf-onboarding-note", text: t("onboarding.freeNote") });
  }

  renderInner(container) {
    const plugin = this.plugin;
    const t = (k, v) => plugin.t(k, v);
    const lang = plugin.getLang();
    const settings = plugin.settings;
    const root = container.createDiv({ cls: "rf-root" });
    const tracks = plugin.getTracks();

    if (!tracks || tracks.length === 0) {
      this.renderOnboarding(root);
      return;
    }

    const todayIso = toIsoDate(new Date());
    const intervals = plugin.getIntervals();
    const pro = plugin.isPro();

    let activeTrackId = this.activeTrackId || "all";
    if (activeTrackId !== "all" && !tracks.some((tr) => tr.id === activeTrackId)) activeTrackId = "all";
    this.activeTrackId = activeTrackId;

    const allItems = plugin.collectReviewItems();
    const windowed = plugin.applyHistoryWindow(allItems, todayIso);
    const visibleItems = windowed.items;
    const progressMap = plugin.buildProgressMap(visibleItems, intervals);
    const filtered = activeTrackId === "all" ? visibleItems : visibleItems.filter((it) => it.trackId === activeTrackId);
    const batches = plugin.groupIntoBatches(filtered);

    const byDate = new Map();
    for (const b of batches) {
      if (!byDate.has(b.dueDate)) byDate.set(b.dueDate, []);
      byDate.get(b.dueDate).push(b);
    }
    for (const list of byDate.values()) {
      list.sort((a, b) => a.studyDate.localeCompare(b.studyDate) || a.step - b.step);
    }

    const sortBy = pro && OVERDUE_SORT_KEYS.indexOf(settings.overdueSortBy) !== -1 ? settings.overdueSortBy : "dueDate";
    const sortDir = pro && settings.overdueSortDir === "desc" ? -1 : 1;
    const overdueBatches = batches
      .filter((b) => !b.allDone && b.dueDate < todayIso)
      .sort((a, b) => {
        let cmp = 0;
        if (sortBy === "studyDate") cmp = a.studyDate.localeCompare(b.studyDate) || a.step - b.step;
        else if (sortBy === "title") cmp = String(a.shortTitle || "").localeCompare(String(b.shortTitle || ""), undefined, { numeric: true });
        else if (sortBy === "step") cmp = a.step - b.step || a.dueDate.localeCompare(b.dueDate);
        else if (sortBy === "count") cmp = a.items.length - b.items.length || a.dueDate.localeCompare(b.dueDate);
        else cmp = a.dueDate.localeCompare(b.dueDate) || a.studyDate.localeCompare(b.studyDate);
        return cmp * sortDir;
      });

    /* ---------- Top bar ---------- */
    const topbar = root.createDiv({ cls: "rf-topbar" });
    const brand = topbar.createDiv({ cls: "rf-brand" });
    const brandMark = brand.createSpan({ cls: "rf-brand-mark" });
    brandMark.innerHTML = BRAND_SVG;
    brand.createSpan({ cls: "rf-brand-name", text: "ReviewFlow" });

    const monthBlock = topbar.createDiv({ cls: "rf-month-block" });
    monthBlock.createSpan({ cls: "rf-year", text: String(this.viewYear) });
    monthBlock.createEl("h2", { cls: "rf-month", text: monthName(this.viewMonth, lang) });

    const nav = topbar.createDiv({ cls: "rf-nav" });
    const prevBtn = nav.createEl("button", { cls: "rf-nav-btn", text: "‹" });
    prevBtn.setAttribute("aria-label", t("nav.prev"));
    prevBtn.onclick = () => {
      this.viewMonth -= 1;
      if (this.viewMonth < 0) { this.viewMonth = 11; this.viewYear -= 1; }
      this.render();
    };
    const todayNavBtn = nav.createEl("button", { cls: "rf-nav-btn rf-nav-today", text: t("nav.today") });
    todayNavBtn.onclick = () => this.jumpToToday();
    const nextBtn = nav.createEl("button", { cls: "rf-nav-btn", text: "›" });
    nextBtn.setAttribute("aria-label", t("nav.next"));
    nextBtn.onclick = () => {
      this.viewMonth += 1;
      if (this.viewMonth > 11) { this.viewMonth = 0; this.viewYear += 1; }
      this.render();
    };

    const topActions = topbar.createDiv({ cls: "rf-top-actions" });
    const startBtn = topActions.createEl("button", { cls: "rf-top-btn rf-start-today-btn", text: t("top.startToday") });
    startBtn.setAttribute("title", t("top.startTodayTooltip"));
    startBtn.onclick = async () => {
      if (startBtn.disabled) return;
      startBtn.disabled = true;
      try {
        await plugin.startReviewOnActiveNote();
      } catch (err) {
        console.error("[ReviewFlow] start today failed", err);
      }
      this.render();
    };

    /* Persistent multi-step undo button — always visible in the header.
     * Empty stack: muted + disabled. Stack has N steps: active with (N) and a
     * tooltip saying exactly what the latest click will undo. */
    const undoStack = plugin.getUndoStack();
    const canUndo = undoStack.length > 0;
    const undoTop = canUndo ? undoStack[undoStack.length - 1] : null;
    const undoBtn = topActions.createEl("button", {
      cls: "rf-top-btn rf-undo-btn" + (canUndo ? "" : " is-empty"),
      text: canUndo ? t("undo.buttonCount", { count: undoStack.length }) : t("undo.button"),
    });
    undoBtn.setAttribute("type", "button");
    undoBtn.setAttribute(
      "title",
      canUndo && undoTop ? t("undo.tooltip", { label: undoTop.label || "" }) : t("undo.tooltipEmpty")
    );
    undoBtn.setAttribute("aria-label", canUndo && undoTop ? t("undo.tooltip", { label: undoTop.label || "" }) : t("undo.tooltipEmpty"));
    if (!canUndo) {
      undoBtn.disabled = true;
      undoBtn.setAttribute("aria-disabled", "true");
    } else {
      undoBtn.setAttribute("aria-disabled", "false");
      undoBtn.onclick = async () => {
        if (undoBtn.disabled) return;
        undoBtn.disabled = true;
        try {
          await plugin.undoLast();
        } catch (err) {
          console.error("[ReviewFlow] undo failed", err);
          undoBtn.disabled = false;
        }
      };
    }

    topActions.createSpan({ cls: "rf-plan-chip" + (pro ? " is-pro" : ""), text: pro ? t("badge.pro") : t("badge.free") });
    if (!pro) {
      const proBtn = topActions.createEl("button", { cls: "rf-pro-chip", text: t("pro.badge") });
      proBtn.setAttribute("title", t("pro.badgeTooltip"));
      proBtn.setAttribute("aria-label", t("pro.badgeTooltip"));
      proBtn.onclick = () => plugin.openProUpgrade("");
    }

    /* ---------- Tabs ---------- */
    const tabBar = root.createDiv({ cls: "rf-tab-bar" });
    const makeTab = (id, name, color) => {
      const btn = tabBar.createEl("button", { cls: "rf-tab-pill" + (this.activeTrackId === id ? " is-active" : "") });
      if (id !== "all") {
        const dot = btn.createSpan({ cls: "rf-tab-dot" });
        dot.style.backgroundColor = color || PALETTE.amber;
      }
      btn.createSpan({ text: name });
      btn.onclick = () => {
        this.activeTrackId = id;
        this.highlightedKey = null;
        this.render();
      };
      return btn;
    };
    makeTab("all", t("tab.all"), null);
    for (const tr of tracks) makeTab(tr.id, tr.name, tr.color);
    const addTabBtn = tabBar.createEl("button", { cls: "rf-tab-pill rf-tab-add" });
    if (!pro) {
      const lock = addTabBtn.createSpan({ cls: "rf-lock" });
      lock.innerHTML = LOCK_SVG;
      addTabBtn.setAttribute("title", t("tab.addLockPro"));
    }
    addTabBtn.createSpan({ text: t("tab.add") });
    addTabBtn.onclick = () => this.handleAddTrackClick();

    /* ---------- Main two-pane layout ---------- */
    const main = root.createDiv({ cls: "rf-main" });
    const calPane = main.createDiv({ cls: "rf-cal-pane" });

    const wkRow = calPane.createDiv({ cls: "rf-weekdays" });
    for (let i = 0; i < 7; i++) {
      const cls = i === 0 ? "rf-wk-sun" : i === 6 ? "rf-wk-sat" : "";
      wkRow.createDiv({ cls, text: weekdayShort(addDaysIso("2026-01-04", i), lang) });
    }

    const firstOfMonth = new Date(this.viewYear, this.viewMonth, 1);
    const startOffset = firstOfMonth.getDay();
    const daysInMonth = new Date(this.viewYear, this.viewMonth + 1, 0).getDate();
    const totalCells = Math.ceil((startOffset + daysInMonth) / 7) * 7;
    const startDate = new Date(this.viewYear, this.viewMonth, 1 - startOffset);
    const maxVisible = clamp(toInt(settings.maxItemsPerCell, 7), 1, 12);

    const grid = calPane.createDiv({ cls: "rf-grid" });
    grid.style.gridTemplateRows = `repeat(${totalCells / 7}, minmax(0, 1fr))`;

    for (let i = 0; i < totalCells; i++) {
      const cellDate = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate() + i);
      const iso = toIsoDate(cellDate);
      const outside = cellDate.getMonth() !== this.viewMonth;
      const dow = cellDate.getDay();
      const cls = ["rf-cell"];
      if (outside) cls.push("is-outside");
      if (iso === todayIso && !outside) cls.push("is-today");
      if (iso === this.selectedDate && !outside) cls.push("is-selected");
      const cell = grid.createDiv({ cls: cls.join(" ") });
      if (outside) continue;

      cell.onclick = () => {
        this.selectedDate = iso;
        this.highlightedKey = null;
        this.render();
      };

      const dayRow = cell.createDiv({ cls: "rf-day-row" });
      const numCls = ["rf-day-num"];
      if (dow === 0) numCls.push("rf-day-sun");
      if (dow === 6) numCls.push("rf-day-sat");
      dayRow.createSpan({ cls: numCls.join(" "), text: String(cellDate.getDate()) });

      const list = byDate.get(iso) || [];
      if (!list.length) continue;

      const entriesEl = cell.createDiv({ cls: "rf-entries" });
      const shown = list.slice(0, maxVisible);
      for (const b of shown) {
        const eCls = ["rf-entry"];
        if (b.allDone) eCls.push("is-done");
        else if (b.dueDate < todayIso) eCls.push("is-past");
        const entry = entriesEl.createDiv({ cls: eCls.join(" ") });
        const barEl = entry.createSpan({ cls: "rf-entry-bar" });
        barEl.style.backgroundColor = b.allDone
          ? PALETTE.sage
          : b.dueDate < todayIso
            ? PALETTE.terracotta
            : b.trackColor || PALETTE.amber;
        entry.createSpan({ cls: "rf-entry-label", text: plugin.formatBadgeLabel(b.studyDate, b.shortTitle, b.step) });
        entry.setAttribute(
          "title",
          t("panel.calendarEntryTooltip", {
            track: b.trackName,
            label: b.shortTitle,
            step: t("card.step", { n: b.step }),
            count: b.items.length,
          })
        );
        entry.onclick = (ev) => {
          if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
          this.selectedDate = iso;
          this.highlightedKey = b.key;
          this.render();
        };
      }
      if (list.length > maxVisible) {
        entriesEl.createDiv({ cls: "rf-more", text: t("panel.more", { count: list.length - maxVisible }) });
      }
    }

    /* ---------- Right side pane ---------- */
    const side = main.createDiv({ cls: "rf-side-pane" });

    if (windowed.limited) {
      const banner = side.createDiv({ cls: "rf-history-banner" });
      banner.createDiv({
        cls: "rf-banner-text",
        text: t("free.history", { days: windowed.days, count: windowed.hiddenNotes }),
      });
      const bBtn = banner.createEl("button", { cls: "rf-banner-cta", text: t("free.historyCta") });
      bBtn.onclick = () => plugin.openProUpgrade(t("free.history", { days: windowed.days, count: windowed.hiddenNotes }));
    }

    const sideTop = side.createDiv({ cls: "rf-side-top" });
    const isTodayView = this.selectedDate === todayIso;
    const todayPill = sideTop.createEl("button", {
      cls: "rf-today-pill" + (isTodayView ? "" : " is-muted"),
      text: isTodayView ? t("panel.today") : longDate(this.selectedDate, lang),
    });
    todayPill.onclick = () => this.jumpToToday();
    const controls = sideTop.createDiv({ cls: "rf-side-controls" });
    const hideBtn = controls.createEl("button", {
      cls: "rf-mini-btn" + (settings.hideCompletedInPanel ? " is-active" : ""),
      text: settings.hideCompletedInPanel ? t("panel.hideDone") : t("panel.showAll"),
    });
    hideBtn.onclick = async () => {
      settings.hideCompletedInPanel = !settings.hideCompletedInPanel;
      await plugin.saveSettings();
      this.render();
    };

    const currentTrack = activeTrackId === "all" ? null : tracks.find((tr) => tr.id === activeTrackId) || null;
    const queueTrack = currentTrack
      ? currentTrack
      : tracks.find((tr) => tr.queueFile) || (tracks.length ? tracks[0] : null);
    if (queueTrack) {
      this.renderQueueBox(side, queueTrack, todayIso, { pro, t, lang });
    }

    /* ---------- Selected day list ---------- */
    const dayBatchesAll = byDate.get(this.selectedDate) || [];
    const dayBatches = settings.hideCompletedInPanel ? dayBatchesAll.filter((b) => !b.allDone) : dayBatchesAll;
    const mainSec = side.createDiv({ cls: "rf-section" });
    const mainHead = mainSec.createDiv({ cls: "rf-section-head" });
    const labelText = isTodayView ? t("panel.sectionToday") : longDate(this.selectedDate, lang);
    mainHead.createEl("h3", { cls: "rf-section-title", text: labelText });

    const catRow = mainSec.createDiv({ cls: "rf-cat-label" });
    catRow.createSpan({ cls: "rf-cat-dot" });
    /* The heading above already carries its emoji accent - keep the scope line plain. */
    const scopeLabel = stripEmojiPrefix(labelText);
    const scopeText = currentTrack
      ? t("panel.scopeTrack", { track: currentTrack.name, label: scopeLabel, count: dayBatches.length })
      : t("panel.scope", { label: scopeLabel, count: dayBatches.length });
    catRow.createSpan({ text: scopeText });

    const ctx = { intervals, todayIso, isOverdue: false, progressMap, pro, t, lang };
    const listEl = mainSec.createDiv({ cls: "rf-card-list" });
    if (!dayBatches.length) {
      listEl.createDiv({
        cls: "rf-empty",
        text: dayBatchesAll.length && settings.hideCompletedInPanel ? t("panel.emptyAllDone") : t("panel.emptyNoReviews"),
      });
    } else {
      for (const b of dayBatches) this.renderBatchCard(listEl, b, ctx);
    }

    /* ---------- Overdue section ---------- */
    if (isTodayView && overdueBatches.length > 0) {
      const ovSec = side.createDiv({ cls: "rf-section rf-overdue-section" });
      const ovHead = ovSec.createDiv({ cls: "rf-section-head" });
      const ovCat = ovHead.createDiv({ cls: "rf-cat-label rf-queue-label" });
      ovCat.createSpan({ cls: "rf-cat-dot is-overdue" });
      ovCat.createSpan({ text: t("overdue.title", { count: overdueBatches.length }) });

      const moveAllBtn = ovHead.createEl("button", {
        cls: "rf-snooze-btn rf-move-all" + (pro ? "" : " is-locked"),
      });
      if (!pro) {
        const ml = moveAllBtn.createSpan({ cls: "rf-lock" });
        ml.innerHTML = LOCK_SVG;
        moveAllBtn.createSpan({ text: t("overdue.moveAllPro") });
      } else {
        moveAllBtn.createSpan({ text: t("overdue.moveAll") });
      }
      moveAllBtn.onclick = async () => {
        if (!plugin.isPro()) {
          /* Locked action: the upgrade checkout modal directly (no toast). */
          plugin.openProUpgrade(plugin.t("notice.bulkPro"));
          return;
        }
        if (moveAllBtn.disabled) return;
        moveAllBtn.disabled = true;
        try {
          const flat = [];
          for (const b of overdueBatches) {
            for (const x of b.items) if (!x.done) flat.push(x);
          }
          await plugin.snoozeItems(flat, todayIso, {
            label: plugin.t("undo.label.snoozeMany", { count: overdueBatches.length }),
          });
          new Notice(plugin.t("notice.snoozedMany", { count: overdueBatches.length }) + plugin.t("notice.undoHint"));
        } catch (err) {
          new Notice(plugin.t("notice.actionFailed", { message: safeErrorMessage(err) }));
        }
        this.render();
      };

      if (pro) {
        const sortRow = ovSec.createDiv({ cls: "rf-sort-row" });
        sortRow.createSpan({ cls: "rf-sort-label", text: t("sort.label") });
        const sortSel = sortRow.createEl("select", { cls: "rf-sort-select" });
        for (const key of OVERDUE_SORT_KEYS) {
          const opt = sortSel.createEl("option", { value: key, text: t("sort." + key) });
          if (key === sortBy) opt.selected = true;
        }
        sortSel.value = sortBy;
        sortSel.onchange = async () => {
          plugin.settings.overdueSortBy = OVERDUE_SORT_KEYS.indexOf(sortSel.value) !== -1 ? sortSel.value : "dueDate";
          await plugin.saveSettings();
          this.render();
        };
        const isDesc = settings.overdueSortDir === "desc";
        const dirBtn = sortRow.createEl("button", { cls: "rf-sort-dir", text: isDesc ? t("sort.desc") : t("sort.asc") });
        dirBtn.onclick = async () => {
          plugin.settings.overdueSortDir = isDesc ? "asc" : "desc";
          await plugin.saveSettings();
          this.render();
        };
      }

      const ovCtx = { intervals, todayIso, isOverdue: true, progressMap, pro, t, lang };
      const ovList = ovSec.createDiv({ cls: "rf-card-list" });
      for (const b of overdueBatches.slice(0, OVERDUE_RENDER_CAP)) {
        this.renderBatchCard(ovList, b, ovCtx);
      }
      if (overdueBatches.length > OVERDUE_RENDER_CAP) {
        ovList.createDiv({ cls: "rf-empty", text: t("overdue.more", { count: overdueBatches.length - OVERDUE_RENDER_CAP }) });
      }
    }
  }

  renderQueueBox(side, track, todayIso, ctx) {
    const plugin = this.plugin;
    const t = ctx.t;
    const pro = ctx.pro;
    const qBox = side.createDiv({ cls: "rf-queue-box" });
    const qHead = qBox.createDiv({ cls: "rf-queue-head" });
    const qTitle = qHead.createDiv({ cls: "rf-queue-label" });
    const qDot = qTitle.createSpan({ cls: "rf-tab-dot" });
    qDot.style.backgroundColor = track.color || PALETTE.amber;
    qTitle.createSpan({ text: t("queue.next", { track: track.name }) });

    const openBulkAdd = () => {
      try {
        new BulkQueueAddModal(this.app, plugin, track).open();
      } catch (err) {
        console.error("[ReviewFlow] bulk add dialog failed", err);
      }
    };

    const qBtns = qHead.createDiv({ cls: "rf-queue-actions" });
    if (!track.queueFile) {
      const addBtn = qBtns.createEl("button", { cls: "rf-queue-link rf-bulk-add-btn", text: t("queue.bulkAdd") });
      addBtn.setAttribute("title", t("queue.bulkAddTooltip"));
      addBtn.onclick = () => openBulkAdd();
      qBox.createDiv({ cls: "rf-queue-empty rf-queue-none", text: t("queue.noQueue") });
      return;
    }
    const weekBtn = qBtns.createEl("button", { cls: "rf-queue-link rf-weekly-btn", text: t("queue.weekly") });
    if (!pro) {
      const lk = weekBtn.createSpan({ cls: "rf-lock" });
      lk.innerHTML = LOCK_SVG;
    }
    weekBtn.onclick = () => {
      if (!plugin.isPro()) {
        /* Locked action: the upgrade checkout modal directly (no toast). */
        plugin.openProUpgrade(plugin.t("notice.weeklyPro"));
        return;
      }
      new WeeklyQueueModal(this.app, plugin, track, todayIso).open();
    };
    const openQ = qBtns.createEl("button", { cls: "rf-queue-link", text: t("queue.open") });
    openQ.onclick = async () => {
      try {
        const qf = this.app.vault.getAbstractFileByPath(nfc(track.queueFile));
        if (qf) await this.app.workspace.getLeaf(false).openFile(qf);
        else new Notice(plugin.t("queue.missing", { path: track.queueFile }));
      } catch (err) {
        new Notice(plugin.t("notice.openFailed"));
      }
    };
    const bulkBtn = qBtns.createEl("button", { cls: "rf-queue-link rf-bulk-add-btn", text: t("queue.bulkAdd") });
    bulkBtn.setAttribute("title", t("queue.bulkAddTooltip"));
    bulkBtn.onclick = () => openBulkAdd();

    const state = plugin.getQueueState(track);
    if (!state) return;
    if (state.missing) {
      qBox.createDiv({ cls: "rf-queue-empty", text: t("queue.missing", { path: track.queueFile || "" }) });
      return;
    }
    if (state.loading && !state.next) {
      qBox.createDiv({ cls: "rf-queue-empty rf-queue-loading", text: t("queue.loading") });
      return;
    }
    if (state.next && state.next.title) {
      qBox.createDiv({ cls: "rf-queue-next", text: state.next.title });
      const startBtn = qBox.createEl("button", { cls: "rf-queue-start-btn" });
      startBtn.style.backgroundColor = track.color || PALETTE.amber;
      startBtn.createSpan({ text: t("queue.start") });
      startBtn.onclick = async () => {
        if (startBtn.disabled) return;
        startBtn.disabled = true;
        try {
          const ok = await plugin.startNextFromQueue(track, todayIso);
          if (ok) this.selectedDate = todayIso;
          else startBtn.disabled = false;
        } catch (err) {
          startBtn.disabled = false;
          new Notice(plugin.t("notice.actionFailed", { message: safeErrorMessage(err) }));
        }
        this.render();
      };
    } else {
      qBox.createDiv({
        cls: "rf-queue-empty",
        text: state.total > 0 ? t("queue.complete") : t("queue.empty"),
      });
    }

    if (!pro) {
      const used = Math.min(state.done || 0, FREE_QUEUE_LIMIT);
      const full = (state.done || 0) >= FREE_QUEUE_LIMIT;
      const trialEl = qBox.createEl("button", {
        cls: "rf-queue-trial rf-pro-clickable" + (full ? " is-full" : ""),
        text: full ? t("queue.freeTrialFull") : t("queue.freeTrial", { used, limit: FREE_QUEUE_LIMIT }),
      });
      trialEl.setAttribute("type", "button");
      trialEl.onclick = () =>
        plugin.openProUpgrade(full ? plugin.t("notice.queuePro", { limit: FREE_QUEUE_LIMIT }) : "");
      /* The locked live checklist row is clickable and opens the checkout modal. */
      const hint = qBox.createEl("button", { cls: "rf-pro-hint rf-pro-hint-btn rf-pro-clickable" });
      hint.setAttribute("type", "button");
      hint.setAttribute("title", t("pro.badgeTooltip"));
      const lk = hint.createSpan({ cls: "rf-lock" });
      lk.innerHTML = LOCK_SVG;
      hint.createSpan({ text: t("pending.locked") });
      hint.onclick = () => plugin.openProUpgrade(plugin.t("pending.locked"));
      return;
    }

    const wk = plugin.computeWeeklyProgress(track, todayIso);
    const wkBtn = qBox.createEl("button", { cls: "rf-wk-progress" });
    wkBtn.setAttribute("title", t("queue.weekTooltip"));
    wkBtn.onclick = () => new WeeklyQueueModal(this.app, plugin, track, todayIso).open();
    const wkTop = wkBtn.createDiv({ cls: "rf-wk-top" });
    wkTop.createSpan({ cls: "rf-wk-text", text: t("queue.week", { range: wk.rangeLabel, done: wk.done, goal: wk.goal }) });
    wkTop.createSpan({ cls: "rf-wk-more", text: "▸" });
    const wkBar = wkBtn.createDiv({ cls: "rf-wk-bar" });
    const wkFill = wkBar.createDiv({ cls: "rf-wk-fill" });
    wkFill.style.width = `${Math.min(100, Math.round((wk.done / Math.max(1, wk.goal)) * 100))}%`;

    const tasks = plugin.getPendingTasks(track);
    const loading = plugin.isPendingLoading(track);
    const carryBox = side.createDiv({ cls: "rf-carry-box" });
    const cHead = carryBox.createDiv({ cls: "rf-queue-head" });
    const cLabel = cHead.createDiv({ cls: "rf-queue-label" });
    cLabel.createSpan({ cls: "rf-cat-dot is-overdue" });
    cLabel.createSpan({ text: t("pending.title", { count: tasks.length }) });
    if (!tasks.length) {
      carryBox.createDiv({ cls: "rf-queue-empty", text: loading ? t("pending.loading") : t("pending.empty") });
      return;
    }
    for (const pt of tasks) {
      const row = carryBox.createDiv({ cls: "rf-carry-row" });
      const ccb = row.createEl("button", { cls: "rf-carry-check" });
      ccb.setAttribute("aria-label", t("pending.check"));
      ccb.onclick = async () => {
        if (ccb.disabled) return;
        ccb.disabled = true;
        try {
          const ok = await plugin.toggleTaskLine(pt.file, pt.lineIndex, pt.rawText);
          if (!ok) ccb.disabled = false;
        } catch (err) {
          ccb.disabled = false;
        }
        this.render();
      };
      const prefix = pt.studyDate ? shortMd(pt.studyDate) + " · " : "";
      const txtBtn = row.createEl("button", { cls: "rf-carry-text", text: prefix + pt.text });
      txtBtn.setAttribute("title", t("pending.open", { title: pt.file.basename }));
      txtBtn.onclick = async () => {
        try {
          await this.app.workspace.getLeaf(false).openFile(pt.file);
        } catch (err) {
          new Notice(t("notice.openFailed"));
        }
      };
    }
    if (tasks.length >= PENDING_TASK_LIMIT) {
      carryBox.createDiv({ cls: "rf-queue-empty", text: t("pending.more", { count: PENDING_TASK_LIMIT }) });
    }
  }

  renderBatchCard(parent, batch, ctx) {
    const plugin = this.plugin;
    const t = ctx.t;
    const todayIso = ctx.todayIso;
    const settings = plugin.settings;
    const cls = ["rf-card"];
    if (batch.allDone) cls.push("is-done");
    if (this.highlightedKey === batch.key) cls.push("is-highlighted");
    if (ctx.isOverdue) cls.push("is-overdue");
    const card = parent.createDiv({ cls: cls.join(" ") });

    const cb = card.createEl("button", { cls: "rf-check-box" + (batch.allDone ? " is-checked" : "") });
    cb.setAttribute("aria-label", t("card.check", { label: batch.shortTitle || "" }));
    /* The check mark lives inside its own span so unchecked boxes can never show it. */
    cb.innerHTML = '<span class="rf-check-mark">' + CHECK_SVG + "</span>";
    cb.onclick = async () => {
      if (cb.disabled) return;
      cb.disabled = true;
      try {
        const nextDone = !batch.allDone;
        await plugin.setBatchDone(batch.items, nextDone);
        new Notice(
          (nextDone ? t("notice.batchDone", { label: batch.shortTitle }) : t("notice.batchUndone", { label: batch.shortTitle })) +
            t("notice.undoHint")
        );
      } catch (err) {
        new Notice(t("notice.frontmatterFailed", { title: batch.shortTitle || "" }));
      }
      this.render();
    };

    /* Two clean lines: subtle muted date on top, bold title (own line) below. */
    const body = card.createDiv({ cls: "rf-card-body" });
    const top = body.createDiv({ cls: "rf-card-top" });
    const titleWrap = top.createDiv({ cls: "rf-card-title-wrap" });
    titleWrap.createDiv({
      cls: "rf-card-date",
      text: plugin.formatCardDate(batch.studyDate, batch.step, settings.badgeFormat, ctx.lang),
    });
    const titleRow = titleWrap.createDiv({ cls: "rf-card-title-row" });
    if ((this.activeTrackId || "all") === "all" && batch.trackName) {
      const tDot = titleRow.createSpan({ cls: "rf-card-track-dot" });
      tDot.style.backgroundColor = batch.allDone ? PALETTE.sage : batch.trackColor || PALETTE.amber;
    }
    titleRow.createSpan({
      cls: "rf-card-title rf-badge-text",
      text: batch.shortTitle || batch.title || "",
    });
    if ((this.activeTrackId || "all") === "all" && batch.trackName) {
      titleRow.createSpan({ cls: "rf-card-track-name", text: batch.trackName });
    }

    if (settings.badgeFormat !== "slash-step") {
      top.createSpan({
        cls: "rf-step-pill" + (ctx.isOverdue ? " is-late" : ""),
        text: t("card.step", { n: batch.step }),
      });
    }
    if (ctx.isOverdue) {
      top.createSpan({ cls: "rf-late-pill", text: t("card.late", { n: diffDays(batch.dueDate, todayIso) }) });
    }

    const segCount = Math.max(1, ctx.intervals.length);
    const doneSteps = (ctx.progressMap && ctx.progressMap.get(`${batch.trackId}|${batch.studyDate}`)) || 0;
    const segs = body.createDiv({ cls: "rf-segments" });
    segs.style.gridTemplateColumns = `repeat(${segCount}, 1fr)`;
    for (let s = 0; s < segCount; s++) {
      segs.createDiv({ cls: "rf-seg" + (s < doneSteps ? " is-filled" : "") });
    }

    const notesEl = body.createDiv({ cls: "rf-card-notes" });
    for (const it of batch.items) {
      const nRow = notesEl.createDiv({ cls: "rf-note-row" });
      const link = nRow.createEl("button", { cls: "rf-note-link" + (it.done ? " is-note-done" : ""), text: it.title });
      link.setAttribute("title", t("card.openTooltip", { title: it.title }));
      link.onclick = async () => {
        try {
          await this.app.workspace.getLeaf(false).openFile(it.file);
        } catch (err) {
          new Notice(t("notice.openFailed"));
        }
      };
    }

    if (!batch.allDone && batch.dueDate !== todayIso) {
      const foot = notesEl.createDiv({ cls: "rf-note-row rf-note-foot" });
      const snz = foot.createEl("button", { cls: "rf-snooze-btn rf-card-snooze", text: t("card.snooze") });
      snz.setAttribute("title", t("card.snoozeTooltip"));
      snz.onclick = async (ev) => {
        if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
        if (snz.disabled) return;
        snz.disabled = true;
        try {
          const pending = batch.items.filter((x) => !x.done);
          await plugin.snoozeItems(pending, todayIso);
          new Notice(t("notice.snoozed", { label: batch.shortTitle }) + t("notice.undoHint"));
        } catch (err) {
          new Notice(t("notice.actionFailed", { message: safeErrorMessage(err) }));
        }
        this.render();
      };
    }
  }
}

/* ------------------------------------------------------------------ */
/* Modals                                                               */
/* ------------------------------------------------------------------ */
class ConfirmModal extends Modal {
  constructor(app, opts) {
    super(app);
    this.opts = opts || {};
  }

  onOpen() {
    try {
      const { contentEl } = this;
      const o = this.opts;
      contentEl.empty();
      contentEl.addClass("rf-confirm-modal");
      contentEl.createEl("h3", { text: o.title || "" });
      contentEl.createEl("p", { cls: "rf-modal-text", text: o.body || "" });
      const actions = contentEl.createDiv({ cls: "rf-modal-actions" });
      const cancel = actions.createEl("button", { cls: "rf-btn-ghost rf-confirm-cancel", text: o.cancelText || "" });
      cancel.onclick = () => this.close();
      const ok = actions.createEl("button", { cls: "rf-btn-danger rf-confirm-ok", text: o.confirmText || "" });
      ok.onclick = async () => {
        this.close();
        try {
          if (typeof o.onConfirm === "function") await o.onConfirm();
        } catch (err) {
          console.error("[ReviewFlow] confirm action failed", err);
        }
      };
    } catch (err) {
      console.error("[ReviewFlow] ConfirmModal.onOpen failed", err);
    }
  }

  onClose() {
    try {
      this.contentEl.empty();
    } catch (err) {
      /* ignore */
    }
  }
}

class ProUpgradeModal extends Modal {
  constructor(app, plugin, opts) {
    super(app);
    this.plugin = plugin;
    this.opts = opts || {};
  }

  onOpen() {
    const plugin = this.plugin;
    const t = (k, v) => plugin.t(k, v);
    const lang = plugin.getLang();
    try {
      const { contentEl } = this;
      contentEl.empty();
      contentEl.addClass("rf-pro-modal");
      const message = this.opts.message ? String(this.opts.message) : "";
      const head = contentEl.createDiv({ cls: "rf-pro-modal-head" });
      /* Every locked feature opens this same checkout modal: title is always
       * the Pro features title; the limit message (if any) is the lead line. */
      head.createEl("h2", {
        cls: "rf-pro-modal-title",
        text: this.opts.title || t("pro.modal.title"),
      });
      contentEl.createDiv({ cls: "rf-pro-modal-lead", text: message || t("pro.modal.subtitle") });
      const list = contentEl.createDiv({ cls: "rf-pro-benefits" });
      for (let i = 1; i <= 6; i++) {
        const row = list.createDiv({ cls: "rf-pro-benefit" });
        row.createSpan({ cls: "rf-pro-benefit-check", text: "✓" });
        row.createSpan({ cls: "rf-pro-benefit-text", text: t("pro.modal.benefit" + i) });
      }
      const promo = isLaunchPromoActive();
      const priceEl = contentEl.createDiv({ cls: "rf-pro-modal-price" + (promo ? " is-launch" : "") });
      renderProPriceLine(priceEl, lang, t);
      const actions = contentEl.createDiv({ cls: "rf-modal-actions rf-pro-modal-actions" });
      const later = actions.createEl("button", { cls: "rf-btn-ghost rf-pro-close", text: t("pro.modal.close") });
      later.onclick = () => this.close();
      const cta = actions.createEl("button", { cls: "rf-btn-primary rf-pro-cta", text: t(proCtaKey()) });
      cta.onclick = () => {
        openExternalUrl(buyUrlForLang(lang));
        this.close();
      };
      contentEl.createDiv({ cls: "rf-pro-modal-note", text: t("pro.modal.note") });
    } catch (err) {
      console.error("[ReviewFlow] ProUpgradeModal.onOpen failed", err);
    }
  }

  onClose() {
    try {
      this.contentEl.empty();
    } catch (err) {
      /* ignore */
    }
  }
}

/*
 * First-run language picker. Shown once when the ReviewFlow view is opened on
 * a fresh install (settings.languageSelected === false). Six rows with their
 * checkout currency (₩ KRW for Korean, USD for the rest); the confirm button
 * is labelled in the highlighted language. Closing it without choosing leaves
 * languageSelected=false (the app stays usable and the popup returns next time).
 */
class LanguageSelectModal extends Modal {
  constructor(app, plugin) {
    super(app);
    this.plugin = plugin;
    this.selected = plugin.getLang();
  }

  onOpen() {
    const plugin = this.plugin;
    try {
      const { contentEl } = this;
      contentEl.empty();
      contentEl.addClass("rf-lang-modal");
      contentEl.createEl("h2", { cls: "rf-lang-title", text: plugin.t("langSelect.title") });
      contentEl.createDiv({ cls: "rf-lang-desc", text: plugin.t("langSelect.desc") });
      const list = contentEl.createDiv({ cls: "rf-lang-list" });
      const rows = [];
      const actions = contentEl.createDiv({ cls: "rf-modal-actions rf-lang-actions" });
      const confirm = actions.createEl("button", {
        cls: "rf-btn-primary rf-lang-confirm",
        text: translate(this.selected, "langSelect.confirm"),
      });
      confirm.setAttribute("type", "button");
      const paint = () => {
        for (const r of rows) {
          if (r.code === this.selected) r.btn.addClass("is-selected");
          else r.btn.removeClass("is-selected");
          r.btn.setAttribute("aria-pressed", r.code === this.selected ? "true" : "false");
        }
        confirm.textContent = translate(this.selected, "langSelect.confirm");
      };
      for (const code of SUPPORTED_LANGUAGES) {
        const btn = list.createEl("button", {
          cls: "rf-lang-option" + (code === this.selected ? " is-selected" : ""),
          type: "button",
        });
        btn.setAttribute("data-lang", code);
        btn.createSpan({ cls: "rf-lang-name", text: LANGUAGE_LABELS[code] });
        btn.createSpan({
          cls: "rf-lang-currency",
          text: code === "ko" ? plugin.t("langSelect.krw") : plugin.t("langSelect.usd"),
        });
        btn.onclick = () => {
          this.selected = code;
          paint();
        };
        rows.push({ code, btn });
      }
      paint();
      confirm.onclick = async () => {
        if (confirm.disabled) return;
        confirm.disabled = true;
        try {
          await plugin.setLanguageFromPicker(this.selected);
        } catch (err) {
          console.error("[ReviewFlow] language picker failed", err);
          confirm.disabled = false;
          return;
        }
        this.close();
      };
    } catch (err) {
      console.error("[ReviewFlow] LanguageSelectModal.onOpen failed", err);
    }
  }

  onClose() {
    try {
      this.contentEl.empty();
    } catch (err) {
      /* ignore */
    }
    if (this.plugin) this.plugin._langSelectOpen = false;
  }
}

class TrackModal extends Modal {
  constructor(app, plugin, opts) {
    super(app);
    this.plugin = plugin;
    if (typeof opts === "function") opts = { onSaved: opts };
    this.opts = opts || {};
    this.editMode = Boolean(this.opts.mode === "edit" && this.opts.track && this.opts.track.id);
    this.editId = this.editMode ? String(this.opts.track.id) : "";
    this.onSaved = typeof this.opts.onSaved === "function" ? this.opts.onSaved : null;
    const src = this.editMode ? this.opts.track : null;
    this.trackName = src ? String(src.name || "") : "";
    this.trackFolders = src && Array.isArray(src.folders) ? src.folders.join("\n") : "";
    this.trackQueue = src ? String(src.queueFile || "") : "";
    const srcColor =
      src && typeof src.color === "string" && HEX_COLOR_RE.test(src.color.trim()) ? src.color.trim().toUpperCase() : "";
    this.trackColor = srcColor || TRACK_COLORS[0].value;
    this._folderTA = null;
    this._folderPick = null;
    this._folderWarn = null;
    this._queueInput = null;
    this._queuePick = null;
    this._queueWarn = null;
    this.autoQueue = false;
    this._autoQueueToggle = null;
  }

  readFoldersText() {
    try {
      if (this._folderTA) {
        if (typeof this._folderTA.getValue === "function") {
          const v = this._folderTA.getValue();
          if (typeof v === "string") return v;
        }
        if (typeof this._folderTA.value === "string") return this._folderTA.value;
      }
    } catch (err) {
      /* ignore */
    }
    return this.trackFolders || "";
  }

  readQueueText() {
    try {
      if (this._queueInput) {
        if (typeof this._queueInput.getValue === "function") {
          const v = this._queueInput.getValue();
          if (typeof v === "string") return v;
        }
        if (typeof this._queueInput.value === "string") return this._queueInput.value;
      }
    } catch (err) {
      /* ignore */
    }
    return this.trackQueue || "";
  }

  addFolderPath(rawPath) {
    const path = normalizeFolderPath(rawPath);
    if (!path) return;
    const lines = parseLineList(this.readFoldersText());
    if (lines.indexOf(path) === -1) lines.push(path);
    const next = lines.join("\n");
    this.trackFolders = next;
    try {
      if (this._folderTA && typeof this._folderTA.setValue === "function") this._folderTA.setValue(next);
    } catch (err) {
      /* ignore */
    }
    this.updateFolderWarning();
  }

  chooseQueuePath(rawPath) {
    const path = nfc(String(rawPath == null ? "" : rawPath)).trim();
    this.trackQueue = path;
    try {
      if (this._queueInput && typeof this._queueInput.setValue === "function") this._queueInput.setValue(path);
    } catch (err) {
      /* ignore */
    }
    this.updateQueueWarning();
  }

  updateFolderWarning() {
    try {
      if (!this._folderWarn) return;
      const folders = parseLineList(this.readFoldersText());
      const missing = folders.filter((p) => !vaultFolderExists(this.app, p));
      if (missing.length) {
        this._folderWarn.textContent = this.plugin.t("trackModal.folderMissing", {
          paths: missing.join(", ").slice(0, 160),
        });
        this._folderWarn.addClass("is-shown");
      } else {
        this._folderWarn.textContent = "";
        this._folderWarn.removeClass("is-shown");
      }
    } catch (err) {
      /* ignore */
    }
  }

  updateQueueWarning() {
    try {
      if (!this._queueWarn) return;
      const q = nfc(this.readQueueText()).trim();
      if (q && !this.app.vault.getAbstractFileByPath(q)) {
        this._queueWarn.textContent = this.plugin.t("trackModal.queueMissing", { path: q.slice(0, 160) });
        this._queueWarn.addClass("is-shown");
      } else {
        this._queueWarn.textContent = "";
        this._queueWarn.removeClass("is-shown");
      }
    } catch (err) {
      /* ignore */
    }
  }

  makePickerRow(controlEl, kind, t) {
    const isFolder = kind === "folder";
    const wrap = controlEl.createDiv({ cls: "rf-picker rf-" + kind + "-picker" });
    const toggle = wrap.createEl("button", {
      cls: "rf-picker-toggle rf-" + kind + "-pick-btn",
      text: t(isFolder ? "trackModal.folderPick" : "trackModal.queuePick"),
    });
    try {
      toggle.type = "button";
    } catch (err) {
      /* ignore */
    }
    const panel = wrap.createDiv({ cls: "rf-picker-panel rf-" + kind + "-panel" });
    const filter = panel.createEl("input", {
      cls: "rf-picker-filter rf-" + kind + "-filter",
      type: "text",
      placeholder: t(isFolder ? "trackModal.folderFilter" : "trackModal.queueFilter"),
    });
    const list = panel.createDiv({ cls: "rf-picker-list rf-" + kind + "-list" });
    const empty = panel.createDiv({
      cls: "rf-picker-empty",
      text: t(isFolder ? "trackModal.folderEmpty" : "trackModal.queueEmpty"),
    });
    const more = panel.createDiv({ cls: "rf-picker-more" });
    more.style.display = "none";

    const renderList = () => {
      try {
        list.empty();
        const all = isFolder ? listVaultFolders(this.app) : listVaultMarkdownFiles(this.app);
        const q = nfc(String(filter.value == null ? "" : filter.value)).trim().toLowerCase();
        const matched = q ? all.filter((p) => p.toLowerCase().indexOf(q) !== -1) : all;
        const cap = matched.slice(0, PICKER_LIST_CAP);
        const hidden = matched.length - cap.length;
        for (const p of cap) {
          const item = list.createEl("button", {
            cls: "rf-picker-item rf-" + kind + "-option",
            text: p,
          });
          try {
            item.type = "button";
          } catch (err) {
            /* ignore */
          }
          item.setAttribute("data-path", p);
          item.onclick = () => {
            if (isFolder) this.addFolderPath(p);
            else this.chooseQueuePath(p);
          };
        }
        empty.textContent = t(isFolder ? "trackModal.folderEmpty" : "trackModal.queueEmpty");
        empty.style.display = all.length ? "none" : "";
        if (hidden > 0) {
          more.textContent = t(isFolder ? "trackModal.folderMore" : "trackModal.queueMore", { count: hidden });
          more.style.display = "";
        } else {
          more.textContent = "";
          more.style.display = "none";
        }
      } catch (err) {
        /* ignore */
      }
    };

    toggle.onclick = () => {
      try {
        const open = panel.hasClass("is-open");
        if (open) {
          panel.removeClass("is-open");
          toggle.removeClass("is-active");
        } else {
          panel.addClass("is-open");
          toggle.addClass("is-active");
          renderList();
        }
      } catch (err) {
        /* ignore */
      }
    };
    filter.oninput = () => renderList();
    renderList();
    return { wrap, toggle, panel, filter, list, empty, more, renderList };
  }

  onOpen() {
    const plugin = this.plugin;
    const t = (k, v) => plugin.t(k, v);
    try {
      const { contentEl } = this;
      contentEl.empty();
      contentEl.addClass("rf-track-modal");
      contentEl.createEl("h3", { text: this.editMode ? t("trackModal.editTitle") : t("trackModal.title") });

      new Setting(contentEl)
        .setName(t("trackModal.name"))
        .setDesc(t("trackModal.nameDesc"))
        .addText((txt) => {
          txt.setPlaceholder(t("trackModal.namePlaceholder")).setValue(this.trackName).onChange((v) => {
            this.trackName = String(v == null ? "" : v).trim();
          });
        });

      const foldersSetting = new Setting(contentEl)
        .setName(t("trackModal.folders"))
        .setDesc(t("trackModal.foldersDesc"))
        .addTextArea((ta) => {
          this._folderTA = ta;
          try {
            ta.inputEl.rows = 3;
            ta.inputEl.style.width = "100%";
          } catch (err) {
            /* ignore */
          }
          ta.setPlaceholder(t("trackModal.foldersPlaceholder")).setValue(this.trackFolders).onChange((v) => {
            this.trackFolders = String(v == null ? "" : v);
            this.updateFolderWarning();
          });
        });
      const folderPicker = this.makePickerRow(foldersSetting.controlEl, "folder", t);
      this._folderPick = folderPicker;
      this._folderWarn = foldersSetting.controlEl.createDiv({ cls: "rf-track-warn rf-folder-warn" });

      const queueSetting = new Setting(contentEl)
        .setName(t("trackModal.queue"))
        .setDesc(t("trackModal.queueDesc"))
        .addText((txt) => {
          this._queueInput = txt;
          txt.setPlaceholder(t("trackModal.queuePlaceholder")).setValue(this.trackQueue).onChange((v) => {
            this.trackQueue = String(v == null ? "" : v).trim();
            this.updateQueueWarning();
          });
        });
      const queuePicker = this.makePickerRow(queueSetting.controlEl, "queue", t);
      this._queuePick = queuePicker;
      this._queueWarn = queueSetting.controlEl.createDiv({ cls: "rf-track-warn rf-queue-warn" });

      this.updateFolderWarning();
      this.updateQueueWarning();

      if (!this.editMode || !String(this.trackQueue || "").trim()) {
        new Setting(contentEl)
          .setName(t("trackModal.autoQueue.name"))
          .setDesc(t("trackModal.autoQueue.desc"))
          .addToggle((tg) => {
            this._autoQueueToggle = tg;
            tg.setValue(this.autoQueue).onChange((v) => {
              this.autoQueue = Boolean(v);
            });
          });
      }

      const colorSetting = new Setting(contentEl).setName(t("trackModal.color"));
      const colorRow = colorSetting.controlEl.createDiv({ cls: "rf-color-picker" });
      const swatches = [];
      for (const c of TRACK_COLORS) {
        const b = colorRow.createEl("button", {
          cls: "rf-color-swatch" + (c.value === this.trackColor ? " is-active" : ""),
        });
        b.style.backgroundColor = c.value;
        b.setAttribute("title", t("color." + c.id));
        b.setAttribute("aria-label", t("color." + c.id));
        b.onclick = () => {
          this.trackColor = c.value;
          for (const s of swatches) s.removeClass("is-active");
          b.addClass("is-active");
        };
        swatches.push(b);
      }

      const actions = contentEl.createDiv({ cls: "rf-modal-actions" });
      const cancel = actions.createEl("button", { cls: "rf-btn-ghost rf-track-cancel", text: t("trackModal.cancel") });
      cancel.onclick = () => this.close();
      const saveBtn = actions.createEl("button", {
        cls: "rf-btn-primary rf-track-add" + (this.editMode ? " rf-track-save" : ""),
        text: this.editMode ? t("trackModal.save") : t("trackModal.add"),
      });
      saveBtn.onclick = async () => {
        if (saveBtn.disabled) return;
        if (!this.trackName) {
          new Notice(t("trackModal.needName"));
          return;
        }
        const folders = parseLineList(this.readFoldersText());
        if (!folders.length) {
          new Notice(t("trackModal.needFolder"));
          return;
        }
        saveBtn.disabled = true;
        let queueFile = nfc(this.readQueueText()).trim();
        let autoCreatePath = "";
        if (!queueFile && this.autoQueue) {
          const folder = String(folders[0] || "").replace(/^\/+|\/+$/g, "");
          queueFile = (folder ? folder + "/" : "") + plugin.defaultQueueFileName();
          autoCreatePath = queueFile;
        }
        const payload = {
          name: this.trackName,
          color: this.trackColor,
          folders,
          queueFile,
        };
        let ok = false;
        let id = this.editId;
        if (this.editMode) {
          ok = await plugin.updateTrack(this.editId, payload);
        } else {
          id = plugin.nextTrackId();
          ok = await plugin.addTrack(Object.assign({ id }, payload));
        }
        if (!ok) {
          saveBtn.disabled = false;
          return;
        }
        if (autoCreatePath) {
          const ensured = await plugin.ensureQueueNote(autoCreatePath);
          if (ensured.created) new Notice(t("queue.fileCreated", { path: autoCreatePath }));
          else if (!ensured.ok) new Notice(t("notice.queueCreateFailed", { error: autoCreatePath }));
          plugin.refreshViews();
        }
        new Notice(t(this.editMode ? "trackModal.saved" : "trackModal.added", { name: this.trackName }));
        if (this.onSaved) {
          try {
            this.onSaved(id);
          } catch (err) {
            /* ignore */
          }
        }
        this.close();
      };
    } catch (err) {
      console.error("[ReviewFlow] TrackModal.onOpen failed", err);
    }
  }

  onClose() {
    try {
      this.contentEl.empty();
    } catch (err) {
      /* ignore */
    }
  }
}

class BulkQueueAddModal extends Modal {
  constructor(app, plugin, track) {
    super(app);
    this.plugin = plugin;
    this.track = track;
    this._ta = null;
    this._countEl = null;
    this._previewEl = null;
    this._moreEl = null;
    this._addBtn = null;
  }

  onOpen() {
    const plugin = this.plugin;
    const t = (k, v) => plugin.t(k, v);
    try {
      const { contentEl } = this;
      contentEl.empty();
      contentEl.addClass("rf-bulk-modal");
      contentEl.createEl("h3", { cls: "rf-bulk-title", text: t("bulkQueue.title") });
      contentEl.createDiv({ cls: "rf-bulk-desc", text: t("bulkQueue.desc") });

      const ta = contentEl.createEl("textarea", { cls: "rf-bulk-input" });
      try {
        ta.rows = 8;
        ta.setAttribute("rows", "8");
        ta.spellcheck = false;
      } catch (err) {
        /* ignore */
      }
      const ph = t("bulkQueue.placeholder");
      ta.placeholder = ph;
      ta.setAttribute("placeholder", ph);
      ta.value = "";
      this._ta = ta;

      const meta = contentEl.createDiv({ cls: "rf-bulk-meta" });
      this._countEl = meta.createDiv({ cls: "rf-bulk-count" });
      this._previewEl = meta.createDiv({ cls: "rf-bulk-preview" });
      this._moreEl = meta.createDiv({ cls: "rf-bulk-more" });

      const actions = contentEl.createDiv({ cls: "rf-modal-actions" });
      const cancel = actions.createEl("button", { cls: "rf-btn-ghost rf-bulk-cancel", text: t("bulkQueue.cancel") });
      cancel.onclick = () => this.close();
      const addBtn = actions.createEl("button", { cls: "rf-btn-primary rf-bulk-submit", text: t("bulkQueue.add") });
      this._addBtn = addBtn;
      addBtn.onclick = async () => {
        if (addBtn.disabled) return;
        const titles = parseBulkQueueLines(this._ta ? this._ta.value : "");
        if (!titles.length) return;
        addBtn.disabled = true;
        const ok = await plugin.appendQueueItems(this.track, titles);
        if (ok) this.close();
        else addBtn.disabled = false;
      };

      ta.oninput = () => this.updatePreview();
      ta.onchange = () => this.updatePreview();
      this.updatePreview();
    } catch (err) {
      console.error("[ReviewFlow] BulkQueueAddModal.onOpen failed", err);
    }
  }

  updatePreview() {
    try {
      const t = (k, v) => this.plugin.t(k, v);
      const titles = parseBulkQueueLines(this._ta ? this._ta.value : "");
      const count = titles.length;
      if (this._countEl) {
        this._countEl.textContent = count ? t("bulkQueue.previewCount", { count }) : t("bulkQueue.previewEmpty");
      }
      if (this._previewEl) {
        this._previewEl.empty();
        for (const title of titles.slice(0, 5)) {
          this._previewEl.createDiv({ cls: "rf-bulk-preview-item", text: `- [ ] ${title}` });
        }
      }
      if (this._moreEl) {
        this._moreEl.textContent = count > 5 ? t("bulkQueue.previewMore", { count: count - 5 }) : "";
        this._moreEl.style.display = count > 5 ? "" : "none";
      }
      if (this._addBtn) this._addBtn.disabled = count === 0;
    } catch (err) {
      /* ignore */
    }
  }

  onClose() {
    try {
      this.contentEl.empty();
    } catch (err) {
      /* ignore */
    }
  }
}

class WeeklyQueueModal extends Modal {
  constructor(app, plugin, track, todayIso) {
    super(app);
    this.plugin = plugin;
    this.track = track;
    this.todayIso = todayIso;
  }

  async onOpen() {
    const plugin = this.plugin;
    const t = (k, v) => plugin.t(k, v);
    const { contentEl } = this;
    try {
      contentEl.empty();
      contentEl.addClass("rf-weekly-modal");

      const head = contentEl.createDiv({ cls: "rf-wm-head" });
      const titleWrap = head.createDiv({ cls: "rf-wm-title-wrap" });
      const dot = titleWrap.createSpan({ cls: "rf-tab-dot" });
      dot.style.backgroundColor = this.track.color || PALETTE.amber;
      titleWrap.createEl("h2", { text: t("weekly.title", { track: this.track.name }) });

      const openBtn = head.createEl("button", { cls: "rf-queue-link", text: t("weekly.openQueue") });
      openBtn.onclick = async () => {
        try {
          const qf = this.app.vault.getAbstractFileByPath(nfc(this.track.queueFile || ""));
          if (qf) {
            this.close();
            await this.app.workspace.getLeaf(false).openFile(qf);
          } else {
            new Notice(t("weekly.missing", { path: this.track.queueFile || "" }));
          }
        } catch (err) {
          new Notice(t("notice.openFailed"));
        }
      };

      if (!plugin.isPro()) {
        /* Safety net: a locked feature never dead-ends — open the checkout modal. */
        this.close();
        plugin.openProUpgrade(t("notice.weeklyPro"));
        return;
      }

      const qf = this.app.vault.getAbstractFileByPath(nfc(this.track.queueFile || ""));
      if (!qf) {
        contentEl.createDiv({ cls: "rf-empty", text: t("weekly.missing", { path: this.track.queueFile || "" }) });
        return;
      }
      let text = "";
      try {
        text = await this.app.vault.cachedRead(qf);
      } catch (err) {
        text = "";
      }
      const parsed = parseQueueText(typeof text === "string" ? text : "");
      const goal = clamp(toInt(plugin.settings.weeklyGoal, 6), 1, 7);
      const groups = groupQueueItems(parsed, goal, t);
      const wk = plugin.computeWeeklyProgress(this.track, this.todayIso);

      const sumEl = contentEl.createDiv({ cls: "rf-wm-summary" });
      const totalAll = parsed.total;
      const doneAll = parsed.done;
      const pctAll = totalAll ? Math.round((doneAll / totalAll) * 100) : 0;
      sumEl.createDiv({ cls: "rf-wm-summary-text", text: t("weekly.summary", { done: doneAll, total: totalAll, pct: pctAll }) });
      const barAll = sumEl.createDiv({ cls: "rf-wk-bar" });
      const fillAll = barAll.createDiv({ cls: "rf-wk-fill" });
      fillAll.style.width = `${pctAll}%`;
      const rangeText = t(wk.weekStart === "mon" ? "weekly.rangeMon" : "weekly.rangeSun");
      sumEl.createDiv({
        cls: "rf-wm-goal-text",
        text: `${t("weekly.goal", { done: wk.done, goal: wk.goal })} · ${rangeText} · ${t("weekly.targetNote", { goal })}`,
      });

      if (!groups.length) {
        contentEl.createDiv({ cls: "rf-empty", text: t("weekly.empty") });
      } else {
        const listWrap = contentEl.createDiv({ cls: "rf-wm-groups" });
        let currentAssigned = false;
        groups.forEach((g, idx) => {
          const done = g.items.filter((x) => x.done).length;
          const tot = g.items.length;
          const complete = tot > 0 && done === tot;
          const isCurrent = !currentAssigned && !complete;
          if (isCurrent) currentAssigned = true;
          const card = listWrap.createDiv({
            cls: "rf-wm-card" + (isCurrent ? " is-current" : "") + (complete ? " is-complete" : ""),
          });
          const cHead = card.createDiv({ cls: "rf-wm-card-head" });
          const leftHead = cHead.createDiv({ cls: "rf-wm-week-wrap" });
          const badge = leftHead.createSpan({
            cls: "rf-wm-badge" + (complete ? " is-done" : ""),
            text: t("weekly.week", { n: idx + 1 }),
          });
          if (g.rawName) leftHead.createSpan({ cls: "rf-wm-week", text: g.rawName });
          if (isCurrent) leftHead.createSpan({ cls: "rf-wm-now", text: t("weekly.inProgress") });
          if (complete) leftHead.createSpan({ cls: "rf-wm-now is-done", text: t("weekly.complete") });
          cHead.createSpan({
            cls: "rf-wm-count" + (complete ? " is-done" : ""),
            text: t("weekly.count", { done, total: tot }),
          });
          const bar = card.createDiv({ cls: "rf-wk-bar" });
          const fill = bar.createDiv({ cls: "rf-wk-fill" + (complete ? " is-done" : "") });
          fill.style.width = `${tot ? Math.round((done / tot) * 100) : 0}%`;
          const itemsEl = card.createDiv({ cls: "rf-wm-items" });
          for (const it of g.items) {
            const row = itemsEl.createDiv({ cls: "rf-wm-item" + (it.done ? " is-done" : "") });
            row.createSpan({ cls: "rf-wm-icon", text: it.done ? "✓" : "○" });
            row.createSpan({ cls: "rf-wm-text", text: it.title });
          }
        });
      }

      const actions = contentEl.createDiv({ cls: "rf-modal-actions" });
      const closeBtn = actions.createEl("button", { cls: "rf-btn-ghost rf-weekly-close", text: t("weekly.close") });
      closeBtn.onclick = () => this.close();
    } catch (err) {
      console.error("[ReviewFlow] WeeklyQueueModal.onOpen failed", err);
      try {
        contentEl.empty();
        contentEl.createDiv({ cls: "rf-empty", text: t("error.body") });
      } catch (e2) {
        /* ignore */
      }
    }
  }

  onClose() {
    try {
      this.contentEl.empty();
    } catch (err) {
      /* ignore */
    }
  }
}

/* ------------------------------------------------------------------ */
/* Settings tab                                                         */
/* ------------------------------------------------------------------ */
class ReviewFlowSettingTab extends PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  display() {
    const plugin = this.plugin;
    const t = (k, v) => plugin.t(k, v);
    const containerEl = this.containerEl;
    if (!containerEl) return;
    try {
      containerEl.empty();
      containerEl.addClass("rf-settings");
      containerEl.createEl("h2", { text: t("settings.title") });
      containerEl.createDiv({ cls: "rf-set-note rf-set-version", text: `ReviewFlow ${PLUGIN_VERSION} · HyoLabs` });
      this.renderPlanCard(containerEl, t);
      this.renderLanguage(containerEl, t);
      this.renderSchedule(containerEl, t);
      this.renderSubjects(containerEl, t);
      this.renderHistory(containerEl, t);
      this.renderWeekly(containerEl, t);
      this.renderHighlight(containerEl, t);
      this.renderLicense(containerEl, t);
      this.renderFeedback(containerEl, t);
    } catch (err) {
      console.error("[ReviewFlow] settings display failed", err);
      try {
        containerEl.empty();
        containerEl.createDiv({ cls: "rf-empty", text: t("error.body") });
      } catch (e2) {
        /* ignore */
      }
    }
  }

  heading(containerEl, text) {
    containerEl.createEl("h3", { cls: "rf-set-heading", text });
  }

  /* Makes a locked Pro setting row open the upgrade checkout modal:
   * row click (label / wrapper) + a clickable ★ Pro chip beside the disabled
   * control (disabled inputs swallow their own click). */
  lockSettingRow(setting, message) {
    try {
      const plugin = this.plugin;
      if (!setting || !setting.settingEl) return;
      setting.settingEl.addClass("rf-set-row-locked");
      setting.settingEl.onclick = () => plugin.openProUpgrade(message || plugin.t("settings.proHint"));
      const btn = setting.controlEl.createEl("button", {
        cls: "rf-pro-lock-btn",
        type: "button",
        text: plugin.t("pro.badge"),
      });
      btn.setAttribute("title", plugin.t("pro.badgeTooltip"));
      btn.onclick = (ev) => {
        if (ev && typeof ev.stopPropagation === "function") ev.stopPropagation();
        plugin.openProUpgrade(message || plugin.t("settings.proHint"));
      };
    } catch (err) {
      /* ignore */
    }
  }

  renderPlanCard(containerEl, t) {
    const plugin = this.plugin;
    const pro = plugin.isPro();
    this.heading(containerEl, t("settings.plan.heading"));
    const card = containerEl.createDiv({ cls: "rf-plan-card" + (pro ? " is-pro" : "") });
    const head = card.createDiv({ cls: "rf-plan-card-head" });
    head.createSpan({ cls: "rf-plan-badge" + (pro ? " is-pro" : ""), text: pro ? t("badge.pro") : t("badge.free") });
    head.createSpan({ cls: "rf-plan-title", text: pro ? t("settings.plan.proTitle") : t("settings.plan.freeTitle") });
    card.createDiv({ cls: "rf-plan-desc", text: pro ? t("settings.plan.proDesc") : t("settings.plan.freeDesc") });
    if (!pro) {
      const actions = card.createDiv({ cls: "rf-plan-actions" });
      const cta = actions.createEl("button", { cls: "rf-pro-cta rf-plan-cta", text: t(proCtaKey()) });
      cta.onclick = () => openExternalUrl(buyUrlForLang(plugin.getLang()));
      const priceEl = actions.createDiv({ cls: "rf-plan-price" + (isLaunchPromoActive() ? " is-launch" : "") });
      renderProPriceLine(priceEl, plugin.getLang(), t);
      actions.createSpan({ cls: "rf-plan-via", text: t("settings.plan.priceNote") });
    }
  }

  renderLanguage(containerEl, t) {
    const plugin = this.plugin;
    this.heading(containerEl, t("settings.lang.heading"));
    new Setting(containerEl)
      .setName(t("settings.lang.name"))
      .setDesc(t("settings.lang.desc"))
      .addDropdown((dd) => {
        dd.addOption("auto", t("settings.lang.auto"));
        for (const l of SUPPORTED_LANGUAGES) dd.addOption(l, LANGUAGE_LABELS[l]);
        dd.setValue(plugin.settings.language).onChange(async (v) => {
          plugin.settings.language = v === "auto" || SUPPORTED_LANGUAGES.indexOf(v) !== -1 ? v : "auto";
          await plugin.saveSettings();
          plugin.refreshLanguage();
          plugin.refreshViews();
          this.display();
        });
      });
    new Setting(containerEl)
      .setName(t("settings.badge.name"))
      .setDesc(t("settings.badge.desc"))
      .addDropdown((dd) => {
        for (const b of BADGE_FORMATS) dd.addOption(b, t("settings.badge." + b));
        dd.setValue(plugin.settings.badgeFormat).onChange(async (v) => {
          plugin.settings.badgeFormat = BADGE_FORMATS.indexOf(v) !== -1 ? v : "dot-keyword";
          await plugin.saveSettings();
          plugin.refreshViews();
        });
      });
  }

  renderSchedule(containerEl, t) {
    const plugin = this.plugin;
    this.heading(containerEl, t("settings.schedule.heading"));
    let intervalsWarn = null;
    const showIntervalsWarn = (msg) => {
      if (!intervalsWarn) return;
      intervalsWarn.textContent = msg || "";
      if (msg) intervalsWarn.addClass("is-shown");
      else intervalsWarn.removeClass("is-shown");
    };
    new Setting(containerEl)
      .setName(t("settings.intervals.name"))
      .setDesc(t("settings.intervals.desc"))
      .addText((txt) =>
        txt
          .setPlaceholder("1,3,7,15,30")
          .setValue(plugin.settings.intervals)
          .onChange(async (v) => {
            const raw = String(v == null ? "" : v).trim().slice(0, 200);
            /* Empty box -> back to the standard schedule (previous behaviour). */
            if (!raw) {
              showIntervalsWarn("");
              plugin.settings.intervals = DEFAULT_SETTINGS.intervals;
              await plugin.saveSettings();
              plugin.refreshViews();
              return;
            }
            /* No usable day interval ("daily", "abc", "0", ...): keep the last
             * valid schedule instead of saving a value that would collapse every
             * review into the study day, and tell the user why. */
            if (!hasUsableIntervals(raw)) {
              const msg = t("settings.intervals.invalid");
              showIntervalsWarn(msg);
              new Notice(msg);
              return;
            }
            showIntervalsWarn("");
            plugin.settings.intervals = raw;
            await plugin.saveSettings();
            plugin.refreshViews();
          })
      );
    intervalsWarn = containerEl.createDiv({ cls: "rf-track-warn rf-intervals-warn", text: "" });
    new Setting(containerEl)
      .setName(t("settings.showDay.name"))
      .setDesc(t("settings.showDay.desc"))
      .addToggle((tg) =>
        tg.setValue(Boolean(plugin.settings.showStudyDay)).onChange(async (v) => {
          plugin.settings.showStudyDay = Boolean(v);
          await plugin.saveSettings();
          plugin.refreshViews();
        })
      );
    new Setting(containerEl)
      .setName(t("settings.maxCell.name"))
      .setDesc(t("settings.maxCell.desc"))
      .addText((txt) =>
        txt
          .setPlaceholder("7")
          .setValue(String(plugin.settings.maxItemsPerCell))
          .onChange(async (v) => {
            const n = parseInt(String(v == null ? "" : v), 10);
            if (Number.isFinite(n)) {
              plugin.settings.maxItemsPerCell = clamp(n, 1, 12);
              await plugin.saveSettings();
              plugin.refreshViews();
            }
          })
      );
    new Setting(containerEl)
      .setName(t("settings.hideDone.name"))
      .setDesc(t("settings.hideDone.desc"))
      .addToggle((tg) =>
        tg.setValue(Boolean(plugin.settings.hideCompletedInPanel)).onChange(async (v) => {
          plugin.settings.hideCompletedInPanel = Boolean(v);
          await plugin.saveSettings();
          plugin.refreshViews();
        })
      );
    new Setting(containerEl)
      .setName(t("settings.fallbackCtime.name"))
      .setDesc(t("settings.fallbackCtime.desc"))
      .addToggle((tg) =>
        tg.setValue(Boolean(plugin.settings.fallbackToCtime)).onChange(async (v) => {
          plugin.settings.fallbackToCtime = Boolean(v);
          await plugin.saveSettings();
          plugin.refreshViews();
        })
      );
  }

  renderSubjects(containerEl, t) {
    const plugin = this.plugin;
    const pro = plugin.isPro();
    const allTracks = plugin.getAllTracks();
    this.heading(containerEl, t("settings.subjects.heading"));
    containerEl.createDiv({
      cls: "rf-set-note",
      text: pro ? t("settings.subjects.usagePro", { count: allTracks.length }) : t("settings.subjects.usageFree", { count: allTracks.length }),
    });
    new Setting(containerEl)
      .setName(t("settings.subjects.add"))
      .setDesc(pro || allTracks.length < FREE_TRACK_LIMIT ? t("trackModal.foldersDesc") : t("settings.subjects.limit"))
      .addButton((btn) =>
        btn
          .setButtonText(t("settings.subjects.add"))
          .setCta()
          .onClick(() => {
            if (!plugin.isPro() && plugin.getAllTracks().length >= FREE_TRACK_LIMIT) {
              plugin.openProUpgrade(plugin.t("notice.trackLimit", { limit: FREE_TRACK_LIMIT }));
              return;
            }
            new TrackModal(this.app, plugin, { onSaved: () => this.display() }).open();
          })
      );
    new Setting(containerEl)
      .setName(t("settings.subjects.exampleName"))
      .setDesc(t("settings.subjects.exampleDesc"))
      .addButton((btn) =>
        btn.setButtonText(t("settings.subjects.exampleButton")).onClick(async () => {
          await plugin.createExampleFolder();
          this.display();
        })
      );
    for (const tr of allTracks) {
      const descParts = [];
      descParts.push((tr.folders || []).join(", ") || t("settings.subjects.foldersNone"));
      if (tr.queueFile) descParts.push(t("settings.subjects.queue", { path: tr.queueFile }));
      new Setting(containerEl)
        .setName(tr.name)
        .setDesc(descParts.join(" · "))
        .addButton((btn) =>
          btn.setButtonText(t("settings.subjects.edit")).onClick(() => {
            new TrackModal(this.app, plugin, {
              mode: "edit",
              track: tr,
              onSaved: () => this.display(),
            }).open();
          })
        )
        .addButton((btn) =>
          btn
            .setButtonText(t("settings.subjects.delete"))
            .setWarning()
            .onClick(() => {
              new ConfirmModal(this.app, {
                title: t("confirm.title"),
                body: t("confirm.deleteTrack", { name: tr.name }),
                confirmText: t("confirm.delete"),
                cancelText: t("confirm.cancel"),
                onConfirm: async () => {
                  await plugin.removeTrack(tr.id);
                  new Notice(plugin.t("confirm.deleted", { name: tr.name }));
                  this.display();
                },
              }).open();
            })
        );
    }
  }

  renderHistory(containerEl, t) {
    const plugin = this.plugin;
    const pro = plugin.isPro();
    this.heading(containerEl, t("settings.history.heading"));
    new Setting(containerEl)
      .setName(t("settings.startFrom.name"))
      .setDesc(t("settings.startFrom.desc"))
      .addText((txt) =>
        txt
          .setPlaceholder(t("settings.startFrom.placeholder"))
          .setValue(plugin.settings.autoStartFromDate || "")
          .onChange(async (v) => {
            const s = String(v == null ? "" : v).trim();
            plugin.settings.autoStartFromDate = isValidIso(s) ? s : "";
            await plugin.saveSettings();
            plugin.refreshViews();
          })
      );

    const autoDoneSetting = new Setting(containerEl)
      .setName(t("settings.autoDone.name"))
      .setDesc(pro ? t("settings.autoDone.desc") : `${t("settings.autoDone.desc")} ${t("settings.proHint")}`)
      .addText((txt) => {
        txt
          .setPlaceholder("YYYY-MM-DD")
          .setValue(pro ? plugin.settings.autoDoneThrough || "" : "")
          .onChange(async (v) => {
            if (!plugin.isPro()) return;
            const s = String(v == null ? "" : v).trim();
            plugin.settings.autoDoneThrough = isValidIso(s) ? s : "";
            await plugin.saveSettings();
            plugin.refreshViews();
          });
        if (!pro) txt.setDisabled(true);
      });
    if (pro) {
      autoDoneSetting.addButton((btn) =>
        btn
          .setButtonText(t("settings.persist.button"))
          .setCta()
          .onClick(async () => {
            const cutoff = plugin.settings.autoDoneThrough;
            if (!isValidIso(cutoff)) {
              new Notice(plugin.t("settings.persist.needDate"));
              return;
            }
            btn.setDisabled(true);
            const count = await plugin.persistDoneThrough(cutoff);
            btn.setDisabled(false);
            new Notice(plugin.t("settings.persist.done", { count }) + (count > 0 ? plugin.t("notice.undoHint") : ""));
            plugin.refreshViews();
          })
      );
      containerEl.createDiv({ cls: "rf-set-note", text: t("settings.persist.desc") });
    } else {
      this.lockSettingRow(autoDoneSetting, plugin.t("notice.autoDonePro"));
      const lockNote = containerEl.createDiv({
        cls: "rf-set-note rf-set-locked rf-pro-clickable",
        text: `${t("settings.persist.name")} — ${t("settings.proHint")} ${t("settings.persist.desc")}`,
      });
      lockNote.onclick = () => plugin.openProUpgrade(plugin.t("notice.autoDonePro"));
    }
  }

  renderWeekly(containerEl, t) {
    const plugin = this.plugin;
    const pro = plugin.isPro();
    this.heading(containerEl, t("settings.weekly.heading"));
    const weekStartSetting = new Setting(containerEl)
      .setName(t("settings.weekStart.name"))
      .setDesc(pro ? "" : t("settings.proHint"))
      .addDropdown((dd) => {
        dd.addOption("sun", t("settings.weekStart.sun"));
        dd.addOption("mon", t("settings.weekStart.mon"));
        dd.setValue(plugin.settings.weekStart).onChange(async (v) => {
          if (!plugin.isPro()) {
            plugin.openProUpgrade(plugin.t("notice.weeklySettingsPro"));
            return;
          }
          plugin.settings.weekStart = v === "mon" ? "mon" : "sun";
          await plugin.saveSettings();
          plugin.refreshViews();
        });
        if (!pro) dd.setDisabled(true);
      });
    if (!pro) this.lockSettingRow(weekStartSetting, plugin.t("notice.weeklySettingsPro"));
    const weeklyGoalSetting = new Setting(containerEl)
      .setName(t("settings.weeklyGoal.name"))
      .setDesc(t("settings.weeklyGoal.desc") + (pro ? "" : " " + t("settings.proHint")))
      .addText((txt) => {
        txt
          .setPlaceholder("6")
          .setValue(String(plugin.settings.weeklyGoal))
          .onChange(async (v) => {
            if (!plugin.isPro()) return;
            const n = parseInt(String(v == null ? "" : v), 10);
            if (Number.isFinite(n)) {
              plugin.settings.weeklyGoal = clamp(n, 1, 7);
              await plugin.saveSettings();
              plugin.refreshViews();
            }
          });
        if (!pro) txt.setDisabled(true);
      });
    if (!pro) this.lockSettingRow(weeklyGoalSetting, plugin.t("notice.weeklySettingsPro"));
  }

  renderHighlight(containerEl, t) {
    const plugin = this.plugin;
    const pro = plugin.isPro();
    this.heading(containerEl, t("settings.highlight.heading"));
    if (!pro) {
      const hint = containerEl.createDiv({ cls: "rf-set-note rf-set-locked rf-pro-clickable", text: t("settings.proHint") });
      hint.onclick = () => plugin.openProUpgrade(plugin.t("notice.highlightPro"));
    }
    const majorSetting = new Setting(containerEl)
      .setName(t("settings.highlight.major"))
      .setDesc(t("settings.highlight.majorDesc"))
      .addText((txt) => {
        txt
          .setPlaceholder(t("settings.highlight.placeholder"))
          .setValue(plugin.settings.majorHighlightColor || "")
          .onChange(async (v) => {
            if (!plugin.isPro()) return;
            plugin.settings.majorHighlightColor = String(v == null ? "" : v).trim().slice(0, 16);
            await plugin.saveSettings();
          });
        if (!pro) txt.setDisabled(true);
      });
    if (!pro) this.lockSettingRow(majorSetting, plugin.t("notice.highlightPro"));
    const minorSetting = new Setting(containerEl)
      .setName(t("settings.highlight.minor"))
      .setDesc(t("settings.highlight.minorDesc"))
      .addText((txt) => {
        txt
          .setPlaceholder("#E6A23CA6")
          .setValue(plugin.settings.minorHighlightColor || "")
          .onChange(async (v) => {
            if (!plugin.isPro()) return;
            plugin.settings.minorHighlightColor = String(v == null ? "" : v).trim().slice(0, 16);
            await plugin.saveSettings();
          });
        if (!pro) txt.setDisabled(true);
      });
    if (!pro) this.lockSettingRow(minorSetting, plugin.t("notice.highlightPro"));
  }

  renderLicense(containerEl, t) {
    const plugin = this.plugin;
    const pro = plugin.isPro();
    this.heading(containerEl, t("settings.license.heading"));
    containerEl.createDiv({
      cls: "rf-license-status" + (pro ? " is-pro" : ""),
      text: pro ? t("settings.license.pro") : t("settings.license.free"),
    });
    let keyDraft = plugin.settings.licenseKey || "";
    new Setting(containerEl)
      .setName(t("settings.license.keyName"))
      .setDesc(t("settings.license.keyDesc"))
      .addText((txt) =>
        txt
          .setPlaceholder(t("settings.license.placeholder"))
          .setValue(keyDraft)
          .onChange((v) => {
            keyDraft = String(v == null ? "" : v);
          })
      )
      .addButton((btn) =>
        btn
          .setButtonText(t("settings.license.activate"))
          .setCta()
          .onClick(async () => {
            const res = await plugin.license.activateKey(keyDraft);
            if (res && res.ok) {
              new Notice(plugin.t("notice.keyActivated"));
              plugin.refreshViews();
              this.display();
            } else if (res && res.reason === "format") {
              new Notice(plugin.t("notice.keyFormat"));
            } else if (res && res.reason === "remote") {
              new Notice(plugin.t("notice.licenseRemoteError"));
            } else {
              new Notice(plugin.t("notice.keyInvalid"));
            }
          })
      )
      .addButton((btn) =>
        btn
          .setButtonText(t("settings.license.deactivate"))
          .setWarning()
          .onClick(async () => {
            if (!plugin.isPro() && !plugin.settings.licenseKey) return;
            await plugin.license.deactivate();
            new Notice(plugin.t("notice.keyDeactivated"));
            plugin.refreshViews();
            this.display();
          })
      )
      .addButton((btn) =>
        btn
          .setButtonText(t("settings.license.reverify"))
          .onClick(async () => {
            const res = await plugin.license.reverify();
            if (res && res.ok) {
              new Notice(plugin.t("notice.keyReverified"));
            } else if (res && res.reason === "remote") {
              new Notice(plugin.t("notice.licenseRemoteError"));
            } else if (res && res.reason === "format") {
              new Notice(plugin.t("notice.keyFormat"));
            } else {
              new Notice(plugin.t("notice.keyInvalid"));
            }
            plugin.refreshViews();
            this.display();
          })
      );
    if (plugin.settings.licenseVerifiedAt) {
      const verifiedDate = String(plugin.settings.licenseVerifiedAt).slice(0, 10);
      containerEl.createDiv({ cls: "rf-set-note", text: t("settings.license.verifiedAt", { date: verifiedDate }) });
    }
    if (!pro) containerEl.createDiv({ cls: "rf-set-note", text: t("settings.license.freeNote") });
    containerEl.createDiv({ cls: "rf-set-note rf-set-dim", text: t("settings.license.devNote") });
  }

  renderFeedback(containerEl, t) {
    this.heading(containerEl, t("settings.feedback.name"));
    new Setting(containerEl)
      .setName(t("settings.feedback.name"))
      .setDesc(t("settings.feedback.desc"))
      .addButton((btn) =>
        btn
          .setButtonText(t("settings.feedback.button"))
          .setCta()
          .onClick(() => {
            try {
              openExternalUrl(FEEDBACK_URL);
            } catch (err) {
              console.error("[ReviewFlow] open feedback mailto failed", err);
            }
          })
      );
    new Setting(containerEl)
      .setName(t("settings.feedback.emailLabel"))
      .setDesc(SUPPORT_EMAIL)
      .addButton((btn) =>
        btn.setButtonText(t("settings.feedback.copy")).onClick(async () => {
          const ok = await copyTextToClipboard(SUPPORT_EMAIL);
          if (ok) new Notice(t("notice.emailCopied", { email: SUPPORT_EMAIL }));
          else new Notice(t("notice.emailCopyFailed", { email: SUPPORT_EMAIL }));
        })
      );
  }
}

module.exports = ReviewFlowPlugin;
module.exports.__internals = {
  PLUGIN_VERSION,
  VIEW_TYPE_REVIEWFLOW,
  SCHEMA_VERSION,
  FREE_TRACK_LIMIT,
  FREE_HISTORY_DAYS,
  FREE_QUEUE_LIMIT,
  UNDO_STACK_LIMIT,
  PALETTE,
  TRACK_COLORS,
  DEFAULT_SETTINGS,
  BADGE_FORMATS,
  SUPPORTED_LANGUAGES,
  LANGUAGE_LABELS,
  FEEDBACK_URL,
  translations: TRANSLATIONS,
  ES_DICT,
  LAUNCH_PROMO_END_ISO,
  LAUNCH_PROMO_END_MS,
  PRICE_REGULAR,
  PRICE_LAUNCH,
  isLaunchPromoActive,
  proCtaKey,
  priceForLang,
  renderProPriceLine,
  unflipCheckboxInText,
  checkedLineOf,
  showUndoNotice,
  extractStudyDatesFromTitle,
  shortTitleFromBasename,
  stripDateParts,
  parseIntervals,
  hasUsableIntervals,
  frontmatterDateValue,
  parseQueueText,
  parseBulkQueueLines,
  groupQueueItems,
  flipCheckboxInText,
  formatHighlightedHeading,
  formatBadge,
  sanitizeSettings,
  sanitizeTrack,
  LicenseManager,
  GUMROAD_PRODUCT_ID,
  GUMROAD_LICENSE_API,
  PRO_BUY_URL,
  BUY_URL_GLOBAL,
  BUY_URL_KO,
  buyUrlForLang,
  SUPPORT_EMAIL,
  isSystemNoteBasename,
  openExternalUrl,
  copyTextToClipboard,
  resolveLanguage,
  normalizeLangTag,
  normalizeDoneKeys,
  addDaysIso,
  toIsoDate,
  parseIsoDate,
  diffDays,
  weekdayShort,
  isFolderLike,
  normalizeFolderPath,
  listVaultFolders,
  listVaultMarkdownFiles,
  vaultFolderExists,
  TrackModal,
  BulkQueueAddModal,
  ProUpgradeModal,
  LanguageSelectModal,
  PICKER_LIST_CAP,
};

