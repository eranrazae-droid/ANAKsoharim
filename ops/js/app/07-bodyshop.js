/* פחחות
   חלק 7 מתוך 13 של אפליקציית התפעול.
   הקבצים נטענים לפי הסדר ומתנהגים בדיוק כמו קובץ אחד — אין לשנות את הסדר. */
function _pcCopyFallback(text, done) {
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
    done();
  } catch (e) { showToast('לא ניתן להעתיק — סמן ידנית'); }
}

/* ─── BODY SHOP ────────────────────────────────────────
   Replaces a paper note per car. The manager sends a car with a list of parts;
   the panel beater writes a price next to each part he actually painted, since
   prices are not fixed. At the end of the month the manager settles up and the
   cycle starts over.

   A job's life: at_shop → returned → (settled: paidAt is set and it leaves both
   screens). Jobs are only ever hidden by being paid, never deleted, so the
   history of what was charged stays intact. */
// Walk-around order: the front of the car, down the right side, the back, then
// up the left side and back to the front — the circle closes. This is the order
// the panel beater sees on his screen and on the printed note.
// The same walk-around, written out as categories. Every screen that lists
// parts groups them this way; a part that is not here — one you typed in
// yourself — falls into "אחר" at the end.
const _BSHOP_GROUPS = [
  ['חזית קדמית',  ['טמבון קדמי','מכסה מנוע','שפם']],
  ['צד ימין',      ['כנף קדמי ימין','מראה ימין','דלת קדמי ימין','סף ימין','עמוד ימין','דלת אחורי ימין','כנף אחורי ימין']],
  ['חזית אחורית',  ['טמבון אחורי','דלת תא מטען','ספוילר מעל שמשה אחורית']],
  ['צד שמאל',      ['כנף אחורי שמאל','דלת אחורי שמאל','עמוד שמאל','סף שמאל','דלת קדמי שמאל','מראה שמאל','כנף קדמי שמאל']],
  ['אחר',          ['גג','פוליש','קריסטל']],
];
function _bshopCachedCatalogCats() { try { return JSON.parse(localStorage.getItem('anak_bshop_catalog') || 'null')?.cats || null; } catch (e) { return null; } }
let _bshopCats = (_bshopCachedCatalogCats()) || {};   // {part name: category} — only for parts you added yourself
const _bshopGroupOf = name =>
  _bshopCats[name] || (_BSHOP_GROUPS.find(g => g[1].includes(name)) || ['אחר'])[0];

// Splits a list of parts into [category, parts] pairs, keeping the category
// order and dropping categories with nothing in them.
function _bshopByGroup(names) {
  const out = _BSHOP_GROUPS.map(([g]) => [g, names.filter(n => _bshopGroupOf(n) === g)]);
  // a part whose saved category is not one of ours must never disappear from
  // the screen — it joins "אחר" instead
  const placed = new Set(out.flatMap(([, list]) => list));
  const left = names.filter(n => !placed.has(n));
  if (left.length) {
    const other = out.find(([g]) => g === 'אחר');
    if (other) other[1] = [...other[1], ...left];
    else out.push(['אחר', left]);
  }
  return out.filter(([, list]) => list.length);
}
const _BSHOP_GROUP_CAR = '#0f766e';   // the one colour category labels wear
const _bshopGroupTitle = (g, color) => `<div style="display:flex;align-items:center;gap:8px;margin:18px 0 8px">
  <span style="background:${color || _BSHOP_GROUP_CAR};color:#fff;border-radius:999px;padding:5px 14px;font-size:14px;font-weight:900">${esc(g)}</span>
  <span style="flex:1;height:2px;background:var(--border)"></span>
</div>`;

const _BSHOP_CATALOG_VERSION = 4;
const _BSHOP_DEFAULT_ITEMS = [
  // חזית קדמית
  'טמבון קדמי','מכסה מנוע','שפם',
  // צד ימין
  'כנף קדמי ימין','מראה ימין','דלת קדמי ימין','סף ימין','עמוד ימין',
  'דלת אחורי ימין','כנף אחורי ימין',
  // חזית אחורית
  'טמבון אחורי','דלת תא מטען','ספוילר מעל שמשה אחורית',
  // צד שמאל — סוגר את המעגל חזרה לחזית
  'כנף אחורי שמאל','דלת אחורי שמאל','עמוד שמאל','סף שמאל',
  'דלת קדמי שמאל','מראה שמאל','כנף קדמי שמאל',
  // אחר
  'גג','פוליש','קריסטל'
];

// Sort any set of part names by their position in the catalogue, so a job
// always reads in the walk-around order no matter what order they were picked.
function _bshopSortNames(names) {
  const idx = n => { const i = _bshopItems.indexOf(n); return i === -1 ? 9999 : i; };
  return [...names].sort((a, b) => idx(a) - idx(b));
}

let _bshopJobs = [];        // unpaid jobs only — the current billing cycle
/* רשימת החלקים נטענת מהשרת, ובחיבור איטי הטופס נפתח כשהיא עוד ריקה —
   "רשימת החלקים עדיין נטענת", ואז צריך לסגור את הפתק ולהתחיל מחדש.
   לכן מתחילים תמיד מהרשימה האחרונה שהמכשיר ראה (או מהרשימה הקבועה),
   והשרת רק מעדכן אותה כשהיא מגיעה. */
const _BSHOP_CAT_KEY = 'anak_bshop_catalog';
function _bshopCachedCatalog() {
  try {
    const c = JSON.parse(localStorage.getItem(_BSHOP_CAT_KEY) || 'null');
    if (c && Array.isArray(c.items) && c.items.length) return c;
  } catch (e) {}
  return null;
}
let _bshopItems = (_bshopCachedCatalog()?.items) || [..._BSHOP_DEFAULT_ITEMS];       // the fixed catalogue of parts
let _bshopUnsubJobs = null, _bshopUnsubCfg = null, _bshopUnsubArc = null;
let _bshopArchive = [];   // one folder per payment to Ibrahim
let _bsmPicked = [];        // parts selected while composing a new job
let _bsmVladi = [];         // parts for Vladi — a separate list, never mixed
let _bsmFocus = null;       // where the number plate sits in the photo, 0..1
let _bshopFillId = null;

let _bshopJobsLoaded = false;
function _bshopListen(onChange) {
  _bshopJobsLoaded = false;
  if (_bshopUnsubJobs) _bshopUnsubJobs();
  if (_bshopUnsubCfg) _bshopUnsubCfg();
  if (_bshopUnsubArc) { _bshopUnsubArc(); _bshopUnsubArc = null; }
  // הרשימה הקטנה נרשמת ראשונה: היא לא ממתינה בתור מאחורי הארכיון הגדול
  _bshopUnsubCfg = _onSnap(_docRef('config', 'bodyshop'), snap => {
    // תשובה ריקה מהזיכרון של המכשיר (בלי חיבור) אינה "אין רשימה" — לא דורסים
    // בה את מה שכבר יש
    if (!snap.exists() && snap.metadata && snap.metadata.fromCache) return;
    const d = snap.exists() ? snap.data() : {};
    // a catalogue saved before the current part list is ignored, so the new
    // walk-around list replaces the old part names instead of merging with them
    _bshopCats = (d.cats && typeof d.cats === 'object') ? d.cats : {};
    // an empty saved list is treated as no list at all, otherwise the form
    // would offer nothing to pick
    const saved = Array.isArray(d.items)
      ? d.items.filter(n => typeof n === 'string' && n.trim())
      : [];
    const fresh = d.v === _BSHOP_CATALOG_VERSION && saved.length > 0;
    if (fresh) {
      _bshopItems = saved;   // saved by us — this is the order the manager set
    } else if (saved.length) {
      // רשימה שנשמרה בגרסה ישנה של הקטלוג — משלבים אותה ולא משליכים אותה.
      // סדר ההליכה סביב הרכב קודם, וכל מה שהוסיפו נשאר אחריו לפי הסדר שנשמר.
      _bshopItems = [
        ..._BSHOP_DEFAULT_ITEMS,
        ...saved.filter(n => !_BSHOP_DEFAULT_ITEMS.includes(n)),
      ];
    } else {
      _bshopItems = [..._BSHOP_DEFAULT_ITEMS];
    }
    try { localStorage.setItem(_BSHOP_CAT_KEY, JSON.stringify({ items: _bshopItems, cats: _bshopCats })); } catch (e) {}
    /* המסך מחליט באיזו לשונית לנחות רק אחרי שהפתקים נטענו. הרשימה מגיעה
       עכשיו ראשונה, ולכן לא מציירים את המסך לפניהם — הם יציירו אותו. */
    if (_bshopJobsLoaded) onChange();
    // טופס פתק פתוח מציג את מה שהיה כשנפתח — מרעננים אותו כשהרשימה מגיעה
    try { _bsmRenderPicker(); } catch (e) {}
    try { _bsmVladiRender(); } catch (e) {}
    // the parts-list modal must refresh too, otherwise add/delete looks like it did nothing
    const im = document.getElementById('modal-bsm-items');
    if (im && im.classList.contains('open')) _bsmRenderCatalog();
  });
  // הארכיון גדול ומתחרה על אותו חיבור — נפתח רק אחרי שהרכבים עצמם הגיעו
  const _openArchive = () => {
    if (_bshopUnsubArc) return;
      _bshopUnsubArc = _onSnap(_colRef('bodyshop_archive'), snap => {
      _bshopArchive = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => String(b.paidAt || '').localeCompare(String(a.paidAt || '')));
      _bsmRenderArchive();
      _bshopRenderWorkerArchive();
    });
  };
  // Only the open cycle is loaded. Paid jobs stay in the database untouched —
  // they are simply not fetched, so the screens stay fast however many notes
  // pile up over the years.
  _bshopUnsubJobs = _onSnap(_query(_colRef('bodyshop_jobs'), _where('paidAt', '==', null)), snap => {
    _bshopJobs = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter(j => !j.paidAt)
      // החדש למעלה בכל המסכים. פתק ישן בלי createdAt יורד לסוף במקום
      // לקפוץ לראש.
      .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
    if (!_bshopJobsLoaded) _bshopWorkerSigLast = null;   // העותק השמור היה בלי תמונות — מציירים מחדש מהנתונים החיים
    _bshopJobsLoaded = true;
    _bshopCacheSave();
    onChange();
    _openArchive();
  }, err => {
    console.error('bodyshop jobs listen error:', err);
    showToast('⚠️ בעיה בטעינת הרכבים — רענן את הדף');
    const c = document.getElementById('bshop-open');
    if (c) c.innerHTML = `<div class="bshop-span" style="padding:20px;text-align:center;color:#b91c1c;font-weight:800">⚠️ בעיה בטעינת הרכבים<br><span style="font-size:12px;font-weight:600">${esc(err.code || err.message || '')}</span></div>`;
  });
}

const _bshopTotal = j => (j.items || []).reduce((s, it) => s + (Number(it.price) || 0), 0);

/* ── עלות משוערת ────────────────────────────────────────────────────
   המחיר הממוצע של כל חלק, מכל מה שתומחר אי פעם — גם התיקיות ששולמו
   וגם המחזור הפתוח. זהו בדיוק החישוב שכבר מוצג במסך הסטטיסטיקה,
   ומכאן הוא משרת גם אותו וגם את הכרטיסים, כדי שלא יתפצל לשניים.  */
function _bshopPartAvg() {
  const stat = {};
  const eat = items => {
    for (const it of (items || [])) {
      const price = Number(it.price);
      if (!(price > 0)) continue;
      const p = stat[it.name] || (stat[it.name] = { n: 0, sum: 0 });
      p.n++; p.sum += price;
    }
  };
  for (const a of _bshopArchive) for (const car of (a.cars || [])) eat(car.items);
  for (const j of _bshopJobs) if (j.status !== 'draft') eat(j.items);
  return stat;
}

// ההערכה מעוגלת תמיד למאות — מספר עגול אומר "הערכה" בלי להתחזות למחיר
const _bshopRound100 = n => Math.round(n / 100) * 100;

/* מכחולים אינם נחשבים לחלק חסר — הם עבודת שיפוץ קטנה שלא שווה
   להתריע עליה. היוצא מן הכלל הוא "קריסטל+מכחולים", שהוא עבודה
   בפני עצמה ולכן כן נספר וכן מתריע כשאין לו מחיר. חלק שיש לו
   מחיר ידוע נספר בכל מקרה, כדי שלא ייפול ממנו כסף אמיתי.        */
const _bshopNoWarn = name => /מכחול/.test(name) && !/קריסטל/.test(name);

/* הערכה לפתק אחד: סכום המחירים הממוצעים, ורשימת החלקים שמעולם לא
   תומחרו ולכן לא נכללו. חלק שכבר יש לו מחיר נלקח כמו שהוא.       */
function _bshopEstimate(j, stat) {
  const st = stat || _bshopPartAvg();
  let sum = 0; const missing = [];
  for (const it of (j.items || [])) {
    const price = Number(it.price);
    if (price > 0) { sum += price; continue; }
    const p = st[it.name];
    if (p && p.n) { sum += p.sum / p.n; continue; }
    if (!_bshopNoWarn(String(it.name || ''))) missing.push(it.name);
  }
  return { sum: _bshopRound100(sum), missing };
}

// keeps the plate inside the visible strip of the photo
const _bshopFocusCss = j => j.photoFocus
  ? `${Math.round(j.photoFocus.x * 100)}% ${Math.round(j.photoFocus.y * 100)}%`
  : '50% 50%';

/* Prices are written without VAT, the way the panel beater quotes them. The
   payment box therefore shows all three numbers: the sum, the VAT on it, and
   what is actually paid. */
function _bshopTotalsHtml(sum) {
  const vat = sum * _VAT_RATE;
  const ils = n => Math.round(n).toLocaleString('he-IL') + ' ₪';
  const line = (label, value, big) => `<div style="display:flex;justify-content:space-between;gap:10px;${big ? 'font-size:19px;padding-top:8px;margin-top:6px;border-top:1px solid rgba(255,255,255,.3)' : 'font-size:15px;margin-bottom:4px'}">
      <span>${label}</span><span>${value}</span></div>`;
  return `<div style="height:100%;border-radius:14px;padding:14px;background:var(--dark);color:#fff;font-weight:900">
    ${line('סכום לתשלום', ils(sum))}
    ${line(`מע״מ ${Math.round(_VAT_RATE * 100)}%`, ils(vat))}
    ${line('סה״כ כולל מע״מ', ils(sum + vat), true)}
  </div>`;
}

// Days the car has been at Ibrahim's. The clock starts when the note is sent
// and stops the moment the car is marked as finished — by him or by the yard.
function _bshopDays(j) {
  if (!j.sentAt) return null;
  const start = new Date(j.sentAt).getTime();
  if (!start) return null;
  const end = j.status === 'returned' && j.returnedAt ? new Date(j.returnedAt).getTime() : Date.now();
  return Math.max(0, Math.floor((end - start) / 86400000));
}

function _bshopDaysHtml(j) {
  const d = _bshopDays(j);
  if (d === null) return '';
  const done = j.status === 'returned';
  const txt = d === 0 ? 'נשלח היום' : d === 1 ? 'יום אחד' : `${d} ימים`;
  const suffix = done ? ' · הסתיים' : d === 0 ? '' : ' אצל הפחח';
  const bg = done ? 'var(--surface2)' : d >= 7 ? '#fee2e2' : 'var(--surface2)';
  const col = done ? 'var(--muted)' : d >= 7 ? '#b91c1c' : 'var(--text)';
  return `<span style="display:inline-block;background:${bg};color:${col};border-radius:999px;padding:3px 10px;font-size:12px;font-weight:800">⏱ ${txt}${suffix}</span>`;
}

/* The manufacturer's logo replaces the generic car emoji on every body-shop
   card. Names come from the transport ministry in Hebrew, so they are matched
   by substring; anything unknown simply stays an emoji. */
const _BRAND_SLUGS = [
  ['אאודי','audi'],['ב.מ.וו','bmw'],['במוו','bmw'],['ב מ וו','bmw'],
  ['מרצדס','mercedes'],['פולקסווגן','volkswagen'],['פולקסוואגן','volkswagen'],
  ['סקודה','skoda'],['סיאט','seat'],['קופרה','cupra'],['פורשה','porsche'],['פורש','porsche'],
  ['מיני','mini'],['אופל','opel'],['פיג׳ו','peugeot'],['פיגו','peugeot'],['פיז׳ו','peugeot'],
  ['רנו','renault'],['סיטרואן','citroen'],['דאצ׳יה','dacia'],['דאציה','dacia'],
  ['פיאט','fiat'],['אלפא','alfaromeo'],['ג׳יפ','jeep'],['גיפ','jeep'],
  ['פורד','ford'],['שברולט','chevrolet'],['טסלה','tesla'],
  ['טויוטה','toyota'],['טויטה','toyota'],['לקסוס','lexus'],['הונדה','honda'],['אקורה','acura'],
  ['ניסאן','nissan'],['ניסן','nissan'],['מאזדה','mazda'],['מזדה','mazda'],
  ['סובארו','subaru'],['סוברו','subaru'],['סוזוקי','suzuki'],
  ['מיצובישי','mitsubishi'],['מיצובושי','mitsubishi'],['דייהטסו','daihatsu'],['איסוזו','isuzu'],
  ['יונדאי','hyundai'],['הונדאי','hyundai'],['קיה','kia'],['קיא','kia'],['סאנגיונג','ssangyong'],
  ['וולוו','volvo'],['וולבו','volvo'],['יגואר','jaguar'],['לנד רובר','landrover'],['ריינג','landrover'],
  ['פרארי','ferrari'],['למבורגיני','lamborghini'],['מזראטי','maserati'],['בנטלי','bentley'],
  ['רולס','rollsroyce'],['אסטון','astonmartin'],['סמארט','smart'],
  ['ביי די','byd'],['בי.וואי.די','byd'],['צ׳רי','chery'],['גילי','geely'],['ג׳ילי','geely'],
];

function _brandSlug(maker) {
  const m = String(maker || '');
  for (const [heb, slug] of _BRAND_SLUGS) if (m.includes(heb)) return slug;
  return '';
}

// falls back to the car emoji if the logo cannot be fetched (no network, or a
// make the icon service does not carry)
function _brandIcon(maker, size) {
  const slug = _brandSlug(maker);
  const px = size || 22;
  if (!slug) return '🚗';
  return `<img src="https://cdn.simpleicons.org/${slug}" alt="" width="${px}" height="${px}"
    loading="lazy" referrerpolicy="no-referrer"
    style="vertical-align:-3px;object-fit:contain" onerror="this.outerHTML='🚗'">`;
}

/* ---- the panel beater's screen ---- */
/* Three views behind one menu button: the cars in the shop (where he starts),
   the ones he finished, and what he has been paid. */
let _bshopView = 'open';
const _BSHOP_VIEWS = { open: 'רכבים שבעבודה', done: 'מכוניות שסיימנו', arc: 'תשלומים שקיבלת' };

function toggleBshopMenu(force) {
  const m = document.getElementById('bshop-menu');
  if (!m) return;
  const show = force != null ? force : m.style.display === 'none';
  m.style.display = show ? 'block' : 'none';
}
window.toggleBshopMenu = toggleBshopMenu;

function bshopShowView(name) {
  _bshopView = _BSHOP_VIEWS[name] ? name : 'open';
  for (const k of Object.keys(_BSHOP_VIEWS)) {
    const el = document.getElementById('bshop-view-' + k);
    if (el) el.style.display = k === _bshopView ? '' : 'none';
  }
  const t = document.getElementById('bshop-view-title');
  if (t) t.textContent = 'פחחות';
  document.querySelectorAll('#bshop-menu .bshop-menu-item').forEach((b, i) => {
    b.classList.toggle('active', Object.keys(_BSHOP_VIEWS)[i] === _bshopView);
  });
  toggleBshopMenu(false);
  window.scrollTo({ top: 0 });
}
window.bshopShowView = bshopShowView;

// a tap anywhere else closes the menu
document.addEventListener('click', e => {
  const m = document.getElementById('bshop-menu');
  if (!m || m.style.display === 'none') return;
  if (!e.target.closest('#bshop-menu') && !e.target.closest('[aria-label="תפריט"]')) toggleBshopMenu(false);
});

/* Holding the logo for two seconds returns to the sign-in screen. It is the
   only way off this screen, deliberately hidden so it is not found by accident. */
let _bshopHoldTimer = null;
function _bshopLogoHold(down) {
  clearTimeout(_bshopHoldTimer);
  if (down) _bshopHoldTimer = setTimeout(() => {
    if (confirm('לצאת ולעבור למסך ההתחברות?')) goToLoginScreen();
  }, 2000);
}
window._bshopLogoHold = _bshopLogoHold;

/* מסך הפחח נטען מהר גם בחיבור איטי: העותק האחרון של הרכבים (בלי התמונות הכבדות)
   נשמר במכשיר ומוצג מיד, ובינתיים הנתונים העדכניים יורדים מהשרת ומחליפים אותו.
   כך הוא לא מחכה למסך ריק בכל פתיחה, ואין "תקיעה" של הציור. */
const _BSHOP_JOBS_CACHE = 'anak_bshop_jobs_v1';
function _bshopCacheSave() {
  if (currentUser?.role !== 'bodyshop') return;
  try {
    const slim = _bshopJobs.map(j => {
      const o = { ...j };
      for (const k of ['photo', 'photoThumb']) if (typeof o[k] === 'string' && o[k].length > 3000) o[k] = '';
      return o;
    });
    localStorage.setItem(_BSHOP_JOBS_CACHE, JSON.stringify(slim));
  } catch (e) { /* אחסון מלא — מדלגים */ }
}
function _bshopCacheLoad() {
  try {
    const arr = JSON.parse(localStorage.getItem(_BSHOP_JOBS_CACHE) || 'null');
    if (!Array.isArray(arr) || !arr.length) return null;
    // תאריכי Firestore חוזרים מהאחסון כאובייקט פשוט — מחזירים להם toMillis
    const rev = v => {
      if (Array.isArray(v)) return v.map(rev);
      if (v && typeof v === 'object') {
        if (typeof v.seconds === 'number' && typeof v.nanoseconds === 'number') {
          const ms = v.seconds * 1000 + Math.floor(v.nanoseconds / 1e6);
          return { ...v, toMillis: () => ms, toDate: () => new Date(ms) };
        }
        const o = {}; for (const k in v) o[k] = rev(v[k]); return o;
      }
      return v;
    };
    return arr.map(rev);
  } catch (e) { return null; }
}

/* שמירה על מסך הפחח חי: אחרי שהטלפון ישן או בחיבור איטי, הרכבים יכולים להגיע
   לאט מאוד. מציגים חיווי עם שניות שרצות, ופותחים חיבור מחדש רק אחרי זמן ארוך —
   פתיחה מחדש בכל כמה שניות מבטלת את מה שכבר ירד ורק מאריכה את ההמתנה. */
let _bshopWatchT = null, _bshopWatchTries = 0, _bshopHiddenAt = 0;
function _bshopScreenActive() {
  const sc = document.getElementById('screen-bodyshop');
  return !!(sc && sc.classList.contains('active'));
}
function _bshopRelisten() {
  if (!_bshopScreenActive()) return;
  _bshopWorkerSigLast = null;
  _bshopListen(_bshopRenderWorker);
}
function _bshopStartWatch() {
  _bshopWatchTries = 0;
  clearInterval(_bshopWatchT);
  const t0 = Date.now();
  _bshopWatchT = setInterval(() => {
    if (!_bshopScreenActive() || _bshopJobsLoaded) { clearInterval(_bshopWatchT); const n = document.getElementById('bshop-sync-note'); if (n) n.remove(); return; }
    const waited = Math.round((Date.now() - t0) / 1000);
    const c = document.getElementById('bshop-open');
    if (!c) return;
    const msg = `⏳ ${_bshopJobs.length ? 'מעדכן' : 'טוען את הרכבים'}… ${waited} שנ׳${waited > 15 ? ' · החיבור איטי' : ''}`;
    if (_bshopJobs.length) {
      // יש עותק שמור על המסך — רק פס קטן, בלי להסתיר את הרכבים
      let n = document.getElementById('bshop-sync-note');
      if (!n) { n = document.createElement('div'); n.id = 'bshop-sync-note'; n.style.cssText = 'text-align:center;font-size:12px;font-weight:800;color:var(--muted);padding:4px'; c.parentNode.insertBefore(n, c); }
      n.textContent = msg;
    } else {
      c.innerHTML = `<div class="bshop-span" style="padding:24px;text-align:center;color:var(--muted);font-weight:800">${msg}<br><button onclick="_bshopRelisten();_bshopStartWatch()" style="margin-top:10px;padding:8px 18px;border-radius:10px;border:1.5px solid var(--border);background:var(--surface2);font-family:Heebo,sans-serif;font-weight:900;cursor:pointer">🔄 נסה שוב</button></div>`;
    }
    // רק אחרי 45 שניות בלי שום תשובה, ופעם אחת
    if (waited >= 45 && _bshopWatchTries < 1) { _bshopWatchTries++; _bshopRelisten(); }
  }, 1000);
}
window._bshopRelisten = _bshopRelisten;
window._bshopStartWatch = _bshopStartWatch;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') { _bshopHiddenAt = Date.now(); return; }
  // חזרה אחרי יותר מדקה — החיבור כנראה ישן
  if (_bshopScreenActive() && _bshopHiddenAt && Date.now() - _bshopHiddenAt > 60000) { _bshopRelisten(); _bshopStartWatch(); }
});
window.addEventListener('online', () => { if (_bshopScreenActive()) { _bshopRelisten(); _bshopStartWatch(); } });

function openBodyShopScreen() {
  try { _watchForceLogout(_realUser?.uid); } catch (e) {}
  showScreen('bodyshop');
  // the manager may be looking at this screen — he gets a way back
  const back = document.getElementById('bshop-back-mgr');
  if (back) back.style.display = (_realUser?.role === 'manager') ? '' : 'none';
  bshopShowView('open');   // always opens on the cars in the shop
  if (!_bshopJobsLoaded && !_bshopJobs.length && currentUser?.role === 'bodyshop') {
    const cached = _bshopCacheLoad();
    if (cached) { _bshopJobs = cached; _bshopWorkerSigLast = null; try { _bshopRenderWorker(true); } catch (e) {} }
  }
  _bshopListen(_bshopRenderWorker);
  _bshopStartWatch();
}
window.openBodyShopScreen = openBodyShopScreen;

