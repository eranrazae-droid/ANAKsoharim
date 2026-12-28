// שליחת הודעת וואטסאפ מהאדמין דרך Meta WhatsApp Cloud API, ושמירתה בטבלת whatsapp_messages.
//
// כתובת: POST https://autodealer.co.il/.netlify/functions/wa-send
// כותרת חובה: x-bot-secret: <WA_BOT_SECRET>
// גוף JSON: { phone: "<מספר הלקוח>", text: "<ההודעה>" }
//
// משתני סביבה ב-Netlify (חובה לשליחה):
//   WA_TOKEN            - Access Token של WhatsApp Cloud API (מ-Meta).
//   WA_PHONE_NUMBER_ID  - phone_number_id של המספר העסקי (מ-Meta).
//   WA_BOT_SECRET       - מפתח סודי (ברירת מחדל למטה).
//
// שים לב: Meta מתירה טקסט חופשי רק בתוך 24 שעות מההודעה האחרונה של הלקוח.
// מחוץ לחלון מוחזרת שגיאה (ואז יש להשתמש בתבנית מאושרת / "פתח בוואטסאפ").

const https = require('https');

const SB_URL = 'https://vwfmfjjdusirabgbkhvw.supabase.co';
const SB_KEY = 'sb_publishable_E6Dd48mtyJyw5_6vgP2lzw_Gaj-QcAx';
const DEFAULT_SECRET = 'AUTODEALER-WA-BOT-2026';
const GRAPH_VER = 'v21.0';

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

function intlPhone(p){ let d=String(p||'').replace(/[^0-9]/g,''); if(d.indexOf('972')===0) return d; if(d.charAt(0)==='0') return '972'+d.slice(1); if(d.length===9) return '972'+d; return d; }

exports.handler = async (event) => {
  const H = { 'Content-Type':'application/json; charset=utf-8', 'Access-Control-Allow-Origin':'*', 'Access-Control-Allow-Headers':'Content-Type, x-bot-secret' };
  if (event.httpMethod === 'OPTIONS') return { statusCode:200, headers:H, body:'' };
  if (event.httpMethod !== 'POST') return { statusCode:405, headers:H, body:JSON.stringify({ok:false, reason:'method_not_allowed'}) };

  const need = (process.env.WA_BOT_SECRET && String(process.env.WA_BOT_SECRET).trim()) || DEFAULT_SECRET;
  const hh = event.headers || {};
  if ((hh['x-bot-secret']||hh['X-Bot-Secret']||'') !== need) return { statusCode:401, headers:H, body:JSON.stringify({ok:false, reason:'unauthorized'}) };

  let p = {};
  try { p = JSON.parse(event.body||'{}'); } catch(e){ return { statusCode:400, headers:H, body:JSON.stringify({ok:false, reason:'bad_json'}) }; }
  const phone = intlPhone(p.phone);
  const text  = String(p.text||p.body||'').trim();
  if (!phone || !text) return { statusCode:400, headers:H, body:JSON.stringify({ok:false, reason:'missing_phone_or_text'}) };

  const TOKEN = process.env.WA_TOKEN && String(process.env.WA_TOKEN).trim();
  const PNID  = process.env.WA_PHONE_NUMBER_ID && String(process.env.WA_PHONE_NUMBER_ID).trim();
  if (!TOKEN || !PNID) {
    return { statusCode:200, headers:H, body:JSON.stringify({ok:false, reason:'not_configured', message:'חסרים WA_TOKEN / WA_PHONE_NUMBER_ID ב-Netlify. עד שיוגדרו - השתמש ב"פתח בוואטסאפ".'}) };
  }

  // שליחה דרך Graph API
  let sent;
  try {
    sent = await httpsReq('POST', 'https://graph.facebook.com/'+GRAPH_VER+'/'+PNID+'/messages',
      { Authorization: 'Bearer '+TOKEN },
      { messaging_product:'whatsapp', recipient_type:'individual', to:phone, type:'text', text:{ preview_url:false, body:text } });
  } catch(e){ return { statusCode:200, headers:H, body:JSON.stringify({ok:false, reason:'send_exception'}) }; }

  let sj = {}; try { sj = JSON.parse(sent.body||'{}'); } catch(e){}
  if (sent.status < 200 || sent.status >= 300 || sj.error) {
    const err = sj.error || {};
    // 131047 / 470 = חלון 24 השעות נסגר
    const closed = (err.code===131047 || err.code===470 || /24|re-?engagement|outside/i.test(err.message||''));
    return { statusCode:200, headers:H, body:JSON.stringify({ok:false, reason: closed?'window_closed':'send_failed', message: err.message||('status '+sent.status), code: err.code||sent.status }) };
  }

  // שמירת ההודעה היוצאת בטבלת bot_messages כדי שתופיע בתמלול (אותה טבלה שהבוט כותב אליה)
  try {
    await httpsReq('POST', SB_URL+'/rest/v1/bot_messages',
      { apikey: SB_KEY, Authorization: 'Bearer '+SB_KEY, Prefer:'return=minimal' },
      { phone: phone, role:'assistant', content:text, created_at: new Date().toISOString() });
  } catch(e){ /* השליחה הצליחה גם אם השמירה נכשלה */ }

  return { statusCode:200, headers:H, body:JSON.stringify({ok:true, id:(sj.messages&&sj.messages[0]&&sj.messages[0].id)||null}) };
};
