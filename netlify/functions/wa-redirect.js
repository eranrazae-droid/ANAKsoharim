// לינק "קליק-לוואטסאפ" חכם למודעות ממומנות.
// לחיצה עושה שני דברים: (1) פותחת ליד ב-CRM (Supabase)  (2) מפנה ישר לצ'אט וואטסאפ עם הודעה מוכנה.
//
// שימוש במודעה (כתובת היעד):
//   https://autodealer.co.il/.netlify/functions/wa-redirect?car=BYD%20SEAL%20U&camp=seal-u-dec
// פרמטרים אופציונליים:
//   car  = שם/דגם הרכב שמופיע במודעה (יופיע בליד וגם בהודעת הוואטסאפ)
//   camp = שם/קוד הקמפיין (לתיעוד ושיוך)
//   src  = מקור (ברירת מחדל: ווצאפ)
//
// הערה חשובה: בקליק-לוואטסאפ מספר הטלפון של הלקוח נחשף רק כשהוא *שולח* הודעה.
// לכן הליד נפתח כ"כוונת פנייה" ללא טלפון, ומסומן בבירור כדי שאפשר לשייך אותו
// לשיחה שתיכנס רגע אחרי. ההודעה המוכנה כוללת את שם הרכב כדי לדעת מאיזו מודעה הגיע.

const https = require('https');

const SB_URL = 'https://vwfmfjjdusirabgbkhvw.supabase.co';
const SB_KEY = 'sb_publishable_E6Dd48mtyJyw5_6vgP2lzw_Gaj-QcAx';
const WA_NUMBER = '972508396030'; // מספר הוואטסאפ של אוטודילר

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
  const qp = (event.queryStringParameters) || {};
  const car  = String(qp.car || '').trim();
  const camp = String(qp.camp || qp.campaign || '').trim();
  const src  = String(qp.src || 'ווצאפ').trim();

  // הודעת הוואטסאפ המוכנה שתיפתח ללקוח
  const waText = car
    ? ('היי, מעוניין ב-' + car + ' 🚗 (הגעתי מהמודעה)')
    : 'היי, ראיתי את המודעה ואשמח לפרטים על רכב חדש 🚗';
  const waUrl = 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(waText);

  // פתיחת ליד ב-CRM (best-effort: גם אם נכשל, הלקוח עדיין יעבור לוואטסאפ)
  try {
    const row = {
      name: 'ליד וואטסאפ מהמודעה',
      phone: '',
      source: src,
      action: '🟢 לחץ וואטסאפ מהמודעה',
      status: 'פתוח',
      interest_cars: car,
      summary: ['פנייה דרך לינק ממומן לוואטסאפ', (camp ? ('קמפיין: ' + camp) : ''), (car ? ('רכב: ' + car) : '')].filter(Boolean).join(' | '),
      created_at: new Date().toISOString()
    };
    const auth = { apikey: SB_KEY, Authorization: 'Bearer ' + SB_KEY, Prefer: 'return=minimal' };
    await httpsReq('POST', SB_URL + '/rest/v1/leads', auth, row);
  } catch (e) { /* לא חוסמים את ההפניה גם אם התיעוד נכשל */ }

  // הפניה מיידית לוואטסאפ
  return {
    statusCode: 302,
    headers: {
      'Location': waUrl,
      'Cache-Control': 'no-store, no-cache, must-revalidate',
      'Content-Type': 'text/html; charset=utf-8'
    },
    body: '<meta http-equiv="refresh" content="0;url=' + waUrl + '"><a href="' + waUrl + '">המשך לוואטסאפ</a>'
  };
};
