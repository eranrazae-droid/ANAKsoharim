// נקודת קצה לקליטת לידים מבוט וואטסאפ → יוצרת ליד חדש ב-CRM (Supabase).
// מאובטחת במפתח סודי בכותרת הבקשה (לא התחברות משתמש).
//
// כתובת: POST https://autodealer.co.il/.netlify/functions/wa-bot-lead
// כותרת חובה: x-bot-secret: <המפתח הסודי>
//
// גוף JSON (כל השדות אופציונליים חוץ מטלפון/שם — צריך לפחות אחד מהם):
//   name              - שם הלקוח
//   phone             - טלפון
//   car               - רכב מעניין (דגם)
//   tradein           - יש/אין טרייד-אין (true/false, "כן"/"לא", "yes"/"no")
//   tradein_details   - פרטי הרכב להחלפה (יצרן/דגם/שנה/ק"מ וכו')
//   payment           - "מימון" / "מזומן" (financing/cash)
//   timeline          - מתי רוצה להתקדם (למשל "השבוע", "בחודש הקרוב")
//   source            - מקור הליד (ברירת מחדל: "בוט וואטסאפ")
//   hot               - true אם ליד חם (מעוניין/מוכן להתקדם) → נכנס כ"🔥 ליד חם מבוט"
//   followup_date     - תאריך פולואפ שהלקוח ביקש (למשל "2026-12-30") → סטטוס "פולואפ" + תאריך

const https = require('https');

const SB_URL = 'https://vwfmfjjdusirabgbkhvw.supabase.co';
const SB_KEY = 'sb_publishable_E6Dd48mtyJyw5_6vgP2lzw_Gaj-QcAx';

// המפתח הסודי: נלקח ממשתנה הסביבה WA_BOT_SECRET ב-Netlify; אם לא הוגדר, משתמש בברירת מחדל זו.
// מומלץ להגדיר WA_BOT_SECRET ב-Netlify כדי להחליף את ברירת המחדל.
const DEFAULT_SECRET = 'AUTODEALER-WA-BOT-2026';

function httpsReq(method, url, headers, bodyObj){
  return new Promise((resolve,reject)=>{
    const u = new URL(url);
    const body = bodyObj!=null ? JSON.stringify(bodyObj) : null;
    const opts = { hostname:u.hostname, path:u.pathname+u.search, method, headers:Object.assign({}, headers) };
    if(body){ opts.headers['Content-Type']='application/json'; opts.headers['Content-Length']=Buffer.byteLength(body); }
    const r = https.request(opts,(res)=>{ let d=''; res.on('data',c=>d+=c); res.on('end',()=>resolve({status:res.statusCode, body:d})); });
    r.on('error',reject); if(body) r.write(body); r.end();
  });
}

function truthy(v){
  if(v===true) return true;
  const s = String(v==null?'':v).trim().toLowerCase();
  return s==='true' || s==='1' || s==='yes' || s==='y' || s==='כן';
}

