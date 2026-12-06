// gungors-program-card — the program calendar (gungors calendar.program): every program, a
// timeline of the week or a day, and an editor for its entries.
//
// YAML:
//   type: custom:gungors-program-card
//   entity: calendar.program        # optional, this is the default
//   title: Program                  # optional
//
// An entry is a program: a time window (may repeat), a target (areas and/or entities with the
// gungors `program` feature) and limits. The entry's description holds them as YAML, grouped by
// domain and axis (format of gungors 2.0):
//   target: [Salon, light.melike_light]
//   light:
//     brightness_pct: {max: 40}
//     rgb_color: [red, orange]
//     enforced_presets: [dim]
// Axes per domain, with Home Assistant's names: light brightness_pct / color_temp_kelvin (min
// and/or max; = writes min = max) and rgb_color (a choice of main colours), climate temperature,
// cover current_position (%). enforced_presets keeps the domain at these presets (light off / on /
// dim / night / warm, climate off / heat, cover savecost). A program only limits: the presets' values come
// from the default chain (gungors Yapılandır > Varsayılanlar), the program clamps them (min lifts
// off, max lowers on). Older entries (state, eq, on_start, allow) are still read; the integration
// rewrites them once. Inside the card the attributes keep short keys.
// Class programs (gungors 3.0): an entry may instead be an instance of a default class with
// `ui: program` (websocket `gungors/classes`), which decides lights, heating, covers and buttons:
//   class: bedroom
//   target: [Kaan]
//   fields: {light: dim, nightlight: true}   # only the asked fields the user changed
//   start: kaan_sleep_time-30m               # a house-wide time field, sunrise or sunset ± offset
// The editor's "Tür" picks a class (the fields form follows its selectors: select, boolean,
// number, time) or "Kurallar" (the limits above). Without `gungors/classes` only Kurallar is offered.
// Class entries with the same name are one instance with several timings (gungors 3.0.2): the
// editor of a class program lists them under "Zamanlar" first (title, days, start – end; each
// opens in a dialog, "+ Zaman ekle" adds one) and saves each as its own entry named
// "<name> · <title>". Rooms and devices use Home Assistant's target picker (ha-selector) when the
// frontend has it, else the card's own buttons. A field may depend on others (visibility).
// The integration checks every save: an unreadable entry or one that conflicts with an
// overlapping entry on an entity is refused, and its message is shown in the editor.
//
// View: every program (gungors websocket `gungors/programs`) under four headings, each folds
// away (remembered per browser): "Zamansız" (timeless ones), "Şu an" (running, paused or
// preheating now), "Gelecek" (by the next start) and "Geçmiş" (ended, folded at first). Pinned
// ones (gungors.pin_program, shared by everyone) come first under their heading.
// A running one has pause / resume (gungors.pause_program /
// resume_program) and stop (a timed one: the running occurrence ends now; a timeless one:
// gungors.stop_program). A timeless program (no time of its own, e.g. "Bebek uyku", kept by
// gungors: save_timeless_program / delete_timeless_program; "Zamansız" in the editor, which also
// turns an entry into one and back) starts with play: a dialog asks when (now or a date and
// time) and how long (24 h by default), and lists the timed programs the run would pause
// (websocket `gungors/conflicts`). While it runs it pauses them, and each comes back when it
// ends unless "Bitince devam etsin" is cleared for it in the dialog (gungors.start_program
// `start`, `duration`, `no_resume`). A run waiting for its start is listed first under
// Zamansız (after the pinned ones); play sets it again, stop cancels it. Below, a timeline of the week or of one day (Hafta / Gün), one row per room with a program in
// that range (an entity target without an area gets its own row). Each occurrence is one bar
// from its start to its end, also across midnight; overlapping ones stack. Tap a bar to edit
// it, a day in the week header to open that day; "Yeni" adds an entry.
// Preheat: a program with a temperature min has "Başlangıçta hedefte olsun" in the
// editor (on by default; off writes `climate: preheat: false`). A thermostat with gungors preheat
// then heats early so the room is there by the start: the list shows "Ön ısıtma" (state
// preheating, pause stops it) and the estimate for the next one, the timeline an orange striped
// piece before the bar (solid: started, dashed: estimate).
//
// Layout of this file: constants, value helpers, time and sun, YAML, the program model
// (parse / dump / rules), rule chips, CSS, then the card: state and loading, the form model,
// actions (save, delete, services), events, and rendering (list, timeline, form).
const VERSION = "4.1.1";
const DEFAULT_CAL = "calendar.program";

const LIGHT_PRESETS = [["off", "Kapalı"], ["on", "Açık"], ["dim", "Loş"], ["night", "Gece"], ["warm", "Sıcak"]];
const ATTRS = {
  brightness: { domain: "light", name: "brightness_pct", label: "Parlaklık", kind: "num", unit: "%", min: 0, max: 100, step: 1 },
  color: { domain: "light", name: "rgb_color", label: "Renk", kind: "color" },
  color_temp: { domain: "light", name: "color_temp_kelvin", label: "Renk sıcaklığı", kind: "num", unit: "K", min: 2000, max: 6500, step: 100 },
  light_presets: { domain: "light", name: "enforced_presets", label: "Sabit preset", kind: "presets", options: LIGHT_PRESETS },
  temperature: { domain: "climate", name: "temperature", label: "Sıcaklık", kind: "num", unit: "°C", min: 5, max: 35, step: 0.5 },
  climate_presets: { domain: "climate", name: "enforced_presets", label: "Sabit preset", kind: "presets", options: [["off", "Kapalı"], ["heat", "Isıtma"]] },
  position: { domain: "cover", name: "current_position", label: "Perde pozisyonu", kind: "num", unit: "%", min: 0, max: 100, step: 5 },
  cover_presets: { domain: "cover", name: "enforced_presets", label: "Sabit preset", kind: "presets", options: [["savecost", "Tasarruf"]] },
};
const OPS = [["eq", "="], ["min", "≥"], ["max", "≤"]];
const DOMAIN_NAMES = { light: "Işık", climate: "Isıtma", cover: "Perde" };
const DOMAINS = Object.keys(DOMAIN_NAMES);
const DAYS_YAML = [["mon", "Pzt"], ["tue", "Sal"], ["wed", "Çar"], ["thu", "Per"], ["fri", "Cum"], ["sat", "Cmt"], ["sun", "Paz"]];
const WD = [["MO", "Pzt"], ["TU", "Sal"], ["WE", "Çar"], ["TH", "Per"], ["FR", "Cum"], ["SA", "Cmt"], ["SU", "Paz"]];
const REPEAT_MODES = [["none", "Tekrar yok"], ["daily", "Her gün"], ["weekly", "Haftanın belirli günleri"], ["custom", "Özel (RRULE)"]];
const TIME_MODES = [["time", "Saat"], ["sunrise", "Gün doğumu"], ["sunset", "Gün batımı"]];
// Run lengths offered when a timeless program starts (minutes).
const DURATIONS = [[30, "30 dk"], [60, "1 sa"], [120, "2 sa"], [240, "4 sa"], [480, "8 sa"], [720, "12 sa"], [1440, "24 sa"]];
// The main colours a colour rule picks from (Home Assistant colour names, as gungors).
const COLORS = [["red", [255, 0, 0], "Kırmızı"], ["orange", [255, 165, 0], "Turuncu"], ["yellow", [255, 255, 0], "Sarı"],
  ["green", [0, 128, 0], "Yeşil"], ["cyan", [0, 255, 255], "Camgöbeği"], ["blue", [0, 0, 255], "Mavi"],
  ["purple", [128, 0, 128], "Mor"], ["pink", [255, 192, 203], "Pembe"], ["white", [255, 255, 255], "Beyaz"]];
const COLOR_RGB = Object.fromEntries(COLORS.map(([n, rgb]) => [n, rgb]));
const PREHEAT_ICON = "mdi:thermometer-chevron-up";

// ---------- value helpers ----------
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const num = (v) => (v === "" || v === null || v === undefined || isNaN(Number(v)) ? null : Number(v));
const hex = (rgb) => "#" + rgb.map((v) => pad(Number(v).toString(16))).join("");
const isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
const isEntity = (t) => String(t).includes(".");
const toggle = (list, x) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);
const optionsHtml = (opts, cur) => opts.map(([v, l]) => `<option value="${v}" ${v === cur ? "selected" : ""}>${l}</option>`).join("");
const errText = (e) => e?.message || e;
// The attribute a name stands for in a domain: Home Assistant's name or the older key.
function attrOf(domain, key) {
  const hit = Object.entries(ATTRS).find(([, a]) => a.domain === domain && a.name === key);
  if (hit) return hit[0];
  return ATTRS[key] && ATTRS[key].domain === domain ? key : null;
}
// A colour as kept in the card: its main colour name, else [r, g, b].
const colorIn = (x) => {
  if (Array.isArray(x)) return (COLORS.find(([, rgb]) => rgb.every((c, i) => c === Number(x[i]))) || [x.map(Number)])[0];
  return typeof x === "string" && COLOR_RGB[x.toLowerCase()] ? x.toLowerCase() : null;
};
const colorRgb = (c) => (Array.isArray(c) ? c : COLOR_RGB[c] || [255, 255, 255]);
// A value as read -> as kept: numbers {min?, max?}, colours and presets a list (null: unreadable).
// The older forms (a plain number, eq, on_start, set, allow) are read the way gungors reads them.
function valueIn(attr, v) {
  const a = ATTRS[attr];
  if (a.kind === "presets") {
    const names = (Array.isArray(v) ? v : [v]).map((n) => (n === false ? "off" : n === true ? "on" : n));
    return names.length && names.every((n) => a.options.some((o) => o[0] === n)) ? [...new Set(names)] : null;
  }
  if (isObj(v)) {
    v = Object.fromEntries(Object.entries(v).filter(([k]) => !["on_start", "set", "allow"].includes(k)));
    if ("eq" in v) v = v.eq;
  }
  if (a.kind === "color") {
    const list = Array.isArray(v) && !(v.length === 3 && v.every((x) => typeof x === "number")) ? v : [v];
    const out = list.map(colorIn);
    return out.length && out.every((c) => c !== null) ? [...new Set(out.map((c) => JSON.stringify(c)))].map((c) => JSON.parse(c)) : null;
  }
  if (!isObj(v)) return num(v) === null ? null : { min: num(v), max: num(v) };
  const o = {};
  for (const k of ["min", "max"]) if (k in v) { if (num(v[k]) === null) return null; o[k] = num(v[k]); }
  return Object.keys(o).length && Object.keys(v).every((k) => k === "min" || k === "max") ? o : null;
}
// A number with its unit as the card shows it: "40%", "2700K", "20,5°".
const numText = (a, x) => `${String(x).replace(".", ",")}${a.unit === "%" ? "%" : a.unit === "K" ? "K" : "°"}`;
// The operation and value a new rule line starts with for an attribute.
const startLine = (attr) => {
  const a = ATTRS[attr];
  if (!a) return { op: "eq", value: "" };
  if (a.kind === "presets") return { op: "in", value: [a.options[0][0]] };
  if (a.kind === "color") return { op: "in", value: ["red"] };
  return { op: "max", value: "" };
};
const colorLabel = (c) => (Array.isArray(c) ? hex(c) : (COLORS.find((x) => x[0] === c) || [c, , c])[2]);
const presetLabel = (attr, n) => (ATTRS[attr].options.find((o) => o[0] === n) || [n, n])[1];

// ---------- time (house time zone) and sun ----------
function tzOffsetMin(ts, tz) {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric",
    hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(new Date(ts));
  const g = (t) => +p.find((x) => x.type === t).value;
  return Math.round((Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"), g("second")) - ts) / 6e4);
}
function zonedIso(date, time, tz) {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let off = tzOffsetMin(guess, tz);
  const off2 = tzOffsetMin(guess - off * 6e4, tz);
  if (off2 !== off) off = off2;
  const a = Math.abs(off);
  return `${date}T${pad(hh)}:${pad(mm)}:00${off >= 0 ? "+" : "-"}${pad(Math.floor(a / 60))}:${pad(a % 60)}`;
}
function partsInTz(d, tz) {
  const p = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(d);
  const g = (t) => p.find((x) => x.type === t).value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, time: `${pad(+g("hour") % 24)}:${g("minute")}` };
}
function addDays(date, n) {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}
const weekdayIdx = (date) => (new Date(date + "T00:00:00Z").getUTCDay() + 6) % 7; // 0 = Monday
const fmtDay = (date) => { const [, m, d] = date.split("-"); return `${d}.${m}`; };
const fmtDate = (date) => { const [y, m, d] = date.split("-"); return `${d}.${m}.${y}`; };
// A house-time date and time as UTC ms.
const msAt = (date, time, tz) => new Date(zonedIso(date, time, tz)).getTime();

// Sun-relative times ("sunset-30m", "sunrise+2h"): the integration works out the real time
// of every occurrence; the card only needs a close guess for the editor and the stored time.
// A side may also follow a house-wide time field of the default classes (gungors 3:
// "kaan_sleep_time-30m"); its value comes from the `gungors/classes` websocket.
const SUN_RE = /^([A-Za-z_][A-Za-z0-9_]*)\s*(?:([+-])\s*(?:(\d+)\s*h)?\s*(?:(\d+)\s*m)?)?$/;
const SUN_NAMES = { sunrise: "Gün doğumu", sunset: "Gün batımı" };
const FIELD_NAMES = {
  wakeup_time: "Uyanma", kaan_sleep_time: "Kaan uyku", parents_sleep_time: "Ebeveyn uyku", back_home_time: "Eve dönüş",
  heat: "Isıtma", light: "Işık", nightlight: "Gece lambası", coverlight: "Perde aralık kalsın",
  deepsleep_heat: "Derin uyku ısıtma", deepsleep_hours: "Baş / son kaç saat", deepsleep_preset: "Baş / son ısı",
  preheat: "Ön ısıtma", preheat_rate: "Isıtma hızı (°C/saat)",
  season: "Mevsim",
};
const PRESET_NAMES = {
  off: "Kapalı", on: "Açık", dim: "Loş", night: "Gece", warm: "Sıcak", white: "Beyaz", cozy: "Rahat",
  rest: "Dinlenme", frost: "Don koruma", open: "Açık", closed: "Kapalı", winter: "Kış", summer: "Yaz",
};
const CLASS_NAMES = { bedroom: "Yatak odası (uyku)", livingroom: "Oturma odası" };
const fieldName = (k) => FIELD_NAMES[k] || k;
// A program name as gungors matches it: case and accents ignored (same-name class entries
// are one instance with several timings).
// A field's `visibility: {field: value | [values]}` (from the class YAML): shown only while the
// other fields have those values.
const isVisible = (spec, value) =>
  Object.entries(spec.visibility || {}).every(([k, want]) => (Array.isArray(want) ? want : [want]).includes(value(k)));
// A timing's title rides in its entry's name: "Salon · mamadag" (gungors groups by "Salon").
const TITLE_SEP = " · ";
const splitSummary = (s) => {
  const t = String(s || ""), i = t.indexOf(TITLE_SEP);
  return i < 0 ? [t.trim(), ""] : [t.slice(0, i).trim(), t.slice(i + TITLE_SEP.length).trim()];
};
const TIMING_KEYS = ["allDay", "sDate", "sTime", "eDate", "eTime", "sMode", "sOff", "eMode", "eOff", "mode", "days", "rawRrule"];
const nameKey = (n) => String(n || "").trim().toLocaleLowerCase("tr").replace(/ı/g, "i")
  .normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
function parseSun(v) {
  const m = typeof v === "string" ? SUN_RE.exec(v.trim()) : null;
  if (!m || (m[2] && !m[3] && !m[4])) return null;
  const off = (+(m[3] || 0)) * 60 + (+(m[4] || 0));
  const ev = ["sunrise", "sunset"].includes(m[1].toLowerCase()) ? m[1].toLowerCase() : m[1];
  return { event: ev, offset: m[2] === "-" ? -off : off };
}
const hm = (offset) => { const a = Math.abs(offset); return [Math.floor(a / 60), a % 60]; };
function sunText(sun) {
  const [h, m] = hm(sun.offset);
  return sun.offset ? `${sun.event}${sun.offset < 0 ? "-" : "+"}${h ? `${h}h` : ""}${m ? `${m}m` : ""}` : sun.event;
}
function sunLabel(sun) {
  const [h, m] = hm(sun.offset);
  const off = sun.offset ? ` ${sun.offset < 0 ? "−" : "+"}${h ? `${h} sa` : ""}${h && m ? " " : ""}${m ? `${m} dk` : ""}` : "";
  return `${SUN_NAMES[sun.event] || fieldName(sun.event)}${off}`;
}
// Sunrise or sunset on a date (UTC ms; NOAA approximation, a minute or two off), null if none.
function sunMs(event, date, lat, lon) {
  const [y, mo, d] = date.split("-").map(Number);
  const rad = Math.PI / 180;
  const n = Math.round((Date.UTC(y, mo - 1, d) - Date.UTC(2000, 0, 1, 12)) / 864e5);
  const jStar = n - lon / 360;
  const M = (357.5291 + 0.98560028 * jStar) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const L = (M + C + 180 + 102.9372) % 360;
  const jTransit = 2451545 + jStar + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad);
  const dec = Math.asin(Math.sin(L * rad) * Math.sin(23.4397 * rad));
  const cosH = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec));
  if (cosH < -1 || cosH > 1) return null;
  const H = Math.acos(cosH) / rad / 360;
  const j = event === "sunrise" ? jTransit - H : jTransit + H;
  return (j - 2440587.5) * 864e5;
}

