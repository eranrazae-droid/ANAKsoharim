/* בדיקת שרת ה-MCP מול הייצור. הריפו ציבורי: מדפיסים רק שמות כלים, תקינות
   וספירות — אף פעם לא נתוני רכבים או לקוחות.
   MODE=read  — יצירת המשתמש הייעודי (אם חסר) וקריאה בלבד.
   MODE=write — בנוסף: משימת ניסיון אחת (עמודה כללית, בלי התראות) שנפתחת,
                נערכת, מסומנת ומועברת לארכיון, ובדיקה שהכול נרשם ב-mcp_log. */
const crypto = require("crypto");
const path = require("path");
const fnm = require("module").createRequire(path.join(__dirname, "../../functions/package.json"));
const { initializeApp, cert } = fnm("firebase-admin/app");
const { getAuth } = fnm("firebase-admin/auth");
const { getFirestore } = fnm("firebase-admin/firestore");
const sa = require(process.env.GOOGLE_APPLICATION_CREDENTIALS);
const app = initializeApp({ credential: cert(sa), projectId: "anak-soharim" });
const auth = getAuth(app), db = getFirestore(app, "default");
const MODE = (process.argv[2] || "read").trim();
const PHONE = "0000000001", EMAIL = PHONE + "@anak.local";
const KEY = "AIzaSyAVrNBg_EgCKc0B2YUAX9Ga6QZyOVQiiZE";
let fails = 0;
const check = (c, m) => { console.log(`${c ? "✅" : "❌"} ${m}`); if (!c) fails++; };