exports.handler = async (event) => {
  const H = { 'Content-Type':'application/json; charset=utf-8', 'Access-Control-Allow-Origin':'*', 'Access-Control-Allow-Headers':'Content-Type, x-bot-secret' };
  if (event.httpMethod === 'OPTIONS') return { statusCode:200, headers:H, body:'' };
  if (event.httpMethod !== 'POST') return { statusCode:405, headers:H, body:JSON.stringify({ok:false, reason:'method_not_allowed'}) };

  // אבטחה: מפתח סודי בכותרת
  const need = (process.env.WA_BOT_SECRET && String(process.env.WA_BOT_SECRET).trim()) || DEFAULT_SECRET;
  const hh = event.headers || {};
  const got = hh['x-bot-secret'] || hh['X-Bot-Secret'] || '';
  if (got !== need) return { statusCode:401, headers:H, body:JSON.stringify({ok:false, reason:'unauthorized'}) };

  let p = {};
  try { p = JSON.parse(event.body||'{}'); } catch(e){ return { statusCode:400, headers:H, body:JSON.stringify({ok:false, reason:'bad_json'}) }; }

  const name  = String(p.name||p.full_name||'').trim();
  const phone = String(p.phone||p.phone_number||'').trim();
  if (!name && !phone) return { statusCode:400, headers:H, body:JSON.stringify({ok:false, reason:'missing_name_and_phone'}) };

  const car     = String(p.car||p.interest||p.interested_car||'').trim();
  const hasTrade= truthy(p.tradein);
  const tradeDt = String(p.tradein_details||p.tradein_car||'').trim();
  const payment = String(p.payment||'').trim();         // מימון / מזומן
  const timeline= String(p.timeline||p.when||'').trim(); // מתי רוצה להתקדם
  const source  = String(p.source||'בוט וואטסאפ').trim();

  // בניית סיכום קריא לכרטיס הליד
  const parts = [];
  if (payment)  parts.push('💳 תשלום: ' + payment);
  if (timeline) parts.push('🗓️ מתי: ' + timeline);
  if (hasTrade) parts.push('🔄 טרייד-אין: כן' + (tradeDt ? (' (' + tradeDt + ')') : ''));
  else if (p.tradein !== undefined) parts.push('🔄 טרייד-אין: לא');
  const summary = parts.join(' | ');

  const financing = /מימון|financ|loan/i.test(payment);

  // מצב הליד: ליד חם / פולואפ מתוזמן / רגיל
  const isHot = truthy(p.hot) || /חם|hot/i.test(String(p.status||''));
  const fuRaw = String(p.followup_date||p.followup||p.followup_at||'').trim();
  let followupAt = '';
  if (fuRaw) { const d = new Date(fuRaw); if (!isNaN(d.getTime())) followupAt = d.toISOString(); }

  let action = '🤖 ליד מבוט וואטסאפ';
  let status = 'פתוח';
  if (isHot) { action = '🔥 ליד חם מבוט'; status = 'פתוח'; }
  else if (followupAt) { action = '🤖 בוט — פולואפ מתוזמן'; status = 'פולואפ'; }

  const row = {
    name: name || 'ליד מבוט וואטסאפ',
    phone: phone,
    source: source,
    action: action,
    status: status,
    interest_cars: car,
    tradein: hasTrade,
    financing: financing,
    summary: summary,
    created_at: new Date().toISOString()
  };
  if (followupAt) row.followup_at = followupAt;

  const auth = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, Prefer: 'return=minimal' };

  // מניעת כפילות: אותו טלפון ב-15 הדקות האחרונות לא נכנס שוב
  if (phone) {
    try {
      const since = new Date(Date.now() - 15*60*1000).toISOString();
      const dupUrl = SB_URL+'/rest/v1/leads?select=id&phone=eq.'+encodeURIComponent(phone)+'&created_at=gt.'+encodeURIComponent(since)+'&limit=1';
      const dres = await httpsReq('GET', dupUrl, { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY });
      let arr = []; try { arr = JSON.parse(dres.body||'[]'); } catch(e){}
      if (Array.isArray(arr) && arr.length) {
        return { statusCode:200, headers:H, body:JSON.stringify({ok:true, deduped:true}) };
      }
    } catch(e){ /* אם הבדיקה נכשלת - ממשיכים להכניס */ }
  }

  try {
    const ins = await httpsReq('POST', SB_URL+'/rest/v1/leads', auth, row);
    if (ins.status >= 200 && ins.status < 300) {
      return { statusCode:200, headers:H, body:JSON.stringify({ok:true}) };
    }
    return { statusCode:200, headers:H, body:JSON.stringify({ok:false, reason:'db_error', status:ins.status}) };
  } catch (e) {
    return { statusCode:200, headers:H, body:JSON.stringify({ok:false, reason:'exception'}) };
  }
};