function parseRrule(r) {
  if (!r) return { mode: "none", days: [], raw: "" };
  const m = Object.fromEntries(r.replace(/^RRULE:/, "").split(";").filter(Boolean).map((x) => x.split("=")));
  const keys = Object.keys(m).filter((k) => !(k === "INTERVAL" && m[k] === "1"));
  if (m.FREQ === "DAILY" && keys.length === 1) return { mode: "daily", days: [], raw: r };
  if (m.FREQ === "WEEKLY" && keys.every((k) => k === "FREQ" || k === "BYDAY"))
    return { mode: "weekly", days: (m.BYDAY || "").split(",").filter(Boolean), raw: r };
  return { mode: "custom", days: [], raw: r };
}
// ---------- YAML ----------
// A small YAML reader for program descriptions: block mappings and sequences, flow [..] and
// {..}, quoted and plain scalars (YAML 1.1 booleans, as Home Assistant reads them). Anything
// else throws, and the entry is shown as raw text.
function yamlScalar(t) {
  if (/^(true|yes|on)$/i.test(t)) return true;
  if (/^(false|no|off)$/i.test(t)) return false;
  if (/^(null|~|)$/i.test(t)) return null;
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(t)) return Number(t);
  return t;
}
function yamlFlow(src) {
  let i = 0;
  const ws = () => { while (i < src.length && /\s/.test(src[i])) i++; };
  const quoted = () => {
    const q = src[i++];
    let out = "";
    while (i < src.length) {
      if (src[i] === q) {
        if (q === "'" && src[i + 1] === "'") { out += "'"; i += 2; continue; }
        break;
      }
      if (q === '"' && src[i] === "\\") { out += JSON.parse(`"${src.slice(i, i + 2)}"`); i += 2; }
      else out += src[i++];
    }
    if (src[i] !== q) throw new Error("unterminated string");
    i++;
    return out;
  };
  const value = (inFlow) => {
    ws();
    const c = src[i];
    if (c === "[") {
      i++; const arr = []; ws();
      if (src[i] === "]") { i++; return arr; }
      for (;;) { arr.push(value(true)); ws(); if (src[i] === ",") { i++; continue; } if (src[i] === "]") { i++; return arr; } throw new Error("bad list"); }
    }
    if (c === "{") {
      i++; const obj = {}; ws();
      if (src[i] === "}") { i++; return obj; }
      for (;;) {
        ws();
        const k = src[i] === '"' || src[i] === "'" ? quoted() : plain(true, true);
        ws(); if (src[i] !== ":") throw new Error("bad mapping"); i++;
        obj[k] = value(true); ws();
        if (src[i] === ",") { i++; continue; }
        if (src[i] === "}") { i++; return obj; }
        throw new Error("bad mapping");
      }
    }
    if (c === '"' || c === "'") return quoted();
    return yamlScalar(plain(inFlow, false));
  };
  const plain = (inFlow, isKey) => {
    const start = i;
    while (i < src.length && !(inFlow && /[,\]}]/.test(src[i])) && !(isKey && src[i] === ":")) i++;
    return src.slice(start, i).trim();
  };
  const v = value(false);
  ws();
  if (i < src.length) throw new Error("trailing text");
  return v;
}
function yamlParse(text) {
  const lines = [];
  for (const raw of text.replace(/\t/g, "  ").split(/\r?\n/)) {
    let q = null, cut = raw.length;
    for (let k = 0; k < raw.length; k++) {
      const ch = raw[k];
      if (q) { if (ch === q) q = null; }
      else if (ch === '"' || ch === "'") q = ch;
      else if (ch === "#" && (k === 0 || /\s/.test(raw[k - 1]))) { cut = k; break; }
    }
    const line = raw.slice(0, cut).replace(/\s+$/, "");
    if (line.trim()) lines.push({ ind: line.length - line.trimStart().length, text: line.trim() });
  }
  let i = 0;
  const keyOf = (t) => {
    const m = /^("(?:[^"\\]|\\.)*"|'(?:[^']|'')*'|[^:]+?)\s*:(\s+|$)(.*)$/.exec(t);
    if (!m) throw new Error("expected key: value");
    const k = /^["']/.test(m[1]) ? yamlFlow(m[1]) : m[1];
    return [k, m[3]];
  };
  const block = (ind) => {
    if (lines[i].text.startsWith("- ") || lines[i].text === "-") {
      const arr = [];
      while (i < lines.length && lines[i].ind === ind && (lines[i].text.startsWith("- ") || lines[i].text === "-")) {
        const rest = lines[i].text.slice(1).trim(); i++;
        if (!rest) throw new Error("nested list items are not supported");
        arr.push(yamlFlow(rest));
      }
      return arr;
    }
    const obj = {};
    while (i < lines.length && lines[i].ind === ind) {
      const [k, rest] = keyOf(lines[i].text); i++;
      if (rest) obj[k] = yamlFlow(rest);
      else if (i < lines.length && (lines[i].ind > ind || (lines[i].ind === ind && lines[i].text.startsWith("-")))) obj[k] = block(lines[i].ind);
      else obj[k] = null;
    }
    return obj;
  };
  if (!lines.length) return null;
  const v = lines.length === 1 && /^[[{"']/.test(lines[0].text) ? yamlFlow(lines[0].text) : block(lines[0].ind);
  if (i < lines.length && lines.length !== 1) throw new Error("bad indentation");
  return v;
}
// ---------- program model ----------
// An entry's description -> {target, rules, start?, end?, timeless?, preheat?}, null if unreadable.
// rules: {attr: {min?, max?} | [colour] | [preset]}.
function parseProgram(raw) {
  if (!raw || !raw.trim()) return null;
  let d;
  try { d = JSON.parse(raw); } catch (e) { try { d = yamlParse(raw); } catch (e2) { return null; } }
  if (!d || typeof d !== "object" || Array.isArray(d)) return null;
  if ("class" in d) return parseClassProgram(d);
  if (Object.keys(d).some((k) => !["target", "start", "end", "timeless", "rules"].includes(k) && !DOMAINS.includes(k))) return null;
  const sun = {};
  for (const k of ["start", "end"]) {
    if (d[k] === undefined || d[k] === null) continue;
    if (!(sun[k] = parseSun(d[k]))) return null;
  }
  let target = d.target;
  if (isObj(target)) target = [].concat(target.area_id || [], target.entity_id || []);
  if (typeof target === "string") target = [target];
  if (!Array.isArray(target) || !target.length) return null;
  const rules = {};
  const states = {}; // the older `state` rules, by domain
  let preheat = true;
  let dropped = false;
  const add = (dom, k, v) => {
    if (k === true || k === "true") k = "on"; // YAML 1.1 reads a bare `on:` key as true
    if (k === "state" || (dom === "light" && k === "on") || (dom === "climate" && k === "hvac_mode")) {
      states[dom] = isObj(v) ? v.eq : v;
      return true;
    }
    const attr = attrOf(dom, k);
    if (!attr || attr in rules) return false;
    if (isObj(v) && ["on_start", "set", "allow"].some((f) => f in v)) dropped = true;
    return (rules[attr] = valueIn(attr, v)) !== null;
  };
  if (d.rules !== undefined) {
    if (!isObj(d.rules)) return null;
    for (const [k, v] of Object.entries(d.rules)) {
      const dom = DOMAINS.find((x) => attrOf(x, k)) || (k === "hvac_mode" ? "climate" : k === "on" || k === true || k === "true" ? "light" : null);
      if (!dom || !add(dom, k, v)) return null;
    }
  }
  for (const dom of DOMAINS) {
    if (d[dom] === undefined) continue;
    if (!isObj(d[dom])) return null;
    for (const [k, v] of Object.entries(d[dom])) {
      if (dom === "climate" && k === "preheat") { if (typeof v !== "boolean") return null; preheat = v; continue; }
      if (!add(dom, k, v)) return null;
    }
  }
  // The older state rules as gungors reads them: light off -> [off] (on is dropped), climate
  // heat -> [heat] (dropped when a temperature min keeps it on), off -> [off].
  for (const [dom, st] of Object.entries(states)) {
    const s = st === false ? "off" : st === true ? "on" : String(st).toLowerCase();
    const key = `${dom}_presets`;
    if (dom === "light" && s !== "off") { dropped = true; continue; }
    if (dom === "climate" && s === "heat" && rules.temperature?.min !== undefined) { dropped = true; continue; }
    if (!(key in rules)) rules[key] = [s === "heat" ? "heat" : "off"];
  }
  const timeless = typeof d.timeless === "string" ? d.timeless : null;
  return Object.keys(rules).length || dropped
    ? { target, rules, ...sun, ...(timeless ? { timeless } : {}), ...(preheat ? {} : { preheat: false }) } : null;
}
// A class program (gungors 3): `class`, `target`, `fields`, optional start / end.
function parseClassProgram(d) {
  if (Object.keys(d).some((k) => !["class", "target", "fields", "start", "end", "on_demand", "timeless"].includes(k))) return null;
  if (typeof d.class !== "string" || !d.class.trim()) return null;
  const sun = {};
  for (const k of ["start", "end"]) {
    if (d[k] === undefined || d[k] === null) continue;
    if (!(sun[k] = parseSun(d[k]))) return null;
  }
  let target = d.target;
  if (isObj(target)) target = [].concat(target.area_id || [], target.entity_id || []);
  if (typeof target === "string") target = [target];
  if (!Array.isArray(target) || !target.length) return null;
  const fields = d.fields === undefined || d.fields === null ? {} : d.fields;
  if (!isObj(fields)) return null;
  // fields renamed in gungors 3.3 (entries written before still read)
  const legacy = { edgeheat: "deepsleep_heat", edge_hours: "deepsleep_hours", edge_heat: "deepsleep_preset" };
  const named = Object.fromEntries(Object.entries(fields).map(([k, v]) => [legacy[k] || k, v]));
  return { klass: d.class.trim(), target, fields: named, rules: {}, ...sun };
}
function dumpClassProgram(klass, target, fields, sun = {}) {
  const out = [`class: ${yamlScalarText(klass)}`, `target: ${yamlScalarText(target)}`];
  const keys = Object.keys(fields).filter((k) => fields[k] !== undefined && fields[k] !== "");
  if (keys.length) out.push(`fields: {${keys.map((k) => `${k}: ${yamlScalarText(fields[k])}`).join(", ")}}`);
  for (const k of ["start", "end"]) if (sun[k]) out.push(`${k}: ${sunText(sun[k])}`);
  return out.join("\n") + "\n";
}
// The description text of a program: YAML, grouped by domain and axis (as the integration writes it).
function yamlScalarText(v) {
  if (typeof v === "boolean") return v ? "true" : "false";
  if (typeof v === "number") return String(v);
  if (Array.isArray(v)) return `[${v.map(yamlScalarText).join(", ")}]`;
  const t = String(v);
  if (/^[^\s\-?:,[\]{}#&*!|>'"%@`][^:#,[\]{}]*$/.test(t) && !/^(y|n|yes|no|true|false|on|off|null|~|[-+.]?\d.*|\.(inf|nan))$/i.test(t) && t === t.trim()) return t;
  return JSON.stringify(t);
}
function dumpProgram(target, rules, sun = {}, preheat = true) {
  const out = [`target: ${yamlScalarText(target)}`];
  for (const k of ["start", "end"]) if (sun[k]) out.push(`${k}: ${sunText(sun[k])}`);
  for (const dom of DOMAINS) {
    const attrs = Object.keys(ATTRS).filter((k) => ATTRS[k].domain === dom && k in rules);
    if (!attrs.length && !(dom === "climate" && !preheat)) continue;
    out.push(`${dom}:`);
    for (const k of attrs) {
      const v = rules[k];
      const text = Array.isArray(v) ? yamlScalarText(v)
        : `{${["min", "max"].filter((o) => o in v).map((o) => `${o}: ${yamlScalarText(v[o])}`).join(", ")}}`;
      out.push(`  ${ATTRS[k].name}: ${text}`);
    }
    if (dom === "climate" && !preheat) out.push("  preheat: false");
  }
  return out.join("\n") + "\n";
}
// rules -> rule lines [{attr, op, value}]: a number min = max is one = line, else a ≥ and/or a ≤
// line; colours and presets one line with a list (op "in").
function linesOf(rules) {
  const lines = [];
  for (const [attr, v] of Object.entries(rules || {})) {
    if (Array.isArray(v)) lines.push({ attr, op: "in", value: [...v] });
    else if ("min" in v && v.min === v.max) lines.push({ attr, op: "eq", value: v.min });
    else for (const op of ["min", "max"]) if (op in v) lines.push({ attr, op, value: v[op] });
  }
  return lines;
}
// rule lines (form values) -> rules
function rulesOf(lines) {
  const rules = {};
  for (const l of lines) {
    if (!l.attr) continue;
    if (ATTRS[l.attr].kind !== "num") { rules[l.attr] = [...(l.value || [])]; continue; }
    const v = num(l.value);
    const r = (rules[l.attr] = rules[l.attr] || {});
    if (l.op === "eq") { r.min = v; r.max = v; } else r[l.op] = v;
  }
  return rules;
}
// Enforced presets are filled chips, limits outlined.
const isSet = (attr) => ATTRS[attr]?.kind === "presets";
// The temperature a program preheats for: its temperature min (null: no preheat).
function preheatTarget(rules) {
  const v = rules?.temperature;
  return v && "min" in v ? v.min : null;
}
const preheats = (p) => !!p && !p.timeless && p.preheat !== false && preheatTarget(p.rules) !== null;

// ---------- rule chips ----------
// A rule as text: "Parlaklık ≤ 40%", "Renk: Kırmızı, Turuncu", "Sabit preset: Loş".
function ruleText(attr, v) {
  const a = ATTRS[attr];
  if (!a) return `${attr}: ${JSON.stringify(v)}`;
  if (a.kind === "color") return `${a.label}: ${v.map(colorLabel).join(", ")}`;
  if (a.kind === "presets") return `${DOMAIN_NAMES[a.domain]} ${a.label.toLowerCase()}: ${v.map((n) => presetLabel(attr, n)).join(", ")}`;
  const val = (x) => numText(a, x);
  if ("min" in v && "max" in v) return v.min === v.max ? `${a.label} ${val(v.min)}` : `${a.label} ${val(v.min)}–${val(v.max)}`;
  if ("min" in v) return `${a.label} ≥ ${val(v.min)}`;
  return `${a.label} ≤ ${val(v.max)}`;
}
// A rule as an icon and a short value (the full text is the chip's tooltip).
function ruleIcon(attr, v) {
  const only = Array.isArray(v) && v.length === 1 ? v[0] : null;
  switch (attr) {
    case "light_presets": return only === "off" ? "mdi:lightbulb-off" : "mdi:lightbulb-on";
    case "brightness": return "mdi:brightness-6";
    case "color": return "mdi:palette";
    case "color_temp": return "mdi:white-balance-sunny";
    case "climate_presets": return only === "off" ? "mdi:radiator-off" : "mdi:radiator";
    case "temperature": return "mdi:thermometer";
    case "cover_presets": return "mdi:roller-shade";
    case "position": return v.max === 0 ? "mdi:roller-shade-closed" : "mdi:roller-shade";
    default: return "mdi:help-circle-outline";
  }
}
const swatch = (c) => `<span class="sw" style="background:${hex(colorRgb(c))}"></span>`;
function ruleValue(attr, v) {
  const a = ATTRS[attr];
  if (!a) return "";
  if (a.kind === "color") return v.map(swatch).join("");
  if (a.kind === "presets") return esc(v.map((n) => presetLabel(attr, n)).join(", "));
  const n = (x) => numText(a, x);
  if ("min" in v && "max" in v) {
    if (v.min !== v.max) return esc(`${String(v.min).replace(".", ",")}–${n(v.max)}`);
    if (attr === "position" && (v.min === 0 || v.min === 100)) return v.min ? "Açık" : "Kapalı";
    return esc(n(v.min));
  }
  return esc("min" in v ? `≥ ${n(v.min)}` : `≤ ${n(v.max)}`);
}
const UNREADABLE_CHIP = `<span class="chip warn">Okunamayan açıklama</span>`;
const ruleChip = (attr, v) =>
  `<span class="chip ${isSet(attr) ? "set" : ""}" title="${esc(ruleText(attr, v))}"><ha-icon icon="${ruleIcon(attr, v)}"></ha-icon>${ruleValue(attr, v)}</span>`;
const ruleMini = (attr, v) => {
  if (attr === "color") return ruleValue(attr, v);
  return `<ha-icon class="${isSet(attr) ? "set" : ""}" icon="${ruleIcon(attr, v)}"></ha-icon>`;
};

const CSS = `
:host{display:block;container-type:inline-size}
ha-card{padding:16px;color:var(--primary-text-color)}
.head{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px}
.title{font-size:1.25rem;font-weight:500}
.sec{font-size:.8rem;font-weight:500;color:var(--secondary-text-color);text-transform:uppercase;letter-spacing:.04em;margin:12px 0 6px}
.act{display:flex;align-items:center;gap:8px;padding:8px 4px;border-bottom:1px solid var(--divider-color)}
.act:last-child{border-bottom:0}
.act .t{flex:1;min-width:0;cursor:pointer}
.sum{font-weight:500}
.sub{font-size:.85rem;color:var(--secondary-text-color)}
.chips{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}
.chip{display:inline-flex;align-items:center;gap:4px;font-size:.8rem;padding:2px 9px 2px 6px;border-radius:12px;background:transparent;border:1px solid var(--divider-color)}
.chip.set{background:var(--primary-color);border-color:var(--primary-color);color:var(--text-primary-color,#fff)}
.ev .mini ha-icon.set{color:var(--primary-color)}
.chip ha-icon{--mdc-icon-size:16px;display:inline-flex}
.sw{display:inline-block;width:11px;height:11px;border-radius:50%;border:1px solid var(--divider-color)}
.chip.warn{color:var(--error-color);border-color:var(--error-color)}
.nav{display:flex;align-items:center;gap:8px}
button.sec{display:block;background:none;border:0;padding:0;font-family:inherit;cursor:pointer}
button.sec:hover{color:var(--primary-color)}
.note.ok{color:var(--success-color,#43a047)}
.head.wrap{flex-wrap:wrap}
.seg{display:inline-flex}
.seg .btn{border-radius:0}
.seg .btn:first-child{border-radius:6px 0 0 6px}
.seg .btn:last-child{border-radius:0 6px 6px 0;margin-left:-1px}
.seg .btn.on{background:var(--primary-color);border-color:var(--primary-color);color:var(--text-primary-color,#fff)}
.tl{--lane:30px;--room:110px;border:1px solid var(--divider-color);border-radius:6px;overflow:hidden}
.tr{display:grid;grid-template-columns:var(--room) minmax(0,1fr);border-top:1px solid var(--divider-color)}
.tr.hd{border-top:0;background:var(--secondary-background-color)}
.tr .room{padding:6px;font-size:.8rem;font-weight:500;border-right:1px solid var(--divider-color);overflow-wrap:anywhere}
.tr.hd .room{color:var(--secondary-text-color)}
.axis{position:relative;height:30px}
.ax{position:absolute;top:0;height:100%;box-sizing:border-box;font-size:.75rem;font-weight:500;color:var(--secondary-text-color);display:flex;align-items:center}
.ax.day7{justify-content:center;background:none;border:0;padding:0;font:inherit;font-size:.75rem;font-weight:500;cursor:pointer;color:var(--secondary-text-color)}
.ax.day7:hover{color:var(--primary-color)}
.ax.today{color:var(--primary-color)}
.ax.hr{transform:translateX(3px)}
.ax .nw{display:none}
.track{position:relative;min-height:36px}
.gl{position:absolute;top:0;bottom:0;width:1px;background:var(--divider-color)}
.gl.minor{opacity:.4}
.td{position:absolute;top:0;bottom:0;background:var(--primary-color);opacity:.06}
.nl{position:absolute;top:0;bottom:0;width:2px;margin-left:-1px;background:var(--success-color,#43a047);z-index:2}
.ev{position:absolute;height:calc(var(--lane) - 4px);box-sizing:border-box;display:flex;align-items:center;gap:5px;min-width:0;overflow:hidden;white-space:nowrap;text-align:left;padding:0 6px;border-radius:5px;border:0;border-left:3px solid var(--primary-color);background:var(--card-background-color,#fff);box-shadow:inset 0 0 0 1px var(--divider-color);color:inherit;font:inherit;font-size:.75rem;cursor:pointer;z-index:1}
.ev:hover{z-index:3;box-shadow:inset 0 0 0 1px var(--primary-color)}
.ev.cl{border-top-left-radius:0;border-bottom-left-radius:0;border-left-style:dashed}
.ev.cr{border-top-right-radius:0;border-bottom-right-radius:0}
.ev.now{border-left-color:var(--success-color,#43a047)}
.ev.bad{border-left-color:var(--error-color)}
.ev .tm{color:var(--secondary-text-color);flex:none}
.ev .te{display:none} /* the bar shows where it ends; the tooltip has the full time */
.ev .sm{overflow:hidden;text-overflow:ellipsis;flex:0 1 auto;min-width:0}
.ev .mini{display:flex;align-items:center;gap:3px;flex:none}
.ev .mini ha-icon{--mdc-icon-size:14px;display:inline-flex}
@container (max-width: 640px) {
  ha-card{padding:12px 8px}
  .tl{--room:64px;--lane:26px}
  .tr .room{padding:4px;font-size:.7rem;hyphens:auto}
  .ax{font-size:.65rem}
  .ax .wd{display:none}
  .ax .nw{display:inline}
  .ev{padding:0 3px;gap:3px;font-size:.68rem;border-left-width:2px}
  .ev .te,.ev .sm{display:none}
  .ev .mini ha-icon{--mdc-icon-size:12px}
  .ev .mini{gap:1px}
  .sw{width:9px;height:9px}
}
.chip.pre{border-color:var(--warning-color,#ff9800);color:var(--warning-color,#ff9800)}
.sub.pre-on{color:var(--warning-color,#ff9800);font-weight:500}
.ev.pre{border-left:3px solid var(--warning-color,#ff9800);background:repeating-linear-gradient(135deg,rgba(255,152,0,.22) 0 6px,rgba(255,152,0,.07) 6px 12px);box-shadow:inset 0 0 0 1px rgba(255,152,0,.5);border-radius:5px 0 0 5px;color:var(--warning-color,#ff9800);padding:0 4px;gap:3px}
.ev.pre.est{border-left-style:dashed;opacity:.85}
.ev.pre ha-icon{--mdc-icon-size:14px;display:inline-flex;flex:none}
.ev.join{border-top-left-radius:0;border-bottom-left-radius:0}
.ev .mini ha-icon.pre{color:var(--warning-color,#ff9800)}
.pre-box{margin-top:8px;padding:8px;border-radius:6px;border:1px solid var(--divider-color)}
.pre-box label.check{display:flex;font-size:inherit;color:var(--primary-text-color);margin:0}
.pre-box ha-icon{--mdc-icon-size:18px;color:var(--warning-color,#ff9800);display:inline-flex}
.empty{padding:16px 4px;color:var(--secondary-text-color);text-align:center}
.err{padding:8px 10px;margin:8px 0;border-radius:6px;border:1px solid var(--error-color);color:var(--error-color);font-size:.875rem}
.note{font-size:.75rem;color:var(--secondary-text-color);margin-top:4px}
.form{display:flex;flex-direction:column;gap:12px}
.field label,.lbl{display:block;font-size:.8rem;color:var(--secondary-text-color);margin-bottom:4px}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:8px}
.sunrow{display:flex;gap:6px}.sunrow>*{min-width:0;flex:1}.sunrow>input[type=number]{flex:0 0 72px}
input[type=text],input[type=number],input[type=date],input[type=time],select,textarea{box-sizing:border-box;width:100%;padding:8px 10px;border-radius:6px;border:1px solid var(--divider-color);background:var(--card-background-color);color:var(--primary-text-color);font:inherit;min-height:40px}
input[type=color]{width:56px;height:40px;padding:2px;border-radius:6px;border:1px solid var(--divider-color);background:none}
textarea{min-height:140px;font-family:var(--code-font-family,monospace);font-size:.85rem}
.check{display:flex;align-items:center;gap:8px;cursor:pointer}
.check input{width:18px;height:18px;accent-color:var(--primary-color)}
.days,.targets{display:flex;flex-wrap:wrap;gap:4px}
.day,.tg{padding:6px 10px;border-radius:6px;border:1px solid var(--divider-color);background:none;color:inherit;font:inherit;cursor:pointer}
.day{min-width:44px}
.day.on,.tg.on{background:var(--primary-color);border-color:var(--primary-color);color:var(--text-primary-color,#fff)}
.rule{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(56px,.5fr) minmax(0,1.6fr) 32px;gap:6px;align-items:center}
.rule .opts{display:flex;flex-wrap:wrap;gap:4px}
.rule .opts .tg{padding:4px 8px;display:inline-flex;align-items:center;gap:4px}
.rule .opts .sw{margin:0}
.x{background:none;border:0;color:var(--secondary-text-color);cursor:pointer;font-size:1.2rem;padding:4px 8px}
.link{background:none;border:0;padding:0;color:var(--primary-color);font:inherit;font-size:.875rem;cursor:pointer;align-self:flex-start}
.actions{display:flex;gap:8px;justify-content:space-between;flex-wrap:wrap;margin-top:4px}
.actions .right{display:flex;gap:8px;margin-left:auto}
.btn{padding:8px 14px;border-radius:6px;border:1px solid var(--divider-color);background:none;color:var(--primary-text-color);font:inherit;cursor:pointer;min-height:38px}
.btn.small{padding:4px 10px;min-height:30px;font-size:.85rem}
.btn.primary{background:var(--primary-color);border-color:var(--primary-color);color:var(--text-primary-color,#fff)}
.btn.danger{color:var(--error-color);border-color:var(--error-color)}
.btn:disabled{opacity:.5;cursor:default}
.ibtn{width:40px;height:40px;flex:none;display:inline-flex;align-items:center;justify-content:center;border-radius:50%;border:1px solid var(--divider-color);background:none;color:var(--primary-text-color);cursor:pointer;padding:0}
.ibtn:hover{background:var(--secondary-background-color)}
.ibtn[data-a="pin"]{border:0;width:32px;height:32px;color:var(--secondary-text-color)}
.ibtn[data-a="pin"] ha-icon{--mdc-icon-size:18px}
.ibtn.pinned{color:var(--primary-color)}
.head .right{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.act.on .sum{font-weight:600}
.durs{display:flex;flex-wrap:wrap;gap:6px}
.durs .btn.on{background:var(--primary-color);border-color:var(--primary-color);color:var(--text-primary-color,#fff)}
.dlg-bg{position:fixed;inset:0;z-index:10;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.45)}
.dlg{box-sizing:border-box;width:100%;max-width:440px;max-height:calc(100vh - 32px);overflow:auto;padding:16px;border-radius:12px;background:var(--card-background-color,#fff);color:var(--primary-text-color);box-shadow:0 8px 32px rgba(0,0,0,.3)}
.cf{display:flex;align-items:center;gap:8px;padding:8px 0;border-bottom:1px solid var(--divider-color)}
.cf:last-child{border-bottom:0}
.cf .t{flex:1;min-width:0}
.cf .trow{background:none;border:0;padding:0;text-align:left;font:inherit;color:inherit;cursor:pointer}
.cf label.check{font-size:.8rem;color:var(--secondary-text-color);margin:0;white-space:nowrap}
.act.paused .sum{color:var(--secondary-text-color)}
button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:2px solid var(--primary-color);outline-offset:1px}
`;

class GungorsProgramCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._events = [];
    this._programs = [];
    this._week = null;
    this._day = null;
    try { this._view = localStorage.getItem("gungors-program-view") === "day" ? "day" : "week"; } catch (_) { this._view = "week"; }
    // the folded list headings (per browser); "Geçmiş" starts folded
    this._folded = ["past"];
    try { const v = JSON.parse(localStorage.getItem("gungors-program-folded")); if (Array.isArray(v)) this._folded = v; } catch (_) { /* default */ }
    this.shadowRoot.addEventListener("click", (e) => this._onClick(e));
    this.shadowRoot.addEventListener("input", (e) => this._onInput(e));
    this.shadowRoot.addEventListener("change", (e) => this._onInput(e));
  }

  setConfig(config) {
    this._config = { title: "Program", entity: DEFAULT_CAL, ...config };
    this._render();
    this._loadSelector();
  }

  // Home Assistant's target picker (ha-selector) is loaded on demand: a card editor that uses
  // ha-form brings it. Without it the card's own room / device buttons are used.
  async _loadSelector() {
    if (customElements.get("ha-selector")) return;
    try {
      const helpers = await window.loadCardHelpers?.();
      const card = await helpers?.createCardElement({ type: "tile", entity: "sun.sun" });
      await card?.constructor?.getConfigElement?.();
      await Promise.race([customElements.whenDefined("ha-selector"), new Promise((r) => setTimeout(r, 5000))]);
    } catch (_) { /* the fallback picker stays */ }
    if (customElements.get("ha-selector") && this._form) this._render();
  }

  set hass(h) {
    const first = !this._hass;
    this._hass = h;
    const cal = h.states[this._config?.entity || DEFAULT_CAL];
    const changed = cal !== this._calState;
    this._calState = cal;
    if (first) {
      this._day = partsInTz(new Date(), this._tz).date;
      this._week = this._monday(this._day);
      this._load();
    } else if (changed && !this._form) this._load(); // entries or pauses changed
  }
  get _paused() { return this._calState?.attributes?.paused || []; }

  getCardSize() { return 10; }
  static getStubConfig() { return { entity: DEFAULT_CAL }; }
  get _tz() { return this._hass?.config?.time_zone || Intl.DateTimeFormat().resolvedOptions().timeZone; }
  _monday(date) { return addDays(date, -weekdayIdx(date)); }
  // the shown range: the week from Monday, or one day
  get _range() { return this._view === "day" ? { start: this._day, days: 1 } : { start: this._week, days: 7 }; }
  _setView(view, day) {
    this._view = view;
    if (day) { this._day = day; this._week = this._monday(day); }
    try { localStorage.setItem("gungors-program-view", view); } catch (_) { /* per-browser convenience only */ }
    this._load();
  }

  // ---------- registry helpers ----------
  _areaName(id) { return this._hass?.areas?.[id]?.name || id; }
  _entityArea(eid) {
    const e = this._hass?.entities?.[eid];
    if (!e) return null;
    return e.area_id || this._hass?.devices?.[e.device_id]?.area_id || null;
  }
  _entityName(eid) { return this._hass?.states?.[eid]?.attributes?.friendly_name || eid; }
  // entities with the gungors `program` feature (they publish a `program` attribute)
  _programEntities() {
    return Object.values(this._hass?.states || {})
      .filter((s) => Array.isArray(s.attributes?.program) && /^(light|climate|cover)\./.test(s.entity_id))
      .map((s) => s.entity_id);
  }
  _areasWithEntities() {
    const ids = new Set(this._programEntities().map((e) => this._entityArea(e)).filter(Boolean));
    return [...ids].map((id) => ({ id, name: this._areaName(id) })).sort((a, b) => a.name.localeCompare(b.name, "tr"));
  }
  _areaIdOf(target) {
    const areas = this._hass?.areas || {};
    if (areas[target]) return target;
    const hit = Object.values(areas).find((a) => a.name.toLowerCase() === String(target).toLowerCase());
    return hit ? hit.area_id : null;
  }
  // rows a target shows in: its area (an entity's area), else the entity itself
  _rowsOf(target) {
    return target.map((t) => {
      if (isEntity(t)) {
        const area = this._entityArea(t);
        return area ? `a:${area}` : `e:${t}`;
      }
      const id = this._areaIdOf(t);
      return id ? `a:${id}` : `x:${t}`;
    });
  }
  _rowName(key) {
    const [kind, id] = [key.slice(0, 1), key.slice(2)];
    if (kind === "a") return this._areaName(id);
    if (kind === "e") return this._entityName(id);
    return id;
  }
  _domainsOf(targets) {
    const ents = this._programEntities();
    const out = new Set();
    for (const t of targets) {
      if (isEntity(t)) out.add(t.split(".")[0]);
      else {
        const id = this._areaIdOf(t);
        for (const e of ents) if (this._entityArea(e) === id) out.add(e.split(".")[0]);
      }
    }
    return out;
  }

  // ---------- loading ----------
  _evDate(x) { return x.dateTime ? new Date(x.dateTime) : new Date(zonedIso(x.date, "00:00", this._tz)); }

  async _fetch(start, end) {
    const res = await this._hass.callApi("GET",
      `calendars/${this._config.entity}?start=${encodeURIComponent(start.toISOString())}&end=${encodeURIComponent(end.toISOString())}`);
    return res.map((ev) => ({ ...ev, _st: this._evDate(ev.start), _en: this._evDate(ev.end), _p: parseProgram(ev.description) }));
  }

  async _load() {
    if (!this._hass) return;
    this._loading = true;
    this._error = null;
    this._render();
    try {
      const tz = this._tz;
      const r = this._range;
      const ws = new Date(zonedIso(r.start, "00:00", tz));
      const we = new Date(zonedIso(addDays(r.start, r.days), "00:00", tz));
      const [events, list] = await Promise.all([this._fetch(ws, we), this._hass.callWS({ type: "gungors/programs" })]);
      // the default classes (gungors 3); an older gungors has none: rules programs only
      if (!this._classes) this._classes = await this._hass.callWS({ type: "gungors/classes" }).catch(() => ({ programs: {}, house: [] }));
      this._events = events;
      this._programs = (list.programs || []).map((p) => this._programEvent(p));
      this._defs = (await this._hass.callWS({ type: "gungors/program_defs" }).catch(() => ({ programs: [] }))).programs || [];
    } catch (err) {
      this._error = `Takvim okunamadı: ${err?.message || err?.body?.message || err}`;
      this._events = [];
      this._programs = [];
    }
    this._loading = false;
    this._render();
  }

  // A `gungors/programs` item, shaped like a calendar event (the editor and the rows use both).
  _programEvent(p) {
    const tz = this._tz;
    const side = (iso) => {
      if (!iso) return null;
      return p.all_day ? { date: partsInTz(new Date(iso), tz).date } : { dateTime: iso };
    };
    let start = side(p.start), end = side(p.end);
    if (p.all_day && start && end && end.date <= start.date) end = { date: addDays(start.date, 1) };
    return {
      ...p, start, end,
      _st: p.start ? new Date(p.start) : null, _en: p.end ? new Date(p.end) : null,
      _p: parseProgram(p.description), _item: true,
    };
  }

  // ---------- form model ----------
  // A form keeps area targets by id and entity targets as they are.
  _formTargets(target) { return target.map((t) => (isEntity(t) ? t : this._areaIdOf(t) || t)); }

  // The form fields a parsed program fills: targets, rule lines, sun-relative start and end.
  _programFields(p) {
    return {
      klass: p.klass || "", fields: { ...(p.fields || {}) },
      targets: this._formTargets(p.target), lines: linesOf(p.rules),
      sMode: p.start ? p.start.event : "time", sOff: String(p.start ? p.start.offset : 0),
      eMode: p.end ? p.end.event : "time", eOff: String(p.end ? p.end.offset : 0),
    };
  }

  _newForm() {
    const p = partsInTz(new Date(Date.now() + 36e5), this._tz);
    const h = +p.time.slice(0, 2);
    const eh = (h + 1) % 24;
    return {
      orig: null, summary: "", allDay: false,
      sDate: p.date, sTime: `${pad(h)}:00`, eDate: eh === 0 ? addDays(p.date, 1) : p.date, eTime: `${pad(eh)}:00`,
      sMode: "time", sOff: "0", eMode: "time", eOff: "0",
      mode: "none", days: [], rawRrule: "",
      targets: [], lines: [], rawMode: false, rawBad: false, rawDesc: "", timeless: false, preheat: true,
      // a new program is an instance of the first program class (gungors 3) when there is one
      klass: Object.keys(this._classes?.programs || {})[0] || "", fields: {},
      ...(Object.keys(this._classes?.programs || {}).length ? { timings: [], removed: [] } : {}),
    };
  }

  // A timeless program's form (no times; kept by gungors, not in the calendar).
  _formFromTimeless(p) {
    const prog = parseProgram(p.description);
    const fields = prog ? this._programFields(prog) : { targets: [], lines: [] };
    return {
      ...this._newForm(), timeless: true, orig: { uid: p.uid, timeless: true }, summary: p.summary || "",
      targets: fields.targets, lines: fields.lines, klass: fields.klass || "", fields: fields.fields || {},
      timings: fields.klass ? [] : null, removed: [],
      rawMode: !prog, rawBad: !prog, rawDesc: p.description || "",
    };
  }

  _formFromEvent(ev) {
    const tz = this._tz;
    const allDay = !ev.start.dateTime;
    // a series is edited as a whole, from its first occurrence on the shown days
    let s, e;
    if (allDay) {
      s = { date: ev.start.date, time: "00:00" };
      e = { date: addDays(ev.end.date, -1), time: "00:00" };
    } else {
      s = partsInTz(new Date(ev.start.dateTime), tz);
      e = partsInTz(new Date(ev.end.dateTime), tz);
    }
    const rr = parseRrule(ev.rrule);
    if (rr.mode === "weekly" && !rr.days.length) rr.days = [WD[weekdayIdx(s.date)][0]];
    const p = ev._p;
    return {
      orig: { uid: ev.uid, recurrence_id: ev.recurrence_id || null, rrule: ev.rrule || null },
      summary: ev.summary || "", allDay,
      sDate: s.date, sTime: s.time, eDate: e.date, eTime: e.time,
      sMode: "time", sOff: "0", eMode: "time", eOff: "0", targets: [], lines: [], klass: "", fields: {},
      ...(p ? this._programFields(p) : {}),
      mode: rr.mode, days: rr.days, rawRrule: rr.raw, preheat: p?.preheat !== false,
      rawMode: !p, rawBad: !p, rawDesc: ev.description || "",
    };
  }

  // The sun-relative start and end of the form ({start, end} as parseSun gives them).
  _sunOf(f) {
    const sun = {};
    if (f.allDay) return sun;
    if (f.sMode !== "time") sun.start = { event: f.sMode, offset: Math.round(num(f.sOff) || 0) };
    if (f.eMode !== "time") sun.end = { event: f.eMode, offset: Math.round(num(f.eOff) || 0) };
    return sun;
  }

  // A form side's clock time on a date: its own, or the sun's guess.
  _sideTime(f, side, date) {
    const mode = f[`${side}Mode`];
    if (f.allDay || mode === "time") return f[`${side}Time`];
    const house = this._houseTimes()[mode];
    if (house) {
      const [h, m] = house.split(":").map(Number);
      const total = (((h * 60 + m + Math.round(num(f[`${side}Off`]) || 0)) % 1440) + 1440) % 1440;
      return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
    }
    const c = this._hass?.config || {};
    const at = sunMs(mode, date, c.latitude ?? 52.37, c.longitude ?? 4.89);
    if (at === null) return f[`${side}Time`];
    return partsInTz(new Date(at + Math.round(num(f[`${side}Off`]) || 0) * 6e4), this._tz).time;
  }

  // Start and end as stored (the integration works out a sun-relative side for every day).
  _span(f, sDate, eDate) {
    const start = zonedIso(sDate, this._sideTime(f, "s", sDate), this._tz);
    let end = zonedIso(eDate, this._sideTime(f, "e", eDate), this._tz);
    if (f.eMode !== "time" && new Date(end) <= new Date(start)) {
      const next = addDays(sDate, 1);
      end = zonedIso(next, this._sideTime(f, "e", next), this._tz);
    }
    return { start, end };
  }

  // The house-wide time fields (gungors 3): {name: "HH:MM"}.
  _houseTimes() {
    return Object.fromEntries((this._classes?.house || [])
      .filter((x) => x.selector?.time !== undefined && x.default)
      .map((x) => [x.name, String(x.default).slice(0, 5)]));
  }
  _timeModes() {
    return [...TIME_MODES, ...Object.keys(this._houseTimes()).map((k) => [k, fieldName(k)])];
  }

  _programText(f) {
    if (f.rawMode) return f.rawDesc;
    const target = f.targets.map((t) => (isEntity(t) ? t : this._areaName(t)));
    if (f.klass) return dumpClassProgram(f.klass, target, this._classFields(f), f.timeless ? {} : this._sunOf(f));
    return dumpProgram(target, rulesOf(f.lines), f.timeless ? {} : this._sunOf(f), f.timeless || f.preheat !== false);
  }

  _validate(f) {
    if (f.timeless) return this._validateProgram(f, true);
    if (f.timings) {
      if (!f.summary.trim()) return "Programa bir ad ver.";
      if (!f.timings.length) return "En az bir zaman ekle.";
      return this._validateProgram(f, false);
    }
    return this._validateTime(f) || this._validateProgram(f, false);
  }

  _validateTime(f) {
    if (f.mode === "weekly" && !f.days.length) return "Haftanın en az bir gününü seç.";
    if (f.mode === "custom" && !f.rawRrule.trim()) return "Tekrar kuralını (RRULE) gir.";
    if (!f.sDate || !f.eDate || (!f.allDay && ((f.sMode === "time" && !f.sTime) || (f.eMode === "time" && !f.eTime))))
      return "Başlangıç ve bitişi doldur.";
    if (!f.allDay) for (const side of ["s", "e"])
      if (f[`${side}Mode`] !== "time" && num(f[`${side}Off`]) === null) return "Güneşe göre saat için dakika gir (ör. -30).";
    if (f.eDate < f.sDate) return "Bitiş, başlangıçtan sonra olmalı.";
    if (!f.allDay) {
      const { start, end } = this._span(f, f.sDate, f.eDate);
      if (new Date(end) <= new Date(start)) return "Bitiş, başlangıçtan sonra olmalı.";
    }
    return null;
  }

  _validateProgram(f, timeless) {
    if (timeless && !f.summary.trim()) return "Zamansız programa bir ad ver.";
    if (f.rawMode) {
      const p = parseProgram(f.rawDesc);
      if (!p) return "Açıklama geçerli bir program değil (target ve light / climate / cover altında sınırlar gerekli; start/end: sunrise ya da sunset, ör. sunset-30m).";
      return timeless && (p.start || p.end || p.timeless) ? "Zamansız programda start / end olmaz." : null;
    }
    if (!f.targets.length) return "En az bir oda ya da cihaz seç.";
    if (f.klass) return null; // the integration checks the class and its fields
    if (!f.lines.length) return "En az bir kural ekle.";
    const seen = {};
    for (const l of f.lines) {
      if (!l.attr) return "Her kuralda bir özellik seç.";
      const a = ATTRS[l.attr];
      if (a.kind !== "num") {
        if (!(l.value || []).length) return `${a.label}: en az birini seç.`;
        if (l.attr in seen) return `${a.label}: bir kez verilebilir.`;
        seen[l.attr] = ["in"];
        continue;
      }
      if (num(l.value) === null) return `${a.label}: bir değer gir.`;
      (seen[l.attr] = seen[l.attr] || []).push(l.op);
    }
    for (const [attr, ops] of Object.entries(seen)) {
      if (new Set(ops).size !== ops.length || (ops.includes("eq") && ops.length > 1))
        return `${ATTRS[attr].label}: ya = ya da ≥ / ≤ verilebilir.`;
    }
    const rules = rulesOf(f.lines);
    for (const [attr, v] of Object.entries(rules))
      if ("min" in v && "max" in v && v.min > v.max) return `${ATTRS[attr].label}: ≥ değeri ≤ değerinden büyük.`;
    if ("color" in rules && "color_temp" in rules) return "Renk ve renk sıcaklığı aynı programda olamaz.";
    const lp = rules.light_presets || [];
    if (lp.includes("on") && ["dim", "night", "warm"].some((n) => lp.includes(n))) return "Sabit preset: Açık, Loş, Gece ya da Sıcak ile birlikte olamaz.";
    return null;
  }

  _eventPayload(f) {
    let { sDate, eDate } = f;
    if (f.mode === "weekly" && !f.orig) {
      let shift = 0;
      while (shift < 7 && !f.days.includes(WD[weekdayIdx(addDays(sDate, shift))][0])) shift++;
      sDate = addDays(sDate, shift);
      eDate = addDays(eDate, shift);
    }
    const span = f.allDay ? null : this._span(f, sDate, eDate);
    const event = {
      summary: f.summary.trim() || "Program",
      description: this._programText(f),
      // both in UTC: Home Assistant refuses two different offsets, which a span across a
      // daylight saving change has in house time (19:00+02:00 -> 08:00+01:00)
      dtstart: f.allDay ? sDate : new Date(span.start).toISOString(),
      dtend: f.allDay ? addDays(eDate, 1) : new Date(span.end).toISOString(),
    };
    if (f.mode === "daily") event.rrule = "FREQ=DAILY";
    else if (f.mode === "weekly") event.rrule = `FREQ=WEEKLY;BYDAY=${WD.map((w) => w[0]).filter((d) => f.days.includes(d)).join(",")}`;
    else if (f.mode === "custom") event.rrule = f.rawRrule.trim().replace(/^RRULE:/, "");
    return event;
  }

  // ---------- actions ----------
  _svc(service, data) { return this._hass.callService("gungors", service, data, { entity_id: this._config.entity }); }
  _calWS(type, extra) { return this._hass.callWS({ type: `calendar/event/${type}`, entity_id: this._config.entity, ...extra }); }

  // A change from the editor: the form is busy while it runs, closes when it worked, and shows
  // the error when it did not.
  async _submit(work, failed) {
    this._busy = true; this._render();
    try {
      await work();
      this._busy = false;
      this._form = null;
      await this._load();
    } catch (e) {
      this._busy = false;
      this._formError = `${failed}: ${errText(e)}`;
      this._render();
    }
  }

  // A change from the list (pin, start, stop, pause, end): then the list again, or the error.
  async _act(work, failed) {
    try {
      await work();
      await this._load();
    } catch (e) {
      this._error = `${failed}: ${errText(e)}`;
      this._render();
    }
  }

  _save() {
    const f = this._form;
    const v = this._validate(f);
    if (v) { this._formError = v; this._render(); return; }
    this._formError = null;
    this._submit(async () => {
      if (f.timeless) {
        const data = { summary: f.summary.trim(), description: this._programText(f) };
        if (f.orig?.timeless) data.uid = f.orig.uid;
        await this._svc("save_timeless_program", data);
        // a calendar entry made timeless: the entry (a whole series, every timing) goes
        if (f.orig && !f.orig.timeless) {
          const uids = f.timings ? [...f.timings.map((t) => t.uid).filter(Boolean), ...f.removed] : [f.orig.uid];
          for (const uid of new Set(uids)) await this._calWS("delete", { uid });
        }
        return;
      }
      if (f.timings) {
        // a class program: every timing is an entry "<name> · <title>"
        for (const t of f.timings) {
          const g = { ...f, ...t, orig: t.orig, timeless: false, summary: t.title.trim() ? `${f.summary.trim()}${TITLE_SEP}${t.title.trim()}` : f.summary.trim() };
          const event = this._eventPayload(g);
          if (t.uid) {
            const msg = { uid: t.uid, event };
            if (!t.orig?.rrule && t.orig?.recurrence_id) msg.recurrence_id = t.orig.recurrence_id;
            await this._calWS("update", msg);
          } else await this._calWS("create", { event });
        }
        for (const uid of f.removed) await this._calWS("delete", { uid });
        if (f.orig?.timeless) await this._svc("delete_timeless_program", { uid: f.orig.uid });
        return;
      }
      const event = this._eventPayload(f);
      if (f.orig?.timeless) {
        // a timeless program given times: a calendar entry instead
        await this._calWS("create", { event });
        await this._svc("delete_timeless_program", { uid: f.orig.uid });
      } else if (f.orig) {
        // a whole series (or a single entry) is edited in place, keeping its uid
        const msg = { uid: f.orig.uid, event };
        if (!f.orig.rrule && f.orig.recurrence_id) msg.recurrence_id = f.orig.recurrence_id;
        await this._calWS("update", msg);
      } else {
        await this._calWS("create", { event });
      }
    }, "Kaydedilemedi");
  }

  _delete() {
    const f = this._form;
    if (!f?.orig?.uid) return;
    const what = f.orig.timeless ? "Bu zamansız program" : f.timings ? "Bu program ve tüm zamanları" : f.mode === "none" ? "Bu program" : "Bu tekrarlı programın tüm serisi";
    if (!confirm(`${what} silinsin mi?`)) return;
    this._submit(async () => {
      if (f.orig.timeless) return this._svc("delete_timeless_program", { uid: f.orig.uid });
      const uids = f.timings ? [...f.timings.map((t) => t.uid).filter(Boolean), ...f.removed] : [f.orig.uid];
      for (const uid of new Set(uids)) await this._calWS("delete", { uid });
    }, "Silinemedi");
  }

  // the running occurrence ends now (a series keeps its other occurrences)
  _endNow(ev) {
    if (!confirm(`"${ev.summary}" şimdi bitirilsin mi?`)) return;
    const end = new Date(Math.max(Date.now(), ev._st.getTime() + 60e3));
    // a sun-relative end would still win over the new end: drop it for this occurrence
    const p = ev._p;
    const description = p?.end ? dumpProgram(p.target, p.rules, { start: p.start }, p.preheat !== false) : ev.description || "";
    const timed = !!ev.start.dateTime;
    const event = {
      summary: ev.summary,
      description,
      // both in UTC: Home Assistant wants the same timezone on start and end
      dtstart: timed ? new Date(ev.start.dateTime).toISOString() : ev.start.date,
      // an all-day entry can only end with today
      dtend: timed ? end.toISOString() : addDays(partsInTz(new Date(), this._tz).date, 1),
    };
    const msg = { uid: ev.uid, event };
    if (ev.recurrence_id) msg.recurrence_id = ev.recurrence_id;
    else if (ev.rrule) event.rrule = ev.rrule;
    this._act(() => this._calWS("update", msg), "Bitirilemedi");
  }

  // The sync button: bring the program's devices to its defaults (the class's on_sync).
  _sync(ev) {
    this._act(() => this._svc("sync_program", { uid: ev.timeless ? ev.run : ev.uid }), "Senkronlanamadı");
  }

  _pause(ev, resume) {
    this._act(() => this._svc(resume ? "resume_program" : "pause_program", { uid: ev.timeless ? ev.run : ev.uid }),
      resume ? "Devam ettirilemedi" : "Duraklatılamadı");
  }

  // ---------- start dialog (timeless programs) ----------
  _openStart(p) {
    const at = partsInTz(new Date(Date.now() + 36e5), this._tz);
    this._dlg = {
      uid: p.uid, summary: p.summary || "", mode: "now",
      date: at.date, time: `${at.time.slice(0, 2)}:00`, minutes: 1440,
      conflicts: null, resume: {}, error: null, busy: false, seq: 0,
    };
    this._render();
    this._loadConflicts();
  }

  // The chosen start (Date), or null for now.
  _dlgStart(d) { return d.mode === "at" && d.date && d.time ? new Date(zonedIso(d.date, d.time, this._tz)) : null; }
  _dlgDuration(d) { return { hours: Math.floor(d.minutes / 60), minutes: d.minutes % 60 }; }

  // What the run would pause, again whenever the start or the length changes.
  async _loadConflicts() {
    const d = this._dlg;
    if (!d) return;
    const seq = ++d.seq;
    const msg = { type: "gungors/conflicts", uid: d.uid, duration: this._dlgDuration(d) };
    const start = this._dlgStart(d);
    if (start) msg.start = start.toISOString();
    d.conflicts = null;
    this._render();
    let list;
    try { list = (await this._hass.callWS(msg)).conflicts || []; } catch (e) { list = []; d.error = `Çakışmalar okunamadı: ${errText(e)}`; }
    if (this._dlg !== d || d.seq !== seq) return; // closed, or asked again meanwhile
    d.conflicts = list;
    for (const c of list) if (!(c.uid in d.resume)) d.resume[c.uid] = true;
    this._render();
  }

  _startTimeless() {
    const d = this._dlg;
    const start = this._dlgStart(d);
    if (d.mode === "at" && !start) { d.error = "Başlangıç tarihini ve saatini gir."; this._render(); return; }
    if (start && start <= new Date()) { d.error = "Başlangıç geçmişte kaldı: ileri bir saat seç ya da Şimdi."; this._render(); return; }
    const data = { uid: d.uid, duration: this._dlgDuration(d) };
    if (start) data.start = start.toISOString();
    const noResume = (d.conflicts || []).map((c) => c.uid).filter((uid) => d.resume[uid] === false);
    if (noResume.length) data.no_resume = [...new Set(noResume)];
    d.busy = true; d.error = null; this._render();
    this._svc("start_program", data).then(() => { this._dlg = null; return this._load(); }, (e) => {
      d.busy = false; d.error = `Başlatılamadı: ${errText(e)}`; this._render();
    });
  }

  // ---------- events ----------
  // What a tap on a [data-a] element does, by its data-a.
  get _clicks() {
    const form = (change) => (el) => { change(this._form, el); this._render(); };
    const nav = (a) => () => {
      const step = this._view === "day" ? 1 : 7;
      this._day = a === "today" ? partsInTz(new Date(), this._tz).date : addDays(this._day, a === "prev" ? -step : step);
      this._week = this._monday(this._day);
      this._load();
    };
    const byKey = (run) => (el) => { const ev = this._find(el.dataset.k); if (ev) run(ev, el); };
    return {
      new: () => this._openYaml(null),
      edit: byKey((ev) => {
        // programs are YAML since gungors 3.19: the entry opens its program
        const name = String(ev.summary || "").split(" · ")[0].trim().toLowerCase();
        const def = (this._defs || []).find((d) => d.on_demand === (ev._p?.timeless || ev.uid) || d.name.toLowerCase() === name);
        if (def) this._openYaml(def);
      }),
      ysave: () => this._saveYaml(),
      ycancel: () => { this._yf = null; this._form = null; this._render(); },
      ytab: (el) => this._setTab(el.dataset.v),
      wadd: () => { this._yf.f.when.push({ start: "", end: "", days: [] }); this._render(); },
      wdel: (el) => { this._yf.f.when.splice(+el.dataset.i, 1); this._render(); },
      wday: (el) => { const w = this._yf.f.when[+el.dataset.i]; w.days = toggle(w.days, el.dataset.d); this._render(); },
      ydelete: () => this._deleteYaml(),
      end: byKey((ev) => (ev.timeless ? this._act(() => this._svc("stop_program", { uid: ev.uid }), "Durdurulamadı") : this._endNow(ev))),
      pin: byKey((ev) => this._act(() => this._svc("pin_program", { uid: ev.uid, pinned: !ev.pinned }), "Sabitlenemedi")),
      play: byKey((ev) => this._openStart(ev)),
      dmode: (el) => { this._dlg.mode = el.dataset.v; this._dlg.error = null; this._loadConflicts(); },
      dlen: (el) => { this._dlg.minutes = +el.dataset.m; this._loadConflicts(); },
      dclose: (el, e) => { if (el.classList.contains("dlg-bg") && e.target !== el) return; this._dlg = null; this._render(); },
      dgo: () => this._startTimeless(),
      fold: (el) => {
        this._folded = toggle(this._folded, el.dataset.s);
        try { localStorage.setItem("gungors-program-folded", JSON.stringify(this._folded)); } catch (_) { /* per-browser convenience only */ }
        this._render();
      },
      pause: (el) => this._pause(this._find(el.dataset.k), false),
      resume: (el) => this._pause(this._find(el.dataset.k), true),
      sync: (el) => this._sync(this._find(el.dataset.k)),
      prev: nav("prev"), next: nav("next"), today: nav("today"),
      view: (el) => this._setView(el.dataset.v),
      openday: (el) => this._setView("day", el.dataset.d),
      reload: () => this._load(),
      cancel: () => { this._form = null; this._tdlg = null; this._formError = null; this._render(); },
      save: () => this._save(),
      delete: () => this._delete(),
      day: (el) => { const t = this._tdlg ? this._tdlg.t : this._form; t.days = toggle(t.days, el.dataset.d); this._render(); },
      // the timings of a class program: each in a dialog of its own
      tadd: () => { this._tdlg = { i: null, t: this._newTiming(), error: null }; this._render(); },
      tedit: (el) => { this._tdlg = { i: +el.dataset.i, t: JSON.parse(JSON.stringify(this._form.timings[+el.dataset.i])), error: null }; this._render(); },
      tdel: form((f, el) => { const [t] = f.timings.splice(+el.dataset.i, 1); if (t?.uid) f.removed.push(t.uid); }),
      tclose: (el, e) => { if (el.classList.contains("dlg-bg") && e.target !== el) return; this._tdlg = null; this._render(); },
      tok: () => {
        const d = this._tdlg, f = this._form;
        const v = this._validateTime(d.t);
        if (v) { d.error = v; this._render(); return; }
        if (d.i === null) f.timings.push(d.t); else f.timings[d.i] = d.t;
        this._tdlg = null; this._formError = null; this._render();
      },
      tg: form((f, el) => { f.targets = toggle(f.targets, el.dataset.t); }),
      addrule: form((f) => { f.lines.push({ attr: "", op: "max", value: "" }); }),
      // a colour or preset of a list line, on or off
      ropt: form((f, el) => {
        const line = f.lines[+el.dataset.ri];
        let v = el.dataset.o;
        if (v.startsWith("[")) v = JSON.parse(v);
        const key = JSON.stringify(v);
        const list = line.value || [];
        line.value = list.some((x) => JSON.stringify(x) === key) ? list.filter((x) => JSON.stringify(x) !== key) : [...list, v];
      }),
      delrule: form((f, el) => { f.lines.splice(+el.dataset.i, 1); }),
      toraw: form((f) => { f.rawDesc = this._programText(f); f.rawMode = true; f.rawBad = false; }),
      toform: form((f) => {
        const p = parseProgram(f.rawDesc);
        if (!p) { this._formError = "Açıklama hâlâ geçerli bir program değil."; return; }
        Object.assign(f, this._programFields(p), { rawMode: false, rawBad: false });
        this._formError = null;
      }),
    };
  }

  _onClick(e) {
    const el = e.target.closest("[data-a]");
    if (!el || el.disabled) return;
    this._clicks[el.dataset.a]?.(el, e);
  }

  _find(key) {
    return [...this._programs, ...this._events].find((ev) => this._key(ev) === key);
  }

  _openForm(f) { this._form = f; this._tdlg = null; this._formError = null; this._render(); }

  // ---------- the program: a form and its YAML (gungors 3.19+) ----------
  // The form (name, type, rooms, the type's settings, timings, on demand) and the YAML are two
  // views of one program: switching tabs converts one into the other (the YAML is parsed by
  // gungors/program_parse, the form writes it). A program the form can't show stays YAML.
  async _openYaml(def) {
    const sample = "name: Yeni program\nclass: bedroom\ntarget: [Bebek]\nfields: {}\nwhen:\n  - {start: \"19:30\", end: \"07:00\"}\n  # - on_demand: 3h\n";
    const classes = Object.keys(this._classes?.programs || {});
    const yf = { uid: def?.uid || null, name: def?.name || "", text: def ? def.yaml : sample, tab: "yaml", f: null, error: null, busy: false };
    this._yf = yf;
    if (def) {
      await this._toForm(yf);
      if (yf.tab !== "form") yf.error = null;
    } else if (classes.length) {
      yf.f = { pf: true, summary: "", klass: classes[0], targets: [], fields: {}, when: [{ start: "19:30", end: "07:00", days: [] }], onDemand: "" };
      yf.tab = "form";
    }
    this._form = yf.tab === "form" ? yf.f : null;
    this._render();
  }

  // The YAML text into the form; on a problem the YAML tab stays and says why.
  async _toForm(yf) {
    try {
      const r = await this._hass.callWS({ type: "gungors/program_parse", yaml: yf.text });
      if (!r.form) { yf.error = "Bu program formda gösterilemiyor (YAML olarak düzenle)."; yf.tab = "yaml"; return; }
      let target = r.target ?? [];
      if (isObj(target)) target = [].concat(target.area_id || [], target.entity_id || []);
      if (typeof target === "string") target = [target];
      yf.f = {
        pf: true, summary: r.name, klass: r.class, targets: this._formTargets(target), fields: { ...(r.fields || {}) },
        when: r.when.filter((w) => !("on_demand" in w)).map((w) => ({ start: w.start, end: w.end, days: [...(w.days || [])] })),
        onDemand: (r.when.find((w) => "on_demand" in w) || {}).on_demand || "",
      };
      yf.tab = "form"; yf.error = null;
    } catch (e) {
      yf.error = `YAML okunamadı: ${errText(e)}`; yf.tab = "yaml";
    }
  }

  _formYaml(f) {
    const target = f.targets.map((t) => (isEntity(t) ? t : this._areaName(t)));
    const lines = [`name: ${JSON.stringify(f.summary.trim())}`, `class: ${f.klass}`, `target: ${JSON.stringify(target)}`, `fields: ${JSON.stringify(this._classFields(f))}`, "when:"];
    for (const w of f.when) lines.push(`  - {start: ${JSON.stringify(String(w.start).trim())}, end: ${JSON.stringify(String(w.end).trim())}${w.days.length ? `, days: [${w.days.join(", ")}]` : ""}}`);
    if (f.onDemand.trim()) lines.push(`  - on_demand: ${JSON.stringify(f.onDemand.trim())}`);
    return lines.join("\n") + "\n";
  }

  async _setTab(tab) {
    const y = this._yf;
    if (!y || y.tab === tab || y.busy) return;
    if (tab === "yaml") {
      if (y.f) y.text = this._formYaml(y.f);
      y.tab = "yaml"; y.error = null;
    } else {
      await this._toForm(y);
    }
    this._form = y.tab === "form" ? y.f : null;
    this._render();
  }

  async _saveYaml() {
    const y = this._yf;
    if (y.tab === "form") {
      if (!y.f.summary.trim()) { y.error = "Programa bir ad ver."; this._render(); return; }
      if (!y.f.targets.length) { y.error = "En az bir oda ya da cihaz seç."; this._render(); return; }
      if (!y.f.when.length && !y.f.onDemand.trim()) { y.error = "En az bir zaman ya da isteğe bağlı süre ekle."; this._render(); return; }
      y.text = this._formYaml(y.f);
    }
    y.busy = true; y.error = null; this._render();
    try {
      await this._svc("save_program", { yaml: y.text, ...(y.uid ? { uid: y.uid } : {}) });
      this._yf = null; this._form = null;
      await this._load();
    } catch (e) {
      y.busy = false; y.error = `Kaydedilemedi: ${errText(e)}`; this._render();
    }
  }

  async _deleteYaml() {
    const y = this._yf;
    if (!y?.uid || !confirm(`"${y.name}" programı silinsin mi?`)) return;
    y.busy = true; this._render();
    try {
      await this._svc("delete_program", { uid: y.uid });
      this._yf = null; this._form = null;
      await this._load();
    } catch (e) {
      y.busy = false; y.error = `Silinemedi: ${errText(e)}`; this._render();
    }
  }

  _yamlHtml() {
    const y = this._yf;
    const b = y.busy ? "disabled" : "";
    const tab = (id, label) => `<button class="day ${y.tab === id ? "on" : ""}" data-a="ytab" data-v="${id}" ${b}>${label}</button>`;
    const tabs = y.f || y.tab === "yaml" ? `<div class="days" style="margin-bottom:8px">${tab("form", "Form")}${tab("yaml", "YAML")}</div>` : "";
    const body = y.tab === "form" ? this._programFormHtml(y.f) : `<div class="field"><textarea data-y aria-label="Program (YAML)" style="min-height:320px" ${b}>${esc(y.text)}</textarea></div>
      <div class="hint">name, class, target, fields ve when listesi (start/end saati, days, on_demand: 3h).</div>`;
    return `<div class="head"><div class="title">${esc(y.uid ? y.name : "Yeni program")}</div></div>
      ${tabs}${body}
      ${y.error ? `<div class="err">${esc(y.error)}</div>` : ""}
      <div class="actions">${y.uid ? `<button class="btn danger" data-a="ydelete" ${b}>Sil</button>` : ""}<div class="right"><button class="btn" data-a="ycancel" ${b}>Vazgeç</button><button class="btn primary" data-a="ysave" ${b}>${y.busy ? "Kaydediliyor…" : "Kaydet"}</button></div></div>`;
  }

  // The form tab: name, type, rooms and devices, the type's settings, then the timings.
  _programFormHtml(f) {
    const times = ["sunrise", "sunset", ...Object.keys(this._houseTimes())];
    const rows = f.when.map((w, i) => `<div class="cf" style="align-items:flex-start"><div style="flex:1;min-width:0">
        <div class="grid2">
          <div class="field"><label>Başlangıç</label><input type="text" list="gp-times" data-wi="${i}" data-wk="start" value="${esc(w.start)}" placeholder="19:30 ya da sunset-30m"></div>
          <div class="field"><label>Bitiş</label><input type="text" list="gp-times" data-wi="${i}" data-wk="end" value="${esc(w.end)}" placeholder="07:00 ya da wakeup_time"></div></div>
        <div class="days" style="margin-top:6px">${DAYS_YAML.map(([d, l]) => `<button class="day ${w.days.includes(d) ? "on" : ""}" data-a="wday" data-i="${i}" data-d="${d}">${l}</button>`).join("")}</div>
        <div class="note">${w.days.length ? "Seçili günlerde." : "Her gün (gün seçilmedi)."}</div></div>
        <button class="x" data-a="wdel" data-i="${i}" aria-label="Zamanı sil">×</button></div>`).join("");
    return `<div class="form">
      <div class="field"><label>Ad</label><input type="text" data-f="summary" value="${esc(f.summary)}" placeholder="ör. Kaan uyku"></div>
      ${this._classSelectHtml(f)}${this._targetsHtml(f)}${this._fieldsHtml(f)}
      <div class="field"><label>Zamanlar</label>${rows || `<div class="note">Zaman yok: program yalnızca isteğe bağlı çalışır.</div>`}
        <button class="btn small" data-a="wadd" style="margin-top:6px">+ Zaman ekle</button>
        <datalist id="gp-times">${times.map((t) => `<option value="${esc(t)}"></option>`).join("")}</datalist></div>
      <div class="field"><label>İsteğe bağlı süre (manual)</label><input type="text" data-od value="${esc(f.onDemand)}" placeholder="ör. 3h (boş: isteğe bağlı çalışma yok)">
        <div class="note">Seçimde "manual" seçilince ya da tuşla başlatılınca program bu süre çalışır.</div></div>
    </div>`;
  }

  // Typing and choosing in the form. data-ri/data-rk: a rule line's field; data-f: a form field;
  // data-rr: the form is drawn again once the change is made.
  _onInput(e) {
    const el = e.target;
    if (this._yf && "y" in el.dataset) { this._yf.text = el.value; return; }
    if (this._yf?.f && "wi" in el.dataset) { this._yf.f.when[+el.dataset.wi][el.dataset.wk] = el.value; return; }
    if (this._yf?.f && "od" in el.dataset) { this._yf.f.onDemand = el.value; return; }
    if (this._dlg && "d" in el.dataset) {
      // the start dialog: data-d a field, data-dr "bitince devam etsin" of a conflict
      const d = this._dlg;
      if ("dr" in el.dataset) { d.resume[el.dataset.dr] = el.checked; return; }
      d[el.dataset.d] = el.value;
      d.error = null;
      if (e.type === "change") this._loadConflicts();
      return;
    }
    const inTiming = this._tdlg && el.closest(".tdlg");
    const f = inTiming ? this._tdlg.t : this._form;
    if (!f) return;
    const rerender = e.type === "change";
    if ("ri" in el.dataset) {
      const line = f.lines[+el.dataset.ri];
      const k = el.dataset.rk;
      line[k] = el.value;
      if (k === "attr") Object.assign(line, startLine(line.attr));
      if (rerender && (k === "attr" || k === "op")) this._render();
      return;
    }
    if ("cf" in el.dataset) {
      // a class field: a checkbox is true / false, a number input a number
      const v = el.type === "checkbox" ? el.checked : "num" in el.dataset ? num(el.value) : el.value;
      if (v === null || v === "") delete f.fields[el.dataset.cf]; else f.fields[el.dataset.cf] = v;
      if (rerender && "rr" in el.dataset) this._render();
      return;
    }
    const k = el.dataset.f;
    if (!k) return;
    if (k === "addEntity") {
      // "Cihaz ekle…": the chosen entity becomes a target, the select goes back to its prompt
      if (el.value && !f.targets.includes(el.value)) f.targets.push(el.value);
    } else if (k === "klass" && f.pf) {
      if (f.klass !== el.value) { f.klass = el.value; f.fields = {}; }
    } else if (k === "klass" && !inTiming) {
      this._switchKind(f, el.value);
    } else f[k] = el.type === "checkbox" ? el.checked : el.value;
    if (rerender && "rr" in el.dataset) this._render();
  }

  // Kurallar <-> a class: a class program keeps its times as a list of timings.
  _switchKind(f, klass) {
    if (klass && !f.klass && !f.timings) {
      f.timings = f.timeless ? [] : [{ ...this._pick(f), uid: f.orig?.timeless ? null : f.orig?.uid || null, orig: f.orig?.timeless ? null : f.orig, title: "" }];
      f.removed = [];
    } else if (!klass && f.klass && f.timings) {
      if (f.timings.length > 1) { this._formError = "Birden çok zamanı olan program Kurallar'a çevrilemez."; return; }
      if (f.timings[0]) Object.assign(f, this._pick(f.timings[0]));
      f.timings = null;
    }
    f.klass = klass;
  }
  _pick(x) { return Object.fromEntries(TIMING_KEYS.map((k) => [k, Array.isArray(x[k]) ? [...x[k]] : x[k]])); }
  _newTiming() { return { ...this._pick(this._newForm()), uid: null, orig: null, title: "" }; }

  // A class program opened from one of its entries: all its timings (same name) in one form.
  _withTimings(form, ev) {
    if (!form.klass || form.rawMode) return form;
    const [base] = splitSummary(ev.summary);
    const key = nameKey(base);
    const mine = this._programs.filter((p) => !p.timeless && p._p?.klass && nameKey(splitSummary(p.summary)[0]) === key);
    if (!mine.some((p) => p.uid === ev.uid)) mine.unshift(ev);
    const timings = mine.map((p) => {
      const x = this._formFromEvent(p);
      return { ...this._pick(x), uid: p.uid, orig: x.orig, title: splitSummary(p.summary)[1] };
    });
    return { ...form, summary: base, timings, removed: [] };
  }

  // ---------- render ----------
  _key(ev) { return ev._item ? `p|${ev.uid}` : `${ev.uid}|${ev.recurrence_id || ""}`; }

  _timeText(ev) {
    if (!ev.start) return "";
    if (!ev.start.dateTime) return "Tüm gün";
    const tz = this._tz;
    const s = partsInTz(ev._st, tz), e = partsInTz(ev._en, tz);
    const days = Math.round((Date.parse(e.date) - Date.parse(s.date)) / 864e5);
    const sun = (k) => (ev._p?.[k] ? "☀" : "");
    return `${s.time}${sun("start")}–${e.time}${sun("end")}${days > 0 ? ` (+${days})` : ""}`;
  }

  // the start time, then the rest (hidden in the narrow grid)
  _tmHtml(ev) {
    const t = this._timeText(ev);
    const i = t.indexOf("–");
    return i < 0 ? esc(t) : `${esc(t.slice(0, i))}<span class="te">${esc(t.slice(i))}</span>`;
  }

  _ruleChips(ev) {
    if (!ev._p) return UNREADABLE_CHIP;
    if (ev._p.klass) {
      const sun = [["start", "Başlangıç"], ["end", "Bitiş"]].filter(([k]) => ev._p[k])
        .map(([k, w]) => `<span class="chip">${w}: ${esc(sunLabel(ev._p[k]))}</span>`).join("");
      const fields = Object.entries(ev._p.fields).filter(([, v]) => v !== false)
        .map(([k, v]) => `<span class="chip">${esc(fieldName(k))}${v === true ? "" : `: ${esc(PRESET_NAMES[v] || v)}`}</span>`).join("");
      return `<span class="chip"><ha-icon icon="mdi:shape-outline"></ha-icon>${esc(CLASS_NAMES[ev._p.klass] || ev._p.klass)}</span>${sun}${fields}`;
    }
    const sun = [["start", "Başlangıç"], ["end", "Bitiş"]].filter(([k]) => ev._p[k])
      .map(([k, w]) => `<span class="chip" title="${w}: ${esc(sunLabel(ev._p[k]))}"><ha-icon icon="mdi:weather-sunset-${ev._p[k].event === "sunrise" ? "up" : "down"}"></ha-icon>${w}: ${esc(sunLabel(ev._p[k]))}</span>`).join("");
    return sun + Object.entries(ev._p.rules).map(([k, v]) => ruleChip(k, v)).join("");
  }

  // A short date and time in house time: "14:30", "Pzt 14:30" (another day this week), "24.10 14:30".
  _when(d) {
    const tz = this._tz;
    const p = partsInTz(d, tz), today = partsInTz(new Date(), tz).date;
    if (p.date === today) return p.time;
    const days = Math.round((Date.parse(p.date) - Date.parse(today)) / 864e5);
    if (days > 0 && days < 7) return `${WD[weekdayIdx(p.date)][1]} ${p.time}`;
    return `${fmtDay(p.date)} ${p.time}`;
  }

  _stateText(p) {
    const name = (uid) => this._programs.find((x) => x.uid === uid)?.summary || "başka program";
    switch (p.state) {
      case "running": return p.timeless || p.end?.dateTime ? `Çalışıyor · bitiş ${this._when(p._en)}` : "Çalışıyor";
      case "paused": return p.paused_by ? `${name(p.paused_by)} duraklattı, bitince devam eder`
        : p._st && p._st > new Date() ? `Başlamadan duraklatıldı · ${this._when(p._st)}` : "";
      case "scheduled": {
        if (p.timeless) return `Başlayacak: ${this._when(p._st)} · bitiş ${this._when(p._en)}`;
        const next = p.start?.dateTime ? `Sıradaki: ${this._when(p._st)}` : `Sıradaki: ${fmtDay(p.start.date)}`;
        return p.preheat?.start ? `${next} · ön ısıtma ≈ ${this._when(new Date(p.preheat.start))}` : next;
      }
      case "preheating": {
        const t = preheatTarget(p._p?.rules);
        return `Ön ısıtma · ${t ?? ""}°'ye ${this._when(p._st)}'de${p.preheat?.start ? ` (${this._when(new Date(p.preheat.start))}'de başladı)` : ""}`;
      }
      case "idle": return "Zamansız";
      case "done": return p.start ? `Bitti · ${fmtDate(partsInTz(p._st, this._tz).date)}` : "Bitti";
      default: return "Okunamayan açıklama";
    }
  }

  _rowHtml(p) {
    const where = p._p ? [...new Set(this._rowsOf(p._p.target).map((k) => this._rowName(k)))].join(", ") : "";
    const k = esc(this._key(p));
    const on = p.state === "running" || p.state === "paused" || p.state === "preheating";
    const ahead = p._st && p._st > new Date(); // preheating, or paused while preheating
    const ib = (a, icon, label, extra = "") => `<button class="ibtn ${extra}" data-a="${a}" data-k="${k}" title="${label}" aria-label="${label}"><ha-icon icon="${icon}"></ha-icon></button>`;
    let buttons = ib("pin", p.pinned ? "mdi:pin" : "mdi:pin-outline", p.pinned ? "Sabitlemeyi kaldır" : "Üste sabitle", p.pinned ? "pinned" : "");
    if (on) {
      buttons += p.state === "paused" ? ib("resume", "mdi:play", "Devam ettir") : ib("pause", "mdi:pause", p.state === "preheating" ? "Ön ısıtmayı durdur (programı duraklat)" : "Duraklat");
      if (p.state === "running" && p._p?.klass) buttons += ib("sync", "mdi:sync", "Evi bu programa senkronla (elle yapılanları ezer)");
      if (!ahead) buttons += ib("end", "mdi:stop", p.timeless ? "Durdur" : "Şimdi bitir");
    } else if (p.timeless) {
      buttons += ib("play", "mdi:play", p.state === "scheduled" ? "Başlangıcı değiştir" : "Başlat");
      if (p.state === "scheduled") buttons += ib("end", "mdi:stop", "İptal et");
    }
    const pre = preheats(p._p) ? `<span class="chip pre" title="Başlangıçta hedefte olsun"><ha-icon icon="${PREHEAT_ICON}"></ha-icon>Ön ısıtma</span>` : "";
    const chips = `${p.timeless ? `<span class="chip"><ha-icon icon="mdi:gesture-tap"></ha-icon>Zamansız</span>` : ""}${pre}${this._ruleChips(p)}`;
    return `<div class="act ${p.state === "paused" ? "paused" : ""} ${on ? "on" : ""}">
        <div class="t" data-a="edit" data-k="${k}">
          <div class="sum">${esc(p.summary || "(başlıksız)")}${p.state === "paused" ? ` <span class="chip">Duraklatıldı</span>` : ""}</div>
          <div class="sub ${p.state === "preheating" ? "pre-on" : ""}">${esc([where, this._stateText(p)].filter(Boolean).join(" · "))}</div>
          <div class="chips">${chips}</div>
        </div>
        ${buttons}
      </div>`;
  }

  // The start dialog: when, how long, and what the run would pause (each may come back after).
  _startHtml() {
    const d = this._dlg, b = d.busy ? "disabled" : "";
    const seg = (a, opts, cur) => opts.map(([v, l]) => `<button class="btn small ${v === cur ? "on" : ""}" data-a="${a}" data-${a === "dlen" ? "m" : "v"}="${v}" aria-pressed="${v === cur}">${l}</button>`).join("");
    const time = (iso) => this._when(new Date(iso));
    let conflicts;
    if (d.conflicts === null) conflicts = `<div class="note">Çakışmalar okunuyor…</div>`;
    else if (!d.conflicts.length) conflicts = `<div class="note">Çakışan program yok.</div>`;
    else conflicts = `<div class="note" style="margin:0 0 4px">Çakıştıkları andan itibaren duraklar; işaretli olanlar bu program bitince devam eder, işaretsizler o gün için biter.</div>`
      + d.conflicts.map((c) => `<div class="cf"><div class="t"><div class="sum">${esc(c.summary || "(başlıksız)")}</div><div class="sub">${esc(`${time(c.start)} – ${time(c.end)}`)}</div></div>
        <label class="check"><input type="checkbox" data-d data-dr="${esc(c.uid)}" ${d.resume[c.uid] !== false ? "checked" : ""}>Bitince devam etsin</label></div>`).join("");
    return `<div class="dlg-bg" data-a="dclose"><div class="dlg" role="dialog" aria-modal="true" aria-label="${esc(d.summary)} başlat">
      <div class="head"><div class="title">${esc(d.summary)}</div><button class="x" data-a="dclose" aria-label="Kapat">×</button></div>
      <div class="form">
        <div class="field"><label>Başlangıç</label><div class="seg" role="group" aria-label="Başlangıç">${seg("dmode", [["now", "Şimdi"], ["at", "Saat seç"]], d.mode)}</div>
          ${d.mode === "at" ? `<div class="grid2" style="margin-top:8px"><input type="date" data-d="date" value="${esc(d.date)}" aria-label="Başlangıç tarihi"><input type="time" data-d="time" value="${esc(d.time)}" aria-label="Başlangıç saati"></div>` : ""}</div>
        <div class="field"><label>Süre</label><div class="durs" role="group" aria-label="Süre">${seg("dlen", DURATIONS, d.minutes)}</div></div>
        <div class="field"><label>Çakışan programlar</label>${conflicts}</div>
        ${d.error ? `<div class="err">${esc(d.error)}</div>` : ""}
        <div class="actions"><div class="right"><button class="btn" data-a="dclose" ${b}>Vazgeç</button><button class="btn primary" data-a="dgo" ${b}>${d.busy ? "Başlatılıyor…" : "Başlat"}</button></div></div>
      </div></div></div>`;
  }

  // The heading a program goes under: timeless, now (running, paused or preheating now), past
  // (ended), else next (scheduled, paused before its start, unreadable).
  _sectionOf(p) {
    if (p.timeless) return "timeless";
    if (p.state === "done") return "past";
    if (p.state === "running" || p.state === "preheating") return "now";
    if (p.state === "paused" && !(p._st && p._st > new Date())) return "now";
    return "next";
  }

  // The list headings and their order after the pinned ones.
  _sections() {
    const live = { running: 0, preheating: 1, paused: 2 };
    const name = (a, b) => String(a.summary).localeCompare(String(b.summary), "tr");
    const of = (key) => this._programs.filter((p) => this._sectionOf(p) === key);
    return [
      ["timeless", "Zamansız", of("timeless"), (a, b) => (live[a.state] ?? (a.state === "scheduled" ? 3 : 4)) - (live[b.state] ?? (b.state === "scheduled" ? 3 : 4)) || (a._st || 0) - (b._st || 0) || name(a, b)],
      ["now", "Şu an", of("now"), (a, b) => live[a.state] - live[b.state] || name(a, b)],
      ["next", "Gelecek", of("next"), (a, b) => (a.state === "invalid") - (b.state === "invalid") || (a._st || 0) - (b._st || 0) || name(a, b)],
      ["past", "Geçmiş", of("past"), (a, b) => (b._st || 0) - (a._st || 0) || name(a, b)],
    ];
  }

  // Each heading folds; an empty one is left out.
  _programsHtml() {
    if (!this._programs.length) return `<div class="empty">Henüz program yok.</div>`;
    return this._sections().filter(([, , list]) => list.length).map(([key, title, list, order]) => {
      const open = !this._folded.includes(key);
      const rows = open ? [...list].sort((a, b) => (!!b.pinned - !!a.pinned) || order(a, b)).map((p) => this._rowHtml(p)).join("") : "";
      return `<button class="sec" data-a="fold" data-s="${key}" aria-expanded="${open}">${open ? "▾" : "▸"} ${title} (${list.length})</button>${rows}`;
    }).join("");
  }

  // Each occurrence is one bar from its start to its end (clipped to the shown range), so a
  // program across midnight stays one piece; overlapping bars in a row go to separate lanes.
  _timelineHtml() {
    const tz = this._tz;
    const { start, days } = this._range;
    const rs = msAt(start, "00:00", tz);
    const re = msAt(addDays(start, days), "00:00", tz);
    const span = re - rs;
    const pos = (t) => Math.min(100, Math.max(0, ((t - rs) / span) * 100));
    const now = new Date();
    const today = partsInTz(now, tz).date;
    const minPct = days === 1 ? 4 : 6; // a short bar still gets room for its icons
    // The preheat of each program's next occurrence (from gungors/programs), by uid.
    const pre = new Map(this._programs.filter((p) => p.preheat?.start && p._st)
      .map((p) => [p.uid, { at: p._st.getTime(), start: new Date(p.preheat.start).getTime(), active: p.preheat.active }]));
    const rows = new Map();
    for (const ev of this._events) {
      if (!(ev._st.getTime() < re && ev._en.getTime() > rs)) continue;
      for (const key of new Set(ev._p ? this._rowsOf(ev._p.target) : ["x:?"])) {
        if (!rows.has(key)) rows.set(key, []);
        rows.get(key).push(ev);
      }
    }
    // axis: the days of the week, or the hours of the day
    let axis, grid;
    if (days === 7) {
      const ds = [...Array(7)].map((_, i) => addDays(start, i));
      const at = (d) => pos(msAt(d, "00:00", tz));
      axis = ds.map((d, i) => `<button class="ax day7 ${d === today ? "today" : ""}" data-a="openday" data-d="${d}" title="Günü aç" style="left:${at(d)}%;width:${100 / 7}%"><span class="wd">${WD[i][1]} ${fmtDay(d)}</span><span class="nw">${WD[i][1]} ${+d.slice(8)}</span></button>`).join("");
      grid = ds.slice(1).map((d) => `<i class="gl" style="left:${at(d)}%"></i>`).join("");
      if (ds.includes(today)) grid += `<i class="td" style="left:${at(today)}%;width:${100 / 7}%"></i>`;
    } else {
      const hours = [...Array(24)].map((_, h) => h);
      const at = (h) => pos(msAt(start, `${pad(h)}:00`, tz));
      axis = hours.filter((h) => h % 3 === 0).map((h) => `<span class="ax hr" style="left:${at(h)}%">${pad(h)}</span>`).join("");
      grid = hours.slice(1).map((h) => `<i class="gl ${h % 3 ? "minor" : ""}" style="left:${at(h)}%"></i>`).join("");
    }
    if (now.getTime() >= rs && now.getTime() < re) grid += `<i class="nl" style="left:${pos(now.getTime())}%"></i>`;
    const body = [...rows.entries()]
      .sort((a, b) => this._rowName(a[0]).localeCompare(this._rowName(b[0]), "tr"))
      .map(([key, evs]) => {
        evs.sort((a, b) => a._st - b._st || b._en - a._en);
        const lanes = []; // each lane: where its last bar ends (in %, with the minimum width)
        const bars = evs.map((ev) => {
          const k = esc(this._key(ev));
          const l = pos(ev._st.getTime()), r = pos(ev._en.getTime());
          const shown = Math.max(r, l + minPct);
          const ph = pre.get(ev.uid);
          const preL = ph && ph.at === ev._st.getTime() && ph.start < ph.at && ph.at > rs && ph.start < re ? pos(ph.start) : null;
          const from = preL === null ? l : Math.min(l, preL);
          let lane = lanes.findIndex((end) => end <= from);
          if (lane < 0) { lane = lanes.length; lanes.push(0); }
          lanes[lane] = shown;
          const cls = [ev._st <= now && ev._en > now ? "now" : "", ev._p ? "" : "bad",
            ev._st.getTime() < rs ? "cl" : "", ev._en.getTime() > re ? "cr" : ""].join(" ");
          const tip = `${ev.summary || ""} ${this._timeText(ev)}\n` + (ev._p ? Object.entries(ev._p.rules).map(([attr, v]) => ruleText(attr, v)).join(", ") : "Okunamayan açıklama");
          const preBar = preL === null || l - preL <= 0 ? "" : `<button class="ev pre ${ph.active ? "" : "est"}" data-a="edit" data-k="${k}" title="${esc(`${ph.active ? "Ön ısıtma" : "Tahmini ön ısıtma"} ${partsInTz(new Date(ph.start), tz).time}–${partsInTz(ev._st, tz).time}`)}" style="left:${preL}%;width:${l - preL}%;top:calc(${lane} * var(--lane) + 3px)"><ha-icon icon="${PREHEAT_ICON}"></ha-icon>${ph.active ? `<span class="tm">${partsInTz(new Date(ph.start), tz).time}</span>` : ""}</button>`;
          const mark = preheats(ev._p) ? `<ha-icon class="pre" icon="${PREHEAT_ICON}"></ha-icon>` : "";
          return `${preBar}<button class="ev ${cls} ${preBar ? "join" : ""}" data-a="edit" data-k="${k}" title="${esc(tip)}" style="left:${l}%;width:${Math.min(100, shown) - l}%;top:calc(${lane} * var(--lane) + 3px)">
            <span class="tm">${this._tmHtml(ev)}</span><span class="sm">${esc(ev.summary || "(başlıksız)")}</span>${ev._p ? `<span class="mini">${mark}${Object.entries(ev._p.rules).map(([attr, v]) => ruleMini(attr, v)).join("")}</span>` : ""}</button>`;
        });
        return `<div class="tr"><div class="room">${esc(key === "x:?" ? "Hatalı" : this._rowName(key))}</div><div class="track" style="height:calc(${lanes.length} * var(--lane) + 6px)">${grid}${bars.join("")}</div></div>`;
      }).join("");
    return `<div class="tl"><div class="tr hd"><div class="room">Oda</div><div class="axis">${axis}</div></div>${body || `<div class="empty">${days === 1 ? "Bu gün" : "Bu hafta"} program yok.</div>`}</div>`;
  }

  _listHtml() {
    const c = this._config;
    if (!this._week) return `<div class="head"><div class="title">${esc(c.title)}</div></div><div class="empty">Yükleniyor…</div>`;
    const day = this._view === "day";
    const label = day
      ? `${WD[weekdayIdx(this._day)][1]} ${fmtDate(this._day)}`
      : `Hafta ${fmtDate(this._week)} – ${fmtDate(addDays(this._week, 6))}`;
    return `<div class="head"><div class="title">${esc(c.title)}</div><button class="btn primary" data-a="new">Yeni</button></div>
      ${this._error ? `<div class="err">${esc(this._error)} <button class="btn small" data-a="reload">Tekrar dene</button></div>` : ""}
      ${this._loading && !this._programs.length ? `<div class="empty">Yükleniyor…</div>` : this._programsHtml()}
      <div class="head wrap" style="margin-top:12px">
        <div class="sec" style="margin:0">${esc(label)}</div>
        <div class="nav">
          <div class="seg" role="group" aria-label="Görünüm">${[["week", "Hafta"], ["day", "Gün"]].map(([v, x]) => `<button class="btn small ${this._view === v ? "on" : ""}" data-a="view" data-v="${v}" aria-pressed="${this._view === v}">${x}</button>`).join("")}</div>
          <button class="btn small" data-a="prev" aria-label="${day ? "Önceki gün" : "Önceki hafta"}">‹</button><button class="btn small" data-a="today">${day ? "Bugün" : "Bu hafta"}</button><button class="btn small" data-a="next" aria-label="${day ? "Sonraki gün" : "Sonraki hafta"}">›</button>
        </div>
      </div>
      ${this._timelineHtml()}`;
  }

  _targetsHtml(f) {
    if (customElements.get("ha-selector")) return `<div class="field"><label>Hedef</label><div class="ha-target"></div></div>`;
    const areas = this._areasWithEntities();
    const ents = this._programEntities().sort((a, b) => this._entityName(a).localeCompare(this._entityName(b), "tr"));
    const known = new Set([...areas.map((a) => a.id), ...ents]);
    const extra = f.targets.filter((t) => !known.has(t));
    const btn = (t, label) => `<button class="tg ${f.targets.includes(t) ? "on" : ""}" data-a="tg" data-t="${esc(t)}">${esc(label)}</button>`;
    const chosenEnts = ents.filter((e) => f.targets.includes(e));
    const otherEnts = ents.filter((e) => !f.targets.includes(e));
    return `<div class="field"><label>Odalar</label><div class="targets">${areas.map((a) => btn(a.id, a.name)).join("")}${extra.map((t) => btn(t, `${t} (bulunamadı)`)).join("")}</div></div>
      <div class="field"><label>Cihazlar</label><div class="targets">${chosenEnts.map((e) => btn(e, this._entityName(e))).join("")}</div>
        <select data-f="addEntity" data-rr aria-label="Cihaz ekle"><option value="">Cihaz ekle…</option>${otherEnts.map((e) => `<option value="${esc(e)}">${esc(this._entityName(e))} (${esc(DOMAIN_NAMES[e.split(".")[0]])})</option>`).join("")}</select></div>`;
  }

  _rulesHtml(f) {
    const domains = this._domainsOf(f.targets);
    const lines = f.lines.map((l, i) => {
      const attrs = Object.entries(ATTRS).filter(([k, a]) => domains.has(a.domain) || k === l.attr);
      const a = ATTRS[l.attr];
      const attrSel = `<select data-ri="${i}" data-rk="attr" aria-label="Özellik"><option value="" ${l.attr ? "" : "selected"} disabled>Özellik seç</option>${optionsHtml(attrs.map(([k, x]) => [k, `${esc(DOMAIN_NAMES[x.domain])}: ${esc(x.label)}`]), l.attr)}</select>`;
      const del = `<button class="x" data-a="delrule" data-i="${i}" aria-label="Kuralı sil">×</button>`;
      if (a && a.kind !== "num") {
        const on = (v) => (l.value || []).some((x) => JSON.stringify(x) === JSON.stringify(v));
        const opt = (v, label) => `<button class="tg ${on(v) ? "on" : ""}" data-a="ropt" data-ri="${i}" data-o="${esc(Array.isArray(v) ? JSON.stringify(v) : v)}">${label}</button>`;
        const extra = a.kind === "color" ? (l.value || []).filter((c) => Array.isArray(c)) : [];
        const opts = a.kind === "color"
          ? [...COLORS.map(([n, , label]) => opt(n, `${swatch(n)}${esc(label)}`)), ...extra.map((c) => opt(c, `${swatch(c)}${esc(hex(c))}`))]
          : a.options.map(([n, label]) => opt(n, esc(label)));
        return `<div class="rule">${attrSel}<span class="note" style="text-align:center">${a.kind === "color" ? "biri" : "sabit"}</span><div class="opts">${opts.join("")}</div>${del}</div>`;
      }
      const opSel = `<select data-ri="${i}" data-rk="op" aria-label="İşlem" ${a ? "" : "disabled"}>${optionsHtml(OPS, l.op)}</select>`;
      const val = a ? `<input type="number" data-ri="${i}" data-rk="value" min="${a.min}" max="${a.max}" step="${a.step}" value="${esc(l.value)}" placeholder="${esc(a.unit)}" aria-label="Değer">` : `<span></span>`;
      return `<div class="rule">${attrSel}${opSel}${val}${del}</div>`;
    }).join("");
    const hint = f.targets.length ? "" : `<div class="note">Önce oda ya da cihaz seç; özellikler onların türüne göre listelenir.</div>`;
    const target = f.timeless ? null : preheatTarget(rulesOf(f.lines));
    const at = f.allDay || f.sMode !== "time" ? "başlangıçta" : `${f.sTime}'de`;
    const pre = target === null || num(target) === null ? "" : `<div class="pre-box">
        <label class="check"><input type="checkbox" data-f="preheat" data-rr ${f.preheat !== false ? "checked" : ""}><ha-icon icon="${PREHEAT_ICON}"></ha-icon>Başlangıçta hedefte olsun (ön ısıtma)</label>
        <div class="note">Isıtma, oda ${esc(at)} ${esc(target)}°'de olsun diye gerektiği kadar erken başlar (en fazla 3 saat). Ön ısıtma programın parçasıdır: duraklatılınca durur.</div></div>`;
    return `<div class="field"><label>Kurallar</label><div class="form" style="gap:6px">${lines}</div>${hint}${pre}
      <button class="link" data-a="addrule" style="margin-top:6px">+ Kural ekle</button>
      <div class="note">Program yalnızca sınır koyar: preset'lerin değerleri varsayılan zincirinden gelir (Yapılandır › Varsayılanlar), program onları sınırlar. ≥ kapalıyı da yukarı çeker (ör. sıcaklık ≥ 19: ısıtma kapanmaz), ≤ açığı aşağı çeker. Renk: verilen renklerden en yakını kullanılır. Sabit preset: cihaz program boyunca bu preset'lerde kalır. Kurala aykırı bir istek sınıra çekilir; arayüzden gelirse "Yine de uygula" 1 dakikalığına izin verir.</div></div>`;
  }

  // One side's time: a clock time, or sunrise / sunset with an offset in minutes.
  _sideHtml(f, side, label) {
    const mode = f[`${side}Mode`];
    const sel = `<select data-f="${side}Mode" data-rr aria-label="${label} türü">${optionsHtml(this._timeModes(), mode)}</select>`;
    if (mode === "time")
      return `<div class="field"><label>${label} saati</label><div class="sunrow">${sel}<input type="time" data-f="${side}Time" value="${esc(f[`${side}Time`])}"></div></div>`;
    const date = f[`${side}Date`];
    return `<div class="field"><label>${label} (± dk)</label><div class="sunrow">${sel}<input type="number" step="5" data-f="${side}Off" data-rr value="${esc(f[`${side}Off`])}" aria-label="${label} sapması (dakika)"></div>
      <div class="note">${esc(fmtDay(date))} ≈ ${esc(this._sideTime(f, side, date))}</div></div>`;
  }

  // The editor: name and "Zamansız", then the times (a timed program only), then the program
  // (form or YAML), the error and the buttons.
  _formHtml() {
    const f = this._form, b = this._busy ? "disabled" : "";
    const program = f.rawMode
      ? `<div class="field"><label>Program (YAML)</label>
          ${f.rawBad ? `<div class="err">Bu kaydın açıklaması program olarak okunamadı. Düzeltip forma geçebilirsin.</div>` : ""}
          <textarea data-f="rawDesc" aria-label="Program (YAML)">${esc(f.rawDesc)}</textarea>
          <button class="btn small" data-a="toform" style="margin-top:6px">Forma geç</button></div>`
      : `${this._classSelectHtml(f)}${this._targetsHtml(f)}${f.klass ? this._fieldsHtml(f) : this._rulesHtml(f)}<button class="link" data-a="toraw">YAML olarak düzenle</button>`;
    if (f.timings && !f.rawMode) return this._classFormHtml(f, b);
    return `<div class="head"><div class="title">${f.orig ? "Programı düzenle" : "Yeni program"}</div></div>
      <div class="form">
        <div class="field"><label>Ad</label><input type="text" data-f="summary" value="${esc(f.summary)}" placeholder="${f.timeless ? "ör. Bebek uyku" : "ör. melike_uyku"}"></div>
        <label class="check" title="Saati yok: listede ▶ ile başlatılır, ■ ile durur"><input type="checkbox" data-f="timeless" data-rr ${f.timeless ? "checked" : ""}>Zamansız</label>
        ${f.timeless ? this._timelessNoteHtml(f) : this._whenHtml(f)}
        ${program}
        ${this._formError ? `<div class="err">${esc(this._formError)}</div>` : ""}
        <div class="actions">
          ${f.orig ? `<button class="btn danger" data-a="delete" ${b}>Sil</button>` : ""}
          <div class="right"><button class="btn" data-a="cancel" ${b}>Vazgeç</button><button class="btn primary" data-a="save" ${b}>${this._busy ? "Kaydediliyor…" : "Kaydet"}</button></div>
        </div>
      </div>`;
  }

  // A class program: name, "Zamansız", its timings (a list, each edited in a dialog), then
  // the type, the rooms and devices, and the type's settings.
  _classFormHtml(f, b) {
    return `<div class="head"><div class="title">${f.orig ? "Programı düzenle" : "Yeni program"}</div></div>
      <div class="form">
        <div class="field"><label>Ad</label><input type="text" data-f="summary" value="${esc(f.summary)}" placeholder="ör. Salon"></div>
        <label class="check" title="Saati yok: listede ▶ ile başlatılır, ■ ile durur"><input type="checkbox" data-f="timeless" data-rr ${f.timeless ? "checked" : ""}>Zamansız</label>
        ${f.timeless ? this._timelessNoteHtml(f) : this._timingsHtml(f)}
        ${this._classSelectHtml(f)}${this._targetsHtml(f)}${this._fieldsHtml(f)}
        ${this._formError ? `<div class="err">${esc(this._formError)}</div>` : ""}
        <div class="actions">
          ${f.orig ? `<button class="btn danger" data-a="delete" ${b}>Sil</button>` : ""}
          <div class="right"><button class="btn" data-a="cancel" ${b}>Vazgeç</button><button class="btn primary" data-a="save" ${b}>${this._busy ? "Kaydediliyor…" : "Kaydet"}</button></div>
        </div>
      </div>`;
  }

  // The program's kind: a default class (gungors 3) or the older limits ("Kurallar").
  _classSelectHtml(f) {
    const classes = Object.keys(this._classes?.programs || {});
    if (!classes.length && !f.klass) return "";
    const opts = [...classes.map((c) => [c, CLASS_NAMES[c] || c]), ...(f.pf ? [] : [["", "Kurallar (eski biçim)"]])];
    if (f.klass && !classes.includes(f.klass)) opts.unshift([f.klass, `${f.klass} (bulunamadı)`]);
    return `<div class="field"><label>Tür</label><select data-f="klass" data-rr aria-label="Tür">${optionsHtml(opts, f.klass)}</select></div>`;
  }

  // The class's asked fields; only the ones the user set are written (the rest stay the class's default).
  _classSpecs(f) { return this._classes?.programs?.[f.klass] || []; }
  _classFields(f) {
    const specs = this._classSpecs(f);
    if (!specs.length) return { ...f.fields };
    return Object.fromEntries(specs.filter((spec) => spec.name in f.fields).map((spec) => [spec.name, f.fields[spec.name]]));
  }

  _fieldsHtml(f) {
    const specs = this._classSpecs(f);
    if (!specs.length) return `<div class="note">Bu türün alanları okunamadı; YAML olarak düzenleyebilirsin.</div>`;
    const value = (k) => (k in f.fields ? f.fields[k] : specs.find((x) => x.name === k)?.default);
    const rows = specs.filter((spec) => isVisible(spec, value)).map((spec) => {
      const k = spec.name, sel = spec.selector || {};
      const v = k in f.fields ? f.fields[k] : spec.default;
      const label = esc(spec.label || fieldName(k));
      // Home Assistant's own selector renders the field (boolean toggle, time picker, ...); the
      // plain inputs below stay as the fallback when the frontend has none.
      if (customElements.get("ha-selector") && Object.keys(sel).length)
        return `<div class="field ha-field" data-k="${esc(k)}"></div>`;
      if (sel.boolean !== undefined)
        return `<label class="check"><input type="checkbox" data-cf="${esc(k)}" data-rr ${v ? "checked" : ""}>${label}</label>`;
      if (sel.select) {
        const opts = (sel.select.options || []).map((o) => (isObj(o) ? [esc(o.value), esc(o.label)] : [esc(o), esc(PRESET_NAMES[o] || o)]));
        return `<div class="field"><label>${label}</label><select data-cf="${esc(k)}" data-rr>${optionsHtml(opts, esc(v))}</select></div>`;
      }
      if (sel.number) {
        const n = sel.number;
        return `<div class="field"><label>${label}</label><input type="number" data-cf="${esc(k)}" data-num min="${esc(n.min ?? "")}" max="${esc(n.max ?? "")}" step="${esc(n.step ?? 1)}" value="${esc(v ?? "")}"></div>`;
      }
      if (sel.time !== undefined)
        return `<div class="field"><label>${label}</label><input type="time" data-cf="${esc(k)}" value="${esc(String(v ?? "").slice(0, 5))}"></div>`;
      return `<div class="field"><label>${label}</label><input type="text" data-cf="${esc(k)}" value="${esc(v ?? "")}"></div>`;
    });
    return `<div class="field"><label>Ayarlar</label><div class="form" style="gap:6px">${rows.join("")}</div>
      <div class="note">Tür, odada ışığın, ısıtmanın, perdenin ve tuşların ne yapacağını belirler; burada yalnızca onun sorduğu seçimler var. Değiştirmediğin seçim türün varsayılanı kalır.</div></div>`;
  }

  // The timings of a class program, one row each (title, days, start – end); a row opens it
  // in a dialog, × removes it. Saving the program saves every timing as its own entry.
  _timingsHtml(f) {
    const side = (t, x) => (t[`${x}Mode`] === "time" ? t[`${x}Time`] : sunLabel({ event: t[`${x}Mode`], offset: Math.round(num(t[`${x}Off`]) || 0) }));
    const days = (t) => (t.mode === "daily" ? "Her gün"
      : t.mode === "weekly" ? WD.filter((w) => t.days.includes(w[0])).map((w) => w[1]).join(", ")
      : t.mode === "custom" ? "Özel tekrar" : fmtDate(t.sDate));
    const rows = f.timings.map((t, i) => `<div class="cf"><button class="t trow" data-a="tedit" data-i="${i}">
        <div class="sum">${esc(t.title || "(başlıksız)")}</div>
        <div class="sub">${esc(days(t))} · ${esc(t.allDay ? "Tüm gün" : `${side(t, "s")} – ${side(t, "e")}`)}</div></button>
        <button class="x" data-a="tdel" data-i="${i}" aria-label="Zamanı sil">×</button></div>`).join("");
    return `<div class="field"><label>Zamanlar</label>${rows || `<div class="note">Henüz zaman yok.</div>`}
      <button class="btn small" data-a="tadd" style="margin-top:6px">+ Zaman ekle</button></div>`;
  }

  _timelessNoteHtml(f) {
    const extra = f.orig?.timeless ? " Çalışırken yapılan değişiklik hemen uygulanır."
      : f.orig ? " Kaydedince takvimdeki kayıt (tekrarlıysa tüm seri) zamansız programa dönüşür." : "";
    return `<div class="note">Saati yok: listede ▶ ile başlatılır (süre seçilmezse 24 saat), ■ ile durur. Çalışırken çakıştığı programları duraklatır, bitince onlar geri gelir.${extra}</div>`;
  }

  // A timed program's "Tüm gün", start and end, and repeat.
  _whenHtml(f) {
    const when = f.allDay
      ? `<div class="grid2">
          <div class="field"><label>Başlangıç günü</label><input type="date" data-f="sDate" value="${esc(f.sDate)}"></div>
          <div class="field"><label>Son gün</label><input type="date" data-f="eDate" value="${esc(f.eDate)}"></div></div>`
      : `<div class="grid2">
          <div class="field"><label>Başlangıç tarihi</label><input type="date" data-f="sDate" value="${esc(f.sDate)}"></div>
          ${this._sideHtml(f, "s", "Başlangıç")}
          <div class="field"><label>Bitiş tarihi</label><input type="date" data-f="eDate" value="${esc(f.eDate)}"></div>
          ${this._sideHtml(f, "e", "Bitiş")}</div>
        ${f.sMode !== "time" || f.eMode !== "time" ? `<div class="note">Güneşe göre saat her gün o günün gün doğumu ya da batımına göre hesaplanır; gösterilen saat seçili günün yaklaşık değeri.</div>` : ""}`;
    const days = WD.map(([code, l]) => `<button class="day ${f.days.includes(code) ? "on" : ""}" data-a="day" data-d="${code}">${l}</button>`).join("");
    const series = f.orig?.timeless ? `<div class="note">Kaydedince zamansız program bu saatlerle takvime taşınır.</div>`
      : f.orig && f.orig.rrule ? `<div class="note">Tekrarlı bir programı düzenlemek tüm seriyi değiştirir.</div>` : "";
    return `<label class="check"><input type="checkbox" data-f="allDay" data-rr ${f.allDay ? "checked" : ""}>Tüm gün</label>
        ${when}
        <div class="field"><label>Tekrar</label><select data-f="mode" data-rr>${optionsHtml(REPEAT_MODES, f.mode)}</select></div>
        ${f.mode === "weekly" ? `<div class="days">${days}</div>` : ""}
        ${f.mode === "custom" ? `<div class="field"><input type="text" data-f="rawRrule" value="${esc(f.rawRrule)}" placeholder="FREQ=WEEKLY;INTERVAL=2;BYDAY=MO"></div>` : ""}
        ${series}`;
  }

  _render() {
    if (!this._config) return;
    this.shadowRoot.innerHTML = `<style>${CSS}</style><ha-card>${this._yf ? this._yamlHtml() : this._form ? this._formHtml() : this._listHtml()}${this._dlg ? this._startHtml() : ""}${this._form && this._tdlg ? this._timingDlgHtml() : ""}</ha-card>`;
    const host = this.shadowRoot.querySelector(".ha-target");
    if (host && this._form) host.appendChild(this._targetSelector(this._form));
    if (this._form) this.shadowRoot.querySelectorAll(".ha-field").forEach((h) => h.appendChild(this._fieldSelector(this._form, h.dataset.k)));
  }

  // A class field as Home Assistant's own selector (the field schema is Home Assistant's:
  // name, description, required, default, selector).
  _fieldSelector(f, k) {
    const spec = this._classSpecs(f).find((x) => x.name === k) || {};
    const el = document.createElement("ha-selector");
    el.hass = this._hass;
    el.selector = spec.selector || {};
    el.label = spec.label || fieldName(k);
    if (spec.description) el.helper = spec.description;
    el.required = !!spec.required;
    el.value = k in f.fields ? f.fields[k] : spec.default;
    el.addEventListener("value-changed", (e) => {
      e.stopPropagation();
      const v = e.detail?.value;
      if (v === undefined || v === null || v === "") delete f.fields[k]; else f.fields[k] = v;
      if (this._classSpecs(f).some((x) => x.visibility && k in x.visibility)) this._render();
    });
    return el;
  }

  // Home Assistant's target picker for the program's rooms and devices (gungors wrappers with
  // `program`). A floor becomes its rooms, a device or label its entities.
  _targetSelector(f) {
    const el = document.createElement("ha-selector");
    el.hass = this._hass;
    el.selector = { target: { entity: { integration: "gungors", domain: ["light", "climate", "cover"] } } };
    el.value = { area_id: f.targets.filter((t) => !isEntity(t)), entity_id: f.targets.filter(isEntity) };
    el.addEventListener("value-changed", (e) => {
      const v = e.detail?.value || {}, arr = (x) => (x == null ? [] : [].concat(x));
      const areas = Object.values(this._hass.areas || {}), ents = Object.values(this._hass.entities || {});
      const area = [...arr(v.area_id)], ent = [...arr(v.entity_id)];
      for (const fl of arr(v.floor_id)) area.push(...areas.filter((a) => a.floor_id === fl).map((a) => a.area_id));
      for (const d of arr(v.device_id)) ent.push(...ents.filter((x) => x.device_id === d).map((x) => x.entity_id));
      for (const l of arr(v.label_id)) {
        area.push(...areas.filter((a) => (a.labels || []).includes(l)).map((a) => a.area_id));
        ent.push(...ents.filter((x) => (x.labels || []).includes(l)).map((x) => x.entity_id));
      }
      const ours = new Set(this._programEntities());
      f.targets = [...new Set([...area, ...ent.filter((x) => ours.has(x))])];
      this._render();
    });
    return el;
  }

  // One timing of a class program: its title, start and end, repeat.
  _timingDlgHtml() {
    const d = this._tdlg, t = d.t;
    return `<div class="dlg-bg tdlg" data-a="tclose"><div class="dlg" role="dialog" aria-modal="true" aria-label="Zaman">
      <div class="head"><div class="title">${d.i === null ? "Zaman ekle" : "Zamanı düzenle"}</div><button class="x" data-a="tclose" aria-label="Kapat">×</button></div>
      <div class="form">
        <div class="field"><label>Başlık</label><input type="text" data-f="title" value="${esc(t.title)}" placeholder="ör. haftaiçi, haftasonu, mamadag"></div>
        ${this._whenHtml(t)}
        ${d.error ? `<div class="err">${esc(d.error)}</div>` : ""}
        <div class="actions"><div class="right"><button class="btn" data-a="tclose">Vazgeç</button><button class="btn primary" data-a="tok">Tamam</button></div></div>
      </div></div></div>`;
  }
}

customElements.define("gungors-program-card", GungorsProgramCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: "gungors-program-card", name: "Gungors Program Card", description: "Program takvimi: haftalık görünüm ve kural editörü" });
console.info(`%c gungors-program-card ${VERSION} `, "background:#03a9f4;color:#fff");