(async () => {
  // 1. המשתמש הייעודי — סיסמה אקראית שאיש לא רואה; המנהל קובע סיסמה במסך המשתמשים
  let u;
  try { u = await auth.getUserByEmail(EMAIL); console.log("dedicated user exists"); }
  catch (e) { u = await auth.createUser({ email: EMAIL, password: crypto.randomBytes(24).toString("base64url"), displayName: "Claude" }); console.log("dedicated user created"); }
  await db.collection("users").doc(u.uid).set({ name: "Claude", phone: PHONE, role: "mcp", mcpAccess: true, updatedAt: new Date().toISOString() }, { merge: true });

  // 2. כתובת השרת
  const at = (await app.options.credential.getAccessToken()).access_token;
  const fn = await (await fetch("https://cloudfunctions.googleapis.com/v2/projects/anak-soharim/locations/europe-west1/functions/mcp", { headers: { Authorization: "Bearer " + at } })).json();
  const BASE = fn?.serviceConfig?.uri;
  check(!!BASE, "function deployed");
  console.log("::notice title=MCP URL::" + BASE + "/mcp");
  console.log("MCP URL: " + BASE + "/mcp");

  // 3. OAuth כמו ש-Claude עושה, עם אסימון Firebase של המשתמש הייעודי במקום סיסמה
  const ct = await auth.createCustomToken(u.uid);
  const si = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${KEY}`, {
    method: "POST", headers: { "Content-Type": "application/json", Referer: "https://anak-soharim.web.app/ops/" }, body: JSON.stringify({ token: ct, returnSecureToken: true }) })).json();
  check(!!si.idToken, "firebase sign-in of dedicated user");
  const j = async (p, o) => { const r = await fetch(BASE + p, o); const t = await r.text(); let b; try { b = JSON.parse(t); } catch (e) { b = t; } return { r, b }; };
  let x = await j("/mcp", { method: "POST", headers: { "content-type": "application/json" }, body: '{"jsonrpc":"2.0","id":1,"method":"initialize"}' });
  check(x.r.status === 401 && /resource_metadata/.test(x.r.headers.get("www-authenticate") || ""), "no token → 401 with discovery header");
  x = await j("/.well-known/oauth-protected-resource"); check(x.b.resource === BASE + "/mcp", "protected-resource metadata");
  x = await j("/.well-known/oauth-authorization-server"); check(x.b.issuer === BASE, "authorization-server metadata");
  const RU = "https://claude.ai/api/mcp/auth_callback";
  x = await j("/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ client_name: "selftest", redirect_uris: [RU], token_endpoint_auth_method: "none" }) });
  check(x.r.status === 201, "dynamic client registration");
  const cid = x.b.client_id;
  const ver = crypto.randomBytes(32).toString("base64url"), chal = crypto.createHash("sha256").update(ver).digest("base64url");
  const q = { response_type: "code", client_id: cid, redirect_uri: RU, state: "s", code_challenge: chal, code_challenge_method: "S256", scope: "ops" };
  x = await j("/authorize?" + new URLSearchParams(q)); check(x.r.status === 200 && String(x.b).includes("טלפון"), "login page renders");
  x = await j("/authorize", { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ ...q, phone: PHONE, password: "wrong-password-xyz" }).toString() });
  check(x.r.status === 401 && String(x.b).includes("שגויים"), "wrong password refused (Firebase answered)");
  if (MODE === "write") {
    // כניסה אמיתית בטלפון וסיסמה — רק כל עוד המנהל עוד לא קבע סיסמה למשתמש
    const ud = (await db.collection("users").doc(u.uid).get()).data() || {};
    if (!ud.passwordChangedAt) {
      const tmp = crypto.randomBytes(18).toString("base64url");
      await auth.updateUser(u.uid, { password: tmp });
      const y = await j("/authorize", { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ ...q, phone: PHONE, password: tmp }).toString() });
      check(y.r.status === 302, "phone + password sign-in → code");
      await auth.updateUser(u.uid, { password: crypto.randomBytes(24).toString("base64url") });   // שוב סיסמה שאיש לא יודע
    } else console.log("password already set by the manager — password sign-in not tested");
  }
  x = await j("/authorize", { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ ...q, id_token: si.idToken }).toString() });
  const loc = x.r.headers.get("location") || "";
  check(x.r.status === 302 && loc.startsWith(RU), "authorize → code");
  const code = new URL(loc).searchParams.get("code");

  // כניסה בדפדפן אמיתי: הדפדפן אוכף את מדיניות האבטחה של הדף, כולל על ההפניה חזרה
  // ל-claude.ai — זה מה שנחסם בשקט באייפון. הבדיקה עוצרת בכתובת החזרה ולא פונה ל-Claude.
  {
    const { chromium, webkit } = require("playwright");
    for (const [label, engine] of [["chromium", chromium], ["webkit (Safari)", webkit]]) {
      const br = await engine.launch();
      const pg = await br.newPage();
      let back = null; const cons = [];
      pg.on("console", (m) => cons.push(m.text().slice(0, 140)));
      // כרום לא מעביר דרך route בקשה שנוצרה מהפניה — תופסים את הבקשה עצמה
      pg.on("request", (r) => { if (!back && r.url().startsWith(RU)) back = r.url(); });
      pg.on("requestfailed", (r) => cons.push("failed: " + r.url().replace(/\?.*/, "") + " " + (r.failure() || {}).errorText));
      await pg.route("https://claude.ai/**", (rt) => { back = rt.request().url(); rt.fulfill({ status: 200, body: "ok" }); });
      await pg.goto(BASE + "/authorize?" + new URLSearchParams({ ...q, state: "browser-state" }));
      await pg.evaluate((t) => { const f = document.querySelector("form"); const i = document.createElement("input"); i.type = "hidden"; i.name = "id_token"; i.value = t; f.appendChild(i); }, si.idToken);
      await pg.fill("#ph", PHONE); await pg.fill("#pw", "unused");
      await pg.click("#go");
      for (let k = 0; k < 40 && !back; k++) await pg.waitForTimeout(250);
      const bu = back ? new URL(back) : null;
      const okB = !!bu && bu.searchParams.get("state") === "browser-state" && !!bu.searchParams.get("code");
      check(okB, `${label}: login page returns to claude.ai with state + code`);
      if (!okB) {
        const errTxt = await pg.locator(".e:not([hidden])").first().textContent().catch(() => "");
        console.log(`   page: ${pg.url().replace(/\?.*/, "")} | error box: ${errTxt} | console: ${cons.join(" || ")}`);
      }
      await br.close();
    }
  }
  x = await j("/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ grant_type: "authorization_code", code, code_verifier: ver, client_id: cid, redirect_uri: RU }).toString() });
  check(!!x.b.access_token, "token exchange");
  const AT = x.b.access_token;
  let id = 1;
  const call = async (method, params) => (await j("/mcp", { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + AT, "mcp-protocol-version": "2025-06-18" }, body: JSON.stringify({ jsonrpc: "2.0", id: id++, method, params }) })).b;
  x = await call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "selftest", version: "1" } });
  check(x.result?.serverInfo?.name === "anak-ops", "initialize");
  x = await call("tools/list"); check((x.result?.tools || []).length >= 40, `tools/list (${(x.result?.tools || []).length})`);

  // 4. קריאה בלבד — רק ספירות
  const logsBefore = (await db.collection("mcp_log").get()).size;
  const reads = [["tasks_list", { limit: 1 }, "count"], ["tasks_archive_list", { limit: 1 }, "count"], ["task_requests_list", {}, "count"],
    ["pits_list", { limit: 1 }, "count"], ["test_drives_list", { limit: 1 }, "count"], ["battery_stock_list", {}, "units"],
    ["battery_installs_list", { limit: 1 }, "count"], ["battery_to_order", {}, "units"], ["battery_orders_list", { limit: 1 }, "count"],
    ["battery_checks_list", {}, "count"], ["charging_tasks_list", {}, "count"], ["pickup_list", { limit: 1 }, "count"],
    ["pickup_archive_list", { limit: 1 }, "count"], ["yard_find", { query: "00000000" }, null], ["search_by_plate", { plate: "00000000" }, null]];
  for (const [name, args, key] of reads) {
    const r = (await call("tools/call", { name, arguments: args })).result || {};
    check(!r.isError, `${name}${key ? ` → ${key}=${r.structuredContent?.[key]}` : ""}${r.isError ? " — " + String(r.content?.[0]?.text || "").slice(0, 80) : ""}`);
  }
  const logsAfterRead = (await db.collection("mcp_log").get()).size;
  check(logsAfterRead === logsBefore, "reads wrote nothing to mcp_log");

  if (MODE === "write") {
    const t0 = Date.now();
    const title = "🧪 בדיקת חיבור Claude — רשומת ניסיון, אפשר להתעלם";
    let r = (await call("tools/call", { name: "task_create", arguments: { title } })).result;
    const tid = r?.structuredContent?.id;
    check(!!tid, "task_create (general column, no notification)");
    const t1 = (await db.collection("tasks").doc(tid).get()).data();
    check(t1 && t1.status === "open" && t1.assignedTo === "כולם" && t1.label === "משימות כלליות" && t1.createdBy === "Claude", "task fields match the app");
    r = (await call("tools/call", { name: "task_update", arguments: { id: tid, color: "#3b82f6" } })).result; check(!r.isError, "task_update");
    r = (await call("tools/call", { name: "task_set_status", arguments: { id: tid, status: "done" } })).result; check(!r.isError, "task_set_status done");
    r = (await call("tools/call", { name: "task_archive", arguments: { id: tid, action: "done" } })).result; check(!r.isError, "task_archive");
    check(!(await db.collection("tasks").doc(tid).get()).exists, "test task left the board");
    const arch = (await db.collection("tasks_archive").where("taskId", "==", tid).get()).docs.map((d) => d.data());
    check(arch.length === 2 && arch.every((a) => a.by === "Claude" && a.action === "done"), "tasks_archive rows (status + archive)");
    const logs = (await db.collection("mcp_log").where("uid", "==", u.uid).get()).docs.map((d) => d.data()).filter((l) => l.at && l.at.toMillis() >= t0 - 5000);
    const tools = logs.map((l) => l.tool).sort().join(",");
    check(logs.length === 4 && logs.every((l) => l.ok), `mcp_log entries: ${tools}`);
    const mv = logs.find((l) => l.tool === "task_archive");
    check(mv && mv.changes.some((c) => c.op === "moved-out" && c.before && c.before.title === title), "mcp_log keeps the before-snapshot");
    check(logs.every((l) => (l.notifications || []).length === 0), "no notifications were sent");
  }

  // 5. משתמש שאינו מורשה לא נכנס
  const other = (await db.collection("users").where("role", "==", "manager").limit(1).get()).docs[0];
  if (other) {
    const ct2 = await auth.createCustomToken(other.id);
    const si2 = await (await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:signInWithCustomToken?key=${KEY}`, {
      method: "POST", headers: { "Content-Type": "application/json", Referer: "https://anak-soharim.web.app/ops/" }, body: JSON.stringify({ token: ct2, returnSecureToken: true }) })).json();
    x = await j("/authorize", { method: "POST", redirect: "manual", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ ...q, id_token: si2.idToken || "x" }).toString() });
    check(x.r.status === 401, "a user without mcpAccess is refused");
  }
  console.log(fails ? `${fails} FAILED` : "ALL PASSED");
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error("selftest crashed:", e.message); process.exit(1); });