/* Deleting one note at a time, from anywhere it may live: waiting to be sent,
   at the shop, finished, or inside a payment folder. A folder that loses a car
   has its total corrected, so the archive keeps adding up. */
function openBsmDelete() {
  const el = document.getElementById('bsm-del-search');
  if (el) el.value = '';
  _bsmRenderDelete();
  openModal('modal-bsm-delete');
}
window.openBsmDelete = openBsmDelete;

function _bsmDeleteRows() {
  const label = { draft: 'ממתין לשליחה', at_shop: 'אצל הפחח', returned: 'סיימנו' };
  // סדר הרשימה לפי מצב הפתק: קודם מה שממתין לשליחה, אחר כך מה שאצל
  // הפחח, אחר כך מה שסיימנו, ובסוף הארכיון
  const order = { draft: 0, at_shop: 1, returned: 2 };
  const rows = _bshopJobs.map(j => ({
    key: 'job:' + j.id, plate: j.plate || '', desc: j.desc || '',
    where: label[j.status] || j.status, total: _bshopTotal(j),
    rank: order[j.status] ?? 3,
  }));
  for (const a of _bshopArchive) {
    (a.cars || []).forEach((c, i) => rows.push({
      key: `arc:${a.id}:${i}`, plate: c.plate || '', desc: c.desc || '',
      where: 'ארכיון · ' + (a.title || ''), total: Number(c.total || 0),
      rank: 4,
    }));
  }
  rows.sort((a, b) => a.rank - b.rank);
  return rows;
}

function _bsmRenderDelete() {
  const c = document.getElementById('bsm-del-list');
  if (!c) return;
  const term = (document.getElementById('bsm-del-search')?.value || '').replace(/\D/g, '');
  let rows = _bsmDeleteRows();
  if (term) rows = rows.filter(r => String(r.plate).replace(/\D/g, '').startsWith(term));
  c.innerHTML = rows.length ? rows.map(r => `
    <div style="display:flex;align-items:center;gap:10px;border:2px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:8px;background:var(--card)">
      <div style="flex:1;min-width:0">
        <div style="font-weight:900;font-size:15px">${esc(r.plate)}</div>
        <div style="font-size:12px;color:var(--muted);font-weight:700">${esc(r.where)}${r.desc ? ' · ' + esc(r.desc) : ''}${r.total ? ' · ' + r.total.toLocaleString('he-IL') + ' ₪' : ''}</div>
      </div>
      <button onclick="bsmDeleteOne('${r.key}')" style="background:#ef4444;color:#fff;border:none;border-radius:8px;width:34px;height:34px;font-size:15px;cursor:pointer">🗑</button>
    </div>`).join('')
    : `<div style="padding:16px;text-align:center;color:var(--muted)">${term ? 'לא נמצא פתק במספר הזה' : 'אין פתקים'}</div>`;
}

