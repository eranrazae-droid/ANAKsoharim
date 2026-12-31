/* ═══════════════════════════════════════════════════════════════════
   שרת MCP לאפליקציית התפעול — חיבור של Claude (מחבר מותאם אישית).

   • פרוטוקול: MCP ב-Streamable HTTP. כל בקשה היא POST של JSON-RPC,
     והתשובה JSON רגיל (בלי זרם SSE).
   • הזדהות: OAuth 2.1 לפי מפרט MCP. השרת הוא גם שרת ההרשאות: רישום
     לקוח דינמי, דף כניסה עם טלפון וסיסמה של משתמש Firebase, קוד חד־פעמי
     עם PKCE, ואסימוני גישה וחידוש. רק משתמש שמסומן mcpAccess במסמך
     users שלו יכול להתחבר. בכתובת אין שום מפתח סודי.
   • היקף: מצברים, איסוף, משימות, נסיעות מבחן, בורות ויומן (וחיפוש במגרש,
     קריאה בלבד). שאר ה-collections לא נגישים.
   • כל פעולה עושה בדיוק מה שהאפליקציה עושה באותה פעולה: אותם שדות,
     אותם סטטוסים ואותן התראות (טלגרם / פוש / הודעה פנימית לנהג).
   • אין כלי מחיקה. "העברה לארכיון" עובדת כמו באפליקציה (העתקה לארכיון
     והסרה מהרשימה הפעילה), וכל כתיבה נרשמת ב-mcp_log עם הערכים לפני
     ואחרי — כולל עותק מלא של מה שירד מהרשימה.
═══════════════════════════════════════════════════════════════════ */
"use strict";
const crypto = require("crypto");

const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const ACCESS_TTL = 3600;                 // שעה
const REFRESH_TTL = 30 * 24 * 3600;      // 30 יום, מתחלף בכל חידוש
const CODE_TTL = 300;                    // 5 דקות
const WEB_API_KEY = "AIzaSyAVrNBg_EgCKc0B2YUAX9Ga6QZyOVQiiZE";   // מפתח הרשת הציבורי של Firebase (מופיע גם באפליקציה)
const APP_REFERER = "https://anak-soharim.web.app/ops/";

/* ── נתונים קבועים שהועתקו מהאפליקציה ───────────────────────────── */
const CITY_REGION = {"אום אל־פחם": "צפון", "אור עקיבא": "צפון", "באקה אל־גרבייה": "צפון", "בית שאן": "צפון", "דלית אל־כרמל": "צפון", "חיפה": "צפון", "טבריה": "צפון", "טירת הכרמל": "צפון", "טירת כרמל": "צפון", "טמרה": "צפון", "יקנעם עילית": "צפון", "כרמיאל": "צפון", "כפר קאסם": "צפון", "מעלות־תרשיחא": "צפון", "מגדל העמק": "צפון", "נוף הגליל": "צפון", "נהריה": "צפון", "נשר": "צפון", "נצרת": "צפון", "עכו": "צפון", "עפולה": "צפון", "עראבה": "צפון", "צפת": "צפון", "קריית אתא": "צפון", "קריית ביאליק": "צפון", "קריית ים": "צפון", "קריית מוצקין": "צפון", "קריית שמונה": "צפון", "שפרעם": "צפון", "סח'נין": "צפון", "טייבה": "צפון", "טירה": "צפון", "קלנסווה": "צפון", "אלעד": "מרכז", "אריאל": "מרכז", "באר יעקב": "מרכז", "בת ים": "מרכז", "בני ברק": "מרכז", "גבעת שמואל": "מרכז", "גבעתיים": "מרכז", "הוד השרון": "מרכז", "הרצליה": "מרכז", "חולון": "מרכז", "חדרה": "מרכז", "חריש": "מרכז", "יהוד־מונוסון": "מרכז", "יבנה": "מרכז", "ירושלים": "מרכז", "מבשרת ציון": "מרכז", "כפר סבא": "מרכז", "לוד": "מרכז", "מודיעין־מכבים־רעות": "מרכז", "מעלה אדומים": "מרכז", "נס ציונה": "מרכז", "נתניה": "מרכז", "אור יהודה": "מרכז", "פתח תקווה": "מרכז", "ראש העין": "מרכז", "ראשון לציון": "מרכז", "רחובות": "מרכז", "רמלה": "מרכז", "רעננה": "מרכז", "רמת גן": "מרכז", "רמת השרון": "מרכז", "תל אביב–יפו": "מרכז", "אופקים": "דרום", "אילת": "דרום", "אשדוד": "דרום", "אשקלון": "דרום", "באר שבע": "דרום", "בית שמש": "דרום", "דימונה": "דרום", "נתיבות": "דרום", "ערד": "דרום", "קריית גת": "דרום", "קריית מלאכי": "דרום", "רהט": "דרום", "שדרות": "דרום", "ניר צבי": "מרכז", "גלילות": "מרכז"};
const MAKER_COUNTRIES = ['ישראל','גרמניה','יפן','קוריאה','דרום קוריאה','צרפת','פרנסה','איטליה','שבדיה','שוודיה',
  'אנגליה','בריטניה','רומניה','הונגריה','סלובקיה','סלובניה','צ׳כיה','צכיה',"צ'כיה",'טורקיה','סין','הודו','ספרד',
  'אמריקה','ארה"ב','ארהב','ארצות הברית','מקסיקו','ברזיל','רוסיה','תאילנד','מלזיה','אוסטריה','הולנד','בלגיה',
  'פולין','פורטוגל','ארגנטינה','דרום אפריקה','קנדה','אינדונזיה','ויאטנם','אוקראינה'];
const MAKER_COUNTRIES_SORTED = [...MAKER_COUNTRIES].sort((a, b) => b.length - a.length);
const TASK_COLS = ["משימות בעדיפות עליונה", "משימות ללקוחות ומוסך", "משימות כלליות",
  "רפד", "זגג", "חביב", "ולאדי", "גיל", "עופר", "איתי", "רדארים", "מוסך"];
const COL_TO_ASSIGNED = {
  "רפד": "רפד", "זגג": "זגג", "חביב": "חביב", "ולאדי": "ולאדי", "גיל": "גיל",
  "עופר": "עופר", "איתי": "איתי", "רדארים": "רדארים", "מוסך": "מוסך",
  "משימות בעדיפות עליונה": "כולם", "משימות ללקוחות ומוסך": "כולם", "משימות כלליות": "כולם",
};
const REQ_COLS = ["משימות כלליות", "חביב", "ולאדי", "רדארים", "מוסך", "רפד"];
// הצבעים כפי שהאפליקציה שומרת אותם (שמות, לא קודים) — אחרת הכרטיס יוצא לבן
const TASK_COLORS = ["", "red", "green", "yellow", "purple", "blue"];
const TASK_COLOR_ALIASES = { "#ef4444": "red", "#22c55e": "green", "#eab308": "yellow", "#a855f7": "purple", "#8b5cf6": "purple", "#3b82f6": "blue",
  "אדום": "red", "ירוק": "green", "צהוב": "yellow", "סגול": "purple", "כחול": "blue" };
const taskColorName = (c) => { const v = String(c || "").trim().toLowerCase(); return TASK_COLOR_ALIASES[v] || v; };
const TD_DRIVERS = ["עופר", "גיל", "איתי"];
const PICKUP_DRIVERS = ["עופר", "גיל", "איתי", "הילה"];
const TOW_NAME = "גרר";
const NOTIFY_COLLECTED_SOURCE = "כלמוביל";
const PIT_TYPES = ["בור", "בדיקה מלאה", "פרונט"];
const ALL_DRIVERS = ["גיל", "עופר", "איתי"];          // _ALL_USERS שבאפליקציה, תפקיד נהג
const MANAGER_NAME = "ליאל";
const PLATE_DS = "053cea08-09bc-40ec-8f7a-156f0677aff3";

