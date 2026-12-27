// נקודת קצה לקליטת הודעות וואטסאפ → שומרת כל הודעה בטבלה whatsapp_messages (Supabase).
// עובדת בשני אופנים:
//   1) Webhook של Meta WhatsApp Cloud API:
//      - GET  לאימות ה-webhook (hub.challenge).
//      - POST במבנה של מטא (entry[].changes[].value.messages / statuses).
//   2) POST פשוט מהבוט (למשל Muse), עם כותרת x-bot-secret:
//      גוף JSON: { phone, name?, direction:'in'|'out', text|body, kind?, to_number_id?, ts? }
//
// כתובת: https://autodealer.co.il/.netlify/functions/wa-bot-chat
//
// הגדרת משתני סביבה ב-Netlify (מומלץ):
//   WA_BOT_SECRET      - מפתח סודי ל-POST מהבוט (ברירת מחדל למטה).
//   WA_VERIFY_TOKEN    - טוקן אימות ל-webhook של מטא (ברירת מחדל למטה).

const https = require('https');

const SB_URL = 'https://vwfmfjjdusirabgbkhvw.supabase.co';
const SB_KEY = 'sb_publishable_E6Dd48mtyJyw5_6vgP2lzw_Gaj-QcAx';

const DEFAULT_SECRET = 'AUTODEALER-WA-BOT-2026';
const DEFAULT_VERIFY = 'AUTODEALER-WA-VERIFY-2026';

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

async function insertRows(rows){
  if(!rows.length) return {status:200};
  const auth = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, Prefer: 'return=minimal' };
  return httpsReq('POST', SB_URL+'/rest/v1/whatsapp_messages', auth, rows);
}

exports.handler = async (event) => {
  const H = { 'Content-Type':'application/json; charset=utf-8', 'Access-Control-Allow-Origin':'*', 'Access-Control-Allow-Headers':'Content-Type, x-bot-secret' };

  // --- אימות webhook של מטא (GET) ---
  if (event.httpMethod === 'GET') {
    const q = event.queryStringParameters || {};
    const verify = (process.env.WA_VERIFY_TOKEN && String(process.env.WA_VERIFY_TOKEN).trim()) || DEFAULT_VERIFY;
    if (q['hub.mode'] === 'subscribe' && q['hub.verify_token'] === verify) {
      return { statusCode:200, headers:{'Content-Type':'text/plain'}, body: q['hub.challenge'] || '' };
    }
    return { statusCode:403, headers:{'Content-Type':'text/plain'}, body:'forbidden' };
  }
  if (event.httpMethod === 'OPTIONS') return { statusCode:200, headers:H, body:'' };
  if (event.httpMethod !== 'POST') return { statusCode:405, headers:H, body:JSON.stringify({ok:false, reason:'method_not_allowed'}) };

  let p = {};
  try { p = JSON.parse(event.body||'{}'); } catch(e){ return { statusCode:400, headers:H, body:JSON.stringify({ok:false, reason:'bad_json'}) }; }

  const rows = [];

  // --- מבנה webhook של מטא ---
  if (p.object && Array.isArray(p.entry)) {
    try {
      p.entry.forEach(en => (en.changes||[]).forEach(ch => {
        const v = ch.value || {};
        const toNum = (v.metadata && v.metadata.phone_number_id) || '';
        const contacts = {};
        (v.contacts||[]).forEach(c => { if(c.wa_id) contacts[c.wa_id] = (c.profile && c.profile.name) || ''; });
        (v.messages||[]).forEach(m => {
          const body = (m.text && m.text.body) || (m.button && m.button.text) || (m.interactive && (m.interactive.button_reply||m.interactive.list_reply||{}).title) || ('[' + (m.type||'הודעה') + ']');
          rows.push({
            phone: String(m.from||'').replace(/[^0-9]/g,''),
            name: contacts[m.from] || '',
            direction: 'in',
            kind: 'customer',
            body: body,
            to_number_id: String(toNum),
            created_at: m.timestamp ? new Date(Number(m.timestamp)*1000).toISOString() : new Date().toISOString()
          });
        });
      }));
    } catch(e){}
    try { await insertRows(rows); } catch(e){}
    // מטא מצפה ל-200 תמיד כדי לא לנסות שוב
    return { statusCode:200, headers:H, body:JSON.stringify({ok:true, saved:rows.length}) };
  }

  // --- POST פשוט מהבוט (x-bot-secret) ---
  const need = (process.env.WA_BOT_SECRET && String(process.env.WA_BOT_SECRET).trim()) || DEFAULT_SECRET;
  const hh = event.headers || {};
  const got = hh['x-bot-secret'] || hh['X-Bot-Secret'] || '';
  if (got !== need) return { statusCode:401, headers:H, body:JSON.stringify({ok:false, reason:'unauthorized'}) };

  const phone = String(p.phone||p.phone_number||'').replace(/[^0-9]/g,'');
  const text  = String(p.text||p.body||p.message||'').trim();
  if (!phone || !text) return { statusCode:400, headers:H, body:JSON.stringify({ok:false, reason:'missing_phone_or_text'}) };

  let dir = String(p.direction||'').toLowerCase();
  if (dir!=='in' && dir!=='out') dir = /bot|out|agent|נציג|בוט/i.test(String(p.kind||p.sender||'')) ? 'out' : 'in';

  rows.push({
    phone: phone,
    name: String(p.name||'').trim(),
    direction: dir,
    kind: String(p.kind|| (dir==='out'?'bot':'customer')).trim(),
    body: text,
    template: String(p.template||'').trim() || null,
    to_number_id: String(p.to_number_id||'').trim(),
    created_at: p.ts ? new Date(p.ts).toISOString() : new Date().toISOString()
  });

  try {
    const ins = await insertRows(rows);
    if (ins.status >= 200 && ins.status < 300) return { statusCode:200, headers:H, body:JSON.stringify({ok:true}) };
    return { statusCode:200, headers:H, body:JSON.stringify({ok:false, reason:'db_error', status:ins.status, detail:ins.body}) };
  } catch(e){
    return { statusCode:200, headers:H, body:JSON.stringify({ok:false, reason:'exception'}) };
  }
};