async function bsmDeleteOne(key) {
  const [kind, a1, a2] = key.split(':');
  try {
    const { deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
    if (kind === 'job') {
      const j = _bshopJobs.find(x => x.id === a1);
      if (!j || !confirm(`למחוק את הפתק של ${j.plate}?\nהוא יישמר במסך "מוקפאים ונמחקו" ואפשר יהיה לשחזר אותו משם.`)) return;
      if (!(await _bsmTrashSave('job', j))) return;   // בלי גיבוי — לא מוחקים
      await deleteDoc(_docRef('bodyshop_jobs', j.id));
      await deleteDoc(_docRef('bodyshop_photos', j.id)).catch(() => {});
    } else {
      const a = _bshopArchive.find(x => x.id === a1);
      const idx = Number(a2);
      const car = a?.cars?.[idx];
      if (!a || !car || !confirm(`למחוק את ${car.plate} מהתיקייה "${a.title || ''}"?\nסכום התיקייה יעודכן בהתאם.`)) return;
      if (!(await _bsmTrashSave('arc', car, { archiveId: a.id, archiveTitle: a.title || '' }))) return;   // בלי גיבוי — לא מוחקים
      const cars = a.cars.filter((_, i) => i !== idx);
      const total = cars.reduce((t, c) => t + Number(c.total || 0), 0);
      await _updateDoc(_docRef('bodyshop_archive', a.id), { cars, total });
      // the paid note behind it goes too, so it cannot come back in a report
      if (car.id) {
        await deleteDoc(_docRef('bodyshop_jobs', car.id)).catch(() => {});
        await deleteDoc(_docRef('bodyshop_photos', car.id)).catch(() => {});
      }
    }
    showToast('🗑 נמחק');
    setTimeout(_bsmRenderDelete, 400);
  } catch (e) { showToast('שגיאה במחיקה: ' + (e.code || e.message)); }
}
window.bsmDeleteOne = bsmDeleteOne;

/* ═══ מוקפאים ונמחקו ═════════════════════════════════════════════════
   פתק שנמחק לא נעלם: עותק שלו (וגם התמונה) נשמר באוסף bodyshop_deleted לפני המחיקה,
   ומשם אפשר למצוא אותו ולשחזר. המסך מציג משני הצדדים: מוקפאים (פתקים פעילים שהוצאו מהמסך)
   ונמחקו. מחיקות שבוצעו לפני שהמסך הזה נוסף לא נשמרו, ולכן אי אפשר לשחזר אותן. */
let _bsmTrash = [], _bsmTrashUnsub = null;

async function _bsmTrashSave(kind, data, extra) {
  try {
    const base = { ...data };
    delete base._photoDoc;
    const id = String(data.id || ('x' + Date.now()));
    const rec = { ...base, _kind: kind, _id: id, deletedAt: _serverTs(), deletedBy: currentUser?.name || '', ...(extra || {}) };
    await _setDoc(_docRef('bodyshop_deleted', id), rec);
    // תמונת הפתק יושבת במסמך נפרד — מעתיקים גם אותה (אם יש)
    try {
      const ph = await window._getDoc(_docRef('bodyshop_photos', id));
      if (ph && ph.exists()) await _setDoc(_docRef('bodyshop_deleted_photos', id), ph.data());
    } catch (e) { console.warn('trash photo copy', e); }
    return true;
  } catch (e) {
    console.error('trash save', e);
    showToast('⚠️ לא הצלחתי לשמור גיבוי של הפתק — המחיקה בוטלה', 6000);
    return false;
  }
}

function openBsmTrash() {
  const s = document.getElementById('bsm-trash-search'); if (s) s.value = '';
  _bsmRenderTrash();
  openModal('modal-bsm-trash');
  if (_bsmTrashUnsub) { try { _bsmTrashUnsub(); } catch (e) {} }
  if (window._onSnap) _bsmTrashUnsub = _onSnap(_colRef('bodyshop_deleted'), snap => {
    _bsmTrash = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    _bsmRenderTrash();
  }, e => console.warn('trash listen', e));
}
function closeBsmTrash() {
  if (_bsmTrashUnsub) { try { _bsmTrashUnsub(); } catch (e) {} _bsmTrashUnsub = null; }
  closeModal('modal-bsm-trash');
}
Object.assign(window, { openBsmTrash, closeBsmTrash });

/* כרטיסים ממוזערים לשני הצדדים (מוקפאים ונמחקו): שורה אחת — תמונה קטנה, מספר, תיאור, תג ותאריך.
   לחיצה על הכרטיס פותחת אותו ומציגה פרטים וכפתורים. */
let _bsmTrashOpen = new Set();
function bsmTrashToggle(key) {
  if (_bsmTrashOpen.has(key)) _bsmTrashOpen.delete(key); else _bsmTrashOpen.add(key);
  _bsmRenderTrash();
}
window.bsmTrashToggle = bsmTrashToggle;

function _bsmTrashShell(key, accent, thumb, plate, desc, badge, sub, body) {
  const open = _bsmTrashOpen.has(key);
  const th = thumb
    ? `<img src="${esc(thumb)}" alt="" style="width:46px;height:46px;border-radius:10px;object-fit:cover;flex:0 0 46px;background:#e8ece4">`
    : `<div style="width:46px;height:46px;border-radius:10px;flex:0 0 46px;background:#eef1ea;display:flex;align-items:center;justify-content:center;font-size:22px">🚗</div>`;
  return `<div style="border:1px solid #dfe5da;border-right:5px solid ${accent};border-radius:14px;background:#fff;overflow:hidden;box-shadow:${open ? '0 4px 14px rgba(31,58,46,.10)' : 'none'}">
    <div onclick="bsmTrashToggle('${esc(key)}')" style="display:flex;align-items:center;gap:11px;padding:8px 12px;cursor:pointer;min-height:62px;box-sizing:border-box">
      ${th}
      <div style="flex:1;min-width:0">
        <div style="font-weight:900;font-size:15.5px;letter-spacing:.02em;line-height:1.25">${esc(plate)}</div>
        <div style="font-size:12.5px;color:var(--muted);font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(desc)}</div>
      </div>
      <div style="flex:0 0 auto;text-align:left">
        <div style="display:inline-block;font-size:11px;font-weight:900;color:${accent};background:${accent}1a;border-radius:999px;padding:2px 9px">${badge}</div>
        <div style="font-size:11px;color:var(--muted);font-weight:700;margin-top:3px">${esc(sub)}</div>
      </div>
      <span style="flex:0 0 14px;color:var(--muted);font-size:13px">${open ? '▴' : '▾'}</span>
    </div>
    ${open ? `<div style="border-top:1px solid #eef1ea;background:#fafbf8;padding:11px 14px">${body}</div>` : ''}
  </div>`;
}
const _bsmBtn = (bg, fg, txt, fn, extra) => `<button onclick="${fn}" style="flex:1;min-width:0;background:${bg};color:${fg};border:none;border-radius:10px;padding:9px 6px;font-family:Heebo,sans-serif;font-weight:900;font-size:13px;cursor:pointer;${extra || ''}">${txt}</button>`;
function _bsmTrashParts(r, money) {
  const rows = (r.items || []).map(it => `<div style="display:flex;justify-content:space-between;gap:10px;font-size:13px;padding:3px 0"><span>${esc(it.name)}</span>${money && it.price != null && it.price !== '' ? `<b>${Number(it.price).toLocaleString('he-IL')} ₪</b>` : ''}</div>`).join('');
  return rows ? `<div style="margin-top:8px;border-top:1px dashed #dfe5da;padding-top:6px">${rows}</div>` : '';
}

function _bsmTrashCard(r) {
  const money = _bsmMoney();
  const label = { draft: 'ממתין לשליחה', at_shop: 'אצל הפחח', returned: 'סיימנו' };
  const when = _fmtWhen(r.deletedAt);
  const short = r.deletedAt?.toDate ? r.deletedAt.toDate().toLocaleDateString('he-IL', { day: '2-digit', month: '2-digit' }) : '';
  const total = r._kind === 'job' ? _bshopTotal(r) : Number(r.total || 0);
  const where = r._kind === 'arc' ? `בתיקיית תשלום · ${esc(r.archiveTitle || '')}` : esc(label[r.status] || r.status || '');
  const body = `
    <div style="font-size:13px;font-weight:800;color:#5b6b5c">היה: ${where}${money && total ? ' · ' + total.toLocaleString('he-IL') + ' ₪' : ''}</div>
    ${r.note ? `<div style="font-size:12.5px;background:#fffbeb;border-radius:8px;padding:5px 9px;margin-top:6px">📝 ${esc(r.note)}</div>` : ''}
    ${_bsmTrashParts(r, money)}
    <div style="font-size:11.5px;color:var(--muted);font-weight:700;margin-top:8px">נמחק ע״י ${esc(r.deletedBy || '—')}${when ? ' · ' + esc(when) : ''}</div>
    <div style="display:flex;gap:8px;margin-top:10px">
      ${_bsmBtn('var(--dark)', '#fff', '📄 הפתק המלא', `bsmTrashView('${esc(r.id)}')`)}
      ${_bsmBtn('#16a34a', '#fff', '↩️ שחזר', `bsmTrashRestore('${esc(r.id)}')`)}
      ${_bsmBtn('#fff', '#b91c1c', '🗑', `bsmTrashPurge('${esc(r.id)}')`, 'flex:0 0 44px;border:1.5px solid #e5b4b4')}
    </div>`;
  return _bsmTrashShell('d:' + r.id, '#b94a48', r.photoThumb || r.photo || '', r.plate || '', r.desc || '', 'נמחק', short, body);
}

function _bsmHeldCard(j) {
  const money = _bsmMoney();
  const label = { draft: 'ממתין לשליחה', at_shop: 'אצל הפחח', returned: 'סיימנו' };
  const total = _bshopTotal(j);
  const body = `
    <div style="font-size:13px;font-weight:800;color:#5b6b5c">סטטוס: ${esc(label[j.status] || j.status || '')}${money && total ? ' · ' + total.toLocaleString('he-IL') + ' ₪' : ''}</div>
    ${j.note ? `<div style="font-size:12.5px;background:#fffbeb;border-radius:8px;padding:5px 9px;margin-top:6px">📝 ${esc(j.note)}</div>` : ''}
    ${_bsmTrashParts(j, money)}
    <div style="display:flex;gap:8px;margin-top:10px">
      ${_bsmBtn('#16a34a', '#fff', '▶️ החזר לפעילות', `bsmSetHold('${esc(j.id)}',false)`)}
      ${_bsmBtn('var(--dark)', '#fff', '📄 פתח פתק', `closeBsmTrash();bsmOpenJob('${esc(j.id)}')`)}
    </div>`;
  return _bsmTrashShell('h:' + j.id, '#3b7ea6', j.photoThumb || j.photo || '', j.plate || '', j.desc || '', 'מוקפא', label[j.status] || '', body);
}

function _bsmRenderTrash() {
  const hb = document.getElementById('bsm-trash-held'), db = document.getElementById('bsm-trash-del');
  if (!hb || !db) return;
  const term = (document.getElementById('bsm-trash-search')?.value || '').replace(/\D/g, '');
  const match = r => !term || String(r.plate || '').replace(/\D/g, '').includes(term);
  const held = _bshopJobs.filter(j => j.onHold && match(j));
  const del = [..._bsmTrash].filter(match).sort((a, b) => (b.deletedAt?.seconds || 0) - (a.deletedAt?.seconds || 0));
  const hc = document.getElementById('bsm-trash-held-n'), dc = document.getElementById('bsm-trash-del-n');
  if (hc) hc.textContent = held.length ? '(' + held.length + ')' : '';
  if (dc) dc.textContent = del.length ? '(' + del.length + ')' : '';
  const empty = t => `<div style="padding:26px 12px;text-align:center;color:var(--muted);font-weight:700;border:1.5px dashed #dfe5da;border-radius:14px">${t}</div>`;
  hb.innerHTML = held.length ? held.map(_bsmHeldCard).join('') : empty(term ? 'לא נמצא פתק מוקפא במספר הזה' : 'אין פתקים מוקפאים');
  db.innerHTML = del.length ? del.map(_bsmTrashCard).join('') : empty(term ? 'לא נמצא פתק שנמחק במספר הזה' : 'אין פתקים שנמחקו');
}
window.bsmTrashFilter = () => _bsmRenderTrash();

/* הפתק המלא של פתק שנמחק: כל מה ששמור עליו — תמונה, פרטים, חלקים ומחירים, הערה, מי שלח/לקח ומתי,
   ויומן הנסיעות של הרכב. אפשר גם להדפיס אותו כטופס הזמנת תיקון. הסרטון שנשלח לקבוצת הפחחות לא נשמר באפליקציה. */
const _fmtWhen = v => {
  if (!v) return '';
  const d = v.toDate ? v.toDate() : new Date(v);
  return isNaN(d) ? '' : d.toLocaleString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
async function bsmTrashView(id) {
  const r = _bsmTrash.find(x => x.id === id);
  if (!r) return;
  const box = document.getElementById('bsm-trash-view-body');
  if (!box) return;
  const money = _bsmMoney();
  const label = { draft: 'ממתין לשליחה', at_shop: 'אצל הפחח', returned: 'סיימנו' };
  const total = r._kind === 'job' ? _bshopTotal(r) : Number(r.total || 0);
  const row = (k, v) => v ? `<div style="display:flex;gap:8px;padding:6px 0;border-bottom:1px dashed var(--border)"><span style="flex:0 0 120px;color:var(--muted);font-weight:800;font-size:13px">${k}</span><span style="font-weight:800;font-size:14px">${v}</span></div>` : '';
  const items = (r.items || []).map(it => `<tr><td style="padding:6px 8px;border-bottom:1px solid var(--border)">${esc(it.name)}${it.addedByShop ? ' <small style="color:#92400e">(הוסיף איברהים)</small>' : ''}</td>${money ? `<td style="padding:6px 8px;border-bottom:1px solid var(--border);text-align:left;font-weight:900">${it.price != null && it.price !== '' ? Number(it.price).toLocaleString('he-IL') + ' ₪' : '—'}</td>` : ''}</tr>`).join('');
  box.innerHTML = '<div style="padding:30px;text-align:center;font-weight:800">⏳ טוען...</div>';
  document.getElementById('bsm-trash-view-title').textContent = '📄 ' + (r.plate || 'פתק שנמחק');
  openModal('modal-bsm-trash-view');
  // תמונה (מסמך נפרד) ויומן נסיעות — נטענים עכשיו
  let photo = r.photo || r.photoThumb || '';
  try {
    const ph = await window._getDoc(_docRef('bodyshop_deleted_photos', r.id));
    if (ph && ph.exists()) { const v = Object.values(ph.data()).find(x => typeof x === 'string' && /^(data:|http)/.test(x)); if (v) photo = v; }
  } catch (e) {}
  let trips = [];
  try {
    const { getDocs, query, collection, where } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
    const sn = await getDocs(query(collection(window._db, 'bodyshop_trips'), where('jobId', '==', r._id || r.id)));
    trips = sn.docs.map(d => d.data()).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  } catch (e) {}
  const tripsHtml = trips.length ? trips.map(t => `<div style="padding:6px 0;border-bottom:1px dashed var(--border);font-size:13.5px;font-weight:700">🚗 ${esc(t.driver || t.takenBy || t.by || '')} · ${esc(_fmtWhen(t.at) || '')}${t.note ? ' · ' + esc(t.note) : ''}</div>`).join('') : '';
  box.innerHTML = `
    ${photo ? `<img src="${esc(photo)}" style="width:100%;max-height:340px;object-fit:contain;background:#000;border-radius:12px;margin-bottom:10px;display:block">` : ''}
    <div style="font-size:15px;font-weight:900;margin-bottom:4px">${esc(r.plate || '')} <span style="color:var(--muted);font-weight:700">${esc(r.desc || '')}</span></div>
    <div style="background:#fee2e2;color:#b91c1c;font-weight:900;font-size:13px;border-radius:10px;padding:6px 10px;margin-bottom:8px">נמחק ע״י ${esc(r.deletedBy || '—')} · ${esc(_fmtWhen(r.deletedAt))}</div>
    ${row('היה בסטטוס', r._kind === 'arc' ? 'בתיקיית תשלום · ' + esc(r.archiveTitle || '') : esc(label[r.status] || r.status || ''))}
    ${row('נוצר', [esc(r.createdBy || ''), esc(_fmtWhen(r.createdAt))].filter(Boolean).join(' · '))}
    ${row('נשלח לפחח', [esc(_fmtWhen(r.sentAt)), r.takenBy ? 'לקח: ' + esc(r.takenBy) : ''].filter(Boolean).join(' · '))}
    ${row('חזר מהפחח', esc(_fmtWhen(r.returnedAt)))}
    ${row('שולם', esc(_fmtWhen(r.paidAt)))}
    ${row('מוקפא', r.onHold ? 'כן' : '')}
    ${row('סיימנו (מנהל)', r.mgrDone ? 'כן' : '')}
    ${row('עודכן בתוכנה', r.swUpdated ? 'כן' : '')}
    ${r.note ? `<div style="background:#fffbeb;border:1.5px solid #fcd34d;border-radius:10px;padding:8px 10px;margin:10px 0;font-weight:700">📝 הערה לפחח: ${esc(r.note)}</div>` : ''}
    <div style="font-weight:900;margin:12px 0 4px">🔧 חלקים${money && total ? ` · סה״כ ${total.toLocaleString('he-IL')} ₪` : ''}</div>
    ${items ? `<table style="width:100%;border-collapse:collapse;font-size:14px">${items}</table>` : '<div style="color:var(--muted);font-weight:700">לא נשמרו חלקים</div>'}
    ${(r.vladiItems || []).length ? `<div style="margin-top:8px;font-weight:700;font-size:13px">ולאדי: ${(r.vladiItems || []).map(v => esc(v.name || v)).join(' · ')}</div>` : ''}
    ${tripsHtml ? `<div style="font-weight:900;margin:12px 0 4px">🚗 תיעוד נסיעות</div>${tripsHtml}` : ''}
    <div style="display:flex;gap:8px;margin-top:14px">
      <button onclick="bsmTrashPrint('${esc(r.id)}')" style="flex:1;background:var(--dark);color:#fff;border:none;border-radius:12px;padding:12px;font-family:Heebo,sans-serif;font-weight:900;font-size:14px;cursor:pointer">🖨️ הדפס פתק</button>
      <button onclick="closeModal('modal-bsm-trash-view');bsmTrashRestore('${esc(r.id)}')" style="flex:1;background:#16a34a;color:#fff;border:none;border-radius:12px;padding:12px;font-family:Heebo,sans-serif;font-weight:900;font-size:14px;cursor:pointer">↩️ שחזר</button>
    </div>`;
}
function bsmTrashPrint(id) {
  const r = _bsmTrash.find(x => x.id === id);
  const f = r && _bshopNoteForm(id, r);
  if (!f) return;
  _printHtml(`<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8"><title>טופס הזמנת תיקון</title>
<style>@page { size: A4; margin: 18mm 16mm; }</style></head><body style="margin:0">${f.html('')}</body></html>`, 'bodyshop print', 'שגיאה בהדפסה');
}
Object.assign(window, { bsmTrashView, bsmTrashPrint });

async function bsmTrashRestore(id) {
  const r = _bsmTrash.find(x => x.id === id);
  if (!r) return;
  if (!_requireNet('שחזור הפתק')) return;
  try {
    const clean = { ...r };
    ['id', '_kind', '_id', 'deletedAt', 'deletedBy', 'archiveId', 'archiveTitle'].forEach(k => delete clean[k]);
    if (r._kind === 'arc') {
      const a = _bshopArchive.find(x => x.id === r.archiveId);
      if (!a) { showToast('התיקייה שממנה נמחק הרכב כבר לא קיימת — אי אפשר לשחזר אליה', 7000); return; }
      if (!confirm(`להחזיר את ${r.plate} לתיקייה "${a.title || ''}"?`)) return;
      const cars = [...(a.cars || []), clean];
      const total = cars.reduce((t, c) => t + Number(c.total || 0), 0);
      await _updateDoc(_docRef('bodyshop_archive', a.id), { cars, total });
    } else {
      if (!confirm(`לשחזר את הפתק של ${r.plate}?`)) return;
      await _setDoc(_docRef('bodyshop_jobs', r._id || r.id), clean);
      try {
        const ph = await window._getDoc(_docRef('bodyshop_deleted_photos', r.id));
        if (ph && ph.exists()) await _setDoc(_docRef('bodyshop_photos', r._id || r.id), ph.data());
      } catch (e) { console.warn('restore photo', e); }
    }
    const { deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
    await deleteDoc(_docRef('bodyshop_deleted', r.id)).catch(() => {});
    await deleteDoc(_docRef('bodyshop_deleted_photos', r.id)).catch(() => {});
    showToast('↩️ הפתק שוחזר');
  } catch (e) { console.error('trash restore', e); showToast('השחזור נכשל: ' + (e.code || e.message), 7000); }
}
async function bsmTrashPurge(id) {
  const r = _bsmTrash.find(x => x.id === id);
  if (!r || !confirm(`למחוק את הפתק של ${r.plate} סופית? אי אפשר יהיה לשחזר אותו.`)) return;
  try {
    const { deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
    await deleteDoc(_docRef('bodyshop_deleted', r.id));
    await deleteDoc(_docRef('bodyshop_deleted_photos', r.id)).catch(() => {});
    showToast('🗑 נמחק סופית');
  } catch (e) { showToast('המחיקה נכשלה: ' + (e.code || e.message), 6000); }
}
Object.assign(window, { bsmTrashRestore, bsmTrashPurge });

/* ── עדכון ידני של ההערכה ───────────────────────────────────────────
   נשמר על הפתק עצמו. ברגע שאיברהים ימלא מחירים — המחיר שלו מוצג
   במקומו, וההערכה כבר לא רלוונטית.                                */
let _bsEstId = null;

function bsmEditEstimate(id) {
  const j = _bshopJobs.find(x => x.id === id);
  if (!j) return;
  _bsEstId = id;
  const est = _bshopEstimate(j);
  const cur = Number(j.estManual) > 0 ? Number(j.estManual) : est.sum;
  const priced = (j.items || []).length - est.missing.length;
  const row = (l, v, warn) => `<div style="display:flex;justify-content:space-between;gap:10px;font-size:12.5px;padding:6px 0;border-bottom:1px solid var(--border)">
      <span style="color:var(--muted);font-weight:700">${l}</span>
      <b style="font-weight:900;color:${warn ? '#92400e' : 'var(--text)'}">${v}</b></div>`;
  document.getElementById('bs-est-plate').textContent = `${j.plate || ''}${j.desc ? ' · ' + j.desc : ''}`;
  document.getElementById('bs-est-lines').innerHTML =
    row(`${priced} ${priced === 1 ? 'חלק מתומחר' : 'חלקים מתומחרים'}`, est.sum.toLocaleString('he-IL') + ' ₪')
    // ההערה חיה כאן בלבד — הכרטיס רק נצבע בכתום כדי לרמוז עליה
    + (est.missing.length ? `<div style="margin-top:10px;background:#fffbeb;border:1.5px solid #f59e0b;border-right:5px solid #f59e0b;border-radius:10px;padding:9px 12px">
        <div style="font-size:12.5px;font-weight:900;color:#92400e">⚠️ ${est.missing.length === 1 ? 'חלק אחד לא נכלל בחישוב' : est.missing.length + ' חלקים לא נכללו בחישוב'} — אין להם מחיר קודם</div>
        <div style="font-size:12.5px;font-weight:800;color:#78350f;margin-top:4px;line-height:1.6">${est.missing.map(n => '· ' + esc(n)).join('<br>')}</div>
      </div>` : '');
  const inp = document.getElementById('bs-est-input');
  inp.value = cur || '';
  openModal('modal-bs-est');
  setTimeout(() => { try { inp.focus(); inp.select(); } catch (e) {} }, 120);
}
window.bsmEditEstimate = bsmEditEstimate;

async function bsmSaveEstimate() {
  if (!_bsEstId) return;
  const v = Number(document.getElementById('bs-est-input').value);
  if (!(v > 0)) return showToast('נא להזין סכום');
  try {
    await _updateDoc(_docRef('bodyshop_jobs', _bsEstId), { estManual: _bshopRound100(v) });
    closeModal('modal-bs-est');
    showToast('✅ ההערכה עודכנה');
  } catch (e) { showToast('⚠️ השמירה נכשלה: ' + (e.code || e.message), 6000); }
}
window.bsmSaveEstimate = bsmSaveEstimate;

// חזרה לחישוב האוטומטי — מוחק את ההערכה הידנית מהפתק
async function bsmClearEstimate() {
  if (!_bsEstId) return;
  try {
    const { deleteField } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
    await _updateDoc(_docRef('bodyshop_jobs', _bsEstId), { estManual: deleteField() });
    closeModal('modal-bs-est');
    showToast('חזר לחישוב האוטומטי');
  } catch (e) { showToast('⚠️ הפעולה נכשלה: ' + (e.code || e.message), 6000); }
}
window.bsmClearEstimate = bsmClearEstimate;

function _bshopJobCard(j, forWorker, held) {
  const total = _bshopTotal(j);
  const filled = (j.items || []).filter(it => Number(it.price) > 0).length;
  const desc = [j.desc].filter(Boolean).join(' ');
  /* עלות משוערת — רק אצל המנהל, רק כשהרכב אצל הפחח, ורק כל עוד
     איברהים לא תימחר. ב"מכוניות שסיימנו" ובארכיון המחיר שלו סופי
     ואין מה להעריך. */
  /* המחיר על הכרטיס: אצל איברהים כמו תמיד — הוא זה שמתמחר. אצל
     המנהל כמו תמיד. מי שקיבל את המסך לעבודה בלבד אינו רואה סכומים. */
  const money = forWorker || _bsmMoney();
  const showEst = !forWorker && _bsmMoney() && !held && j.status === 'at_shop' && total === 0;
  const est = showEst ? _bshopEstimate(j) : null;
  const manual = showEst && Number(j.estManual) > 0 ? Number(j.estManual) : null;
  const estVal = manual != null ? manual : (est ? est.sum : 0);
  // סימון המנהל "סיימנו עם הרכב": רק צבע ומקום ברשימה אצל המנהל. הרכב עדיין אצל הפחח, ואצלו שום דבר לא משתנה
  const mgrDone = !forWorker && j.status === 'at_shop' && !!j.mgrDone;
  return `<div class="${forWorker ? 'bshop-card-sm' : ''}${mgrDone ? ' bs-mgrdone' : ''}" onclick="${forWorker ? `bshopOpenFill('${j.id}')` : `bsmOpenJob('${j.id}')`}"
      style="border:2px solid ${mgrDone ? '#7dd3fc' : 'var(--border)'};border-radius:14px;padding:14px;margin-bottom:10px;background:${mgrDone ? '#e0f2fe' : 'var(--card)'};cursor:pointer">
    <div style="display:flex;justify-content:space-between;align-items:center;gap:10px">
      <div style="flex:1;min-width:0">
        <div class="bs-plate" style="font-weight:900;font-size:17px">${_brandIcon(j.maker)} ${
          // לחיצה על המספר מעתיקה אותו — אצל המנהל בלבד. אצל הפחח המספר
          // הוא טקסט רגיל, כדי שלחיצה לא תעתיק בטעות.
          forWorker ? esc(j.plate)
            : `<span onclick="event.stopPropagation();bsmCopyPlate('${esc(j.plate)}')" title="לחץ להעתקה"
             style="cursor:pointer;text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px">${esc(j.plate)} 📋</span>`}</div>
        ${desc ? `<div class="bs-desc" style="font-size:13px;color:var(--muted)">${esc(desc)}</div>` : ''}
      </div>
      ${money && total > 0 ? `<div style="text-align:left;white-space:nowrap">
        <div class="bs-total" style="font-size:18px;font-weight:900;color:var(--gold)">${total.toLocaleString('he-IL')} ₪</div>
        <div style="font-size:11px;font-weight:700;color:var(--muted)">לפני מע״מ</div>
      </div>` : ''}
      ${showEst && estVal > 0 ? (() => {
        // כתום כשיש חלק שלא נכלל בחישוב, אפור כשההערכה שלמה
        const warn = manual == null && est.missing.length > 0;
        const col = warn ? '#b45309' : 'var(--muted)';
        return `<div onclick="event.stopPropagation();bsmEditEstimate('${j.id}')" title="לחץ לעדכון ההערכה"
             style="cursor:pointer;text-align:left;white-space:nowrap">
          <div class="bs-total" style="font-size:18px;font-weight:900;color:${col}">~${estVal.toLocaleString('he-IL')} ₪</div>
          <div style="font-size:11px;font-weight:700;color:${col}">${manual != null ? '✏️ הערכה שלך' : warn ? '⚠️ עלות משוערת' : 'עלות משוערת'}</div>
        </div>`;
      })() : ''}
    </div>
    <div class="bs-meta" style="margin-top:8px;font-size:13px;color:var(--muted);display:flex;align-items:center;gap:8px;flex-wrap:wrap">
      <span>${(j.items || []).length} חלקים${filled ? ` · מולאו ${filled}` : ''}</span>
      ${_bshopDaysHtml(j)}
    </div>
    ${j.note ? `<div class="bs-note" style="margin-top:6px;font-size:13px">📝 ${esc(j.note)}</div>` : ''}
    ${j.photoFailed ? `<div class="bs-note" style="margin-top:6px;background:#fef3c7;color:#92400e;border-right:5px solid #d97706;border-radius:8px;padding:6px 9px;font-size:12px;font-weight:900">⚠️ התמונה לא נשמרה</div>` : ''}
    ${j.reportFailed && _BSHOP_TG_BACKUP ? `<div class="bs-note" style="margin-top:6px;background:#fee2e2;color:#991b1b;border-right:5px solid #dc2626;border-radius:8px;padding:6px 9px;font-size:12px;font-weight:900">⚠️ הגיבוי לטלגרם לא נשלח</div>` : ''}
    ${(() => {
      // a price of 0 is a real answer — only an empty field is missing
      const empty = (j.items || []).filter(it => it.price == null || it.price === '').length;
      if (j.status !== 'returned' || !empty) return '';
      const all = empty === (j.items || []).length;
      return `<div class="bs-note" style="margin-top:6px;background:#fee2e2;color:#991b1b;border-right:5px solid #dc2626;border-radius:8px;padding:6px 9px;font-size:12px;font-weight:900">⚠️ ${all ? 'לא עודכן תשלום' : 'חסר מחיר לחלק בפתק'}</div>`;
    })()}
    ${!forWorker ? '<div class="bs-fill"></div>' : ''}
    ${(j.photoThumb || j.photo) ? `<img id="bshop-card-img-${j.id}" src="${j.photo || j.photoThumb}" alt="" loading="lazy" style="margin-top:8px;width:100%;max-height:150px;object-fit:cover;object-position:${_bshopFocusCss(j)};border-radius:10px;display:block">`
      : held ? `<div class="bs-noimg" style="margin-top:8px;border-radius:10px;background:var(--surface2);display:flex;align-items:center;justify-content:center;font-size:34px">🚘</div>`
      : (!held && !forWorker ? `<button onclick="event.stopPropagation();bsmAddPhoto('${j.id}')" style="margin-top:8px;width:100%;background:#0ea5e9;color:#fff;border:none;border-radius:10px;padding:9px;font-family:'Heebo',sans-serif;font-size:13px;font-weight:800;cursor:pointer">📷 הוסף תמונה</button>` : '')}
    ${held ? `<button onclick="event.stopPropagation();bsmSetHold('${j.id}',false)"
      style="margin-top:10px;width:100%;background:var(--success);color:#fff;border:none;border-radius:10px;padding:11px;font-family:'Heebo',sans-serif;font-size:14px;font-weight:900;cursor:pointer">▶️ החזר לפעילות</button>
    <button onclick="event.stopPropagation();bsmDeleteOne('job:${j.id}')" title="מחיקה לתמיד"
      style="margin-top:8px;width:100%;background:transparent;color:#ef4444;border:2px solid #fecaca;border-radius:10px;padding:10px;font-family:'Heebo',sans-serif;font-size:14px;font-weight:900;cursor:pointer">🗑 מחיקה</button>` : ''}
    ${!held && !forWorker && j.status === 'returned' ? (j.swUpdated
      ? `<button onclick="event.stopPropagation();bsmSetSwUpdated('${j.id}',false)" title="בטל סימון"
          style="margin-top:10px;width:100%;background:var(--success);color:#fff;border:none;border-radius:10px;padding:10px;font-family:'Heebo',sans-serif;font-size:14px;font-weight:900;cursor:pointer">✅ עודכן בתוכנה</button>`
      : `<button onclick="event.stopPropagation();bsmSetSwUpdated('${j.id}',true)"
          style="margin-top:10px;width:100%;background:#b45309;color:#fff;border:none;border-radius:10px;padding:10px;font-family:'Heebo',sans-serif;font-size:14px;font-weight:900;cursor:pointer">💳 עדכנתי בתוכנה</button>`) : ''}
    ${!held && !forWorker && j.status === 'at_shop' ? (mgrDone
      ? `<button onclick="event.stopPropagation();bsmSetMgrDone('${j.id}',false)"
      style="margin-top:10px;width:100%;background:#0369a1;color:#fff;border:none;border-radius:10px;padding:10px;font-family:'Heebo',sans-serif;font-size:14px;font-weight:900;cursor:pointer">↩ החזר רכב לפחח</button>`
      : `<button onclick="event.stopPropagation();bsmSetMgrDone('${j.id}',true)"
      style="margin-top:10px;width:100%;background:var(--dark);color:#fff;border:none;border-radius:10px;padding:10px;font-family:'Heebo',sans-serif;font-size:14px;font-weight:900;cursor:pointer">✅ סיימנו עם הרכב</button>`) : ''}
    ${!held && !forWorker && j.status === 'draft' ? `<div style="display:flex;gap:8px;margin-top:10px">
      <button onclick="event.stopPropagation();bsmSendToShop('${j.id}')"
        style="flex:1;min-width:0;background:var(--success);color:#fff;border:2px solid var(--success);border-radius:10px;padding:8px 4px;font-family:'Heebo',sans-serif;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap"><span class="bs-wide">📤 שלח לאיברהים</span><span class="bs-narrow">📤 שלח</span></button>
      <button onclick="event.stopPropagation();(window.innerWidth <= 900 ? bsmShareNote : bsmPrint)('${j.id}')"
        style="flex:1;min-width:0;background:var(--dark);color:#fff;border:2px solid var(--dark);border-radius:10px;padding:8px 4px;font-family:'Heebo',sans-serif;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap"><span class="bs-wide">🖨️ הדפס פתק</span><span class="bs-narrow">📤 שלח קובץ</span></button>
    </div>` : ''}
    ${!held && !forWorker && j.status !== 'returned' ? `<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:8px">
      <button onclick="event.stopPropagation();bsmDeleteOne('job:${j.id}')" title="מחיקה לתמיד"
        style="flex:1;min-width:0;background:transparent;color:#ef4444;border:2px solid #fecaca;border-radius:10px;padding:8px 4px;font-family:'Heebo',sans-serif;font-size:12.5px;font-weight:800;cursor:pointer">🗑 מחיקה</button>
      <button onclick="event.stopPropagation();bsmSetHold('${j.id}',true)" title="הוצא מהמסך עד שתחזיר אותו"
        style="flex:1;min-width:0;background:#e0f2fe;color:#0369a1;border:2px solid #7dd3fc;border-radius:10px;padding:8px 4px;font-family:'Heebo',sans-serif;font-size:12.5px;font-weight:800;cursor:pointer">❄️ הקפאה</button>
      ${j.status === 'at_shop' ? `<button class="bsm-ret" onclick="event.stopPropagation();bsmReturnToDraft('${j.id}')" title="החזר את הפתק לממתינים לשליחה"
        style="flex:1 1 100%;min-width:0;background:#fef3c7;color:#92400e;border:2px solid #fcd34d;border-radius:10px;padding:8px 4px;font-family:'Heebo',sans-serif;font-size:12.5px;font-weight:800;cursor:pointer;white-space:nowrap">↩ החזר לממתין לשליחה</button>` : ''}
    </div>` : ''}
  </div>`;
}

// the same folders the manager sees, in the panel beater's own screen
function _bshopRenderWorkerArchive() {
  const c = document.getElementById('bshop-archive');
  if (!c) return;
  c.innerHTML = _bshopArchive.length
    ? _bshopArchive.map(a => `<div onclick="bsmOpenArchive('${a.id}')"
        style="display:flex;align-items:center;gap:10px;border:2px solid var(--border);border-radius:14px;padding:14px;background:var(--card);cursor:pointer">
        <div style="font-size:26px">📁</div>
        <div style="flex:1;min-width:0">
          <div style="font-weight:900;font-size:16px">${esc(a.title || '')}</div>
          <div style="font-size:13px;color:var(--muted)">${(a.cars || []).length} רכבים</div>
        </div>
        <div style="font-size:17px;font-weight:900;color:var(--gold);white-space:nowrap">${Number(a.total || 0).toLocaleString('he-IL')} ₪</div>
      </div>`).join('')
    : `<div class="bshop-span" style="padding:16px;text-align:center;color:var(--muted)">עדיין לא נסגר חשבון</div>`;
}

/* חתימה של מה שבאמת מצויר על המסך של הפחח. כל כתיבה במסד — גם כזו שלא
   נוגעת בו — הפעילה ציור מחדש, והמסך "קפץ" באמצע עבודה. עכשיו הציור רץ
   רק כשמשהו שהוא רואה השתנה באמת. */
function _bshopWorkerSig(jobs) {
  return JSON.stringify(jobs.map(j => [
    j.id, j.plate, j.desc, j.status, j.note, j.photoThumb ? 1 : 0, j.swUpdated ? 1 : 0,
    (j.items || []).map(it => `${it.name}:${it.price ?? ''}`).join('|'),
  ]));
}
let _bshopWorkerSigLast = null;
let _bshopWorkerPending = false;

function _bshopRenderWorker(force) {
  const openC = document.getElementById('bshop-open');
  const retC  = document.getElementById('bshop-returned');
  if (!openC || !retC) return;
  const open = _bshopJobs.filter(j => j.status === 'at_shop');
  const ret  = _bshopJobs.filter(j => j.status === 'returned');
  // בזמן שהפתק פתוח לעריכה לא מציירים מחדש מתחתיו — הציור מחכה לסגירה
  const fill = document.getElementById('modal-bshop-fill');
  if (!force && fill && fill.classList.contains('open')) { _bshopWorkerPending = true; return; }
  const sig = _bshopWorkerSig(_bshopJobs);
  if (!force && sig === _bshopWorkerSigLast) return;   // שום דבר לא השתנה
  _bshopWorkerSigLast = sig;
  openC.innerHTML = open.length ? open.map(j => _bshopJobCard(j, true)).join('')
    : `<div class="bshop-span" style="padding:24px;text-align:center;color:var(--muted)">${
        _bshopJobs.length ? 'אין רכבים אצלך כרגע' : 'לא התקבלו פתקים מהשרת — בדוק חיבור'}</div>`;
  const bd = document.getElementById('bshop-build');
  if (bd) bd.textContent = 'גרסה ' + APP_BUILD;
  const sum = ret.reduce((s, j) => s + _bshopTotal(j), 0);
  // the money is what he came to see — it sits above the cars, not under them
  const totC = document.getElementById('bshop-returned-total');
  if (totC) totC.innerHTML = ret.length ? _bshopTotalsHtml(sum) : '';
  retC.innerHTML = ret.length
    ? ret.map(j => _bshopJobCard(j, true)).join('')
    : `<div class="bshop-span" style="padding:16px;text-align:center;color:var(--muted)">עדיין לא סיימת רכבים</div>`;
  _bshopUpgradeCardPhotos();
  _bshopRenderWorkerArchive();
}

// הציור שנדחה בזמן שהפתק היה פתוח מתבצע ברגע שהוא נסגר
function _bshopFillClosed() {
  _bshopFillId = null;
  if (!_bshopWorkerPending) return;
  _bshopWorkerPending = false;
  _bshopRenderWorker(true);
}
window._bshopFillClosed = _bshopFillClosed;

let _bshopFillMgr = false;   // the manager edits the same note, with more freedom
/* מי שמסדר את הפתק מהמגרש — המנהל או משה — עורך את רשימת החלקים.
   רק המנהל רואה את המחירים שאיברהים רשם. לכן שני דגלים נפרדים:
   אחד לעריכה ואחד לכסף. */
let _bshopFillMoney = false;

function bshopOpenFill(id) {
  _bsmMAddFor = null;
  const j = _bshopJobs.find(x => x.id === id);
  if (!j) return;
  _bshopFillId = id;
  _bshopFillMgr = (typeof _canBodyshop === 'function') ? _canBodyshop() : currentUser?.role === 'manager';
  _bshopFillMoney = currentUser?.role === 'manager';
  const _set = (elId, txt) => { const e = document.getElementById(elId); if (e) e.textContent = txt; };
  _set('bshop-fill-hint', !_bshopFillMgr
    ? 'רשום מחיר ליד כל חלק שצבעת. חלק שלא עשית — השאר ריק.'
    : _bshopFillMoney
      ? 'אפשר להוסיף ולהוריד חלקים. המחירים נרשמים על ידי איברהים בלבד.'
      : 'אפשר להוסיף ולהוריד חלקים.');
  _set('bshop-fill-add', _bshopFillMgr ? '➕ הוסף חלק' : '➕ צבעתי עוד חלק');
  const prn = document.getElementById('bshop-fill-print');
  if (prn) prn.style.display = _bshopFillMgr ? '' : 'none';
  // גם בפתק הפתוח — העתקה בלחיצה אצל המנהל בלבד
  document.getElementById('bshop-fill-title').innerHTML =
    `${_brandIcon(j.maker)} ${_bshopFillMgr
      ? `<span onclick="bsmCopyPlate('${esc(j.plate)}')" title="לחץ להעתקה"
       style="cursor:pointer;text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px">${esc(j.plate)} 📋</span>`
      : esc(j.plate)}${j.desc ? ' · ' + esc(j.desc) : ''}`;
  if (!j.desc) _bshopFillCarDetails(id);   // an old note with no car details
  const fp = document.getElementById('bshop-fill-photo');
  const small = j.photo || j.photoThumb || '';
  if (fp) fp.innerHTML = small
    ? `<img id="bshop-fill-img" src="${small}" alt="" onclick="openLightbox(this.src)" style="width:100%;max-height:220px;object-fit:cover;object-position:${_bshopFocusCss(j)};border-radius:12px;margin-bottom:12px;cursor:zoom-in;display:block">` : '';
  if (small) _bshopLoadFullPhoto(id).then(() => _bshopFixFocus(_bshopJobs.find(x => x.id === id)));
  // גם מהפתק המלא אפשר להוסיף או להחליף תמונה (מהמצלמה או מהגלריה) — למשל כששכחו לצלם
  if (fp && _bshopFillMgr) fp.insertAdjacentHTML('beforeend', `<button type="button" onclick="bsmAddPhoto('${id}')" style="width:100%;margin:0 0 12px;background:#0ea5e9;color:#fff;border:none;border-radius:10px;padding:10px;font-family:'Heebo',sans-serif;font-size:14px;font-weight:800;cursor:pointer">📷 ${small ? 'החלף תמונה' : 'הוסף תמונה'}</button>`);
  // the manager's note is the first thing that must be read, so it sits above
  // the parts, in large type, marked in yellow
  const noteEl = document.getElementById('bshop-fill-note');
  if (noteEl) noteEl.innerHTML = j.note
    ? `<div style="background:#fef08a;color:#000;border-right:6px solid #eab308;border-radius:12px;padding:14px 16px;margin-bottom:14px;font-size:20px;font-weight:900;line-height:1.5">📝 ${esc(j.note)}</div>`
    : '';
  // a car already marked as finished can still have its prices corrected,
  // it just does not need the green button any more
  const isDone = j.status === 'returned';
  const doneBtn = document.getElementById('bshop-fill-done');
  if (doneBtn) doneBtn.style.display = (isDone || _bshopFillMgr) ? 'none' : '';
  const doneNote = document.getElementById('bshop-fill-donenote');
  if (doneNote) doneNote.style.display = (isDone && !_bshopFillMgr) ? 'block' : 'none';
  _bshopSetSaved('');
  const _row = (it, i) => `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
      ${(it.addedByShop || _bshopFillMgr) ? `<button type="button" onclick="bshopRemovePart(${i})" title="הורד מהרשימה" style="background:#ef4444;color:#fff;border:none;border-radius:8px;width:30px;height:30px;font-size:15px;cursor:pointer">✕</button>` : ''}
      <div style="flex:1;min-width:0">
        <div style="font-size:15px;font-weight:700">${esc(it.name)}</div>
        ${it.addedByShop ? `<div style="font-size:12px;font-weight:800;color:#b45309">➕ איברהים הוסיף</div>` : ''}
      </div>
      ${!_bshopFillMgr
        ? `<input type="text" inputmode="numeric" enterkeyhint="next" class="form-input bshop-price" data-i="${i}"
             value="${it.price != null && it.price !== '' ? it.price : ''}" placeholder="מחיר"
             onfocus="_bshopCaretEnd(this)" oninput="this.value=this.value.replace(/[^0-9]/g,'');_bshopRecalc();_bshopAutoSave()"
             onblur="_bshopAutoSave(true)" style="width:110px;text-align:center;font-size:17px;font-weight:800">`
        : _bshopFillMoney
          ? `<div style="width:110px;text-align:center;font-size:17px;font-weight:800;color:${it.price == null || it.price === '' ? 'var(--muted)' : 'var(--text)'}">${it.price == null || it.price === '' ? '—' : Number(it.price).toLocaleString('he-IL')}</div>`
          : ''}
      ${_bshopFillMgr && !_bshopFillMoney ? '' : `<span style="font-size:15px;font-weight:800;color:var(--muted)">₪</span>`}
    </div>`;
  // the index stays the one from j.items, so grouping does not disturb saving
  const rows = (j.items || []).map((it, i) => ({ it, i }));
  // the panel beater gets a plain list of parts; the categories are the
  // manager's way of organising them and only clutter his screen
  document.getElementById('bshop-fill-items').innerHTML = _bshopFillMgr
    ? _bshopByGroup(rows.map(r => r.it.name)).map(([g, list]) =>
        _bshopGroupTitle(g, _BSHOP_GROUP_CAR) + list.map(n => {
          const r = rows.find(x => x.it.name === n && !x.used);
          if (r) r.used = true;
          return r ? _row(r.it, r.i) : '';
        }).join('')
      ).join('')
    : rows.map(r => _row(r.it, r.i)).join('');
  _bshopRecalc();
  openModal('modal-bshop-fill');
}
window.bshopOpenFill = bshopOpenFill;

/* A note written before the details were pulled shows a bare plate number. The
   car is looked up once, written onto the note, and from then on everybody sees
   it — the card, the note and the printed form. */
async function _bshopFillCarDetails(id) {
  const j = _bshopJobs.find(x => x.id === id);
  if (!j || j.desc) return;
  const plate = String(j.plate || '').replace(/\D/g, '');
  if (!plate) return;
  try {
    const rec = await _pcFilterLookup(plate, plate);
    const maker = rec ? _cleanMaker(rec['tozeret_nm'] || '') : '';
    const model = rec ? (rec['kinuy_mishari'] || rec['degem_nm'] || '') : '';
    if (!rec || !(maker || model)) return;
    const desc = [maker, model, rec['shnat_yitzur'] || '', rec['tzeva_rechev'] || ''].filter(Boolean).join(' ');
    j.desc = desc; j.maker = maker;
    const title = document.getElementById('bshop-fill-title');
    if (title && _bshopFillId === id) title.innerHTML = `${_brandIcon(maker)} ${_bshopFillMgr
      ? `<span onclick="bsmCopyPlate('${esc(j.plate)}')" title="לחץ להעתקה"
      style="cursor:pointer;text-decoration:underline;text-decoration-style:dotted;text-underline-offset:3px">${esc(j.plate)} 📋</span>`
      : esc(j.plate)} · ${esc(desc)}`;
    // only the manager writes it back, so a note is never edited from two sides
    if (currentUser?.role === 'manager') {
      await _updateDoc(_docRef('bodyshop_jobs', id), { desc, maker, updatedAt: _serverTs() });
    }
  } catch (e) { /* the note works fine without the details */ }
}

/* The panel beater paints what the car needs, not always what is written on the
   note. A part he did not paint he simply leaves empty; a part he added himself
   he picks off a list of buttons — no typing, no prices to look up. */

// prices live in the inputs until they are saved; copy them onto the job before
// the list is redrawn, otherwise what he already typed would be lost
function _bshopSyncPrices(j) {
  document.querySelectorAll('.bshop-price').forEach(el => {
    const i = Number(el.dataset.i);
    if (j.items?.[i]) j.items[i].price = el.value === '' ? null : Number(el.value);
  });
}

/* מקלדת המספרים באייפון אין בה אנטר. לכן כשהאצבע בשדה מחיר מופיע כפתור
   "הבא ◀" צמוד למקלדת, ואנטר במקלדת רגילה עושה אותו דבר: עוברים ישר
   לחלק הבא, והמקלדת נשארת פתוחה. בשדה האחרון הכפתור הופך ל"סיום". */
let _bshopNextBtn = null;
function _bshopPriceFields() { return [...document.querySelectorAll('#bshop-fill-items .bshop-price')]; }
function _bshopGoNext(from) {
  const all = _bshopPriceFields();
  const i = all.indexOf(from);
  const next = i >= 0 ? all[i + 1] : null;
  if (next) { next.focus(); try { next.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) {} }
  else if (from) from.blur();
}
function _bshopPlaceNext() {
  const b = _bshopNextBtn; if (!b || b.style.display === 'none') return;
  const vv = window.visualViewport;
  const bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
  b.style.top = Math.max(8, bottom - b.offsetHeight - 2) + 'px';
}
function _bshopNextUpdate() {
  const el = document.activeElement;
  const on = !!(el && el.classList && el.classList.contains('bshop-price') && el.closest('#bshop-fill-items'));
  if (!_bshopNextBtn) {
    const b = document.createElement('button');
    b.type = 'button';
    b.style.cssText = 'position:fixed;left:8px;z-index:2000;min-width:104px;display:none;background:var(--gold,#d4af37);color:#000;border:none;border-radius:999px;padding:13px 22px;font-family:Heebo,sans-serif;font-size:18px;font-weight:900;box-shadow:0 3px 12px rgba(0,0,0,.3);cursor:pointer';
    // לא לקחת את המיקוד מהשדה — אחרת המקלדת נסגרת. ב-iOS ביטול touchstart מבטל גם את ה-click,
    // ולכן הפעולה רצה ב-touchend (ובלחיצת עכבר רגילה ב-click)
    const run = () => { const a = document.activeElement; if (a && a.classList.contains('bshop-price')) _bshopGoNext(a); };
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('touchstart', e => e.preventDefault(), { passive: false });
    b.addEventListener('touchend', e => { e.preventDefault(); run(); }, { passive: false });
    b.addEventListener('click', run);
    document.body.appendChild(b);
    _bshopNextBtn = b;
  }
  if (on) {
    const all = _bshopPriceFields();
    _bshopNextBtn.textContent = all.indexOf(el) < all.length - 1 ? 'הבא ◀' : '✓ סיום';
    _bshopNextBtn.style.display = '';
    _bshopPlaceNext();
  } else _bshopNextBtn.style.display = 'none';
}
document.addEventListener('focusin', () => setTimeout(_bshopNextUpdate, 60));
document.addEventListener('focusout', () => setTimeout(_bshopNextUpdate, 120));
document.addEventListener('keydown', e => {
  const t = e.target;
  if (e.key === 'Enter' && t && t.classList && t.classList.contains('bshop-price') && t.closest('#bshop-fill-items')) {
    e.preventDefault(); _bshopGoNext(t);
  }
});
if (window.visualViewport) {
  visualViewport.addEventListener('resize', () => setTimeout(_bshopPlaceNext, 30));
  visualViewport.addEventListener('scroll', _bshopPlaceNext);
}

function openBshopAddPart() {
  const j = _bshopJobs.find(x => x.id === _bshopFillId);
  const c = document.getElementById('bshop-add-list');
  if (!j || !c) return;
  const taken = (j.items || []).map(it => it.name);
  const left = _bshopItems.filter(n => !taken.includes(n));

  const btn = n => `<button type="button" onclick="bshopAddPart(this.dataset.n)" data-n="${esc(n)}"
    style="background:var(--bg);color:var(--text);border:2px solid var(--border);border-radius:12px;padding:12px 16px;font-family:'Heebo',sans-serif;font-size:16px;font-weight:800;cursor:pointer">${esc(n)}</button>`;
  // picking a part is easier by area of the car, so the categories stay here
  // for both of them — it is only the note itself that stays plain for him
  c.innerHTML = !left.length
    ? `<div style="padding:16px;text-align:center;color:var(--muted)">כל החלקים כבר ברשימה</div>`
    : _bshopByGroup(left).map(([g, list]) =>
        _bshopGroupTitle(g, _BSHOP_GROUP_CAR) + `<div style="display:flex;flex-wrap:wrap;gap:8px">${list.map(btn).join('')}</div>`).join('');
  const other = document.getElementById('bshop-add-other');
  if (other) other.value = '';
  openModal('modal-bshop-add');
}
window.openBshopAddPart = openBshopAddPart;

function bshopAddPart(name) {
  // נבחר מחלונית הרכב של הטלפון — חוזרים אליה ולא פותחים את עורך הפתק
  if (_bsmMAddFor && _bsmMAddFor === _bshopFillId) return _bsmMAddPartDone(_bshopFillId, name);
  const j = _bshopJobs.find(x => x.id === _bshopFillId);
  if (!j) return;
  _bshopSyncPrices(j);
  // only a part the panel beater added carries his name
  j.items = [...(j.items || []), { name, price: null, ...(_bshopFillMgr ? {} : { addedByShop: true }) }];
  closeModal('modal-bshop-add');
  bshopOpenFill(_bshopFillId);
  _bshopAutoSave(true);
  showToast('נוסף — רשום כמה זה עלה');
}
window.bshopAddPart = bshopAddPart;

// a part nobody thought of — typed once, for this car only
function bshopAddOtherPart() {
  const el = document.getElementById('bshop-add-other');
  const name = (el?.value || '').trim();
  if (!name) return;
  const j = _bshopJobs.find(x => x.id === _bshopFillId);
  if ((j?.items || []).some(it => it.name === name)) { el.value = ''; return showToast('החלק כבר ברשימה'); }
  el.value = '';
  bshopAddPart(name);
}
window.bshopAddOtherPart = bshopAddOtherPart;

function bshopRemovePart(i) {
  const j = _bshopJobs.find(x => x.id === _bshopFillId);
  if (!j || !j.items?.[i]) return;
  if (!confirm(`להוריד את ${j.items[i].name} מהרשימה?`)) return;
  _bshopSyncPrices(j);
  j.items = j.items.filter((_, k) => k !== i);
  bshopOpenFill(_bshopFillId);
  _bshopAutoSave(true);
}
window.bshopRemovePart = bshopRemovePart;

// swap the thumbnail for the full photo once it arrives; failing is harmless,
// the small copy stays on screen
// The full photo lives in its own document. It is fetched once per note and
// kept on the job in memory, so the card and the open note both show it sharp
// instead of a stretched thumbnail.
async function _bshopFullPhoto(id) {
  const j = _bshopJobs.find(x => x.id === id);
  if (j?.photo) return j.photo;
  if (!window._getDoc || !window._docRef) return '';
  try {
    const snap = await window._getDoc(_docRef('bodyshop_photos', id));
    const url = snap.exists() ? snap.data().photo : '';
    if (url && j) j.photo = url;
    return url;
  } catch (e) { return ''; }   // thumbnail is good enough
}

async function _bshopLoadFullPhoto(id) {
  const url = await _bshopFullPhoto(id);
  const img = document.getElementById('bshop-fill-img');
  if (url && img && _bshopFillId === id) img.src = url;
}

// after a list is drawn, upgrade every card that is still showing a thumbnail
function _bshopUpgradeCardPhotos() {
  for (const j of _bshopJobs) {
    const img = document.getElementById('bshop-card-img-' + j.id);
    if (!img) continue;
    if (j.photo) { _bshopFixFocus(j); continue; }
    _bshopFullPhoto(j.id).then(url => {
      const el = document.getElementById('bshop-card-img-' + j.id);
      if (url && el) el.src = url;
      _bshopFixFocus(j);
    });
  }
}

/* Notes written before the plate was looked for keep no focus point, so their
   picture is cropped through the middle and the plate falls out of view. The
   point is worked out here from the photo itself, once per note. */
async function _bshopFixFocus(j) {
  if (!j || j.photoFocus || j._focusTried || !j.photo) return;
  j._focusTried = true;
  const focus = await _bsmPlateFocus(j.photo).catch(() => null);
  if (!focus) return;
  j.photoFocus = focus;
  const css = _bshopFocusCss(j);
  const card = document.getElementById('bshop-card-img-' + j.id);
  if (card) card.style.objectPosition = css;
  const open = document.getElementById('bshop-fill-img');
  if (open && _bshopFillId === j.id) open.style.objectPosition = css;
  // kept on the note, so it is only worked out once and everybody sees it
  if (currentUser?.role === 'manager') {
    await _updateDoc(_docRef('bodyshop_jobs', j.id), { photoFocus: focus }).catch(() => {});
  }
}

/* Coming back to a price already written, the cursor used to land before the
   first digit — backspace then did nothing. It is put after the last digit. */
function _bshopCaretEnd(el) {
  setTimeout(() => {
    const n = el.value.length;
    try { el.setSelectionRange(n, n); } catch (e) {}
  }, 0);
}
window._bshopCaretEnd = _bshopCaretEnd;

function _bshopRecalc() {
  let t = 0;
  const fields = document.querySelectorAll('.bshop-price');
  if (fields.length) fields.forEach(el => { t += Number(el.value) || 0; });
  else {
    // the manager sees the prices as text, so the total comes from the note
    const j = _bshopJobs.find(x => x.id === _bshopFillId);
    t = _bshopTotal(j || {});
  }
  const el = document.getElementById('bshop-fill-total');
  if (el) el.textContent = t.toLocaleString('he-IL') + ' ₪';
  /* שורת הסיכום כולה — הכיתוב ״סה״כ״ והסכום — אינה שייכת למי שאינו
     רואה מחירים. el עצמו הוא div, ולכן לוקחים את ההורה ולא closest. */
  const sumRow = el && el.parentElement;
  if (sumRow) sumRow.style.display = (_bshopFillMgr && !_bshopFillMoney) ? 'none' : 'flex';
}
window._bshopRecalc = _bshopRecalc;

// The panel beater must never have to press save. Every keystroke schedules a
// write, and leaving a field writes immediately.
let _bshopSaveTimer = null;
function _bshopSetSaved(txt) {
  const el = document.getElementById('bshop-fill-saved');
  // מי שאינו רואה מחירים עורך חלקים, ולכן הניסוח הכללי מתאים לו
  const dflt = (_bshopFillMgr && !_bshopFillMoney) ? 'השינויים נשמרים לבד' : 'המחירים נשמרים לבד';
  if (el) el.textContent = txt || dflt;
}
function _bshopAutoSave(now) {
  if (!_bshopFillId) return;
  clearTimeout(_bshopSaveTimer);
  _bshopSetSaved('שומר…');
  _bshopSaveTimer = setTimeout(() => bshopSave(false, true), now ? 0 : 700);
}
window._bshopAutoSave = _bshopAutoSave;

// הגיבוי בטלגרם לאיברהים מוקפא עד שיהיה לו חשבון מקושר. כל הקוד למטה
// שלם ומוכן — להחזרה מספיק להפוך את הדגל הזה ל-true ולקשר אותו במסך
// הגדרות טלגרם בשורה "איברהים".
const _BSHOP_TG_BACKUP = false;

// the whole note in one message: the car, what was painted, and the money
async function _bshopReportDone(j, id) {
  if (!_BSHOP_TG_BACKUP) return;   // מוקפא — בלי שליחה ובלי התראות כישלון
  try {
    const ils = n => Math.round(n).toLocaleString('he-IL') + ' ₪';
    const sum = (j.items || []).reduce((t, it) => t + (Number(it.price) || 0), 0);
    const vat = sum * _VAT_RATE;
    const lines = (j.items || []).map(it =>
      `• ${it.name}${it.addedByShop ? ' (הוסיף איברהים)' : ''} — ${it.price == null || it.price === '' ? 'לא תומחר' : ils(Number(it.price))}`);
    const msg = [
      '🔨 סיום עבודת פחחות',
      `🚗 ${j.plate || ''}${j.desc ? ' · ' + j.desc : ''}`,
      j.note ? `📝 ${j.note}` : '',
      j.sentAt ? `📅 נשלח: ${new Date(j.sentAt).toLocaleDateString('he-IL')}` : '',
      `✅ הסתיים: ${new Date().toLocaleDateString('he-IL')} ${new Date().toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' })}`,
      '',
      ...lines,
      '',
      `סכום לתשלום: ${ils(sum)}`,
      `מע״מ ${Math.round(_VAT_RATE * 100)}%: ${ils(vat)}`,
      `סה״כ כולל מע״מ: ${ils(sum + vat)}`,
    ].filter(Boolean).join('\n');
    // the backup either arrived or it did not — silence would let a note be
    // finished with nobody holding a copy of it
    const contacts = await _loadDriverContacts();
    const chatId = contacts['איברהים']?.telegramId;
    let ok = chatId ? await _sendTelegram(chatId, msg) : false;
    // the car's picture belongs in the backup too, so the record outside the
    // app is the whole note and not only its words
    if (ok && chatId) {
      const photo = await _bshopFullPhoto(j.id).catch(() => '');
      if (photo) await _sendTelegramPhoto(chatId, photo, `🚗 ${j.plate || ''}`).catch(() => {});
    }
    if (id) {
      await _updateDoc(_docRef('bodyshop_jobs', id),
        ok ? { reportedAt: new Date().toISOString(), reportFailed: false }
           : { reportFailed: true }).catch(() => {});
    }
    if (!ok) {
      showToast(chatId ? '⚠️ הגיבוי לטלגרם לא נשלח — הפתק נשמר' : '⚠️ טלגרם לא מוגדר לאיברהים — לא נשלח גיבוי', 7000);
      // the manager must know too, even if the panel beater misses the toast
      _notifyDriver('ליאל', `⚠️ גיבוי טלגרם נכשל לרכב ${j.plate || ''} — הפתק נשמר במערכת בלבד`).catch(() => {});
    }
  } catch (e) {
    console.error('bodyshop telegram report', e);
    showToast('⚠️ הגיבוי לטלגרם נכשל — הפתק נשמר', 7000);
    if (id) await _updateDoc(_docRef('bodyshop_jobs', id), { reportFailed: true }).catch(() => {});
  }
}

async function bshopSave(markDone, silent) {
  const j = _bshopJobs.find(x => x.id === _bshopFillId);
  if (!j) return;
  // a car is only finished once every part carries a price — 0 is an answer,
  // an empty field is not. This is what makes the Telegram backup complete.
  if (markDone) {
    const empty = [...document.querySelectorAll('.bshop-price')].filter(el => el.value.trim() === '');
    if (empty.length) {
      empty.forEach(el => {
        el.style.borderColor = '#dc2626';
        el.style.background = '#fee2e2';
        setTimeout(() => { el.style.borderColor = ''; el.style.background = ''; }, 2500);
      });
      empty[0].scrollIntoView({ behavior: 'smooth', block: 'center' });
      empty[0].focus();
      return showToast(`נא למלא מחיר לכל החלקים — חסרים ${empty.length}. חלק שלא עשית — רשום 0`, 5000);
    }
  }
  if (markDone) clearTimeout(_bshopSaveTimer);
  const items = (j.items || []).map(it => ({ ...it }));
  document.querySelectorAll('.bshop-price').forEach(el => {
    const i = Number(el.dataset.i);
    if (items[i]) items[i].price = el.value === '' ? null : Number(el.value);
  });
  const payload = { items, updatedAt: _serverTs() };
  if (markDone) { payload.status = 'returned'; payload.returnedAt = new Date().toISOString(); }
  const wasDone = j.status === 'returned';
  try {
    await _updateDoc(_docRef('bodyshop_jobs', _bshopFillId), payload);
    // a finished car is reported to Telegram, so the note also lives outside
    // the app and nothing is lost if a phone is
    if (markDone && !wasDone) _bshopReportDone({ ...j, items }, _bshopFillId);
    // a backup that failed earlier is retried on the next save
    else if (j.reportFailed && j.status === 'returned') _bshopReportDone({ ...j, items }, _bshopFillId);
    if (silent) { _bshopSetSaved('✓ נשמר'); return; }
    closeModal('modal-bshop-fill');
    _bshopFillClosed();
    showToast(markDone ? '✅ הרכב סומן כמוכן' : '💾 נשמר');
  } catch (e) {
    if (silent) { _bshopSetSaved('⚠️ לא נשמר — בדוק חיבור'); return; }
    showToast('שגיאה בשמירה — נסה שוב');
  }
}
window.bshopSave = bshopSave;

/* ---- the manager's screen ---- */
/* The manager's screen is split the same way, behind its own menu button. */
const _BSM_VIEWS = { draft: 1, open: 1, done: 1, arc: 1, stats: 1 };
let _bsmView = 'open';
let _bsmAutoView = false;   // pick the opening screen once, on entry

// קיפול ופתיחה של ערמת הפעולות במחשב
function bsmToggleActions() {
  document.getElementById('bsm-top-actions')?.classList.toggle('open');
}
// לחיצה על אחת הפעולות סוגרת את הערמה, כדי שלא תישאר פתוחה מעל המסך
document.addEventListener('click', e => {
  const stack = document.getElementById('bsm-actions-stack');
  const wrap = document.getElementById('bsm-top-actions');
  if (!stack || !wrap || !wrap.classList.contains('open')) return;
  if (e.target.closest('#bsm-actions-stack .bsm-fab')) wrap.classList.remove('open');
});
window.bsmToggleActions = bsmToggleActions;

function toggleBsmMenu(force) {
  const m = document.getElementById('bsm-menu');
  if (!m) return;
  m.style.display = (force != null ? force : m.style.display === 'none') ? 'block' : 'none';
}
window.toggleBsmMenu = toggleBsmMenu;

/* Everything here comes from what is already stored: the payment folders and
   the open cycle. Nothing new is collected. */
function _bsmRenderStats() {
  const c = document.getElementById('bsm-stats-body');
  if (!c) return;
  // סכום מדויק — אגורות מוצגות רק כשיש, בלי עיגול
  const ils = n => (Math.round(n * 100) / 100).toLocaleString('he-IL', { maximumFractionDigits: 2 }) + ' ₪';

  // ── money ──
  const byMonth = {};
  let paidTotal = 0, paidCars = 0;
  for (const a of _bshopArchive) {
    paidTotal += Number(a.total || 0);
    paidCars += (a.cars || []).length;
    const d = a.paidAt ? new Date(a.paidAt) : null;
    if (d && !isNaN(d)) {
      const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      byMonth[k] = (byMonth[k] || 0) + Number(a.total || 0);
    }
  }
  const openSum = _bshopJobs.filter(j => j.status !== 'draft').reduce((t, j) => t + _bshopTotal(j), 0);
  // the calendar year, january through december, read left to right
  const now = new Date();
  const yr = now.getFullYear();
  const months = [];
  for (let m = 1; m <= 12; m++) {
    months.push({ key: `${yr}-${String(m).padStart(2, '0')}`, label: `${m}/${String(yr).slice(2)}` });
  }
  const maxMonth = Math.max(1, ...months.map(m => byMonth[m.key] || 0));
  // הממוצע לרכב כולל גם רכבים שסיימנו וטרם שולמו — העבודה עליהם כבר
  // נגמרה והסכום שלהם ידוע, אז הם חלק מהתמונה בדיוק כמו רכב ששולם
  const doneJobs = _bshopJobs.filter(j => j.status === 'returned');
  const doneSum = doneJobs.reduce((t, j) => t + _bshopTotal(j), 0);
  const avgCars = paidCars + doneJobs.length;
  const avgPerCar = avgCars ? (paidTotal + doneSum) / avgCars : 0;
  const avgSub = doneJobs.length
    ? `${avgCars} רכבים · ${paidCars} ששולמו ו-${doneJobs.length} שסיימנו`
    : `${paidCars} רכבים ששולמו`;

  // ── parts: every note we can still read, paid or open ──
  // הממוצע לחלק מגיע מאותה פונקציה שמשרתת גם את ההערכה שבכרטיסים
  const partStat = _bshopPartAvg();
  let addedN = 0, addedSum = 0;
  const eatAdded = items => {
    for (const it of (items || [])) {
      if (it.addedByShop) { addedN++; addedSum += (Number(it.price) || 0); }
    }
  };
  let carsCounted = 0;
  for (const a of _bshopArchive) for (const car of (a.cars || [])) { if (car.items) { carsCounted++; eatAdded(car.items); } }
  for (const j of _bshopJobs) { if (j.status !== 'draft') { carsCounted++; eatAdded(j.items); } }
  const parts = Object.entries(partStat)
    .map(([name, p]) => ({ name, n: p.n, avg: p.sum / p.n }))
    .sort((a, b) => b.avg - a.avg);
  _bsmPartAvg = parts;

  // ── time: only notes that carry both dates ──
  const spans = _bshopJobs.map(_bshopDays).filter(d => d != null);
  const avgDays = spans.length ? spans.reduce((t, d) => t + d, 0) / spans.length : null;

  const tile = (label, value, sub) => `<div class="bsm-stat-tile" style="border:2px solid var(--border);border-radius:14px;padding:12px;background:var(--card)">
      <div class="t-lbl" style="font-size:12px;color:var(--muted);font-weight:800">${label}</div>
      <div class="t-val" style="font-size:21px;font-weight:900;margin-top:2px">${value}</div>
      ${sub ? `<div class="t-sub" style="font-size:11px;color:var(--muted);margin-top:2px">${sub}</div>` : ''}
    </div>`;

  c.innerHTML = `
   <div class="bsm-stat-split">
    <div>
    <div id="bsm-stat-tiles" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:18px">
      ${tile('שולם מאז ומעולם', ils(paidTotal), `${paidCars} רכבים`)}
      ${tile('פתוח כרגע', ils(openSum), 'אצל הפחח ומחכה לתשלום')}
      ${tile('ממוצע לרכב', ils(avgPerCar), avgSub)}
      ${tile('ממוצע ימים אצל הפחח', avgDays == null ? '—' : Math.round(avgDays), 'מהמחזור הפתוח')}
      ${tile('חלקים שאיברהים הוסיף', addedN, ils(addedSum))}
      ${(() => {
        // stated the way it is actually thought about: one extra part per N cars
        if (!carsCounted) return '';
        const txt = !addedN
          ? `איברהים עדיין לא הוסיף חלקים על דעת עצמו`
          : (carsCounted / addedN >= 1
              ? `בממוצע איברהים מוסיף 1 חלק לכל ${(carsCounted / addedN).toFixed(1).replace(/\.0$/, '')} מכוניות`
              : `בממוצע איברהים מוסיף ${(addedN / carsCounted).toFixed(1).replace(/\.0$/, '')} חלקים לכל מכונית`);
        return `<div class="bsm-stat-tile" style="grid-column:1/-1;border:2px solid var(--gold);border-radius:14px;padding:12px;background:#fef3c7">
          <div class="t-val" style="font-size:17px;font-weight:900;color:#78350f">➕ ${txt}</div>
          <div class="t-sub" style="font-size:11px;color:#92400e;margin-top:2px">מתוך ${carsCounted} מכוניות</div>
        </div>`;
      })()}
    </div>

    </div>
    <div>
    <div class="section-title" style="margin-top:0">תשלומים לפי חודש · ${yr}</div>
    <div id="bsm-stat-chart" style="direction:ltr;display:flex;align-items:flex-end;gap:6px;height:150px;border-bottom:2px solid var(--border);padding-bottom:4px;margin-bottom:6px;overflow-x:auto">
      ${months.map(m => {
        const v = byMonth[m.key] || 0;
        return `<div style="flex:1;min-width:26px;display:flex;flex-direction:column;justify-content:flex-end;align-items:center;height:100%">
          ${v ? `<div style="font-size:10px;font-weight:800;color:var(--muted);white-space:nowrap">${Math.round(v / 1000)}k</div>` : ''}
          <div title="${ils(v)}" class="bsm-bar" style="width:100%;height:${Math.round((v / maxMonth) * 100)}%;min-height:${v ? 3 : 0}px;background:var(--gold);border-radius:6px 6px 0 0"></div>
        </div>`;
      }).join('')}
    </div>
    <div style="direction:ltr;display:flex;gap:6px;margin-bottom:20px;overflow-x:auto">
      ${months.map(m => `<div style="flex:1;min-width:26px;text-align:center;font-size:10px;color:var(--muted);font-weight:700">${m.label}</div>`).join('')}
    </div>

    <button onclick="bsmOpenPartAvg()" class="btn-submit" style="margin-top:0;background:var(--dark);color:#fff">📐 ממוצע לכל חלק</button>
    </div>
   </div>`;
}

let _bsmPartAvg = [];   // [{name, n, avg}] — filled while the statistics are drawn

function bsmOpenPartAvg() {
  const c = document.getElementById('bsm-partavg-body');
  if (!c) return;
  const ils = n => Math.round(n).toLocaleString('he-IL') + ' ₪';
  c.innerHTML = (_bsmPartAvg.length
    ? _bsmPartAvg.map(p => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;border-bottom:1px solid var(--border);padding:11px 0">
        <div style="min-width:0">
          <div style="font-weight:800;font-size:15px">${esc(p.name)}</div>
          <div style="font-size:12px;color:var(--muted);font-weight:600">${p.n} פעמים</div>
        </div>
        <div style="font-weight:900;font-size:17px;white-space:nowrap;color:var(--gold)">${ils(p.avg)}</div>
      </div>`).join('')
    : `<div style="padding:20px;text-align:center;color:var(--muted)">אין עדיין מספיק נתונים</div>`)
    + `<div style="font-size:11px;color:var(--muted);margin-top:12px">מחושב מכל הפתקים שנשמרו — פתוחים וגם ששולמו. חלק ריק או שנרשם בו 0 (עבודה שלא נעשתה בסוף) לא נספר בממוצע.</div>`;
  openModal('modal-bsm-partavg');
}
window.bsmOpenPartAvg = bsmOpenPartAvg;

/* מסך הפחחות פתוח גם למשה, אבל הצד הכספי שלו אינו. נקודה אחת קובעת
   מי רואה מחירים, ארכיון תשלומים, סטטיסטיקה וסגירת חשבון — וכל שאר
   המסך נגזר ממנה, כך שלא נשכח פינה. */
const _bsmMoney = () => currentUser?.role === 'manager';

function bsmShowView(name) {
  // לשוניות כספיות אינן קיימות למי שאינו מנהל, גם אם הגיע אליהן ישירות
  if (!_bsmMoney() && (name === 'arc' || name === 'stats')) name = 'open';
  _bsmView = _BSM_VIEWS[name] ? name : 'open';
  for (const k of Object.keys(_BSM_VIEWS)) {
    const el = document.getElementById('bsm-view-' + k);
    if (el) el.style.display = k === _bsmView ? '' : 'none';
  }
  document.querySelectorAll('.bsm-tab').forEach(b => {
    b.classList.toggle('on', b.dataset.view === _bsmView);
  });
  /* Each screen carries only the header it needs: the payment box belongs to
     the finished cars, the buttons and the counter belong to the rest, and the
     statistics screen stands entirely on its own. */
  const show = {
    draft: { actions: 1, tile: 1, pay: 0, extra: 1 },
    open:  { actions: 1, tile: 1, pay: 1, extra: 1 },
    done:  { actions: 1, tile: 0, pay: 1, extra: 0 },
    arc:   { actions: 0, tile: 1, pay: 1, extra: 1 },
    stats: { actions: 0, tile: 0, pay: 0, extra: 0 },
  }[_bsmView] || { actions: 0, tile: 1, pay: 1, extra: 1 };
  const setVis = (id, on, disp) => { const el = document.getElementById(id); if (el) el.style.display = on ? (disp || '') : 'none'; };
  const money = _bsmMoney();
  setVis('bsm-top-actions', show.actions, 'flex');
  setVis('bsm-summary-tile', money && show.tile);
  setVis('bsm-summary-pay', money && show.pay);
  setVis('bsm-summary-extra', money && show.extra);
  setVis('bsm-summary', money && (show.tile || show.pay), 'grid');
  const sumEl = document.getElementById('bsm-summary');
  // one half alone takes the full width
  if (sumEl) sumEl.style.gridTemplateColumns = (show.tile && show.pay) ? '1fr 1fr' : '1fr';
  if (_bsmView === 'stats' && money) _bsmRenderStats();
  toggleBsmMenu(false);
  window.scrollTo({ top: 0 });
  try { _bsmMRender(); } catch (e) { console.error('bsm mobile render', e); }
}
window.bsmShowView = bsmShowView;

document.addEventListener('click', e => {
  const m = document.getElementById('bsm-menu');
  if (!m || m.style.display === 'none') return;
  if (!e.target.closest('#bsm-menu') && !e.target.closest('[aria-label="תפריט פחחות"]')) toggleBsmMenu(false);
});

// the floating pair belongs to this screen only
function _bsmHideActions() { const el = document.getElementById('bsm-top-actions'); if (el) el.style.display = 'none'; }

/* מסתיר במסך עצמו את מה שאינו שייך למי שאינו מנהל. נקרא בכל פתיחה,
   כי אותו דפדפן יכול להחליף משתמש בלי לרענן. */
function _bsmApplyRole() {
  const money = _bsmMoney();
  document.querySelectorAll('.bsm-tab').forEach(b => {
    if (b.dataset.view === 'arc' || b.dataset.view === 'stats') b.style.display = money ? '' : 'none';
  });
  const payWrap = document.getElementById('bsm-pay-wrap');
  if (payWrap && !money) payWrap.style.display = 'none';
  /* כל כפתורי הפעולות פתוחים לשניהם. מחיקת פתק ורשימת החלקים אינן
     כספיות — הרשימה היא שמות חלקים בלבד, בלי מחירים. */
  document.querySelectorAll('#bsm-actions-stack .bsm-fab').forEach(b => { b.style.display = ''; });
}

function openBodyShopMgrScreen() {
  // which screen opens is decided once the notes have loaded — see below
  _bsmAutoView = true;
  bsmShowView('draft');
  document.getElementById('bsm-user-badge').textContent = currentUser.name;
  document.getElementById('bsm-link').value = location.origin + '/ops/pahach/';
  _bsmApplyRole();
  showScreen('bodyshop-mgr');
  _bshopListen(_bshopRenderMgr);
}
window.openBodyShopMgrScreen = openBodyShopMgrScreen;

function _bshopRenderMgr() {
  const openC = document.getElementById('bsm-open');
  const retC  = document.getElementById('bsm-returned');
  const sumC  = document.getElementById('bsm-summary');
  if (!openC || !retC) return;
  // פתק מוקפא יוצא מהמסך הרגיל עד שמחזירים אותו — הסטטוס שלו לא משתנה,
  // ולכן הוא חוזר בדיוק לאותו מקום שממנו יצא
  const live = _bshopJobs.filter(j => !j.onHold);
  const draft = live.filter(j => j.status === 'draft');
  const open = live.filter(j => j.status === 'at_shop').sort((a, b) => !!a.mgrDone - !!b.mgrDone);   // מה שסימנתי כסיימנו — בסוף
  const ret  = live.filter(j => j.status === 'returned');
  const sum  = ret.reduce((s, j) => s + _bshopTotal(j), 0);
  const openSum = open.reduce((s, j) => s + _bshopTotal(j), 0);

  // the two halves live apart, so each screen can show only what belongs to it
  const tileC = document.getElementById('bsm-summary-tile');
  const payC = document.getElementById('bsm-summary-pay');
  const extraC = document.getElementById('bsm-summary-extra');
  if (tileC) tileC.innerHTML = `<div style="height:100%;display:flex;flex-direction:column;justify-content:center;border:2px solid var(--border);border-radius:14px;padding:12px;text-align:center;background:var(--card)">
      <div style="font-size:12px;color:var(--muted);font-weight:700">אצל הפחח</div>
      <div style="font-size:22px;font-weight:900">${open.length}</div>
    </div>`;
  if (payC) payC.innerHTML = _bshopTotalsHtml(sum);
  if (extraC) extraC.innerHTML = openSum ? `<div style="font-size:12px;color:var(--muted);margin:6px 0">בנוסף ${openSum.toLocaleString('he-IL')} ₪ נרשמו על רכבים שעדיין אצלו</div>` : '';

  const draftC = document.getElementById('bsm-drafts');
  // הממתינים לשליחה מוצגים מהישן לחדש — מה שמחכה הכי הרבה זמן קודם,
  // בניגוד לשאר המסכים שבהם החדש למעלה
  const draftOldFirst = [...draft].reverse();
  if (draftC) draftC.innerHTML = draft.length
    ? draftOldFirst.map(j => _bshopJobCard(j, false)).join('')
    : `<div class="bshop-span" style="padding:16px;text-align:center;color:var(--muted)">אין פתקים שממתינים לשליחה</div>`;
  openC.innerHTML = open.length ? open.map(j => _bshopJobCard(j, false)).join('')
    : `<div class="bshop-span" style="padding:16px;text-align:center;color:var(--muted)">אין רכבים אצל הפחח</div>`;
  retC.innerHTML = ret.length ? ret.map(j => _bshopJobCard(j, false)).join('')
    : `<div class="bshop-span" style="padding:16px;text-align:center;color:var(--muted)">אין רכבים שממתינים לתשלום</div>`;
  const payWrap = document.getElementById('bsm-pay-wrap');
  if (payWrap) payWrap.style.display = (ret.length && _bsmMoney()) ? 'flex' : 'none';
  _bsmRenderHold();
  // entering the screen lands on the notes waiting to be sent; with none
  // waiting there is nothing to do there, so it lands on the cars at the shop
  if (_bsmAutoView) {
    _bsmAutoView = false;
    bsmShowView(draft.length ? 'draft' : 'open');
  }
  // how many cars sit behind each menu line
  for (const [k, n] of [['draft', draft.length], ['open', open.length], ['done', ret.length]]) {
    const el = document.getElementById('bsm-cnt-' + k);
    if (el) { el.textContent = n; el.style.display = n ? 'inline-block' : 'none'; }
  }
  _bshopUpgradeCardPhotos();
  try { _bsmMRender(); } catch (e) { console.error('bsm mobile render', e); }
}

function bsmOpenJob(id) { bshopOpenFill(id); }
// printing from inside the open note
function bshopPrintCurrent() { if (_bshopFillId) bsmPrint(_bshopFillId); }
window.bshopPrintCurrent = bshopPrintCurrent;
window.bsmOpenJob = bsmOpenJob;

// a note stays with the manager until this is pressed — only then does the
// panel beater see the car on his screen
/* לפני שהפתק עובר לאיברהים נרשם מי לקח את הרכב. התיעוד נשמר גם על הפתק
   וגם ביומן נפרד, כדי שהוא יישאר גם אם הפתק יימחק. */
const _BSM_DRIVERS = ['עופר', 'גיל', 'איתי'];
let _bsmSendId = null;
let _bsmTripEdit = null;   // תיעוד נסיעה שנערך כרגע — במקום שליחת פתק חדש

// אותה חלונית משמשת גם לשליחה וגם לתיקון תיעוד קיים
function _bsmDriverPicker(title, carHtml, current) {
  const t = document.getElementById('bsm-driver-title');
  if (t) t.textContent = title;
  const car = document.getElementById('bsm-driver-car');
  if (car) car.innerHTML = carHtml;
  const list = document.getElementById('bsm-driver-list');
  if (list) list.innerHTML = _BSM_DRIVERS.map(n => {
    const on = current && n === current;
    return `<button onclick="bsmSendWithDriver('${esc(n)}')" style="background:${on ? 'var(--dark)' : 'var(--surface2)'};color:${on ? '#fff' : 'var(--text)'};border:2px solid ${on ? 'var(--dark)' : 'var(--border)'};border-radius:12px;padding:13px;font-family:Heebo,sans-serif;font-size:15px;font-weight:800;cursor:pointer;text-align:right">👤 ${esc(n)}${on ? ' ✓' : ''}</button>`;
  }).join('');
  const other = document.getElementById('bsm-driver-other');
  if (other) other.value = (current && !_BSM_DRIVERS.includes(current)) ? current : '';
  openModal('modal-bsm-driver');
}

function bsmSendToShop(id) {
  const j = _bshopJobs.find(x => x.id === id);
  if (!j || j.status !== 'draft') return;
  _bsmSendId = id;
  _bsmTripEdit = null;
  _bsmDriverPicker('🚗 מי לוקח את הרכב?',
    `${esc(j.plate || '')}${j.desc ? ` <span style="font-weight:700;color:var(--muted)">· ${esc(j.desc)}</span>` : ''}`, '');
}
window.bsmSendToShop = bsmSendToShop;

/* לחיצה על שם הנהג בתיעוד הנסיעות פותחת את אותה בחירה, כדי לתקן
   מי באמת לקח את הרכב. התיקון נשמר גם ביומן וגם על הפתק עצמו. */
function bsmTripEditDriver(tripId, plate, desc, driver, jobId) {
  _bsmSendId = null;
  _bsmTripEdit = { id: tripId, plate, desc, driver, jobId };
  _bsmDriverPicker('✏️ מי לקח את הרכב?',
    `${esc(plate || '')}${desc ? ` <span style="font-weight:700;color:var(--muted)">· ${esc(desc)}</span>` : ''}`, driver);
}
window.bsmTripEditDriver = bsmTripEditDriver;

async function bsmSendWithDriver(name) {
  // תיקון תיעוד קיים
  if (_bsmTripEdit) {
    const driver = String(name || document.getElementById('bsm-driver-other')?.value || '').trim();
    if (!driver) return showToast('צריך לבחור נהג או לרשום שם');
    if (driver === _bsmTripEdit.driver) { closeModal('modal-bsm-driver'); _bsmTripEdit = null; return; }
    if (!_requireNet('עדכון התיעוד')) return;
    const trip = _bsmTripEdit;
    try {
      // עדכון הנהג הוא רישום מחדש של הנסיעה — התאריך והשעה הם של רגע העדכון
      const nowIso = new Date().toISOString();
      await _updateDoc(_docRef('bodyshop_trips', trip.id), { driver, at: nowIso, editedBy: currentUser?.name || '', editedAt: nowIso });
      // הפתק עצמו מחזיק גם הוא את השם, כדי שלא ייווצר פער בין השניים
      const jobId = trip.jobId;
      if (jobId) { try { await _updateDoc(_docRef('bodyshop_jobs', jobId), { takenBy: driver }); } catch (e) { console.error('job takenBy', e); } }
      closeModal('modal-bsm-driver');
      _bsmTripEdit = null;
      showToast(`✅ עודכן — ${driver}`);
      openBsmTrips();
    } catch (e) { showToast('העדכון נכשל: ' + (e.code || e.message), 6000); }
    return;
  }
  const id = _bsmSendId;
  const j = _bshopJobs.find(x => x.id === id);
  if (!id || !j) return;
  const driver = String(name || document.getElementById('bsm-driver-other')?.value || '').trim();
  if (!driver) return showToast('צריך לבחור נהג או לרשום שם');
  if (!_requireNet('שליחת הפתק')) return;
  const at = new Date().toISOString();
  try {
    await _updateDoc(_docRef('bodyshop_jobs', id), { status: 'at_shop', sentAt: at, takenBy: driver });
    try {
      await window._addDoc(_colRef('bodyshop_trips'), {
        jobId: id, plate: j.plate || '', desc: j.desc || '',
        driver, at, by: currentUser?.name || '',
      });
    } catch (e) { console.error('trip log', e); }
    closeModal('modal-bsm-driver');
    _bsmSendId = null;
    showToast(`📤 נשלח לאיברהים · ${driver}`);
  } catch (e) { showToast('שגיאה בשליחה — נסה שוב'); }
}
window.bsmSendWithDriver = bsmSendWithDriver;

/* ── פתקים מוקפאים ──────────────────────────────────────────────────
   פתק שאין מה לעשות איתו כרגע יוצא מהמסך הרגיל בלי לאבד את הסטטוס
   שלו. הוא יושב בחלונית נפרדת, וברגע שמחזירים אותו הוא חוזר בדיוק
   לעמודה שממנה יצא. */
async function bsmSetHold(id, val) {
  const j = _bshopJobs.find(x => x.id === id);
  if (!j) return;
  if (!_requireNet(val ? 'הקפאת הפתק' : 'החזרה לפעילות')) return;
  j.onHold = val;                       // תגובה מיידית על המסך
  _bshopRenderMgr();
  _bsmRenderHold();
  try {
    await _updateDoc(_docRef('bodyshop_jobs', id), { onHold: val });
    showToast(val ? '❄️ הפתק הוקפא' : '▶️ הפתק חזר לפעילות');
  } catch (e) {
    j.onHold = !val;                    // כשל — חזרה למצב הקודם
    _bshopRenderMgr();
    _bsmRenderHold();
    showToast('הפעולה נכשלה — נסה שוב', 6000);
  }
}
window.bsmSetHold = bsmSetHold;

function _bsmRenderHold() {
  const held = _bshopJobs.filter(j => j.onHold);
  const cnt = document.getElementById('bsm-hold-cnt');
  if (cnt) cnt.textContent = held.length || '';
  const box = document.getElementById('bsm-hold-body');
  if (!box) return;
  box.innerHTML = held.length
    ? held.map(j => _bshopJobCard(j, false, true)).join('')
    : `<div class="bshop-span" style="padding:30px 16px;text-align:center;color:var(--muted);font-weight:700">אין פתקים מוקפאים</div>`;
}

function openBsmHold() { _bsmRenderHold(); openModal('modal-bsm-hold'); }
window.openBsmHold = openBsmHold;

// יומן הנסיעות — מי לקח כל רכב לאיברהים ומתי
async function openBsmTrips() {
  const box = document.getElementById('bsm-trips-body');
  if (!box) return;
  box.innerHTML = '<div style="text-align:center;color:var(--muted);padding:30px">טוען…</div>';
  openModal('modal-bsm-trips');
  let rows = [];
  try {
    const { getDocs } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
    const snap = await getDocs(_colRef('bodyshop_trips'));
    snap.forEach(d => rows.push({ id: d.id, ...d.data() }));
  } catch (e) {
    box.innerHTML = `<div style="text-align:center;color:#ef4444;padding:30px;font-weight:700">שגיאה בטעינה: ${esc(e.code || e.message)}</div>`;
    return;
  }
  rows.sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')));
  if (!rows.length) {
    box.innerHTML = '<div style="text-align:center;color:var(--muted);padding:34px;font-weight:700">עדיין לא נרשמו נסיעות</div>';
    return;
  }
  box.innerHTML = rows.map(r => {
    const when = r.at ? new Date(r.at).toLocaleString('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';
    return `<div style="background:var(--card);border:2px solid var(--border);border-radius:12px;padding:10px 12px;margin-bottom:8px">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap">
        <div style="font-size:16px;font-weight:900">${esc(r.plate || '—')}</div>
        <button onclick="bsmTripEditDriver('${esc(r.id)}','${esc(r.plate || '')}','${esc(r.desc || '')}','${esc(r.driver || '')}','${esc(r.jobId || '')}')" title="לחץ לשינוי הנהג" style="background:var(--dark);color:#fff;border:none;border-radius:999px;padding:5px 13px;font-family:Heebo,sans-serif;font-size:12.5px;font-weight:800;white-space:nowrap;cursor:pointer">👤 ${esc(r.driver || '—')} ✏️</button>
      </div>
      ${r.desc ? `<div style="font-size:13px;font-weight:700;color:var(--muted);margin-top:3px">${esc(r.desc)}</div>` : ''}
      <div style="font-size:12px;font-weight:700;color:var(--muted);margin-top:4px">${esc(when)}</div>
    </div>`;
  }).join('');
}
window.openBsmTrips = openBsmTrips;

/* "סיימנו עם הרכב" אצל המנהל הוא סימון מצב בלבד: הקובייה נצבעת בכחול בהיר
   ויורדת לסוף הרשימה, והכפתור הופך ל"החזר רכב לפחח". הסטטוס נשאר אצל הפחח
   ואצל איברהים לא משתנה כלום. הרכב עובר ל"מכוניות שסיימנו" רק כשאיברהים
   עצמו לוחץ סיימנו וממלא מחיר (אז הסטטוס הופך ל-returned, כמו תמיד). */
/* החזרת רכב מ"אצל הפחח" אל "ממתינים לשליחה" — למי שנשלח בטעות או שהפחח עוד לא קיבל.
   הפתק חוזר למצב טיוטה כמו שהיה לפני השליחה; רישום הנסיעה ביומן נשאר כמות שהוא. */
async function bsmReturnToDraft(id) {
  const j = _bshopJobs.find(x => x.id === id);
  if (!j || j.status !== 'at_shop') return;
  if (!confirm(`להחזיר את ${j.plate || 'הרכב'} לממתינים לשליחה?\n\nהפתק יצא ממסך הפחח, תיעוד הנסיעה יימחק, והוא ימתין לשליחה מחדש.`)) return;
  if (!_requireNet('החזרת הפתק')) return;
  try {
    // תיעוד מי נסע עם הרכב לפחח מתבטל יחד עם השליחה: נמחקת הנסיעה של השליחה הזאת (אותו זמן שליחה),
    // ואם לא נמצאה כזאת — הנסיעה האחרונה של הפתק
    try {
      const { getDocs, query, collection, where, deleteDoc, doc } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
      const snap = await getDocs(query(collection(window._db, 'bodyshop_trips'), where('jobId', '==', id)));
      const trips = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort((x, y) => String(y.at || '').localeCompare(String(x.at || '')));
      const mine = trips.filter(t => j.sentAt && t.at === j.sentAt);
      for (const t of (mine.length ? mine : trips.slice(0, 1))) await deleteDoc(doc(window._db, 'bodyshop_trips', t.id));
    } catch (e) { console.error('trip cancel', e); showToast('⚠️ תיעוד הנסיעה לא נמחק — אפשר למחוק אותו ידנית ביומן הנסיעות', 6000); }
    await _updateDoc(_docRef('bodyshop_jobs', id), { status: 'draft', sentAt: null, takenBy: '', mgrDone: false, mgrDoneAt: null, updatedAt: _serverTs() });
    try { if (typeof bsmMClose === 'function') bsmMClose(); } catch (e) {}
    showToast('↩ הרכב הוחזר לממתינים לשליחה');
  } catch (e) { showToast('שגיאה — נסה שוב: ' + (e.code || e.message), 6000); }
}
window.bsmReturnToDraft = bsmReturnToDraft;

async function bsmSetMgrDone(id, val) {
  const j = _bshopJobs.find(x => x.id === id);
  if (!j || j.status !== 'at_shop') return;
  j.mgrDone = !!val;                       // תגובה מיידית על המסך
  _bshopRenderMgr();
  try { if (typeof _bsmMRender === 'function') _bsmMRender(); } catch (e) {}
  try {
    await _updateDoc(_docRef('bodyshop_jobs', id), { mgrDone: !!val, mgrDoneAt: val ? new Date().toISOString() : null });
    showToast(val ? '🔵 סומן — הרכב עדיין אצל הפחח' : '↩ הרכב הוחזר לפחח');
  } catch (e) {
    j.mgrDone = !val; _bshopRenderMgr();
    try { if (typeof _bsmMRender === 'function') _bsmMRender(); } catch (x) {}
    showToast('שגיאה — נסה שוב');
  }
}
window.bsmSetMgrDone = bsmSetMgrDone;

// סימון "עדכנתי את העלות בתוכנה השנייה". המונה בקוביית הבית יורד מיד
// כי הוא מאזין לאותו שדה במסמך.
async function bsmSetSwUpdated(id, val) {
  const j = _bshopJobs.find(x => x.id === id);
  if (j) j.swUpdated = val;          // תגובה מיידית על הכרטיס
  _bshopRenderMgr();
  try {
    await _updateDoc(_docRef('bodyshop_jobs', id), { swUpdated: val });
  } catch (e) {
    if (j) j.swUpdated = !val;       // כשל — חזרה
    _bshopRenderMgr();
    showToast('שמירת הסימון נכשלה');
  }
}
window.bsmSetSwUpdated = bsmSetSwUpdated;

// העתקת מספר הרישוי מהכרטיס, להדבקה מהירה בתוכנה השנייה
function bsmCopyPlate(plate) {
  const done = () => showToast('📋 ' + plate + ' הועתק');
  if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(plate).then(done).catch(() => _pcCopyFallback(plate, done));
  else _pcCopyFallback(plate, done);
}
window.bsmCopyPlate = bsmCopyPlate;

/* "טופס הזמנת תיקון" — same layout as the printed form already in use.
   The date and time are stamped at print time so a form always carries them,
   and the owner line is fixed to the yard's name. */
const _BSHOP_OWNER = 'ענק הרכבים';
const _BSHOP_FORM_ROWS = 10; // the paper form has ten numbered lines

// the note always goes to the same garage
const _BSHOP_SHOP = 'מוסך פחח איברהים';

/* בונה את טופס הזמנת התיקון — עיצוב ותוכן. אינו מדפיס ואינו שולח. */
function _bshopNoteForm(id, jobObj) {
  const j = jobObj || _bshopJobs.find(x => x.id === id);
  if (!j) return null;
  const now = new Date();
  const dateStr = now.toLocaleDateString('he-IL');
  const timeStr = now.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
  const names = _bshopSortNames((j.items || []).map(it => it.name));
  // keep the ten numbered lines even when fewer parts were selected, so there
  // is room to add work by hand at the shop
  const rowCount = Math.max(_BSHOP_FORM_ROWS, names.length);
  let rows = '';
  for (let i = 0; i < rowCount; i++) {
    rows += `<tr><td style="border:1.5px solid #000;padding:9px 12px;font-size:14px">${esc(names[i] || '')}</td><td style="border:1.5px solid #000;padding:9px 12px;width:52px;text-align:right;font-size:14px">${i + 1}.</td></tr>`;
  }
  const cell = (st, label, value) => `<td style="${st}"><span style="font-size:14px">${label}</span> <span style="font-size:15px;font-weight:bold">${esc(value || '')}</span></td>`;

  // printed from a hidden frame, so the print dialog opens straight away
  // instead of a tab with the form in it
  /* הסגנון יושב ישירות על האלמנטים ולא בגיליון נפרד. מנוע ה-PDF
     משכפל את האלמנט לתוך מסגרת משלו, ושם כלל שנשען על גיליון חיצוני
     אינו מגיע — וזו בדיוק הסיבה שהקובץ יצא ריק. */
  const TD = 'border:1.5px solid #000;';
  const hc = TD + 'padding:10px 12px;text-align:right;width:50%;height:34px;';
  const html = wrap => `<div style="${wrap}font-family:Arial,\'Segoe UI\',sans-serif;color:#000;direction:rtl">
  <h1 style="text-align:center;font-size:26px;margin:0 0 22px;text-decoration:underline">טופס הזמנת תיקון</h1>
  <table style="border-collapse:collapse;width:100%">
    <tr>${cell(hc, 'מס רישוי :', j.plate)}${cell(hc, 'שם מוסך :', _BSHOP_SHOP)}</tr>
    <tr>${cell(hc, 'שייך ל:', _BSHOP_OWNER)}${cell(hc, 'שם הרכב :', j.desc || '')}</tr>
    <tr>${cell(hc, 'שעה :', timeStr)}${cell(hc, 'תאריך :', dateStr)}</tr>
  </table>
  <table style="border-collapse:collapse;width:100%"><tr><td style="height:26px;border:none"></td></tr></table>
  <table style="border-collapse:collapse;width:100%">
    <tr><td colspan="2" style="${TD}padding:10px;text-align:center;font-size:15px">תיאור העבודה הדרושה :</td></tr>
    ${rows}
    ${j.note ? `<tr><td colspan="2" style="${TD}padding:10px 12px;font-size:14px;line-height:1.5"><b>הערה לפחח :</b> ${esc(j.note)}</td></tr>` : ''}
  </table>
</div>`;
  return { html, plate: j.plate };
}

/* ההדפסה והשליחה חולקות בדיוק את אותו טופס — מקום אחד לנוסח ולעיצוב,
   ולכן הפתק שהנהג מדפיס מהטלפון זהה לזה שיוצא מהמדפסת כאן. */
function bsmPrint(id) {
  const f = _bshopNoteForm(id);
  if (!f) return;
  _printHtml(`<!doctype html><html dir="rtl" lang="he"><head><meta charset="utf-8">
<title>טופס הזמנת תיקון</title>
<style>@page { size: A4; margin: 18mm 16mm; }</style></head><body style="margin:0">${f.html('')}</body></html>`,
    'bodyshop print', 'שגיאה בהדפסה');
}
window.bsmPrint = bsmPrint;

/* שליחת הפתק כקובץ — בטלפון, במקום להדפיס. הקובץ נבנה כאן ונשלח
   דרך חלון השיתוף של המכשיר (וואטסאפ וכו׳), כך שהנהג מקבל אותו
   מרחוק ומדפיס אצלו. אם המכשיר אינו יודע לשתף קבצים, הקובץ נפתח
   בחלון חדש ואפשר לשמור אותו משם.
   האלמנט נשאר מנותק מהדף — בדיוק כמו בייצוא של טופס הקליטה. */
async function bsmShareNote(id) {
  const f = _bshopNoteForm(id);
  if (!f) return;
  if (typeof html2pdf === 'undefined') return showToast('מנוע הקבצים לא נטען — נסה שוב בעוד רגע', 6000);
  showToast('מכין קובץ…');
  const el = document.createElement('div');
  el.innerHTML = f.html('width:700px;padding:20px;background:#fff;');
  /* מנוע ההמרה לתמונה מאבד רווחים רגילים בטקסט עברי, והמילים נדבקות.
     רווח קשיח שורד את ההמרה. ההחלפה נעשית רק כאן — ההדפסה ממשיכה
     להשתמש בטקסט הרגיל. */
  (function nbsp(node) {
    for (const n of node.childNodes) {
      if (n.nodeType === 3) n.nodeValue = n.nodeValue.replace(/ /g, '\u00A0');
      else nbsp(n);
    }
  })(el);
  try {
    const blob = await html2pdf().set({
      margin: 10,
      image: { type: 'jpeg', quality: 0.95 },
      html2canvas: { scale: 2, useCORS: true },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
    }).from(el).outputPdf('blob');
    const name = `פתק פחחות ${f.plate}.pdf`;
    const file = new File([blob], name, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      try { await navigator.share({ title: name, files: [file] }); }
      catch (e) { if (!e || e.name !== 'AbortError') throw e; }
    } else {
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
      showToast('המכשיר אינו תומך בשיתוף קובץ — הקובץ נפתח בחלון חדש');
    }
  } catch (e) {
    console.error('bsmShareNote', e);
    showToast('הכנת הקובץ נכשלה — אפשר להדפיס במקום', 6000);
  } finally {
    el.remove();
  }
}
window.bsmShareNote = bsmShareNote;


/* ── הדפסה ──────────────────────────────────────────────────────────
   מנגנון אחד לכל הטפסים: הדף נכתב למסגרת נסתרת, כך שחלון ההדפסה נפתח
   מיד ולא נפתח דף חדש. התוכן והעיצוב של כל טופס נשארים אצל הטופס עצמו —
   כאן יושבת רק הדרך להוציא אותו למדפסת.
─────────────────────────────────────────────────────────────────────── */
// onDone נקרא פעם אחת אחרי שחלון ההדפסה נסגר (או אחרי מנגנון ביטחון,
// כי בטלפון לא תמיד מגיע אירוע סיום הדפסה).
/* באייפון Safari מתעלם בשקט מהדפסה שמגיעה ממסגרת נסתרת, ומחלון חדש הוא
   מציג דף ביניים. מה שכן עובד: הדפסה של הדף הראשי עצמו, מיד ברגע הלחיצה.
   לכן הפתק נכתב למסגרת בתוך הדף, ובזמן הדפסה (בלבד) כל שאר האפליקציה
   מוסתרת והמסגרת ממלאת את העמוד — ונפתח ישר מסך ההדפסה של האייפון. */
const _isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
/* באפליקציה המותקנת באייפון הדף הראשי לא מדפיס בכלל. בחלון נפרד ההדפסה
   עובדת: הפתק נפתח בו, ומסך ההדפסה מתבקש מיד — באותה לחיצה (בלי השהיה,
   אחרת האייפון חוסם). אם בכל זאת לא נפתח — כפתור "הדפס" גדול בראש החלון.
   אם החלון נחסם — מדפיסים מתוך הדף (עובד ב-Safari רגיל). */
function _printHtmlIOSWindow(html, onDone) {
  const w = window.open('', '_blank');
  if (!w) return false;
  const bar = `<style>@media print{#ios-print-bar{display:none!important}}</style>
<div id="ios-print-bar" style="position:sticky;top:0;z-index:9;display:flex;gap:10px;padding:12px;background:#0f172a;direction:rtl">
  <button style="flex:2;padding:14px;border:none;border-radius:12px;background:#d4a72c;color:#000;font:900 18px Arial,sans-serif">🖨️ לחץ בכל מקום להדפסה</button>
  <button onclick="event.stopPropagation();window.close()" style="flex:1;padding:14px;border:none;border-radius:12px;background:#334155;color:#fff;font:800 16px Arial,sans-serif">✕ סגור</button>
</div>
<script>
  // באפליקציה המותקנת באייפון ההדפסה נפתחת רק מלחיצה בחלון הזה — כל לחיצה בדף מדפיסה,
  // ואחרי ההדפסה החלון נסגר וחוזרים לאפליקציה
  document.addEventListener('click', function () { window.print(); });
  window.addEventListener('afterprint', function () { setTimeout(function () { window.close(); }, 300); });
</script>`;
  let doc = /<body[^>]*>/i.test(html) ? html.replace(/<body([^>]*)>/i, `<body$1>${bar}`) : bar + html;
  const vp = '<meta name="viewport" content="width=820">';
  doc = /<head[^>]*>/i.test(doc) ? doc.replace(/<head([^>]*)>/i, `<head$1>${vp}`) : vp + doc;
  w.document.open(); w.document.write(doc); w.document.close();
  try { w.focus(); w.print(); } catch (e) {}          // מיד — בתוך הלחיצה
  setTimeout(() => { try { onDone && onDone(); } catch (e) {} }, 1500);
  return true;
}

function _printHtmlIOS(html, onDone) {
  if (_printHtmlIOSWindow(html, onDone)) return true;
  let st = document.getElementById('ios-print-style');
  if (!st) {
    st = document.createElement('style');
    st.id = 'ios-print-style';
    document.head.appendChild(st);
  }
  // השוליים של הטופס עצמו (למשל 18mm 16mm בפתק הפחח) עוברים להדפסת הדף
  const margin = ((html.match(/@page\s*\{[^}]*margin\s*:\s*([^;}]+)/i) || [])[1] || '0').trim();
  {
    st.textContent = '#ios-print-frame{position:fixed;left:-10000px;top:0;width:210mm;height:297mm;border:0}' +
      '@media print{@page{size:A4;margin:' + margin + '}html,body{height:auto!important;overflow:visible!important;background:#fff!important}' +
      // כל :not(#…) מוסיף משקל של מזהה — כך הכלל גובר גם על חלונות פתוחים שמוגדרים לפי מזהה
      'html body>*:not(#ios-print-frame):not(#_p1):not(#_p2):not(#_p3){display:none!important}' +
      '#ios-print-frame{position:static!important;display:block!important;left:0!important;width:99.6%!important;height:99vh!important;background:#fff!important}}';
  }
  let fr = document.getElementById('ios-print-frame');
  if (!fr) { fr = document.createElement('iframe'); fr.id = 'ios-print-frame'; fr.setAttribute('aria-hidden', 'true'); document.body.appendChild(fr); }
  const d = fr.contentWindow.document;
  d.open(); d.write(html); d.close();
  let done = false;
  const finish = () => { if (done) return; done = true; try { onDone && onDone(); } catch (e) {} };
  window.addEventListener('afterprint', finish, { once: true });
  window.print();                      // מיד, בתוך הלחיצה — אחרת האייפון חוסם
  setTimeout(finish, 4000);
  return true;
}

function _printHtml(html, tag, errMsg, onDone) {
  if (_isIOS() && _printHtmlIOS(html, onDone)) return;
  const fr = document.createElement('iframe');
  fr.style.cssText = 'position:fixed;left:-9999px;top:0;width:210mm;height:297mm;border:0';
  document.body.appendChild(fr);
  const w = fr.contentWindow;
  w.document.write(html);
  w.document.close();
  let finished = false;
  const finish = () => { if (finished) return; finished = true; try { onDone && onDone(); } catch (e) {} };
  setTimeout(() => {
    try {
      w.onafterprint = finish;
      window.addEventListener('focus', finish, { once: true });
      w.focus(); w.print();
      setTimeout(finish, 4000);   // גיבוי — אם לא הגיע אירוע סיום
    }
    catch (e) { console.error(tag, e); showToast(errMsg || 'שגיאה בהדפסה'); finish(); }
    // המסגרת יורדת רק אחרי שחלון ההדפסה נסגר
    setTimeout(() => fr.remove(), 5000);
  }, 250); // רגע לפריסת העמוד לפני ההדפסה
}

/* ── בדיקת בעלויות ──────────────────────────────────────────────────
   הבדיקה בפועל נעשית ידנית מול אתר משרד התחבורה (מוגן ב-reCAPTCHA).
   המסך טוען את כל המלאי מהשרת ומנהל צ'קליסט: לכל רכב אפשר לפתוח את
   אתר גוב, להעתיק את מספר הרכב, ולסמן אם הוא רשום על החברה. הסימונים
   נשמרים ב-config/ownership כדי שאפשר יהיה לעצור ולהמשיך.
─────────────────────────────────────────────────────────────────────── */
const _OWN_FN = 'https://europe-west1-anak-soharim.cloudfunctions.net/runOwnershipScanNow';
// אתר התשלומים של משרד התחבורה — משם בודקים ידנית אם הרכב רשום עלינו
const _OWN_GOV_URL = 'https://ecom.gov.il/voucherspa/input/260?clear=true';
let _ownUnsub = null;
let _ownCars = [];            // רשימת המלאי מהשרת
let _ownIds = [];             // הח.פ/ת.ז של החברה
let _ownFilter = 'all';
let _ownUpdatedAt = '';
let _ownUpdatedRaw = null;   // מועד הבדיקה האחרונה
let _ownScanning = false;
// רכבים שממתינים לאיסוף, לפי מספר רישוי — כדי להציג את לוגו הספק
// בשורה של רכב שאין לו בעלות ונמצא באיסוף
let _ownPickupByPlate = {};
let _ownPickupUnsub = null;

/* ── תזכורת הבוקר ────────────────────────────────────────────────────
   כל בוקר ב-8:00 נפתח אצל המנהל מסך בדיקת הבעלויות, עם שני כפתורים:
   "הכל תקין" סוגר אותו עד מחר, ו"דחה" מחזיר אותו מאוחר יותר.
   הכל נשמר מקומית במכשיר, כדי שרענון דף לא יפתח את המסך שוב.     */
const _OWN_MORNING_HOUR = 8;
let _ownMorningTimer = null;
// המצב נשמר בשרת ולא במכשיר, כך שאישור מכל מכשיר תקף לכולם
let _ownMorningState = null;   // { ackDay, snoozeTo }

/* "יום" לצורך התזכורת מתחיל ב-8:00 ולא בחצות. שעה 00:30 שייכת עדיין
   ליום הקודם, כך שדחייה שנעשתה בלילה לא נמחקת בטעות.              */
const _ownToday = () => new Date(Date.now() - _OWN_MORNING_HOUR * 3600000).toLocaleDateString('sv-SE');

// תחילת המחזור הנוכחי — היום ב-8:00, או אתמול ב-8:00 אם עוד לא הגענו לשעה
function _ownCycleStart() {
  const d = new Date();
  d.setHours(_OWN_MORNING_HOUR, 0, 0, 0);
  if (Date.now() < d.getTime()) d.setDate(d.getDate() - 1);
  return d;
}

// הדוח חייב להיות עדכני: אם הבדיקה האחרונה ישנה מתחילת המחזור — מריצים שוב
function _ownEnsureFresh() {
  if (_ownScanning) return;
  if (_ownUpdatedRaw && _ownUpdatedRaw >= _ownCycleStart()) return;
  runOwnershipScan({ silent: true });     // ריענון ברקע — בלי הודעה
}

function _startOwnMorning() {
  if (_ownMorningTimer) return;
  _onSnap(_docRef('config', 'own_morning'), snap => {
    _ownMorningState = (snap.exists() ? snap.data() : {}) || {};
    _syncOwnMorningBar();
    _checkOwnMorning();
  }, () => { _ownMorningState = {}; });
  _ownMorningTimer = setInterval(() => { _checkOwnMorning(); try { _renderDailyQuote(); } catch (e) {} }, 60000);
}

async function _ownMorningSet(data) {
  _ownMorningState = { ..._ownMorningState, ...data };   // תגובה מיידית
  try { await window._setDoc(_docRef('config', 'own_morning'), data, { merge: true }); }
  catch (e) { showToast('השמירה נכשלה: ' + (e.code || e.message), 6000); }
}

// תוכן החלונית — סיכום קצר של הבדיקה האחרונה
function _renderOwnMorning() {
  const box = document.getElementById('own-morning-body');
  if (!box) return;
  const total = _ownCars.length;
  const not = _ownCars.filter(c => (c.status || 'unknown') === 'not').length;
  const unk = _ownCars.filter(c => (c.status || 'unknown') === 'unknown').length;
  if (!total || unk === total) {
    box.innerHTML = `<div style="text-align:center;background:#fef3c7;border:2px solid #d97706;border-radius:14px;padding:16px">
      <div style="font-size:34px;line-height:1">❓</div>
      <div style="font-weight:900;font-size:17px;margin-top:6px;color:#92400e">${total ? 'לא ניתן לבדוק כרגע' : 'הבדיקה עדיין רצה…'}</div>
    </div>`;
    return;
  }
  const ok = not === 0;
  box.innerHTML = `<div onclick="closeModal('modal-own-morning');openOwnershipScreen();_syncOwnMorningBar()" style="cursor:pointer;text-align:center;background:${ok ? '#dcfce7' : '#fee2e2'};border:2px solid ${ok ? '#16a34a' : '#dc2626'};border-radius:14px;padding:16px">
      <div style="font-size:34px;line-height:1">${ok ? '✅' : '⚠️'}</div>
      <div style="font-weight:900;font-size:19px;margin-top:6px;color:${ok ? '#166534' : '#991b1b'}">${ok ? 'הכל תקין' : (not === 1 ? 'רכב אחד לא על תו סחר' : not + ' רכבים לא על תו סחר')}</div>
      <div style="font-weight:700;font-size:13px;margin-top:4px;color:${ok ? '#166534' : '#991b1b'}">מתוך ${total} רכבים במלאי</div>
      ${_ownUpdatedAt ? `<div style="font-size:12px;font-weight:700;color:var(--muted);margin-top:8px">נבדק לאחרונה: ${esc(_ownUpdatedAt)}</div>` : ''}
      <div style="font-size:12px;font-weight:800;color:#0d6ab0;margin-top:8px">לחץ לפירוט המלא ▶</div>
    </div>`;
}


/* ═══════════════════════════════════════════════════════════════════════
   הנעות הבוקר
   כל בוקר מניעים שליש מהמגרש, לפי מספרי החניות. ראשון ורביעי — השליש
   הנמוך, שני וחמישי — האמצעי, שלישי ושישי — הגבוה. כך כל שליש מונע
   פעמיים בשבוע. רכב שעומד על הכביש אינו מונע.
   החלוקה בין הנהגים נעשית לפי מספר חניה רצוף, ועופר תמיד באמצע.
   כשמגיעים רק שניים — עופר לוקח את החצי הגבוה.
   ═══════════════════════════════════════════════════════════════════ */
const _MS_DRIVERS = ['גיל', 'עופר', 'איתי'];

/* סדר הנהגים בתוך אזור היום, מהחניה הנמוכה לגבוהה. עופר תמיד באמצע.
   בראשון, שני, רביעי וחמישי איתי פותח את האזור; בשלישי ושישי גיל פותח. */
const _MS_ORDER_ITAY_FIRST = ['איתי', 'עופר', 'גיל'];
const _MS_ORDER_GIL_FIRST  = ['גיל', 'עופר', 'איתי'];
const _msOrderFor = date => {
  const day = (date || new Date()).getDay();               // 0=ראשון
  return (day === 0 || day === 1 || day === 3 || day === 4) ? _MS_ORDER_ITAY_FIRST : _MS_ORDER_GIL_FIRST;
};
const _MS_HOUR = 7;            // היום מתחלף ב-07:00
const _MS_POPUP_MIN = 7 * 60 + 30;   // החלונית קופצת פעם ביום ב-07:30
/* השלישים מוגדרים לפי המראה של המגרש ולא לפי ספירת רכבים:
   1–34 הצד השמאלי · 40–67 הצד הימני ליד הכניסה · 68–93 הצד הימני בסוף. */
const _MS_ZONES = [
  { name: 'הצד השמאלי (1–34)',            min: 1,  max: 34 },
  { name: 'הצד הימני ליד הכניסה (40–67)', min: 40, max: 67 },
  { name: 'הצד הימני בסוף המגרש (68–93)', min: 68, max: 93 },
];
const _MS_THIRD_NAMES = _MS_ZONES.map(z => z.name);
const _MS_ITAY_ANCHOR = 35;   // השבוע של 25.8.2026 — שבוע שבו איתי עובד

let _msState = null;      // config/morning_roll — { itayWeek, itayAnchor, snoozeDay, snoozeTo }
let _msToday = null;      // morning_starts/<יום> — { present, byDriver, third }
let _msTimer = null;

const _msDayKey = () => new Date(Date.now() - _MS_HOUR * 3600000).toLocaleDateString('sv-SE');

// מספר השבוע בשנה — משמש לחישוב שבוע כן / שבוע לא של איתי
function _msWeekNum(d) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t - Date.UTC(t.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
}

/* איתי עובד שבוע כן שבוע לא, ראשון עד חמישי. בשישי הוא תמיד מגיע.
   העוגן נשמר פעם אחת: השבוע שבו סומן שהוא עובד, ומשם זה מתחלף לבד. */
function _msItayWorks(date) {
  const d = date || new Date();
  if (d.getDay() === 5) return true;                       // שישי — תמיד
  // ברירת המחדל נקבעה לפי השבוע של 25.8.2026, שבו איתי עובד. אם המנהל
  // לוחץ "שנה" נשמר עוגן משלו והוא גובר.
  const anchor = (_msState && _msState.itayAnchor) || _MS_ITAY_ANCHOR;
  return (_msWeekNum(d) - Number(anchor)) % 2 === 0;
}

// השליש של היום. שבת מחזירה null — אין הנעות.
function _msThirdOf(date) {
  const day = (date || new Date()).getDay();               // 0=ראשון
  if (day === 6) return null;
  return day % 3;                                          // א,ד=0 · ב,ה=1 · ג,ו=2
}

/* כל החניות שמניעים בהן: חניה תפוסה שאינה על הכביש. הצד השמאלי הוא
   שדה "כניסה", והצד הימני "בפנים"/"בחוץ". שדות "כביש" מדולגים. */
/* מספרי החניות ומיקומן קבועים במגרש ואינם תלויים במה שחונה בהן:
   1–34 בצד השמאלי, ו-40–93 בצד הימני. ההנעות מחולקות לפי החניות עצמן. */
function _msAllSpots() {
  const out = [];
  LEFT_SPOTS.forEach(n => out.push({ spot: Number(n) }));
  RIGHT_ROWS.forEach(r => { if (r) r.forEach(n => out.push({ spot: Number(n) })); });
  return out.sort((a, b) => a.spot - b.spot);
}

// חלוקה לחלקים רצופים בגודל דומה, לפי הסדר
function _msChunks(list, parts) {
  const out = Array.from({ length: parts }, () => []);
  if (!list.length) return out;
  const base = Math.floor(list.length / parts), extra = list.length % parts;
  let i = 0;
  for (let p = 0; p < parts; p++) {
    const take = base + (p < extra ? 1 : 0);
    out[p] = list.slice(i, i + take);
    i += take;
  }
  return out;
}

/* בצד הימני כל תור בנוי משתי שורות — בפנים ובחוץ — ושתיהן שייכות לאותו
   נהג. אחרת נהג אחד היה מניע רכב בשורה האחורית ונהג אחר את הרכב שחוסם
   אותו מלפנים. לכן החלוקה נעשית בתורים שלמים ולא בחניות בודדות. */
function _msUnits(spots) {
  const byRow = new Map();
  const units = [];
  spots.forEach(sp => {
    const row = RIGHT_ROWS.find(r => r && r.includes(String(sp.spot)));
    if (!row) { units.push([sp]); return; }          // צד שמאל — חניה בודדת
    const key = row.join('-');
    if (!byRow.has(key)) { const u = []; byRow.set(key, u); units.push(u); }
    byRow.get(key).push(sp);
  });
  return units;
}

/* מחלק תורים שלמים לחלקים רצופים, כך שמספר החניות בכל חלק קרוב ככל
   האפשר לשווה. החיתוך נעשה בגבול התור שהכי קרוב ליעד. */
function _msSplitUnits(units, parts) {
  const out = Array.from({ length: parts }, () => []);
  const total = units.reduce((t, u) => t + u.length, 0);
  if (!total) return out;
  let idx = 0, acc = 0;
  for (let p = 0; p < parts - 1; p++) {
    const target = total * (p + 1) / parts;
    while (idx < units.length) {
      const before = Math.abs(acc - target);
      const after = Math.abs(acc + units[idx].length - target);
      // נשארים חלקים לכל שאר הנהגים
      if (after > before && units.length - idx > parts - 1 - p) break;
      out[p].push(...units[idx]);
      acc += units[idx].length;
      idx++;
      if (units.length - idx <= parts - 1 - p) break;
    }
  }
  for (; idx < units.length; idx++) out[parts - 1].push(...units[idx]);
  return out;
}

/* מחלק את חניות היום בין הנהגים שהגיעו.
   שלושה — לפי הסדר גיל, עופר, איתי, כך שעופר תמיד באמצע.
   שניים — עופר מקבל את החצי הגבוה; בלי עופר, לפי הסדר הקבוע.
   אחד — הכול עליו.                                                  */
function _msDivide(present, spots, date) {
  const drivers = _msOrderFor(date).filter(d => present.includes(d));
  const byDriver = {};
  drivers.forEach(d => { byDriver[d] = []; });
  if (!drivers.length || !spots.length) return byDriver;

  const units = _msUnits(spots);
  if (drivers.length === 2 && drivers.includes('עופר')) {
    const other = drivers.find(d => d !== 'עופר');
    const [low, high] = _msSplitUnits(units, 2);
    byDriver[other] = low;
    byDriver['עופר'] = high;                               // עופר על החצי הגבוה
    return byDriver;
  }
  const chunks = _msSplitUnits(units, drivers.length);
  drivers.forEach((d, i) => { byDriver[d] = chunks[i]; });
  return byDriver;
}

// כל מה שצריך כדי להציג ולחלק את היום
function _msPlanFor(present, date) {
  const third = _msThirdOf(date);
  if (third === null) return { third: null, spots: [], byDriver: {} };
  const z = _MS_ZONES[third];
  const spots = _msAllSpots().filter(x => x.spot >= z.min && x.spot <= z.max);
  return { third, spots, byDriver: _msDivide(present, spots, date) };
}


/* ═══════════════════════════════════════════════════════════════════════
   ניהול התראות
   מסך אחד לשליחת הודעה לכל מי שהטלגרם שלו מקושר, ולשמירת התראות
   חוזרות שאפשר לערוך ולשלוח שוב בלחיצה.
   ═══════════════════════════════════════════════════════════════════ */
const _NM_DAYS = ['ראשון','שני','שלישי','רביעי','חמישי','שישי','שבת'];
let _nmTemplates = [];
let _nmTo = new Set();
let _nmDays = new Set();     // אינדקסים 0=ראשון
let _nmTimes = [];           // "HH:MM"
let _nmEditId = null;
let _nmUnsub = null;

// כל מי שיש לו טלגרם מקושר. שדות שמתחילים בקו תחתון הם הגדרות ולא אנשים.
async function _nmPeople() {
  const contacts = await _loadDriverContacts();
  return Object.entries(contacts || {})
    .filter(([k, c]) => !k.startsWith('_') && c && c.telegramId)
    .map(([k]) => k);
}

async function openNotifyMgr() {
  if (currentUser?.role !== 'manager') return;
  const badge = document.getElementById('nm-user-badge');
  if (badge) badge.textContent = currentUser.name;
  showScreen('notify-mgr');
  if (!_nmUnsub) {
    _nmUnsub = _onSnap(_colRef('notif_templates'), snap => {
      _nmTemplates = snap.docs.map(d => ({ id: d.id, ...d.data() }))
        .sort((a, b) => String(a.title || '').localeCompare(String(b.title || ''), 'he'));
      _nmRenderList();
    }, () => {});
  }
  _nmRenderList();
}
window.openNotifyMgr = openNotifyMgr;

async function _nmRenderPeople() {
  const box = document.getElementById('nm-recipients');
  if (!box) return;
  const people = await _nmPeople();
  if (!people.length) {
    box.innerHTML = '<div style="font-size:12.5px;color:#b45309;font-weight:800">אין אף אחד עם טלגרם מקושר — חבר אנשים בהגדרות ← טלגרם</div>';
    return;
  }
  const allOn = people.every(n => _nmTo.has(n));
  box.innerHTML =
    `<button onclick="nmToggleAll()" style="background:${allOn ? 'var(--dark)' : 'var(--surface2)'};color:${allOn ? '#fff' : 'var(--text)'};border:2px solid var(--border);border-radius:999px;padding:6px 13px;font-family:Heebo,sans-serif;font-size:13px;font-weight:800;cursor:pointer">${allOn ? '✅' : '⬜'} כולם</button>` +
    people.map(n => {
      const on = _nmTo.has(n);
      return `<button onclick="nmTogglePerson('${esc(n)}')" style="background:${on ? '#16a34a' : 'var(--surface2)'};color:${on ? '#fff' : 'var(--text)'};border:2px solid ${on ? '#16a34a' : 'var(--border)'};border-radius:999px;padding:6px 13px;font-family:Heebo,sans-serif;font-size:13px;font-weight:800;cursor:pointer">${esc(n)}</button>`;
    }).join('');
}

function _nmRenderDays() {
  const box = document.getElementById('nm-days');
  if (!box) return;
  box.innerHTML = _NM_DAYS.map((d, i) => {
    const on = _nmDays.has(i);
    return `<button onclick="nmToggleDay(${i})" style="background:${on ? '#1d4ed8' : 'var(--surface2)'};color:${on ? '#fff' : 'var(--text)'};border:2px solid ${on ? '#1d4ed8' : 'var(--border)'};border-radius:10px;padding:6px 11px;font-family:Heebo,sans-serif;font-size:13px;font-weight:800;cursor:pointer">${d}</button>`;
  }).join('');
}

function nmToggleDay(i) {
  if (_nmDays.has(i)) _nmDays.delete(i); else _nmDays.add(i);
  _nmRenderDays();
}
window.nmToggleDay = nmToggleDay;

/* השעות נוספות אחת אחת, ולא כטווח. הקלדה של 2345 הופכת ל-23:45,
   בדיוק כמו בהוספת משימה ליומן. */
function _nmRenderTimes() {
  const box = document.getElementById('nm-times');
  if (!box) return;
  box.innerHTML = _nmTimes.map((t, i) =>
    `<span style="display:inline-flex;align-items:center;gap:6px;background:var(--dark);color:#fff;border-radius:999px;padding:5px 8px 5px 12px;font-size:13.5px;font-weight:900;direction:ltr">
      ${esc(t)}
      <button onclick="nmRemoveTime(${i})" title="הסר" style="background:rgba(255,255,255,.25);border:none;color:#fff;border-radius:999px;width:19px;height:19px;line-height:1;font-size:12px;font-weight:900;cursor:pointer">✕</button>
    </span>`).join('') +
    `<input id="nm-time-input" type="text" inputmode="numeric" maxlength="5" placeholder="2345 ← 23:45"
       oninput="this.value=this.value.replace(/\D/g,'').slice(0,4)"
       onkeydown="if(event.key==='Enter'){event.preventDefault();nmAddTime();}"
       style="width:118px;padding:6px 9px;border-radius:10px;border:1.5px solid var(--border);background:var(--surface2);color:var(--text);font-family:Heebo,sans-serif;font-size:13px;direction:ltr;text-align:center">
     <button onclick="nmAddTime()" style="background:var(--gold);color:#000;border:none;border-radius:10px;padding:6px 12px;font-family:Heebo,sans-serif;font-size:13px;font-weight:800;cursor:pointer">➕ הוסף שעה</button>`;
}

function nmAddTime() {
  const inp = document.getElementById('nm-time-input');
  const t = _normalizeTime(inp?.value || '');
  if (!t) return showToast('שעה לא תקינה — לדוגמה 2345');
  if (_nmTimes.includes(t)) { inp.value = ''; return showToast('השעה כבר ברשימה'); }
  _nmTimes = [..._nmTimes, t].sort();
  _nmRenderTimes();
  document.getElementById('nm-time-input')?.focus();
}
window.nmAddTime = nmAddTime;

function nmRemoveTime(i) {
  _nmTimes.splice(i, 1);
  _nmRenderTimes();
}
window.nmRemoveTime = nmRemoveTime;

async function nmToggleAll() {
  const people = await _nmPeople();
  if (people.every(n => _nmTo.has(n))) _nmTo.clear();
  else people.forEach(n => _nmTo.add(n));
  _nmRenderPeople();
}
window.nmToggleAll = nmToggleAll;

function nmTogglePerson(name) {
  if (_nmTo.has(name)) _nmTo.delete(name); else _nmTo.add(name);
  _nmRenderPeople();
}
window.nmTogglePerson = nmTogglePerson;

/* חלונית ההתראה — אותה חלונית לחדשה ולעריכה. */
async function nmOpenNew() {
  _nmEditId = null;
  _nmTo.clear(); _nmDays.clear(); _nmTimes = [];
  document.getElementById('nm-msg').value = '';
  document.getElementById('nm-modal-title').textContent = '✉️ התראה חדשה';
  await _nmRenderPeople();
  _nmRenderDays(); _nmRenderTimes();
  openModal('modal-notify-edit');
}
window.nmOpenNew = nmOpenNew;

/* הקפאה: ההתראה נשארת ברשימה אבל לא נשלחת. אפשר להקפיא עד תאריך
   מסוים או ללא הגבלת זמן, ולהפשיר בלחיצה. */
function _nmFrozen(t) {
  if (!t.frozen) return false;
  if (!t.frozenUntil) return true;                       // ללא הגבלת זמן
  return _todayKey() <= t.frozenUntil;                   // עד התאריך כולל
}

let _nmFreezeId = null;

async function nmToggleFreeze(id) {
  const t = _nmTemplates.find(x => x.id === id);
  if (!t) return;
  if (!_requireNet('עדכון ההתראה')) return;
  if (_nmFrozen(t)) {
    try {
      await _updateDoc(_docRef('notif_templates', id), { frozen: false, frozenUntil: '' });
      showToast('☀️ ההתראה הופשרה');
    } catch (e) { showToast('העדכון נכשל: ' + (e.code || e.message), 6000); }
    return;
  }
  _nmFreezeId = id;
  const name = document.getElementById('nm-freeze-name');
  if (name) name.textContent = t.title || 'ההתראה';
  const inp = document.getElementById('nm-freeze-date');
  if (inp) {
    const d = new Date(); d.setDate(d.getDate() + 7);      // ברירת מחדל: שבוע קדימה
    inp.value = d.toLocaleDateString('sv-SE');
    inp.min = _todayKey();
  }
  openModal('modal-nm-freeze');
}
window.nmToggleFreeze = nmToggleFreeze;

async function nmFreezeApply(forever) {
  const id = _nmFreezeId;
  if (!id) return;
  const until = forever ? '' : (document.getElementById('nm-freeze-date')?.value || '');
  if (!forever && !until) return showToast('נא לבחור תאריך');
  try {
    await _updateDoc(_docRef('notif_templates', id), { frozen: true, frozenUntil: until });
    closeModal('modal-nm-freeze');
    _nmFreezeId = null;
    showToast(until ? `❄️ מוקפאת עד ${until}` : '❄️ ההתראה מוקפאת ללא הגבלת זמן');
  } catch (e) { showToast('העדכון נכשל: ' + (e.code || e.message), 6000); }
}
window.nmFreezeApply = nmFreezeApply;

function _nmRenderList() {
  const box = document.getElementById('nm-list');
  const cnt = document.getElementById('nm-count');
  if (!box) return;
  if (cnt) cnt.textContent = _nmTemplates.length ? `${_nmTemplates.length} התראות` : '';
  if (!_nmTemplates.length) {
    box.innerHTML = '<div style="grid-column:1/-1;text-align:center;color:var(--muted);padding:26px 16px;font-weight:700;font-size:13px">אין עדיין התראות. לחץ "➕ התראה חדשה" כדי ליצור אחת.</div>';
    return;
  }
  box.innerHTML = _nmTemplates.map(t => {
    const frozen = _nmFrozen(t);
    return `
    <div style="background:var(--card);border:2px solid ${frozen ? '#94a3b8' : 'var(--border)'};border-radius:14px;padding:12px 13px;${frozen ? 'opacity:.72' : ''}">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
        <div style="flex:1;min-width:0">
          <div style="font-weight:900;font-size:14.5px">${esc(t.title || 'התראה')}${frozen ? `<span style="font-size:11.5px;font-weight:800;color:#fff;background:#64748b;border-radius:7px;padding:2px 8px;margin-right:7px">❄️ מוקפאת${t.frozenUntil ? ' עד ' + esc(t.frozenUntil) : ''}</span>` : ''}</div>
          <div style="font-size:13px;color:var(--text);margin-top:3px;white-space:pre-wrap">${esc(t.message || '')}</div>
          <div style="font-size:12px;color:var(--muted);font-weight:700;margin-top:5px">👤 ${esc((t.to || []).join(' · ')) || 'לא נבחרו נמענים'}</div>
          ${(t.days || []).length || (t.times || []).length
            ? `<div style="font-size:12px;color:#1d4ed8;font-weight:800;margin-top:3px">🕒 ${esc((t.days || []).map(d => _NM_DAYS[d]).join(', ') || 'כל יום')}${(t.times || []).length ? ' · ' + esc(t.times.join(' · ')) : ''}</div>`
            : '<div style="font-size:12px;color:var(--muted);font-weight:700;margin-top:3px">🕒 שליחה ידנית בלבד</div>'}
        </div>
      </div>
      <!-- ארבעה כפתורים באותו רוחב ובאותו גובה. הסגנון יושב על הכפתור
           עצמו ולא בגיליון נפרד, כמו בשאר האפליקציה — כך הפריסה לא
           תלויה בקובץ אחר. לכולם מסגרת באותו עובי, אחרת "שלח" יוצא
           נמוך מהשאר בשני פיקסלים. -->
      <div style="display:flex;gap:7px;margin-top:10px">
        <button onclick="_runOnce('nmSendT-${t.id}', this, '⏳ שולח...', () => nmSendTemplate('${t.id}'))" style="flex:1 1 0;min-width:0;height:40px;padding:0 4px;border-radius:10px;font-family:Heebo,sans-serif;font-weight:800;font-size:12.5px;cursor:pointer;white-space:nowrap;display:flex;align-items:center;justify-content:center;box-sizing:border-box;background:#16a34a;color:#fff;border:2px solid #16a34a">📨 שלח</button>
        <button onclick="nmEditTemplate('${t.id}')" style="flex:1 1 0;min-width:0;height:40px;padding:0 4px;border-radius:10px;font-family:Heebo,sans-serif;font-weight:800;font-size:12.5px;cursor:pointer;white-space:nowrap;display:flex;align-items:center;justify-content:center;box-sizing:border-box;background:var(--card);color:var(--text);border:2px solid var(--border)">✏️ ערוך</button>
        <button onclick="nmToggleFreeze('${t.id}')" style="flex:1 1 0;min-width:0;height:40px;padding:0 4px;border-radius:10px;font-family:Heebo,sans-serif;font-weight:800;font-size:12.5px;cursor:pointer;white-space:nowrap;display:flex;align-items:center;justify-content:center;box-sizing:border-box;background:${frozen ? '#bae6fd' : 'var(--card)'};color:${frozen ? '#075985' : 'var(--text)'};border:2px solid ${frozen ? '#38bdf8' : 'var(--border)'}">${frozen ? '☀️ הפשר' : '❄️ הקפא'}</button>
        <button onclick="nmDeleteTemplate('${t.id}')" style="flex:1 1 0;min-width:0;height:40px;padding:0 4px;border-radius:10px;font-family:Heebo,sans-serif;font-weight:800;font-size:12.5px;cursor:pointer;white-space:nowrap;display:flex;align-items:center;justify-content:center;box-sizing:border-box;background:#fff0f0;color:#dc2626;border:2px solid #ef4444">🗑 מחק</button>
      </div>
    </div>`; }).join('');
}

// שליחה בפועל — רק למי שיש לו טלגרם מקושר
async function _nmDeliver(message, to) {
  const contacts = await _loadDriverContacts();
  let ok = 0, fail = 0;
  for (const name of to) {
    const id = contacts[name]?.telegramId;
    if (!id) { fail++; continue; }
    const sent = await _sendTelegram(id, message);
    sent ? ok++ : fail++;
  }
  return { ok, fail };
}

async function nmSendNow() {
  const message = (document.getElementById('nm-msg')?.value || '').trim();
  if (!message) return showToast('נא לכתוב הודעה');
  if (!_nmTo.size) return showToast('נא לבחור למי לשלוח');
  if (!_requireNet('שליחת ההתראה')) return;
  const { ok, fail } = await _nmDeliver(message, [..._nmTo]);
  showToast(fail ? `📨 נשלח ל-${ok} · ${fail} נכשלו` : `✅ ההתראה נשלחה ל-${ok}`, 6000);
}
window.nmSendNow = nmSendNow;

async function nmSendTemplate(id) {
  const t = _nmTemplates.find(x => x.id === id);
  if (!t) return;
  if (!(t.to || []).length) return showToast('להתראה הזו אין נמענים — ערוך אותה');
  if (!_requireNet('שליחת ההתראה')) return;
  const { ok, fail } = await _nmDeliver(t.message || '', t.to);
  showToast(fail ? `📨 נשלח ל-${ok} · ${fail} נכשלו` : `✅ "${t.title || 'התראה'}" נשלחה ל-${ok}`, 6000);
}
window.nmSendTemplate = nmSendTemplate;

async function nmSaveTemplate() {
  const message = (document.getElementById('nm-msg')?.value || '').trim();
  if (!message) return showToast('נא לכתוב הודעה');
  const title = prompt('שם ההתראה (כדי למצוא אותה אחר כך):', _nmEditId ? (_nmTemplates.find(t => t.id === _nmEditId)?.title || '') : '');
  if (title === null) return;
  if (!_requireNet('שמירת ההתראה')) return;
  // אם ההתראה שנערכה נמחקה בינתיים — נשמרת חדשה במקום לקרוס
  if (_nmEditId && !_nmTemplates.some(t => t.id === _nmEditId)) _nmEditId = null;
  const data = { title: title.trim() || 'התראה', message, to: [..._nmTo],
    days: [..._nmDays].sort((a, b) => a - b), times: [..._nmTimes],
    updatedAt: new Date().toISOString(), updatedBy: currentUser.name };
  try {
    if (_nmEditId) {
      await _updateDoc(_docRef('notif_templates', _nmEditId), data);
      showToast('✅ ההתראה עודכנה');
    } else {
      await _addDoc(_colRef('notif_templates'), { ...data, createdAt: _serverTs() });
      showToast('✅ ההתראה נשמרה');
    }
  } catch (e) { return showToast('שמירה נכשלה: ' + (e.code || e.message), 6000); }
  _nmEditId = null;
  document.getElementById('nm-msg').value = '';
  _nmTo.clear(); _nmDays.clear(); _nmTimes = [];
  closeModal('modal-notify-edit');
}
window.nmSaveTemplate = nmSaveTemplate;

async function nmEditTemplate(id) {
  const t = _nmTemplates.find(x => x.id === id);
  if (!t) return;
  _nmEditId = id;
  document.getElementById('nm-msg').value = t.message || '';
  document.getElementById('nm-modal-title').textContent = '✏️ עריכת התראה';
  _nmTo = new Set(t.to || []);
  _nmDays = new Set(t.days || []);
  _nmTimes = [...(t.times || [])];
  await _nmRenderPeople();
  _nmRenderDays(); _nmRenderTimes();
  openModal('modal-notify-edit');
}
window.nmEditTemplate = nmEditTemplate;

async function nmDeleteTemplate(id) {
  const t = _nmTemplates.find(x => x.id === id);
  if (!t) return;
  if (!confirm(`למחוק את ההתראה "${t.title || ''}"?`)) return;
  try {
    const { deleteDoc } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js");
    await deleteDoc(_docRef('notif_templates', id));
    if (_nmEditId === id) _nmEditId = null;
    showToast('🗑 ההתראה נמחקה');
  } catch (e) { showToast('מחיקה נכשלה: ' + (e.code || e.message), 6000); }
}
window.nmDeleteTemplate = nmDeleteTemplate;

/* מציג רשימת חניות כטווחים: 1,2,3,...,12 הופך ל-"1–12", ורצפים נפרדים
   מופרדים בפסיק. זה מה שהנהג צריך לראות בבוקר. */
function _msRange(list) {
  const nums = [...new Set((list || []).map(x => Number(x.spot ?? x)))].sort((a, b) => a - b);
  if (!nums.length) return '';
  const runs = [];
  let start = nums[0], prev = nums[0];
  for (let i = 1; i <= nums.length; i++) {
    const n = nums[i];
    if (n === prev + 1) { prev = n; continue; }
    runs.push(start === prev ? `${start}` : `${start}–${prev}`);
    start = prev = n;
  }
  return runs.join(', ');
}

function _msListen() {
  if (_msTimer) return;
  _onSnap(_docRef('config', 'morning_roll'), snap => {
    _msState = (snap.exists() ? snap.data() : {}) || {};
    _msCheck();
  }, () => { _msState = {}; });
  _onSnap(_docRef('morning_starts', _msDayKey()), snap => {
    _msToday = snap.exists() ? snap.data() : null;
    _msSyncCard();
    _msRenderHome();
    _msSyncHomeAlert();
    try { _renderHomeChecks(); } catch (e) {}
    try { _renderDailyQuote(); } catch (e) {}
    if (document.getElementById('screen-morning-starts')?.classList.contains('active')) _msRenderScreen();
  }, () => {});
  _msSyncHomeAlert();
  _msTimer = setInterval(() => {
    _msCheck();
    _msSyncHomeAlert();
    try { _renderDailyQuote(); } catch (e) {}
  }, 60000);
}

// החלונית קופצת למנהל פעם ביום מ-07:30, עד שהחלוקה של היום נשמרה
/* גם חלוקת ההנעות אינה קופצת יותר. היא יושבת כקוביה בשורת הבדיקות
   שבמסך הבית, ונפתחת בלחיצה. */
function _msCheck() { /* אין חלונית קופצת */ }


/* רשת ביטחון: גם אם החלונית לא קפצה מסיבה כלשהי, הכפתור במסך הבית
   מופיע כל עוד ההנעות של היום לא חולקו — כך תמיד יש דרך לחלק. */
function _msSyncHomeAlert() {
  const el = document.getElementById('ms-home-alert');
  if (!el) return;
  const now = new Date();
  const show = currentUser?.role === 'manager'
    && _msThirdOf() !== null
    && now.getHours() * 60 + now.getMinutes() >= _MS_POPUP_MIN
    && !(_msToday && _msToday.day === _msDayKey());
  el.style.display = show ? 'block' : 'none';
}
window._msSyncHomeAlert = _msSyncHomeAlert;

let _msPresent = null;

function _msRenderRoll() {
  const box = document.getElementById('ms-roll-body');
  if (!box) return;
  const now = new Date();
  if (!_msPresent) {
    // חלוקה מחדש באותו יום מתחילה ממי שסומן כבר היום; אחרת — כולם, פרט לאיתי בשבוע שהוא לא עובד
    _msPresent = (_msToday && _msToday.day === _msDayKey() && Array.isArray(_msToday.present) && _msToday.present.length)
      ? _msToday.present.slice()
      : _MS_DRIVERS.filter(d => d !== 'איתי' || _msItayWorks(now));
  }
  const third = _msThirdOf(now);
  const plan = _msPlanFor(_msPresent, now);
  const dayName = now.toLocaleDateString('he-IL', { weekday: 'long' });
  box.innerHTML = `
    <div style="text-align:center;font-size:13.5px;font-weight:800;color:var(--muted);margin-bottom:10px">
      ${esc(dayName)} · ${esc(_MS_THIRD_NAMES[third] || '')} · ${plan.spots.length} חניות
    </div>
    <div style="font-size:13px;font-weight:800;margin-bottom:7px">מי הגיע היום?</div>
    <div style="display:flex;flex-direction:column;gap:8px">
      ${_MS_DRIVERS.map(d => {
        const on = _msPresent.includes(d);
        const cnt = (plan.byDriver[d] || []).length;
        const rng = _msRange(plan.byDriver[d]);
        return `<button onclick="msTogglePresent('${d}')" style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:${on ? '#dcfce7' : 'var(--surface2)'};border:2px solid ${on ? '#16a34a' : 'var(--border)'};border-radius:12px;padding:11px 13px;font-family:Heebo,sans-serif;font-size:15px;font-weight:800;cursor:pointer;color:var(--text);text-align:right">
          <span>${on ? '✅' : '⬜'} ${d}</span>
          <span style="font-size:13.5px;font-weight:900;color:${on && rng ? 'var(--text)' : 'var(--muted)'};direction:ltr">${on ? (rng || '—') : 'לא הגיע'}</span>
        </button>`;
      }).join('')}
    </div>
    <div style="margin-top:10px;font-size:12px;color:var(--muted);font-weight:700;text-align:center">
      ${_msItayWorks(now) ? 'לפי הסבב — השבוע איתי עובד' : 'לפי הסבב — השבוע איתי לא עובד'}
      · <a href="#" onclick="event.preventDefault();msFlipItayWeek()" style="color:#1d4ed8;font-weight:800">שנה</a>
    </div>`;
}

function msTogglePresent(name) {
  if (!_msPresent) _msPresent = [];
  _msPresent = _msPresent.includes(name) ? _msPresent.filter(d => d !== name) : [..._msPresent, name];
  _msRenderRoll();
}
window.msTogglePresent = msTogglePresent;

// מתקן את הסבב של איתי: השבוע הנוכחי נשמר כעוגן וממנו מתחלף לבד
async function msFlipItayWeek() {
  const w = _msWeekNum(new Date());
  const anchor = _msItayWorks(new Date()) ? w + 1 : w;
  _msState = { ...(_msState || {}), itayAnchor: anchor };
  try { await window._setDoc(_docRef('config', 'morning_roll'), { itayAnchor: anchor }, { merge: true }); } catch (e) {}
  _msPresent = null;
  _msRenderRoll();
}
window.msFlipItayWeek = msFlipItayWeek;

async function msRollConfirm() {
  if (!_requireNet('חלוקת ההנעות')) return;
  const present = (_msPresent || []).slice();
  if (!present.length) return showToast('נא לסמן לפחות נהג אחד');
  const now = new Date();
  const plan = _msPlanFor(present, now);
  const payload = {
    day: _msDayKey(), third: plan.third, present,
    // נשמרים מספרי החניות בלבד — אין שדה נוסף, ולכן גם אין ערך undefined
    byDriver: Object.fromEntries(Object.entries(plan.byDriver).map(([d, list]) =>
      [d, list.map(x => ({ spot: x.spot }))])),
    createdAt: new Date().toISOString(), createdBy: currentUser.name,
  };
  /* החלוקה של היום נכתבת מחדש במלואה. מיזוג השאיר בשמירה את החלק של נהג
     שהוצא בחלוקה מחדש (למשל גיל 24–34), והוא המשיך להופיע לצד החלוקה החדשה. */
  await window._setDoc(_docRef('morning_starts', payload.day), payload);
  _msToday = payload;
  closeModal('modal-morning-roll');
  /* ההודעה לנהג: היום, האזור, כמה חניות ואילו. נשלחת בטלגרם דרך
     _notifyDriver, ואם אין טלגרם — ב-SMS. */
  const dayName = now.toLocaleDateString('he-IL', { weekday: 'long' });
  const zone = _MS_THIRD_NAMES[plan.third] || '';
  const jobs = present.map(async d => {
    const list = plan.byDriver[d] || [];
    if (!list.length) return { d, skipped: true };
    const msg = [
      `🔑 הנעות הבוקר — ${dayName}`,   // toLocaleDateString כבר מחזיר "יום רביעי"
      zone ? `📍 ${zone}` : '',
      `🅿️ ${list.length} חניות: ${_msRange(list)}`,
    ].filter(Boolean).join('\n');
    let ok = false;
    try { ok = await _notifyDriver(d, msg); } catch (e) { console.error('ms notify', d, e); }
    return { d, ok };
  });
  const res = await Promise.all(jobs);
  // מי לא קיבל — נאמר בשמו, כדי שאפשר יהיה להתקשר אליו
  const failed = res.filter(r => !r.skipped && !r.ok).map(r => r.d);
  const sent = res.filter(r => !r.skipped && r.ok).length;
  showToast(failed.length
    ? `✅ ההנעות חולקו · ההודעה לא הגיעה ל: ${failed.join(', ')}`
    : `✅ ההנעות חולקו — ${sent} הודעות נשלחו`, failed.length ? 8000 : 4000);
  _msMarkHandled();
  _msSyncHomeAlert();
  _msSyncCard();
}
window.msRollConfirm = msRollConfirm;

// אחרי שהמנהל חילק — החלונית לא חוזרת היום
async function _msMarkHandled() {
  const day = _msDayKey();
  const data = { handledDay: day, snoozeDay: '', snoozeTo: 0 };
  if (_msState && _msState.handledDay === day) return;
  _msState = { ...(_msState || {}), ...data };
  try { await window._setDoc(_docRef('config', 'morning_roll'), data, { merge: true }); } catch (e) {}
}

async function msRollSnooze() {
  const data = { snoozeDay: _msDayKey(), snoozeTo: Date.now() + 30 * 60000 };
  _msState = { ...(_msState || {}), ...data };
  closeModal('modal-morning-roll');
  try { await window._setDoc(_docRef('config', 'morning_roll'), data, { merge: true }); } catch (e) {}
}
window.msRollSnooze = msRollSnooze;

/* פתיחה ידנית של חלונית החלוקה — לבדיקה, או כשמישהו עזב באמצע היום
   וצריך לחלק מחדש. אותה חלונית שקופצת לבד ב-08:00. */
function msOpenRoll() {
  if (currentUser?.role !== 'manager') return;
  if (_msThirdOf() === null) return showToast('שבת — אין הנעות היום');
  _msPresent = null;
  _msRenderRoll();
  openModal('modal-morning-roll');
}
window.msOpenRoll = msOpenRoll;

// ── מסך ההנעות ──
function openMorningStartsScreen() {
  const badge = document.getElementById('ms-user-badge');
  if (badge) badge.textContent = currentUser.name;
  showScreen('morning-starts');
  _msRenderScreen();
}
window.openMorningStartsScreen = openMorningStartsScreen;

function _msRenderScreen() {
  const head = document.getElementById('ms-head');
  const body = document.getElementById('ms-body');
  if (!head || !body) return;
  const isManager = currentUser?.role === 'manager';
  const third = _msThirdOf();
  if (third === null) {
    head.innerHTML = '';
    body.innerHTML = '<div style="text-align:center;color:var(--muted);padding:40px 20px;font-weight:700">שבת — אין הנעות היום</div>';
    return;
  }
  const dayName = new Date().toLocaleDateString('he-IL', { weekday: 'long' });
  head.innerHTML = `<div style="background:var(--card);border:2px solid var(--border);border-radius:14px;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap">
      <div style="font-weight:800;font-size:14px">${esc(dayName)} · ${esc(_MS_THIRD_NAMES[third])}</div>
      ${isManager ? `<button onclick="msOpenRoll()" style="background:var(--gold);color:#000;border:none;border-radius:10px;padding:8px 14px;font-family:Heebo,sans-serif;font-weight:800;font-size:13px;cursor:pointer;white-space:nowrap">🔁 חלק מחדש</button>` : ''}
    </div>`;
  if (!_msToday || _msToday.day !== _msDayKey()) {
    body.innerHTML = `<div style="text-align:center;color:var(--muted);padding:40px 20px;font-weight:700">
      ${isManager ? 'עוד לא חולקו ההנעות של היום' : 'המנהל עדיין לא חילק את ההנעות של הבוקר'}</div>`;
    return;
  }
  const by = _msToday.byDriver || {};
  const names = isManager ? Object.keys(by) : [currentUser.name].filter(n => by[n]);
  if (!names.length) {
    body.innerHTML = '<div style="text-align:center;color:var(--muted);padding:40px 20px;font-weight:700">אין לך רכבים להנעה הבוקר</div>';
    return;
  }
  body.innerHTML = names.map(name => {
    const list = by[name] || [];
    return `<div style="background:var(--card);border:2px solid var(--border);border-radius:14px;padding:12px 14px;margin-bottom:12px">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px">
        <div style="font-weight:900;font-size:16px">${esc(name)}</div>
        <div style="font-size:13.5px;font-weight:900;direction:ltr">${esc(_msRange(list))}<span style="font-size:12px;font-weight:800;color:var(--muted);margin-right:6px">${list.length} חניות</span></div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(52px,1fr));gap:6px">
        ${list.map(x => `<div style="background:var(--dark);color:#fff;border-radius:10px;padding:8px 4px;text-align:center;font-size:16px;font-weight:900">${x.spot}</div>`).join('')}
      </div>
    </div>`;
  }).join('');
}

/* רשימת ההנעות במסך הבית של הנהג — במקום קובייה נפרדת. מוצגת בקצרה:
   מספר חניה ולוחית, בשורות צפופות שנכנסות למסך. */
function _msRenderHome() {
  const box = document.getElementById('home-morning');
  if (!box) return;
  if (currentUser?.role === 'manager') { box.innerHTML = ''; return; }
  const third = _msThirdOf();
  const ok = _msToday && _msToday.day === _msDayKey();
  const list = (ok && _msToday.byDriver && _msToday.byDriver[currentUser?.name]) || [];
  if (third === null) {
    box.innerHTML = `<div class="drv-morning"><div class="drv-morning-head">🔑 הנעות הבוקר</div>
      <div class="drv-morning-empty">שבת — אין הנעות היום</div></div>`;
    return;
  }
  if (!ok) {
    box.innerHTML = `<div class="drv-morning"><div class="drv-morning-head">🔑 הנעות הבוקר</div>
      <div class="drv-morning-empty">המנהל עדיין לא חילק את ההנעות</div></div>`;
    return;
  }
  if (!list.length) {
    box.innerHTML = `<div class="drv-morning"><div class="drv-morning-head">🔑 הנעות הבוקר</div>
      <div class="drv-morning-empty">אין לך רכבים להנעה הבוקר</div></div>`;
    return;
  }
  box.innerHTML = `<div class="drv-morning">
    <div class="drv-morning-head">🔑 בוקר טוב, ${esc(currentUser.name)}
      <span style="font-weight:800;color:var(--muted);font-size:12px">${list.length} חניות</span>
    </div>
    <div style="font-size:13px;font-weight:700;color:var(--muted);margin-bottom:4px">החניות שלך להיום הן</div>
    <div class="drv-morning-range">${esc(_msRange(list))}</div>
    <div class="drv-morning-grid">
      ${list.map(x => `<div class="drv-morning-cell">${x.spot}</div>`).join('')}
    </div>
  </div>`;
}

// המונה על הקוביה במסך הבית — כמה רכבים נשארו לנהג הזה הבוקר
function _msSyncCard() {
  const isManager = currentUser?.role === 'manager';
  const ok = _msToday && _msToday.day === _msDayKey();
  const by = (ok && _msToday.byDriver) || {};
  const count = isManager
    ? Object.values(by).reduce((t, l) => t + l.length, 0)
    : (by[currentUser?.name] || []).length;
  _setCardBadge('morning-starts', count);
}

/* החלונית של בדיקת הבעלויות אינה קופצת יותר. הדוח ממשיך להתרענן
   מעצמו, והמצב מוצג בשורת הבדיקות שבמסך הבית — שם גם נכנסים אליו. */
let _ownFreshOnce = false;
function _checkOwnMorning() {
  if (!_ownMorningState) return;                                  // עוד לא נטען מהשרת
  if (_hostName === 'ownership') return;                          // נמצאים בתוך הבדיקה
  if (new Date().getHours() < _OWN_MORNING_HOUR) return;          // עוד לא הגיע הזמן
  if (_ownMorningState.ackDay === _ownToday()) return;            // כבר אושר היום
  if (_ownFreshOnce) return;         // פעם אחת בכניסה, לא כל דקה
  _ownFreshOnce = true;
  _ownEnsureFresh();
}


function _ownMorningClose() {
  closeModal('modal-own-morning');
  _syncOwnMorningBar();
}

// הפס במסך הפירוט מופיע כל עוד לא אישרת את הבדיקה של היום
function _syncOwnMorningBar() {
  const bar = document.getElementById('own-morning-bar');
  if (!bar) return;
  const due = (currentUser?.role === 'manager')
    && new Date().getHours() >= _OWN_MORNING_HOUR
    && _ownMorningState && _ownMorningState.ackDay !== _ownToday();
  bar.style.display = due ? 'block' : 'none';
}
window._syncOwnMorningBar = _syncOwnMorningBar;

function ownMorningDone() {
  _ownMorningSet({ ackDay: _ownToday(), snoozeTo: 0, snoozeDay: '' });
  _ownMorningClose();
  showToast('✅ נסגר עד מחר בבוקר');
}
window.ownMorningDone = ownMorningDone;

function ownMorningSnooze() {
  _ownMorningSet({ snoozeTo: Date.now() + 60 * 60 * 1000, snoozeDay: _ownToday() });
  _ownMorningClose();
  showToast('⏰ נחזור אליך בעוד שעה');
}
window.ownMorningSnooze = ownMorningSnooze;

/* רכבים שאינם נסרקים כלל (רכבי "לפי הזמנה"). הרשימה זהה לזו שבשרת,
   והיא כאן כדי שלא יוצגו התראות על רכבים שממילא לא נבדקים.        */
const _SCAN_SKIP_PLATES = new Set([
  '36805104', '36872304', '41772304', '42339704', '47519104', '49245604',
  '52807804', '53864404', '55054904', '55378904', '56514104', '56514304',
  '58684704', '59634904', '60039604', '60727804', '60802504', '61731604',
  '64244204', '64255104', '64263604', '65805904', '65816904', '65942904',
  '67148404', '67294504', '67297604', '71544204', '72279204', '72382504',
  '73093704', '73858803', '74232304', '75278804',
]);

/* ── רכבים שירדו מהמלאי ──────────────────────────────────────────────
   זה המצב היחיד שדורש אישור שלך. אחרי אישור הרכב לא מוצג שוב.
   כל שאר שינויי הבעלות מוצגים כרגיל ואינם דורשים כלום.            */

/* ═══ מסך הפחחות של המנהל בטלפון ═══════════════════════════════════
   בטלפון כל רכב הוא אריח תמונה: הצילום של הרכב, עליו הלוחית, הדגם,
   המחיר ותגית הימים. לחיצה על אריח פותחת אותו מלמטה — התמונה בגדול,
   החלקים, והפעולה הראשית של המצב. הלשוניות והפעולות עברו לסרגל תחתון.

   זו שכבת תצוגה בלבד: אותם נתונים (_bshopJobs) ואותן פעולות קיימות.
   במחשב שום דבר מזה לא מוצג, ולאיברהים המסך נשאר כמו שהיה. */
let _bsmMSheetId = null;       // הרכב שהחלונית התחתונה פתוחה עליו
let _bsmMSheetStatus = '';     // והמצב שלו כשנפתחה — אם השתנה, היא נסגרת
let _bsmMAddFor = null;        // רכב שמוסיפים לו חלק מהחלונית התחתונה

const _bsmMOn = () => !!window.matchMedia && window.matchMedia('(max-width:900px)').matches;

const _BSMM_GRADS = [
  'linear-gradient(135deg,#475569,#0f172a)', 'linear-gradient(135deg,#7c3a1d,#3b1d0e)',
  'linear-gradient(135deg,#1d4e89,#0b2447)', 'linear-gradient(135deg,#0f766e,#064e3b)',
  'linear-gradient(135deg,#6d28d9,#2e1065)', 'linear-gradient(135deg,#be185d,#500724)',
  'linear-gradient(135deg,#9f1239,#4c0519)', 'linear-gradient(135deg,#0e7490,#083344)',
];
// רכב בלי תמונה מקבל רקע צבעוני קבוע לפי הלוחית, כך שהוא נראה אותו דבר בכל כניסה
function _bsmMGrad(plate) {
  let h = 0; for (const ch of String(plate || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return _BSMM_GRADS[h % _BSMM_GRADS.length];
}
const _bsmMPhoto = j => j.photo || j.photoThumb || '';

function _bsmMDaysClass(d) { return d >= 14 ? 'red' : d >= 7 ? 'amb' : 'grn'; }
function _bsmMDaysTxt(d) { return d === 0 ? 'נשלח היום' : d === 1 ? 'יום אחד' : `${d} ימים`; }

// הרכבים של כל לשונית, באותם כללים כמו במסך הרגיל
function _bsmMLists() {
  const live = _bshopJobs.filter(j => !j.onHold);
  const draft = live.filter(j => j.status === 'draft').reverse();   // מי שמחכה הכי הרבה קודם
  // אצל הפחח: מי שעומד שם הכי הרבה זמן ראשון — שם הדחיפות
  const open = live.filter(j => j.status === 'at_shop')
    .sort((a, b) => (!!a.mgrDone - !!b.mgrDone) || ((_bshopDays(b) ?? -1) - (_bshopDays(a) ?? -1)));   // מה שסימנתי כסיימנו — בסוף
  const ret = live.filter(j => j.status === 'returned');
  return { draft, open, ret };
}

// מחיר על האריח: מה שנרשם, ואצל הפחח — הערכה כשעוד לא תומחר
function _bsmMPrice(j) {
  if (!_bsmMoney()) return { txt: '', est: false };
  const total = _bshopTotal(j);
  if (total > 0) return { txt: total.toLocaleString('he-IL') + ' ₪', est: false };
  if (j.status === 'at_shop') {
    const manual = Number(j.estManual) > 0 ? Number(j.estManual) : null;
    const v = manual != null ? manual : _bshopEstimate(j).sum;
    if (v > 0) return { txt: '~' + v.toLocaleString('he-IL') + ' ₪', est: true };
  }
  return { txt: '', est: false };
}

function _bsmMTile(j) {
  const src = _bsmMPhoto(j);
  const pr = _bsmMPrice(j);
  const d = _bshopDays(j);
  const items = j.items || [];
  const filled = items.filter(it => Number(it.price) > 0).length;
  let pill = '', corner = '', sub = '';
  if (j.status === 'draft') {
    sub = `<div class="bsmm-sub">חלקים ${items.length}${_bsmMoney() ? ` · מולאו ${filled}` : ''}</div>`;
  } else if (j.status === 'at_shop') {
    pill = d == null ? '' : `<span class="bsmm-pill ${_bsmMDaysClass(d)}">⏱ ${_bsmMDaysTxt(d)}</span>`;
    if (j.mgrDone) corner = `<span class="bsmm-corner blu">🔵 סיימנו</span>`;
  } else {
    pill = `<span class="bsmm-pill grn">✅ סיימנו</span>`;
    const missing = items.some(it => it.price == null || it.price === '');
    corner = missing ? `<span class="bsmm-corner warn">⚠️ חסר מחיר</span>`
      : j.swUpdated ? `<span class="bsmm-corner okc">✔ עודכן</span>`
      : `<span class="bsmm-corner warn">💳 לעדכן</span>`;
  }
  const photo = src
    ? `<div class="bsmm-ph" style="background-image:url('${src}');background-position:${_bshopFocusCss(j)}"></div>`
    : `<svg class="bsmm-car"><use href="#bsmm-car"/></svg>`;
  const showPr = j.status !== 'draft' && pr.txt;
  const showDays = j.status === 'at_shop' && d != null;
  const showCnt = j.status === 'draft' && items.length;
  const foot = (showPr || showDays || showCnt) ? `<div class="bsmm-ft">${showDays ? `<span class="bsmm-pill ${_bsmMDaysClass(d)}">⏱ ${_bsmMDaysTxt(d)}</span>` : showCnt ? `<span class="bsmm-pill ind">🔧 ${items.length === 1 ? 'חלק אחד' : items.length + ' חלקים'}</span>` : '<span></span>'}${showPr ? `<b class="${pr.est ? 'est' : ''}">${esc(pr.txt)}</b>` : ''}</div>` : '';
  const md = j.status === 'at_shop' && j.mgrDone ? ' mgr-done' : '';
  if (src) return `<div class="bsmm-tile has-ph${foot ? ' has-ft' : ''}${md}" onclick="bsmMOpen('${j.id}')">${photo}${md ? corner : ''}${foot}</div>`;
  return `<div class="bsmm-tile${foot ? ' has-ft' : ''}${md}" style="--g:${_bsmMGrad(j.plate)}" onclick="bsmMOpen('${j.id}')">
    ${photo}${md ? corner : ''}
    <div class="bsmm-top"><span class="bsmm-plate">${esc(j.plate || '')}</span></div>
    <div class="bsmm-pl"><div class="bsmm-m"><span>${esc(j.desc || '')}</span></div></div>${foot}
  </div>`;
}

function _bsmMRender() {
  const box = document.getElementById('bsmm');
  const scr = document.getElementById('screen-bodyshop-mgr');
  if (!box || !scr) return;
  const mainView = _bsmView === 'draft' || _bsmView === 'open' || _bsmView === 'done';
  scr.classList.toggle('bsmm-on', mainView);
  const L = _bsmMLists();
  const cur = mainView ? L[_bsmView === 'done' ? 'ret' : _bsmView] : [];
  const money = _bsmMoney();

  const tab = (v, label, n) => `<div class="${_bsmView === v ? 'on' : ''}" onclick="bsmShowView('${v}')">${label} <b>${n}</b></div>`;
  let sub = '';
  if (_bsmView === 'draft') sub = L.draft.length ? `${L.draft.length} ${L.draft.length === 1 ? 'פתק מוכן' : 'פתקים מוכנים'} לשליחה` : 'אין פתקים שממתינים לשליחה';
  else if (_bsmView === 'open') {
    const oldest = L.open.length ? _bshopDays(L.open[0]) : null;
    sub = L.open.length ? `${L.open.length} רכבים אצל הפחח${oldest ? ` · הכי ותיק ${oldest} ימים` : ''}` : 'אין רכבים אצל הפחח';
  } else if (_bsmView === 'done') sub = L.ret.length ? `${L.ret.length} רכבים ממתינים לתשלום` : 'אין רכבים שממתינים לתשלום';

  // הסכום לתשלום — בלשונית הסיימנו; ובלשונית אצל הפחח מה שכבר נרשם עליהם
  let bar = '';
  if (money && _bsmView === 'done' && L.ret.length) {
    const sum = L.ret.reduce((s, j) => s + _bshopTotal(j), 0);
    bar = `<div class="bsmm-sum"><div><small>סכום לתשלום</small><b>${Math.round(sum).toLocaleString('he-IL')} ₪</b></div>
      <div style="text-align:left"><small>כולל מע״מ ${Math.round(_VAT_RATE * 100)}%</small><b class="g">${Math.round(sum * (1 + _VAT_RATE)).toLocaleString('he-IL')} ₪</b></div></div>`;
  } else if (money && _bsmView === 'open') {
    const openSum = L.open.reduce((s, j) => s + _bshopTotal(j), 0);
    if (openSum) bar = `<div class="bsmm-note">בנוסף ${openSum.toLocaleString('he-IL')} ₪ נרשמו על רכבים שעדיין אצלו</div>`;
  }

  const empty = { draft: ['📝', 'אין פתקים שממתינים', 'לחץ על ＋ כדי ליצור פתק חדש'],
                  open: ['🔨', 'אין רכבים אצל הפחח', 'פתק שנשלח לפחח יופיע כאן'],
                  done: ['✅', 'אין רכבים שסיימנו', 'רכב שהפחח סיים יופיע כאן'] }[_bsmView];
  const grid = !mainView ? '' : cur.length
    ? `<div class="bsmm-grid">${cur.map(_bsmMTile).join('')}</div>`
    : `<div class="bsmm-empty"><div>${empty[0]}</div><b>${empty[1]}</b><span>${empty[2]}</span></div>`;
  const pay = (money && _bsmView === 'done' && L.ret.length)
    ? `<div class="bsmm-pay"><button onclick="bsmSettle()" style="background:var(--success)">💰 שילמתי — סגור חשבון</button>
        <button onclick="bsmExportPdf()" style="background:var(--dark)">📄 ייצוא ל-PDF</button>
        <button onclick="bsmPrintPlates()" style="background:var(--dark)">🖨️ הדפסת דף עם מספרי רישוי</button></div>` : '';

  box.innerHTML = mainView ? `
    <div class="bsmm-sub1">${sub}</div>
    <div class="bsmm-tabs">${tab('draft', '📝 לשליחה', L.draft.length)}${tab('open', '🔨 אצל הפחח', L.open.length)}${tab('done', '✅ סיימנו', L.ret.length)}</div>
    ${bar}${grid}${pay}` : '';

  const navOn = v => (_bsmView === v ? 'on' : '');
  const nav = document.getElementById('bsmm-nav');
  if (nav) nav.innerHTML = `
    <div class="${navOn('open')}" onclick="bsmShowView('open')"><i>🔨</i>אצל הפחח</div>
    <div class="${navOn('draft')}" onclick="bsmShowView('draft')"><i>📝</i>לשליחה</div>
    <div class="bsmm-fab" onclick="openBsmSendModal()">＋</div>
    <div class="${navOn('done')}" onclick="bsmShowView('done')"><i>✅</i>סיימנו</div>
    <div class="${(_bsmView === 'arc' || _bsmView === 'stats') ? 'on' : ''}" onclick="bsmMMore()"><i>⋯</i>עוד</div>`;

  // חלונית פתוחה שהרכב שלה השתנה או נעלם (נשלח, הוקפא, נמחק) — נסגרת
  if (_bsmMSheetId) {
    const j = _bshopJobs.find(x => x.id === _bsmMSheetId);
    if (!j || j.onHold || j.status !== _bsmMSheetStatus) bsmMClose();
    else _bsmMRenderSheet();
  }
}
window._bsmMRender = _bsmMRender;

/* ── "עוד": כל מה שהיה בשורת הכפתורים ──────────────────────────── */
function bsmMMore() {
  const money = _bsmMoney();
  const it = (ic, t, s, fn, cls) => `<div class="bsmm-it ${cls || ''}" onclick="bsmMClose();${fn}"><span>${ic}</span><div>${t}${s ? `<small>${s}</small>` : ''}</div></div>`;
  const wrap = document.getElementById('bsmm-sheet');
  wrap.innerHTML = `<div class="bsmm-dim" onclick="bsmMClose()"></div>
    <div class="bsmm-sheet bsmm-small"><div class="bsmm-grab"></div><h5>פעולות</h5>
      ${money ? it('🗄️', 'ארכיון', 'תשלומים קודמים', `bsmShowView('arc')`) : ''}
      ${money ? it('📊', 'סטטיסטיקה', '', `bsmShowView('stats')`) : ''}
      ${it('🔗', 'קישור לפחח', 'העתקה ושליחה של הקישור לאיברהים', 'bsmCopyLink()')}
      ${it('⚙️', 'רשימת חלקים', 'עריכת הרשימה הקבועה', 'openBsmItemsModal()')}
      ${it('🚗', 'תיעוד נסיעות', 'מי לקח ומתי', 'openBsmTrips()')}
      ${it('🗂️', 'מוקפאים ונמחקו', 'מוקפאים ונמחקים זה לצד זה, עם שחזור', 'openBsmTrash()')}
      ${it('🗑', 'מחיקת פתק', 'פעולה שלא ניתנת לביטול', 'openBsmDelete()', 'dng')}
    </div>`;
  wrap.classList.add('open');
  _bsmMSheetId = null;
}
window.bsmMMore = bsmMMore;

/* ── חלונית הרכב ─────────────────────────────────────────────────── */
function bsmMOpen(id) {
  const j = _bshopJobs.find(x => x.id === id);
  if (!j) return;
  _bsmMSheetId = id;
  _bsmMSheetStatus = j.status;
  _bsmMRenderSheet();
  document.getElementById('bsmm-sheet').classList.add('open');
  // התמונה המלאה נטענת ברקע ומחליפה את הקטנה
  _bshopFullPhoto(id).then(url => {
    const el = document.getElementById('bsmm-simg');
    if (url && el && _bsmMSheetId === id) el.style.backgroundImage = `url('${url}')`;
  });
}
window.bsmMOpen = bsmMOpen;

function bsmMClose() {
  _bsmMSheetId = null;
  const w = document.getElementById('bsmm-sheet');
  if (w) { w.classList.remove('open'); w.innerHTML = ''; }
}
window.bsmMClose = bsmMClose;

function _bsmMRenderSheet() {
  const j = _bshopJobs.find(x => x.id === _bsmMSheetId);
  const w = document.getElementById('bsmm-sheet');
  if (!j || !w) return;
  const money = _bsmMoney();
  const src = _bsmMPhoto(j);
  const pr = _bsmMPrice(j);
  const d = _bshopDays(j);
  const id = j.id;
  const items = j.items || [];
  const total = _bshopTotal(j);
  const dayPill = (j.status === 'at_shop' && d != null)
    ? `<span class="bsmm-pill ${_bsmMDaysClass(d)}">⏱ ${_bsmMDaysTxt(d)} אצל הפחח</span>`
    : j.status === 'returned' ? `<span class="bsmm-pill grn">✅ סיימנו</span>` : "";
  const priceBlock = pr.txt
    ? `<div class="bsmm-sp" ${pr.est ? `onclick="bsmEditEstimate('${id}')"` : ''}><b class="${pr.est ? 'est' : ''}">${esc(pr.txt)}</b><small>${pr.est ? 'עלות משוערת ✏️' : 'לפני מע״מ'}</small></div>` : '';

  const parts = items.length
    ? `<div class="bsmm-parts">${items.map(it => `<div class="p"><span>${esc(it.name)}${it.addedByShop ? ' <em>➕ איברהים הוסיף</em>' : ''}</span>${money ? `<b>${it.price != null && it.price !== '' ? Number(it.price).toLocaleString('he-IL') + ' ₪' : '—'}</b>` : ''}</div>`).join('')}
        <div class="p tot"><span>סה״כ חלקים</span><b>${items.length}${money && total > 0 ? ` · ${total.toLocaleString('he-IL')} ₪` : ''}</b></div></div>`
    : `<div class="bsmm-noparts">עוד לא נוספו חלקים לפתק</div>`;

  const warns = [
    j.photoFailed ? '⚠️ התמונה לא נשמרה' : '',
  ].filter(Boolean).map(t => `<div class="bsmm-warn">${t}</div>`).join('');

  let primary = '';
  if (j.status === 'draft') {
    primary = `<div class="bsmm-cta"><button class="g" onclick="bsmSendToShop('${id}')">📤 שלח לאיברהים</button>
      <button class="d" style="flex:.8" onclick="(window.innerWidth <= 900 ? bsmShareNote : bsmPrint)('${id}')">📄 קובץ</button></div>`;
  } else if (j.status === 'at_shop') {
    primary = j.mgrDone
      ? `<div class="bsmm-cta"><button class="b" onclick="bsmSetMgrDone('${id}',false)">↩ החזר רכב לפחח</button></div>`
      : `<div class="bsmm-cta"><button class="d" onclick="bsmSetMgrDone('${id}',true)">✅ סיימנו עם הרכב</button></div>`;
  } else if (j.status === 'returned') {
    primary = j.swUpdated
      ? `<div class="bsmm-cta"><button class="g" onclick="bsmSetSwUpdated('${id}',false)">✅ עודכן בתוכנה — ביטול סימון</button></div>`
      : `<div class="bsmm-cta"><button class="o" onclick="bsmSetSwUpdated('${id}',true)">💳 עדכנתי בתוכנה</button></div>`;
  }
  const sec = `<div class="bsmm-mini">
      <div onclick="bsmAddPhoto('${id}')">📷 ${src ? 'החלף תמונה' : 'הוסף תמונה'}</div>
      <div onclick="bsmPrint('${id}')">🖨️ הדפס פתק</div>
      ${j.status === 'at_shop' ? `<div onclick="bsmReturnToDraft('${id}')">↩ החזר לממתין לשליחה</div>` : ''}
      ${j.status !== 'returned' ? `<div onclick="bsmSetHold('${id}',true)">❄️ הקפאה</div><div class="rm" onclick="bsmDeleteOne('job:${id}')">🗑 מחיקה</div>` : ''}
    </div>`;

  const keepOpen = w.classList.contains('open');
  w.innerHTML = `<div class="bsmm-dim" onclick="bsmMClose()"></div>
    <div class="bsmm-sheet">
      <div class="bsmm-simg" id="bsmm-simg" style="--g:${_bsmMGrad(j.plate)};${src ? `background-image:url('${src}');background-position:${_bshopFocusCss(j)}` : ''}">
        ${src ? '' : `<svg class="bsmm-car"><use href="#bsmm-car"/></svg><button type="button" onclick="event.stopPropagation();bsmAddPhoto('${id}')" style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:2;background:#0ea5e9;color:#fff;border:none;border-radius:999px;padding:11px 20px;font-family:Heebo,sans-serif;font-size:15px;font-weight:900;box-shadow:0 4px 14px rgba(0,0,0,.3);cursor:pointer;white-space:nowrap">📷 הוסף תמונה</button>`}
        <span class="bsmm-grab"></span><span class="bsmm-x" onclick="bsmMClose()">✕</span>
        <span class="bsmm-dp">${dayPill}</span>
        <div class="bsmm-sb"><div><span class="bsmm-plate lg" onclick="bsmCopyPlate('${esc(j.plate)}')" title="לחץ להעתקה">${esc(j.plate || '')}</span>
          <div class="bsmm-sd">${esc(j.desc || '')}</div></div>${priceBlock}</div>
      </div>
      <div class="bsmm-sbody">
        ${j.note ? `<div class="bsmm-snote">📝 ${esc(j.note)}</div>` : ''}${warns}
        ${parts}
        <button class="bsmm-addpart" onclick="bsmMAddPart('${id}')">➕ הוסף חלק לפתק</button>
        ${primary}${sec}
        <div class="bsmm-full" onclick="bsmMClose();bsmOpenJob('${id}')">✏️ פתח את הפתק המלא</div>
      </div>
    </div>`;
  if (keepOpen) w.classList.add('open');
}

/* הוספת חלק לפתק שכבר נוצר — מאותה רשימה קבועה שהגדרת (_bshopItems).
   נפתחת אותה בחירת חלקים כמו בעורך הפתק, ובסיום חוזרים לחלונית. */
function bsmMAddPart(id) {
  const j = _bshopJobs.find(x => x.id === id);
  if (!j) return;
  _bshopFillId = id;
  _bshopFillMgr = (typeof _canBodyshop === 'function') ? _canBodyshop() : true;
  _bshopFillMoney = currentUser?.role === 'manager';
  _bsmMAddFor = id;
  openBshopAddPart();
}
window.bsmMAddPart = bsmMAddPart;

// מופעל מ-bshopAddPart כשהחלק נבחר מחלונית הרכב ולא מעורך הפתק
async function _bsmMAddPartDone(id, name) {
  const j = _bshopJobs.find(x => x.id === id);
  _bsmMAddFor = null;
  _bshopFillId = null;
  if (!j) return;
  if ((j.items || []).some(it => it.name === name)) { showToast('החלק כבר ברשימה'); return; }
  const before = j.items || [];
  j.items = [...before, { name, price: null }];
  closeModal('modal-bshop-add');
  _bsmMRenderSheet();
  try {
    await _updateDoc(_docRef('bodyshop_jobs', id), { items: j.items, updatedAt: _serverTs() });
    showToast(`✅ ${name} נוסף לפתק`);
  } catch (e) {
    console.error('add part', e);
    j.items = before;                // השמירה נכשלה — לא משאירים חלק שלא נשמר
    _bsmMRenderSheet();
    showToast('ההוספה נכשלה — נסה שוב');
  }
}

window.addEventListener('resize', () => { try { _bsmMRender(); } catch (e) {} });
