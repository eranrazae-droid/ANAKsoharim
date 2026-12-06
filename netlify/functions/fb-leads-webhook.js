// Webhook לקבלת לידים מ-Facebook Lead Ads והכנסתם ישירות ל-CRM (Supabase).
// GET  = אימות ה-webhook מול פייסבוק (hub.challenge).
// POST = פייסבוק שולח התראה על ליד חדש → שולפים את פרטי הליד מ-Graph API → מכניסים לטבלת leads.
//
// משתני סביבה נדרשים (ב-Netlify → Site settings → Environment variables):
//   FB_VERIFY_TOKEN  - מחרוזת סוד שאתה ממציא, וחייבת להיות זהה למה שתזין בהגדרת ה-webhook בפייסבוק.
//   FB_PAGE_TOKEN    - Page Access Token עם הרשאת leads_retrieval (לשליפת פרטי הליד).
//   FB_APP_SECRET    - (מומלץ) סוד האפליקציה, לאימות חתימת הבקשה מפייסבוק.
const https = require('https');
const crypto = require('crypto');

const SB_URL = 'https://vwfmfjjdusirabgbkhvw.supabase.co';
const SB_KEY = 'sb_publishable_E6Dd48mtyJyw5_6vgP2lzw_Gaj-QcAx';
const GRAPH_VERSION = 'v19.0';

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

// מיפוי שדות הטופס של פייסבוק לשדות הליד שלנו
function mapFields(fieldData){
  const out = { name:'', phone:'', email:'', city:'' };
  (fieldData||[]).forEach(f=>{
    const n = String(f.name||'').toLowerCase();
    const v = Array.isArray(f.values) ? (f.values[0]||'') : (f.values||'');
    if(n.indexOf('full_name')>=0 || n==='name' || n.indexOf('שם')>=0) out.name = out.name||v;
    else if(n.indexOf('first_name')>=0) out.name = (v+' '+out.name).trim();
    else if(n.indexOf('last_name')>=0) out.name = (out.name+' '+v).trim();
    else if(n.indexOf('phone')>=0 || n.indexOf('טלפון')>=0) out.phone = out.phone||v;
    else if(n.indexOf('email')>=0 || n.indexOf('מייל')>=0) out.email = out.email||v;
    else if(n.indexOf('city')>=0 || n.indexOf('עיר')>=0) out.city = out.city||v;
  });
  return out;
}

exports.handler = async (event) => {
  const H = { 'Content-Type':'application/json; charset=utf-8' };

  // ---- אימות ה-webhook (פייסבוק שולח GET פעם אחת בהגדרה) ----
  if (event.httpMethod === 'GET') {
    const q = event.queryStringParameters || {};
    const verify = process.env.FB_VERIFY_TOKEN || '';
    if (q['hub.mode'] === 'subscribe' && verify && q['hub.verify_token'] === verify) {
      return { statusCode:200, headers:{'Content-Type':'text/plain'}, body:String(q['hub.challenge']||'') };
    }
    return { statusCode:403, headers:H, body:JSON.stringify({ok:false, reason:'verify_failed'}) };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode:405, headers:H, body:JSON.stringify({ok:false, reason:'method_not_allowed'}) };
  }

  const raw = event.body || '';

  // ---- אימות חתימה מפייסבוק (מומלץ) ----
  if (process.env.FB_APP_SECRET) {
    const sig = (event.headers['x-hub-signature-256'] || event.headers['X-Hub-Signature-256'] || '');
    const expected = 'sha256=' + crypto.createHmac('sha256', process.env.FB_APP_SECRET).update(raw).digest('hex');
    if (sig !== expected) {
      return { statusCode:403, headers:H, body:JSON.stringify({ok:false, reason:'bad_signature'}) };
    }
  }

  const pageToken = process.env.FB_PAGE_TOKEN;
  if (!pageToken) return { statusCode:200, headers:H, body:JSON.stringify({ok:false, reason:'no_page_token'}) };

  let payload = {};
  try { payload = JSON.parse(raw||'{}'); } catch(e){ return { statusCode:200, headers:H, body:JSON.stringify({ok:false, reason:'bad_json'}) }; }

  const auth = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, Prefer: 'return=minimal' };
  let inserted = 0;

  for (const entry of (payload.entry || [])) {
    for (const ch of (entry.changes || [])) {
      if (ch.field !== 'leadgen') continue;
      const leadgenId = ch.value && ch.value.leadgen_id;
      if (!leadgenId) continue;
      try {
        // שליפת פרטי הליד מ-Graph API
        const lr = await httpsReq('GET',
          'https://graph.facebook.com/'+GRAPH_VERSION+'/'+encodeURIComponent(leadgenId)+
          '?access_token='+encodeURIComponent(pageToken)+'&fields=field_data,created_time,ad_name,form_id', {});
        let lead = {};
        try { lead = JSON.parse(lr.body||'{}'); } catch(e){ lead = {}; }
        if (!lead || !lead.field_data) continue;
        const m = mapFields(lead.field_data);
        const summaryParts = [];
        if (m.email) summaryParts.push('מייל: '+m.email);
        if (lead.ad_name) summaryParts.push('מודעה: '+lead.ad_name);
        const row = {
          name: m.name || 'ליד מפייסבוק',
          phone: m.phone || '',
          city: m.city || '',
          source: 'פייסבוק',
          action: '📩 ליד מפייסבוק',
          status: 'פתוח',
          summary: summaryParts.join(' | '),
          created_at: lead.created_time ? new Date(lead.created_time).toISOString() : new Date().toISOString()
        };
        // מניעת כפילות: אותו טלפון ב-15 הדקות האחרונות
        if (row.phone) {
          try {
            const since = new Date(Date.now() - 15*60*1000).toISOString();
            const dupUrl = SB_URL+'/rest/v1/leads?select=id&phone=eq.'+encodeURIComponent(row.phone)+'&created_at=gt.'+encodeURIComponent(since)+'&limit=1';
            const dres = await httpsReq('GET', dupUrl, { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY });
            let arr = []; try { arr = JSON.parse(dres.body||'[]'); } catch(e){}
            if (Array.isArray(arr) && arr.length) continue;
          } catch(e){}
        }
        const ins = await httpsReq('POST', SB_URL+'/rest/v1/leads', auth, row);
        if (ins.status >= 200 && ins.status < 300) inserted++;
      } catch (e) { /* ממשיכים ללידים הבאים */ }
    }
  }

  // חובה להחזיר 200 לפייסבוק אחרת ינסה שוב
  return { statusCode:200, headers:H, body:JSON.stringify({ok:true, inserted}) };
};
