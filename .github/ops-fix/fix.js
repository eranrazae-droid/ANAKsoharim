/* תיקון חד־פעמי: שני מצברים 666/1 מחשבונית SI266087647 (22/12/26) שהגיעו
   בלי שהיו בהזמנה ולא נכנסו לארון. עושה בדיוק מה ש-_bsStockAdd באפליקציה
   עושה. לא רץ פעמיים: אם כבר נרשמה רכישה כזו — לא נוגע. מדפיס רק כמויות. */
const path = require("path");
const fnm = require("module").createRequire(path.join(__dirname, "../../functions/package.json"));
const { initializeApp, cert } = fnm("firebase-admin/app");
const { getFirestore, FieldValue } = fnm("firebase-admin/firestore");
const app = initializeApp({ credential: cert(require(process.env.GOOGLE_APPLICATION_CREDENTIALS)), projectId: "anak-soharim" });
const db = getFirestore(app, "default");
const SKU = "666/1", QTY = 2, PRICE = 375, INV = "SI266087647", NOTE = "חשבונית מתאריך 22/12/26";
(async () => {
  const dup = (await db.collection("battery_purchases").where("invoice", "==", INV).get()).docs.filter((d) => d.data().sku === SKU);
  if (dup.length) { console.log("already added — nothing changed"); return; }
  const rows = (await db.collection("battery_stock").where("sku", "==", SKU).get()).docs;
  if (rows.length !== 1) throw new Error("expected one stock row, found " + rows.length);
  const r = rows[0], d = r.data();
  const ln = { sku: SKU, model: d.model || "62 אמפר אירופאי", price: PRICE, qty: QTY };
  await r.ref.update({ qty: (d.qty || 0) + QTY, sku: SKU, model: ln.model, price: PRICE, invoice: INV, updatedAt: FieldValue.serverTimestamp() });
  await db.collection("battery_purchases").add({ ...ln, invoice: INV, note: NOTE, at: new Date().toISOString(), createdBy: "ליאל", createdAt: FieldValue.serverTimestamp() });
  const after = (await r.ref.get()).data().qty;
  console.log(`666/1 qty: ${d.qty || 0} → ${after}`);
})().catch((e) => { console.error("failed:", e.message); process.exit(1); });
