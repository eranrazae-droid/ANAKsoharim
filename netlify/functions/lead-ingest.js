// נקודת קליטה פשוטה לליד → מכניסה ישר ל-CRM (Supabase).
// מקבלת POST עם JSON: { name, phone, email, city, source, car, note }
// מאובטחת בטוקן: Header "x-ingest-token" חייב להיות שווה למשתנה הסביבה LEADS_INGEST_TOKEN.
// מתאימה לחיבור מ-Zapier / Make / כל כלי שמעביר לידים מפייסבוק.
const https = require('https');

const SB_URL = 'https://vwfmfjjdusirabgbkhvw.supabase.co';
const SB_KEY = 'sb_publishable_E6Dd48mtyJyw5_6vgP2lzw_Gaj-QcAx';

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

exports.handler = async (event) => {
  const H = { 'Content-Type':'application/json; charset=utf-8', 'Access-Control-Allow-Origin':'*', 'Access-Control-Allow-Headers':'Content-Type, x-ingest-token' };
  if (event.httpMethod === 'OPTIONS') return { statusCode:200, headers:H, body:'' };
  if (event.httpMethod !== 'POST') return { statusCode:405, headers:H, body:JSON.stringify({ok:false, reason:'method_not_allowed'}) };

  // אבטחה: חובה טוקן. ללא LEADS_INGEST_TOKEN מוגדר - הנקודה מושבתת (fail-closed).
  const need = process.env.LEADS_INGEST_TOKEN;
  if (!need) return { statusCode:403, headers:H, body:JSON.stringify({ok:false, reason:'endpoint_disabled_no_token'}) };
  const hh = event.headers || {};
  const got = hh['x-ingest-token'] || hh['X-Ingest-Token'] || '';
  if (got !== need) return { statusCode:403, headers:H, body:JSON.stringify({ok:false, reason:'unauthorized'}) };

  let p = {};
  try { p = JSON.parse(event.body||'{}'); } catch(e){ return { statusCode:400, headers:H, body:JSON.stringify({ok:false, reason:'bad_json'}) }; }

  const name = String(p.name||p.full_name||'').trim();
  const phone = String(p.phone||p.phone_number||'').trim();
  if (!name && !phone) return { statusCode:400, headers:H, body:JSON.stringify({ok:false, reason:'missing_name_and_phone'}) };

  const summaryParts = [];
  if (p.email) summaryParts.push('מייל: '+p.email);
  if (p.note) summaryParts.push(String(p.note));
  const carName = String(p.car||p.campaign||p.ad_name||p.form_name||'').trim();

  const row = {
    name: name || 'ליד מפייסבוק',
    phone: phone,
    city: String(p.city||'').trim(),
    source: String(p.source||'פייסבוק').trim(),
    action: '📩 ליד מפייסבוק',
    status: 'פתוח',
    interest_cars: carName,
    summary: summaryParts.join(' | '),
    created_at: new Date().toISOString()
  };

  const auth = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, Prefer: 'return=minimal' };
  // מניעת כפילות: אם אותו טלפון כבר נכנס ב-15 הדקות האחרונות - לא מכניסים שוב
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