function normCityName(s) {
  return String(s || "")
    .replace(/[־–—-]/g, " ")
    .replace(/['"׳״`]/g, "")
    .replace(/(^|\s)קרית/g, "$1קריית")
    .replace(/\s+/g, " ").trim();
}
const CITY_REGION_NORM = (() => { const o = {}; for (const k in CITY_REGION) o[normCityName(k)] = CITY_REGION[k]; return o; })();
function regionOfCity(city) {
  const n = normCityName(city); if (!n) return "";
  if (CITY_REGION_NORM[n]) return CITY_REGION_NORM[n];
  if (n.length >= 3) for (const k in CITY_REGION_NORM) { if (k.startsWith(n) || n.startsWith(k)) return CITY_REGION_NORM[k]; }
  return "";
}
function cleanMaker(raw) {
  let s = String(raw || "").trim();
  if (!s) return "";
  let changed = true;
  while (changed) {
    changed = false;
    for (const c of MAKER_COUNTRIES_SORTED) {
      for (const sep of [" ", "-", "־", " - "]) {
        const suffix = sep + c;
        if (s.length > suffix.length && s.endsWith(suffix)) { s = s.slice(0, -suffix.length).trim(); changed = true; break; }
      }
      if (changed) break;
    }
    const cut = s.replace(/\s+[א-ת]\.\s*$/, "").trim();
    if (cut !== s && cut) { s = cut; changed = true; }
  }
  return s.trim();
}
function dedupContacts(str) {
  const parts = String(str || "").split(/[·,;\n]+/).map((s) => s.trim()).filter(Boolean);
  const out = [], idx = {};
  for (const p of parts) {
    const digits = p.replace(/\D/g, "");
    const phone = digits.length >= 7 ? digits : "";
    const name = p.replace(/[\d()+\-]/g, " ").replace(/\s+/g, " ").trim();
    const key = phone || (name ? "name:" + name.toLowerCase() : "");
    if (!key) continue;
    if (key in idx) { const e = out[idx[key]]; if (!e.name && name) e.name = name; continue; }
    idx[key] = out.length;
    out.push({ key, name, phone });
  }
  return out.map((o) => [o.name, o.phone].filter(Boolean).join(" ")).join(" · ");
}
function normLink(v) {
  v = String(v || "").trim();
  if (!v) return "";
  if (/\s/.test(v)) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = "https://" + v;
  try { const u = new URL(v); return ((u.protocol === "http:" || u.protocol === "https:") && /\./.test(u.hostname)) ? u.href : null; } catch (e) { return null; }
}
const digits = (v) => String(v == null ? "" : v).replace(/\D/g, "");
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");
const rnd = (n) => crypto.randomBytes(n || 32).toString("base64url");
const b64urlSha = (s) => crypto.createHash("sha256").update(String(s)).digest("base64url");
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

class UserError extends Error {}
const fail = (msg) => { throw new UserError(msg); };

module.exports = function makeMcp(deps) {
  const { db, FieldValue, getAuth, pushSendTo, govFetch } = deps;
  const ts = () => FieldValue.serverTimestamp();

  /* ── המרת נתונים לתשובה: תאריכים לטקסט, קבצים כבדים מוחלפים בתיאור ── */
  function plain(v, depth) {
    depth = depth || 0;
    if (v == null) return v;
    if (typeof v === "string") {
      if (v.startsWith("data:") && v.length > 300) return `[קובץ ${Math.round(v.length * 0.75 / 1024)}KB הושמט]`;
      return v;
    }
    if (typeof v !== "object") return v;
    if (typeof v.toDate === "function") { try { return v.toDate().toISOString(); } catch (e) { return null; } }
    if (v instanceof Date) return v.toISOString();
    if (depth > 12) return "[…]";
    if (Array.isArray(v)) return v.map((x) => plain(x, depth + 1));
    const o = {};
    for (const k of Object.keys(v)) o[k] = plain(v[k], depth + 1);
    return o;
  }
  const docOut = (d) => ({ id: d.id, ...plain(d.data()) });

  /* ── כתיבה עם רישום: כל שינוי נאסף ונשמר ב-mcp_log ───────────────── */
  class Writer {
    constructor() { this.changes = []; this.notifications = []; }
    async _after(ref) { const s = await ref.get(); return s.exists ? plain(s.data()) : null; }
    async add(col, data) {
      const ref = await db.collection(col).add(data);
      this.changes.push({ collection: col, docId: ref.id, op: "create", before: null, after: await this._after(ref) });
      return ref;
    }
    async update(col, id, patch) {
      const ref = db.collection(col).doc(id);
      const b = await ref.get();
      if (!b.exists) fail(`לא נמצאה רשומה ${id} ב-${col}`);
      await ref.update(patch);
      this.changes.push({ collection: col, docId: id, op: "update", before: plain(b.data()), after: await this._after(ref) });
    }
    async set(col, id, data, merge) {
      const ref = db.collection(col).doc(id);
      const b = await ref.get();
      await ref.set(data, merge ? { merge: true } : {});
      this.changes.push({ collection: col, docId: id, op: merge ? "merge" : "set", before: b.exists ? plain(b.data()) : null, after: await this._after(ref) });
    }
    // משמש רק בהעברה לארכיון / החלטה על בקשה — כמו באפליקציה. העותק המלא נשמר ביומן.
    async removeAfterArchive(col, id) {
      const ref = db.collection(col).doc(id);
      const b = await ref.get();
      if (!b.exists) return;
      await ref.delete();
      this.changes.push({ collection: col, docId: id, op: "moved-out", before: plain(b.data()), after: null });
    }
    note(n) { this.notifications.push(n); }
  }

  function shrinkForLog(obj) {
    let s = JSON.stringify(obj);
    if (s.length < 900000) return obj;
    // מסמך ענק — שומרים את הרשימה בלי הערכים המלאים
    return { ...obj, changes: obj.changes.map((c) => ({ ...c, before: c.before ? "[גדול מדי לשמירה]" : null, after: c.after ? "[גדול מדי לשמירה]" : null })) };
  }
  async function writeLog(ctx, tool, args, w, ok, error) {
    try {
      await db.collection("mcp_log").add(shrinkForLog({
        tool, args: plain(args || {}), by: ctx.name, uid: ctx.uid, clientId: ctx.clientId || "",
        at: ts(), ok, error: error || "",
        changes: w.changes, notifications: w.notifications,
      }));
    } catch (e) { console.error("mcp_log write failed", e); }
  }

  /* ── התראות — אותו מסלול כמו _notifyDriver שבאפליקציה ───────────── */
  let _cfgCache = { at: 0 };
  async function notifyCfg() {
    if (Date.now() - _cfgCache.at < 30000) return _cfgCache;
    const [n, c] = await Promise.all([
      db.collection("config").doc("notify").get(),
      db.collection("config").doc("driver_contacts").get(),
    ]);
    const ch = n.exists ? n.data().channel : "";
    _cfgCache = { at: Date.now(), channel: ["telegram", "push", "both"].includes(ch) ? ch : "telegram", contacts: c.exists ? c.data() : {} };
    return _cfgCache;
  }
  async function telegramSend(chatId, text) {
    const { contacts } = await notifyCfg();
    const token = String(contacts._telegramToken?.value || "").trim();
    if (!token || !chatId) return false;
    try {
      const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chat_id: chatId, text }),
      });
      const j = await r.json().catch(() => ({}));
      return !!j.ok;
    } catch (e) { return false; }
  }
  async function notifyDriver(w, name, message) {
    const { channel, contacts } = await notifyCfg();
    const res = { to: name, message, channel, push: null, telegram: null };
    if (channel === "push" || channel === "both") {
      try { const r = await pushSendTo(name, { title: "מחלקת תפעול", body: String(message).slice(0, 400), url: "/ops/" }); res.push = r.sent > 0; }
      catch (e) { res.push = false; }
      if (channel === "push") { w.note(res); return res.push; }
    }
    const c = contacts[name];
    if (c?.telegramId) { res.telegram = await telegramSend(c.telegramId, message); }
    w.note(res);
    return !!(res.telegram || res.push);
  }
  async function notifyAllDrivers(w, message) {
    const { contacts } = await notifyCfg();
    const names = new Set(ALL_DRIVERS);
    Object.keys(contacts).forEach((k) => { if (!k.startsWith("_") && k !== MANAGER_NAME) names.add(k); });
    await Promise.all([...names].map((n) => notifyDriver(w, n, message).catch(() => false)));
  }
  async function addDriverNotification(w, to, message) {
    await w.add("driver_notifications", { to, message, seen: false, createdAt: ts() });
  }

  /* ── פרטי רכב ממשרד התחבורה — כמו _plateLookup ─────────────────── */
  async function plateLookup(plateRaw) {
    const plate = digits(plateRaw);
    if (!plate) return null;
    try {
      const params = new URLSearchParams({ resource_id: PLATE_DS, filters: JSON.stringify({ mispar_rechev: plate }), limit: "1" });
      const r = await govFetch(`https://data.gov.il/api/3/action/datastore_search?${params}`);
      const j = await r.json().catch(() => null);
      const rec = j?.result?.records?.[0];
      if (!rec) return null;
      return {
        plate, maker: cleanMaker(rec.tozeret_nm || ""), model: rec.kinuy_mishari || rec.degem_nm || "",
        color: rec.tzeva_rechev || "", year: rec.shnat_yitzur ? String(rec.shnat_yitzur) : "", testDate: rec.tokef_dt || "",
      };
    } catch (e) { return null; }
  }
  function testDateFmt(v) {
    if (!v?.testDate) return "";
    const d = new Date(v.testDate);
    if (isNaN(d)) return "";
    return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
  }

  /* ── עזרי קריאה ─────────────────────────────────────────────────── */
  const lim = (n, def) => Math.max(1, Math.min(200, Number(n) || def || 50));
  async function all(col) { return (await db.collection(col).get()).docs.map(docOut); }
  async function getOne(col, id) {
    if (!id) fail("חסר מזהה");
    const s = await db.collection(col).doc(String(id)).get();
    if (!s.exists) fail(`לא נמצאה רשומה ${id}`);
    return s;
  }
  const millis = (v) => { if (!v) return 0; const t = Date.parse(v); return isNaN(t) ? 0 : t; };
  const byNewest = (k) => (a, b) => millis(b[k]) - millis(a[k]);
  const hasText = (obj, q) => !q || JSON.stringify(obj).toLowerCase().includes(String(q).toLowerCase());
  const plateIn = (obj, p) => !p || JSON.stringify(obj).replace(/[-\s]/g, "").includes(digits(p));
  const choose = (v, list, what) => { if (!list.includes(v)) fail(`${what} לא תקין. אפשרויות: ${list.join(", ")}`); return v; };

  /* ═══════════════════════ הכלים ═══════════════════════ */
  const S = (props, required) => ({ type: "object", properties: props || {}, required: required || [], additionalProperties: false });
  const str = (d) => ({ type: "string", description: d });
  const num = (d) => ({ type: "number", description: d });
  const bool = (d) => ({ type: "boolean", description: d });
  const PLATE = str("מספר רישוי (7–8 ספרות). זה המפתח שמקשר בין כל המודולים.");
  const tools = [];
  const tool = (name, title, description, inputSchema, run, opts) => tools.push({
    name, title, description, inputSchema, run, write: !!(opts && opts.write),
    annotations: { title, readOnlyHint: !(opts && opts.write), destructiveHint: !!(opts && opts.destructive), idempotentHint: !(opts && opts.write), openWorldHint: !!(opts && opts.notifies) },
  });

  // ── חיפוש כללי לפי לוחית ──
  tool("search_by_plate", "חיפוש רכב לפי מספר רישוי",
    "מחפש מספר רישוי בכל המודולים הנגישים: משימות, בקשות משימה, ארכיון משימות, רכבים לאיסוף, ארכיון האיסוף, נסיעות מבחן, בורות, הרכבות מצבר, בדיקות טעינה, משימות טעינה, היומן וטבלת המגרש. מספר הרישוי הוא המזהה שמחבר את כל הנתונים במערכת. מומלץ להתחיל ממנו לפני כל פעולה על רכב.",
    S({ plate: PLATE }, ["plate"]),
    async ({ plate }) => {
      const p = digits(plate);
      if (p.length < 5) fail("מספר רישוי קצר מדי");
      const cols = ["tasks", "task_requests", "tasks_archive", "pickup_cars", "pickup_archive", "test_drives", "pit_checks",
        "battery_installs", "battery_assignments", "charging_tasks", "calendar_events"];
      const out = {};
      await Promise.all(cols.map(async (c) => {
        const rows = (await all(c)).filter((r) => plateIn(r, p));
        if (rows.length) out[c] = rows.slice(0, 30).map((r) => summarize(c, r));
      }));
      const y = await db.collection("yard").doc("current").get();
      if (y.exists) {
        const cells = Object.entries(y.data().data || {}).filter(([, v]) => digits(v).includes(p));
        if (cells.length) out.yard = cells.map(([cell, v]) => ({ cell, value: v }));
      }
      return { plate: p, found: out };
    });

  function summarize(col, r) {
    switch (col) {
      case "tasks": return { id: r.id, title: r.title, label: r.label, assignedTo: r.assignedTo, status: r.status, createdAt: r.createdAt };
      case "task_requests": return { id: r.id, driverName: r.driverName, column: r.column, text: r.text, status: r.status, vehicle: r.vehicle };
      case "tasks_archive": return { id: r.id, title: r.title, action: r.action, by: r.by, at: r.at };
      case "pickup_cars": return pickupOut(r);
      case "pickup_archive": return pickupOut(r);
      case "test_drives": return { id: r.id, plate: r.plate, maker: r.maker, model: r.model, assignedTo: r.assignedTo, status: r.status, createdAt: r.createdAt };
      case "pit_checks": return { id: r.id, plate: r.plate, checkType: r.checkType, status: r.status, createdAt: r.createdAt };
      case "battery_installs": return { id: r.id, plate: r.plate, model: r.model, sku: r.sku, installedAt: r.installedAt, ordered: r.ordered, paidSw: r.paidSw };
      case "battery_assignments": return { id: r.id, assignedTo: r.assignedTo, status: r.status, createdAt: r.createdAt };
      case "charging_tasks": return { id: r.id, status: r.status, createdAt: r.createdAt };
      case "calendar_events": return { id: r.id, title: r.title, date: r.date, startTime: r.startTime, repeat: r.repeat, reminderTo: r.reminderTo };
      default: return { id: r.id };
    }
  }

  /* ─────────────── לוח משימות ─────────────── */
  tool("tasks_list", "רשימת משימות",
    `מציג משימות פתוחות בלוח המשימות. אפשר לסנן לפי עמודה (label), למי הוקצתה, סטטוס (open/done), טקסט חופשי או מספר רישוי (המשימות של רכב כוללות את הלוחית בכותרת). עמודות: ${TASK_COLS.join(", ")}.`,
    S({ label: str("עמודה"), assignedTo: str("למי הוקצתה"), status: str("open או done"), text: str("חיפוש חופשי"), plate: PLATE, limit: num("כמה להחזיר, עד 200") }),
    async (a) => {
      let rows = (await all("tasks")).filter((t) => t.type !== "divider");
      if (a.label) rows = rows.filter((t) => t.label === a.label);
      if (a.assignedTo) rows = rows.filter((t) => t.assignedTo === a.assignedTo);
      if (a.status) rows = rows.filter((t) => (t.status || "open") === a.status);
      rows = rows.filter((t) => hasText(t, a.text) && plateIn(t.title || "", a.plate));
      rows.sort(byNewest("createdAt"));
      return { count: rows.length, tasks: rows.slice(0, lim(a.limit)).map((t) => ({ ...t, photos: (t.photos || []).length ? `${t.photos.length} תמונות` : undefined })) };
    });

  tool("task_get", "פרטי משימה", "מחזיר משימה אחת לפי המזהה שלה.", S({ id: str("מזהה המשימה") }, ["id"]),
    async ({ id }) => docOut(await getOne("tasks", id)));

  tool("task_create", "פתיחת משימה",
    `פותח משימה חדשה בלוח, בדיוק כמו "פתח משימה" באפליקציה: assignedTo "כולם", סטטוס open. אם העמודה אינה "משימות כלליות", נשלחת הודעה פנימית לבעל העמודה. כשהמשימה שייכת לרכב, כדאי להעביר plate והוא יתווסף בתחילת הכותרת. עמודות: ${TASK_COLS.join(", ")}.`,
    S({ title: str("נוסח המשימה"), label: str("עמודה (ברירת מחדל: משימות כלליות)"), plate: PLATE, color: str("צבע הדגשה: ריק, או אחד מ-" + TASK_COLORS.filter(Boolean).join(" ") + " (אדום, ירוק, צהוב, סגול, כחול)"), regionCity: str("עיר, אם המשימה בשטח"), link: str("קישור (לא חובה)") }, ["title"]),
    async (a, ctx, w) => {
      let title = String(a.title || "").trim();
      if (!title) fail("נא להזין כותרת למשימה");
      const p = digits(a.plate);
      if (p && !title.startsWith(p)) title = `${p} ${title}`;
      const label = a.label ? choose(a.label, TASK_COLS, "עמודה") : "משימות כלליות";
      const color = a.color ? choose(taskColorName(a.color), TASK_COLORS, "צבע") : "";
      const link = normLink(a.link);
      if (link === null) fail("הקישור אינו תקין");
      const city = String(a.regionCity || "").trim();
      const ref = await w.add("tasks", {
        title, assignedTo: "כולם", label, color, status: "open", regionCity: city, region: regionOfCity(city),
        ...(link ? { link } : {}), createdBy: ctx.name, createdAt: ts(),
      });
      if (label && label !== "משימות כלליות") await addDriverNotification(w, label, `📋 משימה חדשה ממתינה לך: "${title}"`);
      return { ok: true, id: ref.id, title, label };
    }, { write: true });

  tool("task_update", "עריכת משימה",
    "מעדכן כותרת, צבע, עיר או קישור של משימה קיימת — כמו חלון העריכה באפליקציה. להעברה לעמודה אחרת יש להשתמש ב-task_move.",
    S({ id: str("מזהה המשימה"), title: str("כותרת חדשה"), color: str("צבע: ריק, או " + TASK_COLORS.filter(Boolean).join(" ")), regionCity: str("עיר"), link: str("קישור, או מחרוזת ריקה להסרה") }, ["id"]),
    async (a, ctx, w) => {
      const s = await getOne("tasks", a.id);
      if (s.data().type === "divider") fail("זה חוצץ ולא משימה");
      const patch = {};
      if (a.title !== undefined) { const t = String(a.title).trim(); if (!t) fail("נא להזין כותרת"); patch.title = t; }
      if (a.color !== undefined) patch.color = choose(taskColorName(a.color), TASK_COLORS, "צבע");
      if (a.regionCity !== undefined) { const c = String(a.regionCity).trim(); patch.regionCity = c; patch.region = regionOfCity(c); }
      if (a.link !== undefined) { const l = normLink(a.link); if (l === null) fail("הקישור אינו תקין"); patch.link = l; }
      if (!Object.keys(patch).length) fail("לא נשלח שום שינוי");
      await w.update("tasks", a.id, patch);
      return { ok: true, id: a.id, changed: Object.keys(patch) };
    }, { write: true });

  tool("task_move", "העברת משימה לעמודה",
    `מעביר משימה לעמודה אחרת, כמו גרירה בלוח: גם השדה assignedTo מתעדכן לפי העמודה, והמשימה נכנסת לסוף העמודה. עמודות: ${TASK_COLS.join(", ")}.`,
    S({ id: str("מזהה המשימה"), label: str("העמודה החדשה") }, ["id", "label"]),
    async (a, ctx, w) => {
      const label = choose(a.label, TASK_COLS, "עמודה");
      await getOne("tasks", a.id);
      const inCol = (await db.collection("tasks").where("label", "==", label).get()).docs.map((d) => d.data())
        .map((t) => (typeof t.sortOrder === "number" ? t.sortOrder : (t.createdAt?.toMillis?.() ?? null))).filter((n) => n !== null);
      const sortOrder = inCol.length ? Math.max(...inCol) + 1000 : Date.now();
      const patch = { sortOrder, label };
      if (COL_TO_ASSIGNED[label]) patch.assignedTo = COL_TO_ASSIGNED[label];
      await w.update("tasks", a.id, patch);
      return { ok: true, id: a.id, label, assignedTo: patch.assignedTo };
    }, { write: true });

  async function archiveTaskRecord(w, ctx, id, data, action) {
    if (data.type === "divider") return;
    await w.add("tasks_archive", {
      taskId: id, title: data.title || "", notes: data.notes || "", label: data.label || "",
      assignedTo: data.assignedTo || "", action, by: ctx.name, at: ts(), createdAt: data.createdAt || null,
    });
  }

  tool("task_set_status", "סימון משימה כבוצעה / פתוחה",
    "מסמן משימה כבוצעה (done) או מחזיר אותה לפתוחה (open), כמו תיבת הסימון באפליקציה. סימון כבוצעה נרשם גם בארכיון המשימות, אבל המשימה נשארת בלוח עד שמעבירים אותה לארכיון (task_archive).",
    S({ id: str("מזהה המשימה"), status: str("done או open") }, ["id", "status"]),
    async (a, ctx, w) => {
      const st = choose(a.status, ["done", "open"], "סטטוס");
      const s = await getOne("tasks", a.id);
      if (st === "done") await archiveTaskRecord(w, ctx, a.id, s.data(), "done");
      await w.update("tasks", a.id, st === "done" ? { status: "done", doneBy: ctx.name, doneAt: ts() } : { status: "open", doneBy: "", doneAt: null });
      return { ok: true, id: a.id, status: st };
    }, { write: true });

  tool("task_archive", "העברת משימה לארכיון",
    "מוריד משימה מהלוח ומעביר אותה לארכיון המשימות, בדיוק כמו באפליקציה: action=done כמו כפתור \"בוצע\", או action=deleted כמו הסרה. הרשומה המלאה נשמרת גם ביומן mcp_log.",
    S({ id: str("מזהה המשימה"), action: str("done (בוצעה) או deleted (הוסרה)") }, ["id", "action"]),
    async (a, ctx, w) => {
      const action = choose(a.action, ["done", "deleted"], "פעולה");
      const s = await getOne("tasks", a.id);
      if (s.data().type === "divider") fail("חוצץ אינו משימה ואין לו ארכיון");
      await archiveTaskRecord(w, ctx, a.id, s.data(), action);
      await w.removeAfterArchive("tasks", a.id);
      return { ok: true, id: a.id, archivedAs: action };
    }, { write: true });

  tool("tasks_archive_list", "ארכיון משימות",
    "מציג את ארכיון המשימות (בוצעו / הוסרו), מהחדש לישן. אפשר לסנן לפי action, טקסט חופשי או מספר רישוי.",
    S({ action: str("done או deleted"), text: str("חיפוש חופשי"), plate: PLATE, limit: num("כמה להחזיר") }),
    async (a) => {
      let rows = await all("tasks_archive");
      if (a.action) rows = rows.filter((r) => r.action === a.action);
      rows = rows.filter((r) => hasText(r, a.text) && plateIn(r.title || "", a.plate)).sort(byNewest("at"));
      return { count: rows.length, rows: rows.slice(0, lim(a.limit)) };
    });

  /* ── בקשות משימה ── */
  tool("task_requests_list", "בקשות משימה מנהגים",
    "מציג בקשות שנהגים הגישו להוספת משימה (ברירת מחדל: הממתינות לאישור).",
    S({ status: str("ברירת מחדל pending") }),
    async (a) => {
      const rows = (await all("task_requests")).filter((r) => r.status === (a.status || "pending")).sort(byNewest("createdAt"));
      return { count: rows.length, requests: rows };
    });

  tool("task_request_create", "הגשת בקשת משימה",
    `מגיש בקשה להוספת משימה, כמו "בקש משימה" של נהג. המנהל מקבל הודעה ומאשר או דוחה. עמודות אפשריות: ${REQ_COLS.join(", ")}.`,
    S({ text: str("תיאור המשימה"), column: str("עמודה"), plate: PLATE, regionCity: str("עיר (לא חובה)") }, ["text", "column"]),
    async (a, ctx, w) => {
      const text = String(a.text || "").trim();
      if (!text) fail("נא לכתוב תיאור משימה");
      const col = choose(a.column, REQ_COLS, "עמודה");
      const p = digits(a.plate);
      let vehicle = null;
      if (p) {
        const v = await plateLookup(p);
        vehicle = v ? { plate: p, maker: v.maker, model: v.model, year: v.year } : { plate: p, maker: "", model: "", year: "" };
      }
      const city = String(a.regionCity || "").trim();
      const ref = await w.add("task_requests", {
        driverName: ctx.name, column: col, text, photo: null, regionCity: city, region: regionOfCity(city),
        vehicle, status: "pending", createdAt: ts(),
      });
      await notifyDriver(w, MANAGER_NAME, `📋 ${ctx.name} מבקש להוסיף משימה לעמודת ${col}: "${text.slice(0, 60)}"`);
      return { ok: true, id: ref.id };
    }, { write: true, notifies: true });

  tool("task_request_decide", "אישור או דחייה של בקשת משימה",
    "מאשר או דוחה בקשת משימה, כמו חלון האישור של המנהל. באישור נפתחת משימה בעמודה (אפשר לשנות עמודה ונוסח), והבקשה יורדת מהרשימה. בדחייה הבקשה יורדת. העותק המלא נשמר ביומן.",
    S({ id: str("מזהה הבקשה"), approve: bool("true לאישור, false לדחייה"), column: str("עמודה אחרת (לא חובה)"), text: str("נוסח מתוקן (לא חובה)") }, ["id", "approve"]),
    async (a, ctx, w) => {
      const s = await getOne("task_requests", a.id);
      const req = s.data();
      let taskId = null;
      if (a.approve) {
        const usedCol = a.column ? choose(a.column, TASK_COLS, "עמודה") : req.column;
        const usedText = String(a.text || "").trim() || req.text;
        const v = req.vehicle;
        const title = v ? `${[v.plate, v.maker, v.model, v.year ? "שנת " + v.year : ""].filter(Boolean).join(" ")} — ${usedText}` : usedText;
        const ref = await w.add("tasks", {
          title, assignedTo: usedCol, label: usedCol, status: "open", regionCity: req.regionCity || "",
          region: req.region || regionOfCity(req.regionCity || ""), createdBy: req.driverName, createdAt: ts(),
        });
        taskId = ref.id;
      }
      await w.removeAfterArchive("task_requests", a.id);
      return { ok: true, approved: !!a.approve, taskId };
    }, { write: true });

  /* ─────────────── בורות ─────────────── */
  tool("pits_list", "בורות ובדיקות",
    "מציג בורות / בדיקות. סטטוסים: pending (ממתין לנהג), sent (בוצע — ממתין לאישור), archived (בארכיון). ברירת מחדל: כל מה שלא בארכיון.",
    S({ status: str("pending / sent / archived"), plate: PLATE, limit: num("כמה להחזיר") }),
    async (a) => {
      let rows = await all("pit_checks");
      rows = a.status ? rows.filter((r) => r.status === a.status) : rows.filter((r) => r.status !== "archived");
      rows = rows.filter((r) => !a.plate || digits(r.plate) === digits(a.plate)).sort(byNewest("createdAt"));
      return { count: rows.length, pits: rows.slice(0, lim(a.limit)) };
    });

  tool("pit_create", "פתיחת בור / בדיקה",
    `פותח בור או בדיקה לרכב, כמו באפליקציה: פרטי הרכב נמשכים ממשרד התחבורה, וכל הנהגים מקבלים התראה. לא נפתח בור או בדיקה מלאה שנייה לרכב שכבר יש לו אחת פעילה. סוגים: ${PIT_TYPES.join(", ")} (אפשר כמה, מופרדים בפסיק).`,
    S({ plate: PLATE, checkType: str("סוג הבדיקה, ברירת מחדל: בור") }, ["plate"]),
    async (a, ctx, w) => {
      const plate = String(a.plate || "").trim();
      if (!plate) fail("נא להזין מספר רכב");
      const types = String(a.checkType || "בור").split(",").map((t) => t.trim()).filter(Boolean);
      types.forEach((t) => choose(t, PIT_TYPES, "סוג בדיקה"));
      const checkType = types.join(", ");
      const blocked = ["בור", "בדיקה מלאה"];
      if (types.some((t) => blocked.includes(t))) {
        const ex = (await db.collection("pit_checks").where("plate", "==", plate).get()).docs.map((d) => d.data()).filter((d) => d.status !== "archived");
        const conflict = ex.find((d) => String(d.checkType || "").split(",").map((t) => t.trim()).some((t) => blocked.includes(t)));
        if (conflict) fail(`לרכב ${plate} כבר קיימת בדיקה פעילה (${conflict.status === "sent" ? "נשלח — ממתין לאישור" : "ממתין לביצוע"})`);
      }
      const rec = await plateLookup(plate);
      const vehicleData = rec ? { brand: rec.maker, model: rec.model, color: rec.color, year: rec.year } : {};
      const ref = await w.add("pit_checks", { plate, checkType, ...vehicleData, status: "pending", createdAt: ts() });
      const vDesc = [vehicleData.brand, vehicleData.model, vehicleData.color, vehicleData.year].filter(Boolean).join(" ");
      await notifyAllDrivers(w, `🕳️ בור/בדיקה חדשה נוספה — ${plate}${vDesc ? " · " + vDesc : ""} (${checkType}). כנס לאפליקציה ענק הרכבים.`);
      return { ok: true, id: ref.id, vehicle: vDesc || "לא נמצאו פרטים במשרד התחבורה" };
    }, { write: true, notifies: true });

  tool("pit_set_status", "עדכון סטטוס בור",
    "משנה סטטוס של בור / בדיקה: sent (סומן כבוצע) או archived (העברה לארכיון) — כמו הכפתורים באפליקציה.",
    S({ id: str("מזהה"), status: str("sent או archived") }, ["id", "status"]),
    async (a, ctx, w) => {
      const st = choose(a.status, ["sent", "archived"], "סטטוס");
      await w.update("pit_checks", a.id, st === "sent" ? { status: "sent", sentAt: ts() } : { status: "archived", archivedAt: ts() });
      return { ok: true, id: a.id, status: st };
    }, { write: true });

  tool("pit_remind", "תזכורת לנהגים על בור",
    "שולח שוב לכל הנהגים תזכורת על בור / בדיקה שממתינה — כמו כפתור התזכורת.",
    S({ id: str("מזהה הבור") }, ["id"]),
    async (a, ctx, w) => {
      const p = (await getOne("pit_checks", a.id)).data();
      const vDesc = [p.brand, p.model, p.color, p.year].filter(Boolean).join(" ");
      await notifyAllDrivers(w, `🕳️ תזכורת — בור/בדיקה ממתינה: ${p.plate}${vDesc ? " · " + vDesc : ""} (${p.checkType}). כנס לאפליקציה ענק הרכבים.`);
      return { ok: true };
    }, { write: true, notifies: true });

  /* ─────────────── נסיעות מבחן ─────────────── */
  tool("test_drives_list", "נסיעות מבחן",
    "מציג נסיעות מבחן. סטטוסים: pending (ממתין למילוי), done (מולא — ממתין להחלטה), transferred (הועבר לקליטה), no_intake (לא נכנס למלאי). נסיעות שבוטלו אינן מוצגות.",
    S({ status: str("סטטוס"), assignedTo: str("נהג"), plate: PLATE, limit: num("כמה להחזיר") }),
    async (a) => {
      let rows = (await all("test_drives")).filter((r) => r.status !== "cancelled");
      if (a.status) rows = rows.filter((r) => r.status === a.status);
      if (a.assignedTo) rows = rows.filter((r) => r.assignedTo === a.assignedTo);
      rows = rows.filter((r) => !a.plate || digits(r.plate) === digits(a.plate)).sort(byNewest("createdAt"));
      return { count: rows.length, testDrives: rows.slice(0, lim(a.limit)).map((r) => ({ ...r, draft: r.draft ? "[טיוטה]" : undefined })) };
    });

  tool("test_drive_get", "פרטי נסיעת מבחן", "מחזיר נסיעת מבחן אחת, כולל תוצאות הצ׳קליסט אם מולאו.", S({ id: str("מזהה") }, ["id"]),
    async ({ id }) => docOut(await getOne("test_drives", id)));

  tool("test_drive_create", "שליחת נסיעת מבחן לנהג",
    `יוצר טופס נסיעת מבחן ושולח אותו לנהג, כמו באפליקציה: פרטי הרכב נמשכים ממשרד התחבורה, והנהג מקבל התראה. נהגים: ${TD_DRIVERS.join(", ")}.`,
    S({ plate: PLATE, assignedTo: str("הנהג") }, ["plate", "assignedTo"]),
    async (a, ctx, w) => {
      const plate = String(a.plate || "").trim();
      if (!plate) fail("נא להזין לוחית רישוי");
      const drv = choose(a.assignedTo, TD_DRIVERS, "נהג");
      const rec = await plateLookup(plate);
      const data = {
        plate, maker: rec?.maker || "", model: rec?.model || "", year: rec?.year || "", color: rec?.color || "",
        assignedTo: drv, createdBy: ctx.name, createdAt: ts(), status: "pending",
      };
      const ref = await w.add("test_drives", data);
      await notifyDriver(w, drv, `🏎️ יש לך טופס נסיעת מבחן חדש לרכב ${plate}. כנס לאפליקציה למלא.`);
      return { ok: true, id: ref.id, vehicle: [data.maker, data.model, data.year, data.color].filter(Boolean).join(" ") };
    }, { write: true, notifies: true });

  tool("test_drive_set_status", "עדכון סטטוס נסיעת מבחן",
    "no_intake — הרכב לא נכנס למלאי (הנסיעה נשמרת לתיעוד). cancelled — ביטול הנסיעה (היא יורדת מהרשימה באפליקציה אבל לא נמחקת). העברה לקליטה אינה זמינה כאן, כי היא יוצרת קליטה במודול שאינו נגיש.",
    S({ id: str("מזהה"), status: str("no_intake או cancelled") }, ["id", "status"]),
    async (a, ctx, w) => {
      const st = choose(a.status, ["no_intake", "cancelled"], "סטטוס");
      await w.update("test_drives", a.id, st === "cancelled" ? { status: "cancelled", cancelledBy: ctx.name, cancelledAt: ts() } : { status: "no_intake" });
      return { ok: true, id: a.id, status: st };
    }, { write: true });

  /* ─────────────── ארון מצברים ─────────────── */
  const ampOf = (r) => { const m = String(r.model || "").match(/\d{2,3}/); return m ? Number(m[0]) : Infinity; };
  tool("battery_stock_list", "מלאי ארון המצברים",
    "מציג מה יש בארון המצברים: מק״ט, דגם, כמות ומחיר. ברירת מחדל: רק שורות עם כמות.",
    S({ includeEmpty: bool("להציג גם שורות עם 0") }),
    async (a) => {
      const rows = (await all("battery_stock")).filter((r) => a.includeEmpty || (r.qty || 0) > 0)
        .sort((x, y) => ampOf(x) - ampOf(y) || String(x.model || "").localeCompare(String(y.model || ""), "he"));
      return { units: rows.reduce((t, r) => t + (r.qty || 0), 0), stock: rows };
    });

  tool("battery_installs_list", "הרכבות מצבר",
    "היסטוריית מצברים שיצאו מהארון לרכבים. אפשר לסנן לפי לוחית, או רק מה שעוד לא הוזמן חזרה.",
    S({ plate: PLATE, notOrdered: bool("רק מה שעוד לא הוזמן"), limit: num("כמה להחזיר") }),
    async (a) => {
      let rows = await all("battery_installs");
      if (a.plate) rows = rows.filter((r) => digits(r.plate) === digits(a.plate));
      if (a.notOrdered) rows = rows.filter((r) => !r.ordered);
      rows.sort((x, y) => String(y.installedAt || "").localeCompare(String(x.installedAt || "")));
      return { count: rows.length, installs: rows.slice(0, lim(a.limit)) };
    });

  tool("battery_install_create", "הוצאת מצבר מהארון לרכב",
    "רושם שמצבר יצא מהארון לרכב, כמו \"הוצאת מצבר\" באפליקציה: נרשמת הרכבה, והכמות בארון יורדת ב-1. פרטי הרכב נמשכים ממשרד התחבורה אם לא נשלחו.",
    S({ stockId: str("מזהה שורת המלאי (מ-battery_stock_list)"), plate: PLATE, car: str("תיאור הרכב (לא חובה)"), date: str("תאריך YYYY-MM-DD (ברירת מחדל: היום)"), note: str("הערה") }, ["stockId", "plate"]),
    async (a, ctx, w) => {
      const row = (await getOne("battery_stock", a.stockId)).data();
      const plate = digits(a.plate);
      if (!plate) fail("נא להזין מספר רישוי");
      let car = String(a.car || "").trim();
      if (!car) {
        const rec = await plateLookup(plate);
        if (!rec || !(rec.maker || rec.model)) fail("לא נמצאו פרטי הרכב במשרד התחבורה — שלח את תיאור הרכב בשדה car");
        car = [rec.maker, rec.model, rec.year, rec.color].filter(Boolean).join(" ");
      }
      if ((row.qty || 0) < 1) fail("אין יחידות מהדגם הזה במלאי");
      const date = /^\d{4}-\d{2}-\d{2}$/.test(String(a.date || "")) ? a.date : new Date().toISOString().slice(0, 10);
      const ref = await w.add("battery_installs", {
        model: row.model, sku: row.sku || "", price: row.price ?? null, stockId: a.stockId, plate, car,
        installedAt: date, ordered: false, note: String(a.note || "").trim(), createdBy: ctx.name, createdAt: ts(),
      });
      await w.update("battery_stock", a.stockId, { qty: Math.max(0, (row.qty || 0) - 1), updatedAt: ts() });
      return { ok: true, id: ref.id, model: row.model, plate, car };
    }, { write: true });

  tool("battery_install_set_paid", "סימון תשלום על הרכבה",
    "מסמן אם שולם על הרכבת מצבר (השדה paidSw), כמו התיבה בהיסטוריה.",
    S({ id: str("מזהה ההרכבה"), paid: bool("שולם") }, ["id", "paid"]),
    async (a, ctx, w) => { await w.update("battery_installs", a.id, { paidSw: !!a.paid }); return { ok: true }; }, { write: true });

  tool("battery_stock_remove", "הורדת מצברים מהארון",
    "מוריד יחידות מהארון ידנית (פגום, טעות ספירה, החזרה לספק). השורה נשארת גם באפס.",
    S({ id: str("מזהה שורת המלאי"), qty: num("כמה יחידות להוריד, ברירת מחדל 1") }, ["id"]),
    async (a, ctx, w) => {
      const row = (await getOne("battery_stock", a.id)).data();
      const have = row.qty || 0;
      const n = Math.floor(Number(a.qty || 1));
      if (have <= 0) fail("אין יחידות בשורה הזו");
      if (!Number.isFinite(n) || n < 1 || n > have) fail(`יש להזין מספר בין 1 ל-${have}`);
      await w.update("battery_stock", a.id, { qty: have - n, updatedAt: ts() });
      return { ok: true, removed: n, left: have - n };
    }, { write: true });

  async function orderLines() {
    const pending = (await all("battery_installs")).filter((r) => !r.ordered);
    const cat = {};
    (await all("battery_catalog")).forEach((c) => { cat[String(c.sku)] = c; });
    const by = {};
    for (const r of pending) {
      const key = r.sku || r.model || "—";
      if (!by[key]) { const c = cat[String(r.sku)]; by[key] = { sku: r.sku || "", model: r.model || c?.model || "", price: r.price ?? c?.price ?? null, qty: 0 }; }
      by[key].qty++;
    }
    return { pending, lines: Object.values(by).sort((x, y) => y.qty - x.qty) };
  }
  tool("battery_to_order", "מה צריך להזמין",
    "מחשב את רשימת \"צריך להזמין\": כל מצבר שיצא מהארון ועדיין לא הוזמן חזרה, לפי מק״ט וכמות.",
    S({}),
    async () => {
      const { lines } = await orderLines();
      return { units: lines.reduce((t, l) => t + l.qty, 0), total: lines.reduce((t, l) => t + (l.price ? l.price * l.qty : 0), 0), lines };
    });

  tool("battery_mark_ordered", "סימון \"הזמנתי\"",
    "כמו כפתור \"הזמנתי\": נרשמת הזמנה (battery_orders), כל ההרכבות שבה מסומנות כהוזמנו, וההזמנה מופיעה מעל הארון כממתינה להגעה (battery_pending, כמו באפליקציה).",
    S({}),
    async (a, ctx, w) => {
      const { pending, lines } = await orderLines();
      if (!pending.length) fail("אין מה להזמין");
      const total = lines.reduce((t, l) => t + (l.price ? l.price * l.qty : 0), 0);
      const units = lines.reduce((t, l) => t + l.qty, 0);
      const orderRef = await w.add("battery_orders", { lines, units, total, at: new Date().toISOString(), createdBy: ctx.name, createdAt: ts() });
      for (const r of pending) await w.update("battery_installs", r.id, { ordered: true });
      const pl = lines.filter((l) => (l.qty || 0) > 0);
      const pu = pl.reduce((t, l) => t + (l.qty || 0), 0);
      const pref = await w.add("battery_pending", {
        at: new Date().toISOString(), invoice: "", invoiceDate: "", lines: pl, origLines: pl, origUnits: pu,
        origTotal: total, units: pu, note: "", orderId: orderRef.id, createdBy: ctx.name, createdAt: ts(),
      });
      await w.update("battery_orders", orderRef.id, { pendingId: pref.id });
      return { ok: true, orderId: orderRef.id, units, total };
    }, { write: true });

  tool("battery_orders_list", "הזמנות מצברים", "הזמנות מצברים קודמות, מהחדשה לישנה.", S({ limit: num("כמה להחזיר") }),
    async (a) => { const rows = (await all("battery_orders")).sort((x, y) => String(y.at || "").localeCompare(String(x.at || ""))); return { count: rows.length, orders: rows.slice(0, lim(a.limit, 20)) }; });

  // קריאה בלבד: אילו חשבוניות ספק כבר נקלטו לארון (או מחכות בהזמנה), כדי לבדוק מול המייל מה התפספס
  tool("battery_invoices_list", "חשבוניות מצברים שנקלטו",
    "מחזיר את מספרי החשבוניות של ספק המצברים (SI…) שכבר נמצאים במערכת: בהיסטוריית ההגעות, בהזמנות שמחכות, וברכישות לארון. חשבונית שלא מופיעה כאן לא נקלטה, והמצברים שלה לא בארון.",
    S({}),
    async () => {
      const [del, pend, pur] = await Promise.all([all("battery_deliveries"), all("battery_pending"), all("battery_purchases")]);
      const map = new Map();
      const put = (inv, where, at) => {
        for (const v of String(inv || "").split(/[,\s]+/)) {
          const k = v.trim().toUpperCase();
          if (!/^SI\d{6,}$/.test(k)) continue;
          const e = map.get(k) || { invoice: k, where: [], at: "" };
          if (!e.where.includes(where)) e.where.push(where);
          if (at && (!e.at || String(at) > e.at)) e.at = String(at);
          map.set(k, e);
        }
      };
      for (const d of del) { put(d.invoice, "arrived", d.at); (d.arrivedInvoices || []).forEach((x) => put(x, "arrived", d.at)); }
      for (const p of pend) { put(p.invoice, "waiting", p.at); (p.arrivedInvoices || []).forEach((x) => put(x, "partly-arrived", p.at)); }
      for (const r of pur) put(r.invoice, "in-cabinet", r.at);
      const rows = [...map.values()].sort((a, b) => b.at.localeCompare(a.at));
      return { count: rows.length, invoices: rows };
    });

  /* ── בדיקות טעינה ומשימות טעינה ── */
  function checkRows(a) {
    const P = (s) => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
    const live = P(a.progressJson), fin = P(a.resultsJson);
    const src = (a.status === "done" ? (fin || live) : (live || fin))
      || (P(a.rowsJson) || []).map((r) => ({ cells: Array.isArray(r) ? r : (r.cells || []), battery: "", range: "", status: (r && r.status) || "" }));
    return src.map((r) => ({ cells: r.cells || [], battery: r.battery ?? "", range: r.range ?? "", status: r.status || "" }));
  }
  tool("battery_checks_list", "בדיקות טעינה",
    "מציג בדיקות טעינה (battery_assignments) עם הרכבים שבכל אחת: תאי הטבלה (כוללים את מספר הרישוי), אחוז סוללה וטווח.",
    S({ status: str("pending או done"), assignedTo: str("נהג"), includeConverted: bool("להציג גם בדיקות שכבר הומרו לטעינה") }),
    async (a) => {
      let rows = await all("battery_assignments");
      if (!a.includeConverted) rows = rows.filter((r) => !r.converted);
      if (a.status) rows = rows.filter((r) => r.status === a.status);
      if (a.assignedTo) rows = rows.filter((r) => r.assignedTo === a.assignedTo);
      rows.sort(byNewest("createdAt"));
      return { count: rows.length, checks: rows.map((r) => ({ id: r.id, assignedTo: r.assignedTo, sentBy: r.sentBy, status: r.status, createdAt: r.createdAt, converted: !!r.converted, convertedIdx: r.convertedIdx || [], headers: r.headers || [], notes: r.notes || "", rows: checkRows(r) })) };
    });

  tool("battery_check_create", "שליחת בדיקת טעינה לנהגים",
    "שולח בדיקת טעינה: טבלת רכבים (כותרות + שורות של תאים, שאחד מהם הוא מספר הרישוי) מתחלקת שווה בשווה בין הנהגים שנבחרו, וכל נהג מקבל התראה — כמו באפליקציה.",
    S({
      drivers: { type: "array", items: { type: "string" }, description: "נהגים: " + ALL_DRIVERS.join(", ") },
      headers: { type: "array", items: { type: "string" }, description: "כותרות העמודות" },
      rows: { type: "array", items: { type: "array", items: { type: "string" } }, description: "שורות — כל שורה היא מערך תאים לפי הכותרות" },
    }, ["drivers", "headers", "rows"]),
    async (a, ctx, w) => {
      const drivers = (a.drivers || []).map((d) => choose(d, ALL_DRIVERS, "נהג"));
      if (!drivers.length) fail("נא לבחור נהג");
      const rows = (a.rows || []).map((r) => ({ cells: (r || []).map((c) => String(c ?? "")), status: "" }));
      if (!rows.length) fail("אין רכבים בטבלה");
      const n = drivers.length, total = rows.length, base = Math.floor(total / n), extra = total % n;
      const batchId = "B" + Date.now();
      const sentBy = await managerName();
      let cursor = 0; const ids = [];
      for (let i = 0; i < n; i++) {
        const count = base + (i < extra ? 1 : 0);
        const subset = rows.slice(cursor, cursor + count);
        cursor += count;
        if (!subset.length) continue;
        const ref = await w.add("battery_assignments", {
          assignedTo: drivers[i], sentBy, status: "pending", headers: (a.headers || []).map(String),
          rowsJson: JSON.stringify(subset), batchId, createdAt: ts(),
        });
        ids.push(ref.id);
        await notifyDriver(w, drivers[i], `🔋 נשלחה אליך בדיקת טעינה חדשה (${subset.length} רכבים). כנס לאפליקציה ענק הרכבים.`);
      }
      return { ok: true, ids, batchId };
    }, { write: true, notifies: true });

  tool("battery_check_fill", "מילוי אחוז סוללה וטווח",
    "ממלא לרכב אחד בבדיקת טעינה את אחוז הסוללה והטווח, כמו הקלדה בטבלה. הרכב מזוהה לפי מספר השורה (rowIndex, מ-0) או לפי מספר רישוי שמופיע בתאים.",
    S({ id: str("מזהה הבדיקה"), rowIndex: num("מספר השורה (מ-0)"), plate: PLATE, battery: str("אחוז סוללה 0–100"), range: str("טווח נסיעה בק״מ") }, ["id", "battery", "range"]),
    async (a, ctx, w) => {
      const d = (await getOne("battery_assignments", a.id)).data();
      const rows = checkRows(d);
      let idx = Number.isInteger(a.rowIndex) ? a.rowIndex : -1;
      if (idx < 0 && a.plate) idx = rows.findIndex((r) => r.cells.some((c) => digits(c) === digits(a.plate)));
      if (idx < 0 || !rows[idx]) fail("לא נמצאה השורה — שלח rowIndex או מספר רישוי שמופיע בטבלה");
      const b = Math.max(0, Math.min(100, Math.round(Number(a.battery))));
      if (!Number.isFinite(b)) fail("אחוז סוללה לא תקין");
      rows[idx].battery = String(b); rows[idx].range = String(a.range ?? "");
      await w.update("battery_assignments", a.id, { progressJson: JSON.stringify(rows.map((r) => ({ cells: r.cells, battery: r.battery || "", range: r.range || "", status: r.status || "" }))) });
      return { ok: true, rowIndex: idx, cells: rows[idx].cells };
    }, { write: true });

  tool("battery_check_submit", "שליחת בדיקת טעינה שמולאה",
    "מסמן בדיקת טעינה כהושלמה (status done), כמו \"שלח\" של הנהג. חייב להיות לפחות רכב אחד עם אחוז וטווח.",
    S({ id: str("מזהה הבדיקה"), notes: str("הערות") }, ["id"]),
    async (a, ctx, w) => {
      const d = (await getOne("battery_assignments", a.id)).data();
      const rows = checkRows(d);
      if (!rows.some((r) => r.battery !== "" && r.range !== "")) fail("מלא לפחות רכב אחד — אחוז סוללה וטווח נסיעה");
      await w.update("battery_assignments", a.id, {
        status: "done", completedBy: ctx.name, completedAt: ts(),
        resultsJson: JSON.stringify(rows.map((r) => ({ cells: r.cells, battery: r.battery, range: r.range, status: r.status || "" }))),
        notes: String(a.notes || "").trim(),
      });
      return { ok: true };
    }, { write: true });

  tool("charging_task_from_check", "המרת בדיקה למשימת טעינה",
    "ממיר בדיקת טעינה שכל הרכבים בה מולאו למשימת טעינה, כמו \"המר למשימה\": רכבים מתחת ל-100% נכנסים לטעינה, והבדיקה מסומנת כהומרה.",
    S({ id: str("מזהה הבדיקה") }, ["id"]),
    async (a, ctx, w) => {
      const d = (await getOne("battery_assignments", a.id)).data();
      const P = (s) => { try { return s ? JSON.parse(s) : null; } catch (e) { return null; } };
      const lv = P(d.progressJson), fn = P(d.resultsJson);
      const results = (d.status === "done" ? (fn || lv) : (lv || fn)) || [];
      const miss = (v) => v === "" || v === null || v === undefined;
      if (!results.length || results.some((r) => miss(r.battery) || miss(r.range))) fail("לא ניתן להמיר למשימת טעינה עד שכל הרכבים הושלמו.");
      const toCharge = results.filter((r) => { const b = parseInt(r.battery); return isNaN(b) || b < 100; })
        .map((r) => ({ cells: r.cells, battery: r.battery || "", range: r.range || "", charged: false, status: r.status || "" }));
      const full = results.filter((r) => parseInt(r.battery) === 100).map((r) => ({ cells: r.cells, battery: r.battery || "", range: r.range || "", status: r.status || "" }));
      if (!toCharge.length) fail("כל הרכבים בטעינה מלאה");
      const ref = await w.add("charging_tasks", {
        createdBy: ctx.name, createdAt: ts(), status: "active", headers: d.headers || [],
        carsJson: JSON.stringify(toCharge), fullBatteryCarsJson: JSON.stringify(full), fromBatteryId: a.id,
      });
      await w.update("battery_assignments", a.id, { converted: true });
      return { ok: true, id: ref.id, toCharge: toCharge.length };
    }, { write: true });

  tool("charging_tasks_list", "משימות טעינה",
    "מציג משימות טעינה (active / done) עם הרכבים שבהן ומה כבר הוטען.",
    S({ status: str("active או done") }),
    async (a) => {
      let rows = (await all("charging_tasks")).filter((r) => r.status !== "deleted");
      if (a.status) rows = rows.filter((r) => r.status === a.status);
      const P = (s) => { try { return s ? JSON.parse(s) : []; } catch (e) { return []; } };
      return { count: rows.length, tasks: rows.sort(byNewest("createdAt")).map((r) => ({ id: r.id, status: r.status, createdAt: r.createdAt, createdBy: r.createdBy, headers: r.headers || [], cars: P(r.carsJson), fullBatteryCars: P(r.fullBatteryCarsJson) })) };
    });

  tool("charging_mark_charged", "סימון רכב כהוטען",
    "מסמן רכב במשימת טעינה כהוטען (100%, והטווח מחושב מחדש), כמו באפליקציה. כשכל הרכבים הוטענו, המשימה עוברת ל-done. הרכב מזוהה לפי carIndex או מספר רישוי.",
    S({ id: str("מזהה משימת הטעינה"), carIndex: num("מספר הרכב ברשימה (מ-0)"), plate: PLATE }, ["id"]),
    async (a, ctx, w) => {
      const d = (await getOne("charging_tasks", a.id)).data();
      const cars = d.carsJson ? JSON.parse(d.carsJson) : [];
      let i = Number.isInteger(a.carIndex) ? a.carIndex : -1;
      if (i < 0 && a.plate) i = cars.findIndex((c) => (c.cells || []).some((x) => digits(x) === digits(a.plate)));
      if (i < 0 || !cars[i]) fail("לא נמצא הרכב במשימה");
      const ob = parseInt(cars[i].battery), orng = parseFloat(cars[i].range);
      const calc = (!isNaN(ob) && ob > 0 && !isNaN(orng)) ? Math.round(orng / ob * 100) : "";
      cars[i].charged = true; cars[i].battery = "100"; cars[i].range = calc !== "" ? String(calc) : (cars[i].range || "");
      const allCharged = cars.every((c) => c.charged);
      await w.update("charging_tasks", a.id, { carsJson: JSON.stringify(cars), status: allCharged ? "done" : "active" });
      return { ok: true, carIndex: i, allCharged };
    }, { write: true });

  /* ─────────────── רכבים לאיסוף ─────────────── */
  function pickupOut(c) {
    const { doc, docMime, ...rest } = c;
    return { ...rest, hasOwnershipDoc: !!doc || !!c.hasDoc };
  }
  tool("pickup_list", "רכבים לאיסוף",
    "מציג את רשימת הרכבים לאיסוף. אפשר לסנן לפי נהג משויך (או \"ללא\"), עיר, מקור (חברה), טקסט חופשי או מספר רישוי.",
    S({ assignedDriver: str("נהג, \"גרר\", או \"ללא\" לרכבים שלא נשלחו"), city: str("עיר"), source: str("מקור / חברה"), text: str("חיפוש חופשי"), plate: PLATE, limit: num("כמה להחזיר") }),
    async (a) => {
      let rows = await all("pickup_cars");
      if (a.assignedDriver) rows = rows.filter((c) => (a.assignedDriver === "ללא" ? !c.assignedDriver : c.assignedDriver === a.assignedDriver));
      if (a.city) rows = rows.filter((c) => normCityName(c.city).includes(normCityName(a.city)));
      if (a.source) rows = rows.filter((c) => String(c.source || "").includes(a.source));
      rows = rows.filter((c) => (!a.plate || digits(c.plate) === digits(a.plate)) && hasText({ ...c, doc: null }, a.text));
      rows.sort((x, y) => (x.sortIndex ?? 1e15) - (y.sortIndex ?? 1e15) || millis(x.createdAt) - millis(y.createdAt));
      return { count: rows.length, cars: rows.slice(0, lim(a.limit, 100)).map(pickupOut) };
    });

  tool("pickup_get", "פרטי רכב לאיסוף", "מחזיר רכב אחד מרשימת האיסוף (בלי קובץ אישור הבעלות עצמו).", S({ id: str("מזהה") }, ["id"]),
    async ({ id }) => pickupOut(docOut(await getOne("pickup_cars", id))));

  const PICKUP_FIELDS = ["plate", "type", "year", "color", "km", "test", "contact", "city", "address", "note", "source"];
  tool("pickup_create", "הוספת רכב לאיסוף",
    "מוסיף רכב לרשימת האיסוף, כמו הטופס באפליקציה. אם לא נשלחו סוג, שנה, צבע או טסט — הם נמשכים ממשרד התחבורה. אישור בעלות מצרפים באפליקציה.",
    S({ plate: PLATE, type: str("יצרן ודגם"), year: str("שנה"), color: str("צבע"), km: str("קילומטראז׳"), test: str("תוקף טסט dd/mm/yyyy"), contact: str("איש קשר וטלפון"), city: str("עיר"), address: str("כתובת"), note: str("הערה"), source: str("מקור / חברה") }, ["plate"]),
    async (a, ctx, w) => {
      const plate = String(a.plate || "").trim();
      if (!plate) fail("נא להזין לוחית רישוי");
      const data = {};
      for (const k of PICKUP_FIELDS) data[k] = String(a[k] ?? "").trim();
      data.contact = dedupContacts(data.contact);
      if (!data.type || !data.year || !data.color || !data.test) {
        const rec = await plateLookup(plate);
        if (rec) {
          if (!data.type) data.type = [rec.maker, rec.model].filter(Boolean).join(" ");
          if (!data.year) data.year = rec.year;
          if (!data.color) data.color = rec.color;
          if (!data.test) data.test = testDateFmt(rec);
        }
      }
      const ref = await w.add("pickup_cars", { ...data, doc: null, docMime: null, docName: null, createdBy: ctx.name, createdAt: ts() });
      return { ok: true, id: ref.id, car: data };
    }, { write: true });

  tool("pickup_update", "עריכת רכב לאיסוף",
    "מעדכן פרטים של רכב ברשימת האיסוף (רק השדות שנשלחו). אישור הבעלות לא משתנה.",
    S({ id: str("מזהה"), plate: PLATE, type: str("יצרן ודגם"), year: str("שנה"), color: str("צבע"), km: str("קילומטראז׳"), test: str("טסט"), contact: str("איש קשר"), city: str("עיר"), address: str("כתובת"), note: str("הערה"), source: str("מקור") }, ["id"]),
    async (a, ctx, w) => {
      const patch = {};
      for (const k of PICKUP_FIELDS) if (a[k] !== undefined) patch[k] = String(a[k]).trim();
      if ("contact" in patch) patch.contact = dedupContacts(patch.contact);
      if ("plate" in patch && !patch.plate) fail("נא להזין לוחית רישוי");
      if (!Object.keys(patch).length) fail("לא נשלח שום שינוי");
      await w.update("pickup_cars", a.id, patch);
      return { ok: true, changed: Object.keys(patch) };
    }, { write: true });

  async function frontIndex(count) {
    const idx = (await all("pickup_cars")).map((c) => c.sortIndex).filter((n) => typeof n === "number");
    return idx.length ? Math.min(...idx) - (count || 1) : null;
  }
  tool("pickup_assign", "שליחת רכבים לנהג איסוף",
    `משייך רכב אחד או כמה לנהג איסוף או לגרר, כמו "שלח לנהג": הרכבים עוברים לראש הרשימה והנהג מקבל התראה (לגרר אין התראה). driver ריק מבטל את השליחה. נהגים: ${PICKUP_DRIVERS.join(", ")}, ${TOW_NAME}. רכב בודד חייב אישור העברת בעלות, חוץ ממקור יורודרייב.`,
    S({ ids: { type: "array", items: { type: "string" }, description: "מזהי הרכבים" }, driver: str("שם הנהג, \"גרר\", או ריק לביטול") }, ["ids", "driver"]),
    async (a, ctx, w) => {
      const ids = [...new Set(a.ids || [])];
      if (!ids.length) fail("לא נבחרו רכבים");
      const driver = String(a.driver || "");
      if (!driver) {
        for (const id of ids) await w.update("pickup_cars", id, { assignedDriver: "" });
        return { ok: true, cleared: ids.length };
      }
      choose(driver, [...PICKUP_DRIVERS, TOW_NAME], "נהג");
      const cars = await Promise.all(ids.map(async (id) => ({ id, ...(await getOne("pickup_cars", id)).data() })));
      if (cars.length === 1 && !cars[0].doc && cars[0].source !== "יורודרייב") fail("לרכב אין אישור העברת בעלות — יש לצרף אותו באפליקציה לפני השליחה");
      let front = await frontIndex(ids.length);
      for (const c of cars) {
        const data = { assignedDriver: driver };
        if (front !== null) data.sortIndex = front++;
        await w.update("pickup_cars", c.id, data);
      }
      if (driver !== TOW_NAME) {
        if (cars.length === 1) {
          const c = cars[0], desc = [c.type, c.city].filter(Boolean).join(" · ");
          await notifyDriver(w, driver, `🚙 יש לך רכב ממתין לאיסוף — ${c.plate || ""}${desc ? " · " + desc : ""}. כנס לאפליקציה לפרטים.`);
        } else {
          await notifyDriver(w, driver, `🚙 הוקצו לך ${cars.length} רכבים לאיסוף. כנס לאפליקציה לפרטים.`);
        }
      }
      return { ok: true, sent: cars.length, driver };
    }, { write: true, notifies: true });

  tool("pickup_collect", "רישום איסוף והעברה לארכיון",
    "מסמן שרכב נאסף ומעביר אותו לארכיון האיסוף, בדיוק כמו \"נאסף\" באפליקציה: אישור הבעלות נשמר בנפרד (pickup_docs), הרכב יורד מהרשימה, ובחברת כלמוביל נשלחת הודעה למשה.",
    S({ ids: { type: "array", items: { type: "string" }, description: "מזהי הרכבים" }, collectedByText: str("על ידי מי נאסף הרכב") }, ["ids", "collectedByText"]),
    async (a, ctx, w) => {
      const by = String(a.collectedByText || "").trim();
      if (!by) fail("נא להזין על ידי מי נאסף הרכב");
      const ids = [...new Set(a.ids || [])];
      if (!ids.length) fail("לא נבחרו רכבים");
      const out = [];
      for (const id of ids) {
        const car = { id, ...(await getOne("pickup_cars", id)).data() };
        const { id: _i, doc: docData, docMime, docName, ...light } = car;
        const ref = await w.add("pickup_archive", { ...light, hasDoc: !!docData, collectedAt: ts(), collectedBy: ctx.name, collectedByText: by });
        if (docData) {
          try { await w.set("pickup_docs", ref.id, { doc: docData, docMime: docMime || null, docName: docName || null }); }
          catch (e) { await w.update("pickup_archive", ref.id, { hasDoc: false, docLost: true }); }
        }
        await w.removeAfterArchive("pickup_cars", id);
        if ((car.source || "") === NOTIFY_COLLECTED_SOURCE) {
          const { contacts } = await notifyCfg();
          const chatId = contacts["משה"]?.telegramId;
          if (chatId) {
            const lines = [
              car.source ? `✅ רכב נאסף · ${car.source}` : "✅ רכב נאסף",
              `🚗 ${car.plate || ""} ${[car.type, car.year].filter(Boolean).join(" · ")}`.trim(),
              [car.address, car.city].filter(Boolean).join(", "),
              by ? `👤 נאסף ע״י: ${by}` : "",
              ctx.name !== by ? `📲 דווח ע״י: ${ctx.name}` : "",
            ].filter(Boolean);
            const okT = await telegramSend(chatId, lines.join("\n"));
            w.note({ to: "משה", message: lines.join("\n"), channel: "telegram", telegram: okT });
          }
        }
        out.push({ id, archiveId: ref.id, plate: car.plate });
      }
      return { ok: true, collected: out };
    }, { write: true, notifies: true });

  tool("pickup_archive_list", "ארכיון האיסוף", "רכבים שנאספו, מהאחרון לראשון. אפשר לחפש לפי לוחית או טקסט.",
    S({ plate: PLATE, text: str("חיפוש חופשי"), limit: num("כמה להחזיר") }),
    async (a) => {
      const rows = (await all("pickup_archive")).filter((c) => (!a.plate || digits(c.plate) === digits(a.plate)) && hasText({ ...c, doc: null }, a.text)).sort(byNewest("collectedAt"));
      return { count: rows.length, cars: rows.slice(0, lim(a.limit)).map(pickupOut) };
    });

  tool("pickup_restore", "החזרת רכב מהארכיון לאיסוף",
    "מחזיר רכב מארכיון האיסוף לרשימת הרכבים לאיסוף, כמו \"החזרה לאיסוף\": פרטי האיסוף והשיוך יורדים, ואישור הבעלות חוזר אל הרכב.",
    S({ archiveId: str("מזהה הרכב בארכיון") }, ["archiveId"]),
    async (a, ctx, w) => {
      const car = { id: a.archiveId, ...(await getOne("pickup_archive", a.archiveId)).data() };
      let docPart = {}, docRead = false;
      try {
        const ds = await db.collection("pickup_docs").doc(a.archiveId).get();
        docRead = true;
        if (ds.exists && ds.data().doc) docPart = { doc: ds.data().doc, docMime: ds.data().docMime || null, docName: ds.data().docName || null };
      } catch (e) {}
      const DROP = new Set(["id", "collectedAt", "collectedBy", "collectedByText", "hasDoc", "docLost", "assignedDriver", "sortIndex", "pinned", "createdAt", "createdBy", "doc", "docMime", "docName"]);
      const kept = Object.fromEntries(Object.entries(car).filter(([k]) => !DROP.has(k)));
      const inline = car.doc ? { doc: car.doc, docMime: car.docMime || null, docName: car.docName || null } : null;
      const finalDoc = docPart.doc ? docPart : (inline || { doc: null, docMime: null, docName: null });
      const ref = await w.add("pickup_cars", { ...kept, ...finalDoc, createdBy: ctx.name, createdAt: ts() });
      await w.removeAfterArchive("pickup_archive", a.archiveId);
      if (docRead) await w.removeAfterArchive("pickup_docs", a.archiveId);
      const lostDoc = !finalDoc.doc && (car.hasDoc === true || car.docLost === true || !docRead);
      return { ok: true, id: ref.id, warning: lostDoc ? "הרכב הוחזר, אבל אישור הבעלות לא נמצא — יש לצרף אותו מחדש" : undefined };
    }, { write: true });

  tool("pickup_contacts_list", "אנשי קשר לאיסוף", "רשימת אנשי הקשר של מודול האיסוף.", S({}),
    async () => ({ contacts: await all("pickup_contacts") }));

  tool("pickup_contact_add", "הוספת איש קשר לאיסוף", "מוסיף איש קשר (שם וטלפון) לרשימת אנשי הקשר של האיסוף.",
    S({ name: str("שם"), phone: str("טלפון") }, ["name", "phone"]),
    async (a, ctx, w) => {
      const name = String(a.name || "").trim(), phone = String(a.phone || "").trim();
      if (!name || !phone) fail("נא להזין שם וטלפון");
      const ref = await w.add("pickup_contacts", { name, phone, createdBy: ctx.name, createdAt: ts() });
      return { ok: true, id: ref.id };
    }, { write: true });

  tool("pickup_doc_info", "אישור בעלות של רכב שנאסף", "בודק אם נשמר אישור העברת בעלות לרכב בארכיון האיסוף (שם הקובץ וסוגו, בלי התוכן).",
    S({ archiveId: str("מזהה הרכב בארכיון") }, ["archiveId"]),
    async ({ archiveId }) => {
      const s = await db.collection("pickup_docs").doc(String(archiveId)).get();
      if (!s.exists || !s.data().doc) return { exists: false };
      const d = s.data();
      return { exists: true, docName: d.docName || "", docMime: d.docMime || "", sizeKb: Math.round(String(d.doc).length * 0.75 / 1024) };
    });

  /* ─────────────── יומן ותזכורות ───────────────
     כמו מסך היומן באפליקציה (submitCalEvent): מסמך ב-calendar_events עם
     title, date (YYYY-MM-DD), startTime (HH:MM), notes, repeat ותזכורות.
     reminderTo הוא רשימת שמות עובדים. את התזכורת עצמה שולחת הפונקציה
     checkReminders בשרת (טלגרם, לפי telegramId של השם ב-config/driver_contacts),
     והסנכרון ליומן גוגל רץ מעצמו על כל שינוי במסמך — בדיוק כמו אירוע מהאפליקציה.
     באפליקציה אין ארכיון ליומן (יש מחיקה); כאן במקום מחיקה האירוע מועתק
     ל-calendar_events_archive ויורד מהיומן. */
  const CAL_REPEAT = ["none", "daily", "weekly", "monthly"];
  const CAL_REMINDER_MIN = [0, 5, 10, 15, 30, 60, 120, 1440];
  const CAL_REMINDER_TXT = "0 = בעת האירוע, 5, 10, 15, 30 דקות, 60 = שעה, 120 = שעתיים, 1440 = יום לפני";
  const ilToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Jerusalem", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const ymdOk = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) && !isNaN(Date.parse(`${s}T00:00:00Z`));
  const ymdAdd = (s, n) => { const d = new Date(`${s}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
  // _normalizeTime שבאפליקציה: "845" → "08:45", "8" → "08:00"
  function normTime(raw) {
    if (raw == null || raw === "") return "";
    const s = String(raw).trim();
    const colon = s.match(/^(\d{1,2})[:.](\d{1,2})$/);
    let h, m;
    if (colon) { h = +colon[1]; m = +colon[2]; } else {
      const d = s.replace(/\D/g, "");
      if (!d) return "";
      if (d.length <= 2) { h = +d; m = 0; } else if (d.length === 3) { h = +d.slice(0, 1); m = +d.slice(1); }
      else if (d.length === 4) { h = +d.slice(0, 2); m = +d.slice(2); } else return "";
    }
    if (h > 23 || m > 59) return "";
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  }
  // _calOccursOn שבאפליקציה
  function calOccursOn(e, ds) {
    if (!e.date || ds < e.date) return false;
    const rep = e.repeat || "none";
    if (rep === "none" || ds === e.date) return ds === e.date;
    const a = new Date(`${e.date}T00:00:00Z`), b = new Date(`${ds}T00:00:00Z`);
    if (rep === "daily") return true;
    if (rep === "weekly") return a.getUTCDay() === b.getUTCDay();
    if (rep === "monthly") return a.getUTCDate() === b.getUTCDate();
    return false;
  }
  // עובדים פעילים: רק שם, uid ותפקיד — בלי טלפון או סיסמה
  async function activeUsers() {
    const { contacts } = await notifyCfg();
    return (await db.collection("users").get()).docs
      .map((d) => ({ uid: d.id, ...d.data() }))
      .filter((u) => u.name && !u.disabled && u.role !== "mcp")
      .map((u) => ({ uid: u.uid, name: u.name, role: u.role || "", telegram: !!contacts[u.name]?.telegramId }));
  }
  // מקבלי תזכורת לפי שם או uid → שמות, כמו reminderTo באפליקציה
  async function resolveRecipients(list) {
    if (list == null) return null;
    if (!Array.isArray(list)) fail("reminderTo צריך להיות רשימה");
    const users = await activeUsers();
    const out = [];
    for (const raw of list) {
      const v = String(raw || "").trim();
      if (!v) continue;
      const u = users.find((x) => x.uid === v || x.name === v);
      if (!u) fail(`העובד "${v}" לא נמצא. אפשרויות: ${users.map((x) => x.name).join(", ")}`);
      if (!out.includes(u.name)) out.push(u.name);
    }
    return out;
  }
  function reminderMin(v, label) {
    if (v === undefined) return undefined;
    if (v === null || v === "") return null;
    const n = Number(v);
    if (!CAL_REMINDER_MIN.includes(n)) fail(`${label} לא תקינה. אפשרויות (דקות לפני): ${CAL_REMINDER_TXT}`);
    return n;
  }
  // "שעת תזכורת" → דקות לפני האירוע, רק אם זו אחת האפשרויות שבאפליקציה
  function minutesFromTime(at, date, startTime, label) {
    if (at === undefined || at === null || at === "") return undefined;
    if (!startTime) fail(`כדי לקבוע ${label} לפי שעה צריך שעת אירוע`);
    const s = String(at).trim();
    const m = s.match(/^(?:(\d{4}-\d{2}-\d{2})[ T])?(.+)$/);
    const t = normTime(m[2]);
    if (!t) fail(`${label}: שעה לא תקינה`);
    const when = Date.parse(`${m[1] || date}T${t}:00Z`), ev = Date.parse(`${date}T${startTime}:00Z`);
    const diff = Math.round((ev - when) / 60000);
    if (!CAL_REMINDER_MIN.includes(diff)) fail(`${label}: באפליקציה אפשר לקבוע תזכורת רק באחת האפשרויות (דקות לפני האירוע): ${CAL_REMINDER_TXT}. השעה שביקשת היא ${diff} דקות לפני.`);
    return diff;
  }
  function withPlate(title, plate) {
    const p = digits(plate);
    return p && !digits(title).includes(p) ? `${title} · ${p}` : title;
  }
  function calOut(e, extra) {
    return {
      id: e.id, title: e.title || "", date: e.date || "", startTime: e.startTime || "", notes: e.notes || "",
      repeat: e.repeat || "none", plate: e.plate || "",
      reminderMinutes: e.reminderMinutes ?? null, reminderMinutes2: e.reminderMinutes2 ?? null, reminderTo: Array.isArray(e.reminderTo) ? e.reminderTo : [],
      fromGoogle: e.syncedFrom === "google", ...(extra || {}),
    };
  }
  // אותן בדיקות כמו submitCalEvent, ואז אותו מבנה מסמך
  function calFields(f) {
    if (!f.title) fail("נא להזין כותרת");
    if (!ymdOk(f.date)) fail("נא לבחור תאריך בפורמט YYYY-MM-DD");
    if (f.reminderMinutes === null) f.reminderMinutes2 = null;
    if (f.reminderMinutes2 !== null && f.reminderMinutes2 === f.reminderMinutes) fail("התזכורת השנייה זהה לראשונה");
    if (f.reminderMinutes !== null && !f.reminderTo.length) fail("נא לבחור למי לשלוח את התזכורת");
    return {
      title: f.title, date: f.date, startTime: f.startTime, endTime: "", notes: f.notes, repeat: f.repeat,
      reminderMinutes: f.reminderMinutes, reminderMinutes2: f.reminderMinutes2, reminderTo: f.reminderTo, reminderSent: false,
    };
  }
  async function noTelegram(names) {
    const { contacts } = await notifyCfg();
    return names.filter((n) => !contacts[n]?.telegramId);
  }

  tool("users_list", "רשימת עובדים",
    "מחזיר את העובדים הפעילים (שם, uid ותפקיד) לבחירת מקבלי תזכורת ביומן. telegram=true אומר שלעובד יש חיבור טלגרם, ורק כך התזכורת מגיעה אליו בפועל.",
    S({}),
    async () => { const users = await activeUsers(); return { count: users.length, users }; });

  tool("calendar_events_list", "אירועים ביומן",
    "מציג את אירועי היומן בטווח תאריכים (YYYY-MM-DD, שעון ישראל). אירוע חוזר (יומי / שבועי / חודשי) מופיע בכל יום שבו הוא חל, כמו ביומן באפליקציה. ברירת מחדל: היום ושבעה ימים קדימה. טווח מקסימלי 93 יום.",
    S({ from: str("מתאריך YYYY-MM-DD"), to: str("עד תאריך YYYY-MM-DD (כולל)"), text: str("חיפוש חופשי"), plate: PLATE }),
    async (a) => {
      const from = a.from || ilToday();
      const to = a.to || ymdAdd(from, 7);
      if (!ymdOk(from) || !ymdOk(to)) fail("תאריך לא תקין, צריך YYYY-MM-DD");
      if (to < from) fail("תאריך הסיום לפני תאריך ההתחלה");
      if (to > ymdAdd(from, 92)) fail("טווח ארוך מדי (עד 93 יום)");
      const evs = (await all("calendar_events")).filter((e) => hasText(e, a.text) && plateIn(e, a.plate));
      const rows = [];
      for (let ds = from; ds <= to; ds = ymdAdd(ds, 1)) {
        for (const e of evs) if (calOccursOn(e, ds)) rows.push(calOut(e, { occursOn: ds }));
      }
      rows.sort((x, y) => (x.occursOn + (x.startTime || "99")).localeCompare(y.occursOn + (y.startTime || "99")));
      return { from, to, count: rows.length, events: rows.slice(0, 300) };
    });

  const CAL_SCHEMA = {
    title: str("כותרת"), date: str("תאריך YYYY-MM-DD (שעון ישראל)"), startTime: str("שעה HH:MM (שעון ישראל, לא חובה)"),
    notes: str("תיאור"), plate: PLATE, repeat: str("none (ברירת מחדל), daily, weekly או monthly"),
    reminderTo: { type: "array", items: { type: "string" }, description: "מי מקבל את התזכורת: שמות או uid מתוך users_list" },
    reminderMinutes: num(`תזכורת ראשונה, דקות לפני האירוע: ${CAL_REMINDER_TXT}. null לביטול`),
    reminderTime: str("במקום reminderMinutes: שעת התזכורת HH:MM (או YYYY-MM-DD HH:MM) — חייבת להתאים לאחת האפשרויות"),
    reminderMinutes2: num("תזכורת שנייה (לא חובה), אותן אפשרויות. null לביטול"),
    reminderTime2: str("במקום reminderMinutes2: שעת התזכורת השנייה"),
  };

  tool("calendar_event_create", "יצירת אירוע ביומן",
    `יוצר אירוע ביומן בדיוק כמו "משימה חדשה" ביומן של האפליקציה. אפשר לצרף מספר רישוי (נשמר באירוע ומתווסף לכותרת). תזכורת נשלחת בטלגרם לעובדים שב-reminderTo בזמן שנקבע, על ידי אותו מנגנון של האפליקציה, ונכנסת גם ליומן גוגל. ${"שעות לפי שעון ישראל."}`,
    S(CAL_SCHEMA, ["title", "date"]),
    async (a, ctx, w) => {
      const startTime = normTime(a.startTime);
      if (a.startTime && !startTime) fail("שעה לא תקינה");
      const date = String(a.date || "").trim();
      let r1 = reminderMin(a.reminderMinutes, "תזכורת ראשונה"); const t1 = minutesFromTime(a.reminderTime, date, startTime, "שעת תזכורת");
      if (t1 !== undefined) r1 = t1;
      let r2 = reminderMin(a.reminderMinutes2, "תזכורת שנייה"); const t2 = minutesFromTime(a.reminderTime2, date, startTime, "שעת תזכורת שנייה");
      if (t2 !== undefined) r2 = t2;
      const plate = digits(a.plate);
      const data = calFields({
        title: withPlate(String(a.title || "").trim(), plate), date, startTime, notes: String(a.notes || "").trim(),
        repeat: choose(a.repeat || "none", CAL_REPEAT, "חזרה"),
        reminderMinutes: r1 ?? null, reminderMinutes2: r2 ?? null, reminderTo: (await resolveRecipients(a.reminderTo)) || [],
      });
      if (plate) data.plate = plate;
      const ref = await w.add("calendar_events", { ...data, createdAt: ts() });
      const missing = data.reminderMinutes !== null ? await noTelegram(data.reminderTo) : [];
      return { ok: true, id: ref.id, event: calOut({ id: ref.id, ...data }), ...(missing.length ? { warning: `אין חיבור טלגרם ל: ${missing.join(", ")} — התזכורת לא תגיע אליהם` } : {}) };
    }, { write: true, notifies: true });

  tool("calendar_event_update", "עריכת אירוע ביומן",
    "משנה אירוע קיים, כמו \"עריכת משימה\" ביומן: שעה, תאריך, כותרת, תיאור, חזרה, תזכורות או מקבלי התזכורת. שדה שלא נשלח נשאר כמו שהוא. כמו באפליקציה, כל עריכה פותחת מחדש את שליחת התזכורת.",
    S({ id: str("מזהה האירוע"), ...CAL_SCHEMA }, ["id"]),
    async (a, ctx, w) => {
      const s = await getOne("calendar_events", a.id);
      const e = s.data();
      const date = a.date !== undefined ? String(a.date).trim() : (e.date || "");
      let startTime = e.startTime || "";
      if (a.startTime !== undefined) { startTime = normTime(a.startTime); if (a.startTime && !startTime) fail("שעה לא תקינה"); }
      let r1 = reminderMin(a.reminderMinutes, "תזכורת ראשונה"); const t1 = minutesFromTime(a.reminderTime, date, startTime, "שעת תזכורת");
      if (t1 !== undefined) r1 = t1;
      let r2 = reminderMin(a.reminderMinutes2, "תזכורת שנייה"); const t2 = minutesFromTime(a.reminderTime2, date, startTime, "שעת תזכורת שנייה");
      if (t2 !== undefined) r2 = t2;
      const plate = a.plate !== undefined ? digits(a.plate) : (e.plate || "");
      const to = await resolveRecipients(a.reminderTo);
      const data = calFields({
        title: withPlate(a.title !== undefined ? String(a.title).trim() : (e.title || ""), a.plate !== undefined ? plate : ""),
        date, startTime, notes: a.notes !== undefined ? String(a.notes).trim() : (e.notes || ""),
        repeat: choose(a.repeat !== undefined ? a.repeat : (e.repeat || "none"), CAL_REPEAT, "חזרה"),
        reminderMinutes: r1 !== undefined ? r1 : (e.reminderMinutes ?? null),
        reminderMinutes2: r2 !== undefined ? r2 : (e.reminderMinutes2 ?? null),
        reminderTo: to || (Array.isArray(e.reminderTo) ? e.reminderTo : []),
      });
      if (a.plate !== undefined) data.plate = plate;
      await w.update("calendar_events", a.id, data);
      const missing = data.reminderMinutes !== null ? await noTelegram(data.reminderTo) : [];
      return { ok: true, id: a.id, event: calOut({ ...e, id: a.id, ...data }), ...(missing.length ? { warning: `אין חיבור טלגרם ל: ${missing.join(", ")} — התזכורת לא תגיע אליהם` } : {}) };
    }, { write: true, notifies: true });

  tool("calendar_event_archive", "העברת אירוע לארכיון",
    "מוריד אירוע מהיומן ומעביר אותו לארכיון היומן (calendar_events_archive). אין מחיקה: העותק המלא נשמר בארכיון וביומן mcp_log. כמו הסרה באפליקציה, האירוע יורד גם מיומן גוגל ותזכורות שלו לא יישלחו.",
    S({ id: str("מזהה האירוע") }, ["id"]),
    async (a, ctx, w) => {
      const s = await getOne("calendar_events", a.id);
      await w.set("calendar_events_archive", a.id, { ...s.data(), archivedAt: ts(), archivedBy: ctx.name });
      await w.removeAfterArchive("calendar_events", a.id);
      return { ok: true, id: a.id, archived: true };
    }, { write: true });

  /* ─────────────── מגרש (קריאה בלבד) ─────────────── */
  tool("yard_find", "איפה הרכב במגרש", "מחפש מספר רישוי (או טקסט) בטבלת המגרש הנוכחית, ומחזיר באיזה תא הוא רשום. קריאה בלבד.",
    S({ query: str("מספר רישוי או טקסט") }, ["query"]),
    async ({ query }) => {
      const y = await db.collection("yard").doc("current").get();
      if (!y.exists) return { found: [] };
      const q = String(query || "").trim(), qd = digits(q);
      const found = Object.entries(y.data().data || {}).filter(([, v]) => v && (qd.length >= 4 ? digits(v).includes(qd) : String(v).includes(q)))
        .map(([cell, value]) => ({ cell, value }));
      return { found };
    });

  let _mgrName = { at: 0, name: MANAGER_NAME };
  async function managerName() {
    if (Date.now() - _mgrName.at < 600000) return _mgrName.name;
    try {
      const s = await db.collection("users").where("role", "==", "manager").limit(1).get();
      _mgrName = { at: Date.now(), name: s.empty ? MANAGER_NAME : (s.docs[0].data().name || MANAGER_NAME) };
    } catch (e) { _mgrName = { at: Date.now(), name: MANAGER_NAME }; }
    return _mgrName.name;
  }

  const toolMap = Object.fromEntries(tools.map((t) => [t.name, t]));

  /* ═══════════════════════ OAuth ═══════════════════════ */
  function baseUrl(req) {
    const host = String(req.get("x-forwarded-host") || req.get("host") || "").split(",")[0].trim();
    return `https://${host}`;
  }
  const isAllowedRedirect = (u) => {
    try {
      const x = new URL(u);
      if (x.protocol === "http:") return x.hostname === "localhost" || x.hostname === "127.0.0.1";
      if (x.protocol !== "https:") return false;
      return ["claude.ai", "claude.com", "anthropic.com"].some((d) => x.hostname === d || x.hostname.endsWith("." + d))
        || x.hostname === "localhost" || x.hostname === "127.0.0.1";
    } catch (e) { return false; }
  };
  const asMeta = (base) => ({
    issuer: base,
    authorization_endpoint: `${base}/authorize`,
    token_endpoint: `${base}/token`,
    registration_endpoint: `${base}/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    scopes_supported: ["ops"],
  });
  const prMeta = (base) => ({
    resource: `${base}/mcp`, authorization_servers: [base], bearer_methods_supported: ["header"],
    scopes_supported: ["ops"], resource_name: "ענק הרכבים — תפעול",
  });

  async function userAllowed(uid) {
    const s = await db.collection("users").doc(uid).get();
    if (!s.exists) return null;
    const u = s.data();
    if (u.mcpAccess !== true || u.disabled) return null;
    return { uid, name: u.name || "Claude" };
  }

  async function signIn(phone, password) {
    const email = `${digits(phone)}@anak.local`;
    const r = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${WEB_API_KEY}`, {
      method: "POST", headers: { "Content-Type": "application/json", Referer: APP_REFERER },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.localId) {
      const code = j?.error?.message || "";
      if (/TOO_MANY_ATTEMPTS/.test(code)) fail("יותר מדי ניסיונות. נסה שוב בעוד כמה דקות.");
      if (/USER_DISABLED/.test(code)) fail("המשתמש מנותק.");
      if (/INVALID_LOGIN_CREDENTIALS|INVALID_PASSWORD|EMAIL_NOT_FOUND|INVALID_EMAIL|MISSING_PASSWORD/.test(code)) fail("טלפון או סיסמה שגויים.");
      console.error("mcp sign-in failed", r.status, code);
      fail("הכניסה נכשלה בגלל תקלה בשרת. נסה שוב בעוד רגע.");
    }
    return j.localId;
  }

  function loginPage(res, p, client, error) {
    const hidden = ["client_id", "redirect_uri", "state", "code_challenge", "code_challenge_method", "scope", "resource"]
      .map((k) => `<input type="hidden" name="${k}" value="${esc(p[k] || "")}">`).join("");
    let host = "", origin = ""; try { const u = new URL(p.redirect_uri); host = u.hostname; origin = u.origin; } catch (e) {}
    const nonce = rnd(16);
    res.set("Content-Type", "text/html; charset=utf-8");
    res.set("Cache-Control", "no-store");
    res.set("X-Frame-Options", "DENY");
    /* form-action חל גם על ההפניה שאחרי השליחה. אם כתובת החזרה של Claude לא
       מופיעה כאן, הדפדפן חוסם את החזרה בשקט — הכפתור "לא עושה כלום". */
    res.set("Content-Security-Policy", `default-src 'none'; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; form-action 'self' ${origin}; frame-ancestors 'none'`);
    res.status(error ? 401 : 200).send(`<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>חיבור לאפליקציית התפעול</title><style>
body{font-family:system-ui,-apple-system,Segoe UI,Arial,sans-serif;background:#f1f5f9;color:#0f172a;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}
.c{background:#fff;border-radius:16px;box-shadow:0 8px 30px rgba(0,0,0,.08);padding:26px;max-width:380px;width:100%}
h1{font-size:20px;margin:0 0 6px}p{color:#475569;font-size:14px;line-height:1.5;margin:0 0 14px}
label{display:block;font-weight:700;font-size:14px;margin:12px 0 6px}input[type=tel],input[type=password]{width:100%;box-sizing:border-box;border:2px solid #cbd5e1;border-radius:10px;padding:11px;font-size:16px;direction:ltr;text-align:right}
button{width:100%;margin-top:18px;background:#0f172a;color:#fff;border:0;border-radius:10px;padding:13px;font-size:16px;font-weight:800;cursor:pointer}
.e{background:#fee2e2;color:#991b1b;border-radius:10px;padding:10px;font-weight:700;font-size:14px;margin:8px 0}.w{text-align:center;color:#475569;font-weight:700;margin-top:10px}[hidden]{display:none!important}.s{font-size:12.5px;color:#64748b;margin-top:14px}
</style></head><body><form class="c" method="post" action="/authorize">
<h1>🔐 חיבור לאפליקציית התפעול</h1>
<p><b>${esc(client.client_name || "Claude")}</b> מבקש גישה למשימות, מצברים, איסוף, נסיעות מבחן ובורות.</p>
${error ? `<div class="e">${esc(error)}</div>` : ""}
<label for="ph">טלפון</label><input id="ph" type="tel" name="phone" autocomplete="username" value="${esc(p.phone || "")}" required>
<label for="pw">סיסמה</label><input id="pw" type="password" name="password" autocomplete="current-password" required>
${hidden}<button type="submit" id="go">כניסה ואישור</button>
<div class="w" id="wait" hidden>⏳ מתחבר…</div>
<div class="e" id="slow" hidden>החזרה ל-Claude לא הושלמה. סגור את החלון ונסה להתחבר שוב. אם זה חוזר, צלם את המסך ושלח למנהל המערכת.</div>
<div class="s">אחרי הכניסה החיבור יחזור אל: <b dir="ltr">${esc(host)}</b></div>
</form><script nonce="${nonce}">
document.querySelector("form").addEventListener("submit", function (ev) {
  var b = document.getElementById("go");
  if (b.disabled) { ev.preventDefault(); return; }
  b.disabled = true; b.style.opacity = ".6";
  document.getElementById("wait").hidden = false;
  document.getElementById("slow").hidden = true;
  setTimeout(function () {
    b.disabled = false; b.style.opacity = "";
    document.getElementById("wait").hidden = true;
    document.getElementById("slow").hidden = false;
  }, 15000);
});
</script></body></html>`);
  }

  async function loadClient(id) {
    if (!id) return null;
    const s = await db.collection("mcp_oauth_clients").doc(String(id)).get();
    return s.exists ? s.data() : null;
  }

  async function issueTokens(uid, clientId, scope, resource) {
    const access = rnd(32), refresh = rnd(32);
    const now = Date.now();
    await Promise.all([
      db.collection("mcp_oauth_tokens").doc(sha(access)).set({ type: "access", uid, clientId, scope, resource, exp: new Date(now + ACCESS_TTL * 1000), createdAt: new Date(now) }),
      db.collection("mcp_oauth_tokens").doc(sha(refresh)).set({ type: "refresh", uid, clientId, scope, resource, exp: new Date(now + REFRESH_TTL * 1000), createdAt: new Date(now) }),
    ]);
    return { access_token: access, token_type: "Bearer", expires_in: ACCESS_TTL, refresh_token: refresh, scope: scope || "ops" };
  }

  function clientAuthOk(client, req) {
    const method = client.token_endpoint_auth_method || "none";
    if (method === "none") return true;
    let secret = req.body?.client_secret || "";
    const h = String(req.get("authorization") || "");
    if (h.startsWith("Basic ")) {
      const dec = Buffer.from(h.slice(6), "base64").toString();
      secret = decodeURIComponent(dec.slice(dec.indexOf(":") + 1));
    }
    return !!secret && sha(secret) === client.secretHash;
  }

  const oerr = (res, code, error, desc) => res.status(code).json({ error, error_description: desc });

  async function handleToken(req, res) {
    res.set("Cache-Control", "no-store");
    const b = req.body || {};
    let clientId = b.client_id;
    const h = String(req.get("authorization") || "");
    if (!clientId && h.startsWith("Basic ")) { const dec = Buffer.from(h.slice(6), "base64").toString(); clientId = decodeURIComponent(dec.slice(0, dec.indexOf(":"))); }
    const client = await loadClient(clientId);
    if (!client) return oerr(res, 401, "invalid_client", "unknown client");
    if (!clientAuthOk(client, req)) return oerr(res, 401, "invalid_client", "bad client credentials");

    if (b.grant_type === "authorization_code") {
      const ref = db.collection("mcp_oauth_codes").doc(sha(b.code || "-"));
      let code;
      try {
        code = await db.runTransaction(async (t) => {
          const s = await t.get(ref);
          if (!s.exists) return null;
          t.delete(ref);                                // קוד חד־פעמי
          return s.data();
        });
      } catch (e) { code = null; }
      if (!code || code.clientId !== clientId) return oerr(res, 400, "invalid_grant", "bad code");
      if (code.exp.toMillis() < Date.now()) return oerr(res, 400, "invalid_grant", "code expired");
      if (b.redirect_uri && b.redirect_uri !== code.redirectUri) return oerr(res, 400, "invalid_grant", "redirect mismatch");
      if (!b.code_verifier || b64urlSha(b.code_verifier) !== code.challenge) return oerr(res, 400, "invalid_grant", "PKCE failed");
      if (!(await userAllowed(code.uid))) return oerr(res, 400, "invalid_grant", "user not allowed");
      return res.json(await issueTokens(code.uid, clientId, code.scope, code.resource));
    }
    if (b.grant_type === "refresh_token") {
      const ref = db.collection("mcp_oauth_tokens").doc(sha(b.refresh_token || "-"));
      const s = await ref.get();
      const t = s.exists ? s.data() : null;
      if (!t || t.type !== "refresh" || t.clientId !== clientId || t.exp.toMillis() < Date.now()) return oerr(res, 400, "invalid_grant", "bad refresh token");
      if (!(await userAllowed(t.uid))) return oerr(res, 400, "invalid_grant", "user not allowed");
      await ref.delete();                               // מתחלף בכל שימוש
      return res.json(await issueTokens(t.uid, clientId, t.scope, t.resource));
    }
    return oerr(res, 400, "unsupported_grant_type", "unsupported grant type");
  }

  async function handleRegister(req, res) {
    const b = req.body || {};
    const uris = Array.isArray(b.redirect_uris) ? b.redirect_uris.map(String) : [];
    if (!uris.length) return oerr(res, 400, "invalid_redirect_uri", "redirect_uris required");
    const bad = uris.find((u) => !isAllowedRedirect(u));
    if (bad) return oerr(res, 400, "invalid_redirect_uri", `redirect not allowed: ${bad}`);
    const method = ["client_secret_post", "client_secret_basic"].includes(b.token_endpoint_auth_method) ? b.token_endpoint_auth_method : "none";
    const clientId = "mcpc_" + rnd(18);
    const secret = method === "none" ? null : rnd(32);
    const rec = {
      client_name: String(b.client_name || "Claude").slice(0, 100), redirect_uris: uris, token_endpoint_auth_method: method,
      grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], createdAt: new Date(),
      ...(secret ? { secretHash: sha(secret) } : {}),
    };
    await db.collection("mcp_oauth_clients").doc(clientId).set(rec);
    const out = { client_id: clientId, client_id_issued_at: Math.floor(Date.now() / 1000), client_name: rec.client_name,
      redirect_uris: uris, token_endpoint_auth_method: method, grant_types: rec.grant_types, response_types: rec.response_types };
    if (secret) { out.client_secret = secret; out.client_secret_expires_at = 0; }
    res.status(201).json(out);
  }

  async function handleAuthorize(req, res) {
    const p = req.method === "POST" ? (req.body || {}) : req.query;
    const client = await loadClient(p.client_id);
    if (!client || !p.redirect_uri || !client.redirect_uris.includes(p.redirect_uri)) {
      return res.status(400).send("בקשת חיבור לא תקינה (לקוח או כתובת חזרה לא מוכרים).");
    }
    const back = (params) => {
      const u = new URL(p.redirect_uri);
      Object.entries(params).forEach(([k, v]) => v != null && u.searchParams.set(k, v));
      if (p.state) u.searchParams.set("state", p.state);
      return res.redirect(302, u.toString());
    };
    if (p.response_type && p.response_type !== "code" && req.method === "GET") return back({ error: "unsupported_response_type" });
    if (!p.code_challenge || (p.code_challenge_method || "S256") !== "S256") {
      if (req.method === "GET") return back({ error: "invalid_request", error_description: "PKCE S256 required" });
      return res.status(400).send("PKCE חסר");
    }
    if (req.method === "GET") return loginPage(res, p, client);
    try { return await finishLogin(req, res, p, client, back); }
    catch (e) {
      console.error("mcp authorize failed", e);
      return loginPage(res, p, client, "תקלה בשרת בזמן הכניסה. נסה שוב בעוד רגע.");
    }
  }

  async function finishLogin(req, res, p, client, back) {
    // POST — כניסה. אפשר גם אסימון Firebase (id_token) במקום טלפון וסיסמה — לבדיקות אוטומטיות.
    let uid;
    try {
      if (p.id_token) uid = (await getAuth().verifyIdToken(String(p.id_token))).uid;
      else uid = await signIn(p.phone, p.password);
    } catch (e) {
      return loginPage(res, p, client, e instanceof UserError ? e.message : "תקלה בשרת בזמן הכניסה. נסה שוב בעוד רגע.");
    }
    if (!(await userAllowed(uid))) return loginPage(res, p, client, "המשתמש הזה אינו מורשה לחיבור. יש להתחבר עם המשתמש הייעודי.");
    const code = rnd(32);
    await db.collection("mcp_oauth_codes").doc(sha(code)).set({
      uid, clientId: p.client_id, redirectUri: p.redirect_uri, challenge: p.code_challenge,
      scope: p.scope || "ops", resource: p.resource || "", exp: new Date(Date.now() + CODE_TTL * 1000),
    });
    return back({ code, iss: baseUrl(req) });
  }

  const _tokCache = new Map();
  async function bearerUser(req) {
    const h = String(req.get("authorization") || "");
    if (!h.startsWith("Bearer ")) return null;
    const key = sha(h.slice(7).trim());
    const c = _tokCache.get(key);
    if (c && c.until > Date.now()) return c.user;
    const s = await db.collection("mcp_oauth_tokens").doc(key).get();
    const t = s.exists ? s.data() : null;
    if (!t || t.type !== "access" || t.exp.toMillis() < Date.now()) return null;
    const u = await userAllowed(t.uid);
    if (!u) return null;
    const user = { ...u, clientId: t.clientId };
    _tokCache.set(key, { user, until: Math.min(Date.now() + 60000, t.exp.toMillis()) });
    return user;
  }

  /* ═══════════════════════ MCP (JSON-RPC) ═══════════════════════ */
  const INSTRUCTIONS = [
    "שרת התפעול של ענק הרכבים: משימות, ארון מצברים ובדיקות טעינה, רכבים לאיסוף, נסיעות מבחן, בורות, ויומן עם תזכורות לעובדים.",
    "מספר הרישוי (לוחית) הוא המזהה שמקשר בין כל המודולים — כשמדובר ברכב, התחל ב-search_by_plate.",
    "כל פעולת כתיבה מתבצעת בדיוק כמו באפליקציה, כולל התראות לנהגים, ונרשמת ביומן. אין מחיקה — רק העברה לארכיון.",
    "לפני פעולה ששולחת התראה לנהגים או משנה הרבה רשומות, ודא עם המשתמש.",
  ].join("\n");

  async function rpc(msg, user) {
    const { id, method, params } = msg || {};
    const ok = (result) => ({ jsonrpc: "2.0", id, result });
    const er = (code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });
    if (!msg || msg.jsonrpc !== "2.0" || typeof method !== "string") return er(-32600, "Invalid Request");
    if (id === undefined) return null;                         // הודעה (notification) — אין תשובה
    switch (method) {
      case "initialize": {
        const want = params?.protocolVersion;
        return ok({
          protocolVersion: PROTOCOLS.includes(want) ? want : PROTOCOLS[1],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: "anak-ops", title: "ענק הרכבים — תפעול", version: "1.0.0" },
          instructions: INSTRUCTIONS,
        });
      }
      case "ping": return ok({});
      case "tools/list":
        return ok({ tools: tools.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })) });
      case "tools/call": {
        const t = toolMap[params?.name];
        if (!t) return er(-32602, `Unknown tool: ${params?.name}`);
        const args = params?.arguments || {};
        const w = new Writer();
        try {
          const result = await t.run(args, user, w);
          if (t.write) await writeLog(user, t.name, args, w, true);
          return ok({ content: [{ type: "text", text: JSON.stringify(result, null, 1) }], structuredContent: result, isError: false });
        } catch (e) {
          const message = e instanceof UserError ? e.message : `שגיאת שרת: ${e.message}`;
          if (!(e instanceof UserError)) console.error("mcp tool", t.name, e);
          if (t.write) await writeLog(user, t.name, args, w, false, message);
          return ok({ content: [{ type: "text", text: message + (w.changes.length ? ` (בוצעו ${w.changes.length} שינויים לפני העצירה — ראה mcp_log)` : "") }], isError: true });
        }
      }
      default: return er(-32601, `Method not found: ${method}`);
    }
  }

  /* ═══════════════════════ ניתוב ═══════════════════════ */
  return async function handler(req, res) {
    try {
      let path = req.path || "/";
      // גישה דרך cloudfunctions.net — השם של הפונקציה יכול להופיע בתחילת הנתיב
      if (/cloudfunctions\.net$/.test(String(req.get("host") || ""))) path = path.replace(/^\/mcp(?=\/|$)/, "") || "/";
      res.set("Access-Control-Allow-Origin", "*");
      res.set("Access-Control-Allow-Headers", "Authorization, Content-Type, Mcp-Protocol-Version, Mcp-Session-Id");
      res.set("Access-Control-Expose-Headers", "WWW-Authenticate, Mcp-Session-Id");
      res.set("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      if (req.method === "OPTIONS") return res.status(204).send("");
      const base = baseUrl(req);

      if (path.startsWith("/.well-known/oauth-protected-resource")) return res.json(prMeta(base));
      if (path.startsWith("/.well-known/oauth-authorization-server") || path.startsWith("/.well-known/openid-configuration")) return res.json(asMeta(base));
      if (path === "/register" && req.method === "POST") return handleRegister(req, res);
      if (path === "/authorize" && (req.method === "GET" || req.method === "POST")) return handleAuthorize(req, res);
      if (path === "/token" && req.method === "POST") return handleToken(req, res);

      if (path === "/mcp" || path === "/") {
        if (req.method === "GET" && path === "/" && !req.get("authorization")) {
          return res.type("text/plain; charset=utf-8").send("anak-ops MCP server. Endpoint: /mcp");
        }
        if (req.method !== "POST") { res.set("Allow", "POST"); return res.status(405).json({ error: "method not allowed" }); }
        const user = await bearerUser(req);
        if (!user) {
          res.set("WWW-Authenticate", `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource", scope="ops"`);
          return res.status(401).json({ error: "unauthorized" });
        }
        const body = req.body;
        if (Array.isArray(body)) {
          const out = (await Promise.all(body.map((m) => rpc(m, user)))).filter(Boolean);
          return out.length ? res.json(out) : res.status(202).send("");
        }
        const out = await rpc(body, user);
        return out ? res.json(out) : res.status(202).send("");
      }
      return res.status(404).json({ error: "not found" });
    } catch (e) {
      console.error("mcp handler", e);
      if (!res.headersSent) res.status(500).json({ error: "server error" });
    }
  };
};

module.exports.UserError = UserError;
