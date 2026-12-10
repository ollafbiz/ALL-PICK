const CFG = {
  apiKey: "AIzaSyCoFzuFZ-P6-__pBhoIvN0Vb8DGOnEIUOk",
  authDomain: "allpick-43f78.firebaseapp.com",
  projectId: "allpick-43f78",
  storageBucket: "allpick-43f78.firebasestorage.app",
  messagingSenderId: "322141661314",
  appId: "1:322141661314:web:0d79be5b0f079ec30aec9b",
  measurementId: "G-V211PX16TY"
};
// 올픽 전용 Firebase 프로젝트(allpick-43f78), 데이터베이스는 (default)

const ADMIN_EMAILS = ['ollafbiz@gmail.com'];
const SITE = 'allpick';
const V = '11.3.1';

let mods = null;
async function load() {
  if (mods) return mods;
  const [app, fs, auth] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-firestore.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-auth.js`)
  ]);
  const instance = app.getApps().length ? app.getApp() : app.initializeApp(CFG);
  mods = { fs, auth, db: fs.getFirestore(instance), adminDb: fs.getFirestore(instance), authInstance: auth.getAuth(instance) };
  return mods;
}

function toMs(v) {
  if (!v) return Date.now();
  if (typeof v.toDate === 'function') return v.toDate().getTime();
  if (typeof v === 'number') return v;
  const t = new Date(v).getTime();
  return isNaN(t) ? Date.now() : t;
}

// 게시판: allpick-43f78 (default) DB. site 값으로 올픽 글만 표시
export async function fetchCollection(name) {
  const { fs, adminDb: db } = await load();
  const snap = await fs.getDocs(fs.query(fs.collection(db, name), fs.where('site', '==', SITE)));
  const out = [];
  snap.forEach(d => {
    const o = d.data() || {};
    if (o.isDeleted) return;
    out.push({
      id: d.id,
      title: o.title || '',
      author: o.author || '익명',
      content: o.content || '',
      category: o.category || '기타',
      views: o.views || 0,
      rating: o.rating || 5,
      imageUrl: o.imageUrl || '',
      password: o.password || '',
      is_private: !!(o.is_private || o.isPrivate),
      adminResponse: o.adminResponse || '',
      createdAtMs: toMs(o.createdAt)
    });
  });
  return out;
}

export async function addEntry(name, payload) {
  const { fs, adminDb: db } = await load();
  const clean = Object.assign({}, payload);
  ['isDeleted', 'adminResponse', 'adminReply', 'status'].forEach(k => { delete clean[k]; });
  clean.title = String(clean.title || '').slice(0, 100);
  clean.author = String(clean.author || '익명').slice(0, 50);
  clean.content = String(clean.content || '').slice(0, name === 'reviews' ? 5000 : 2000);
  const write = fs.addDoc(fs.collection(db, name), Object.assign(clean, {
    site: SITE,
    createdAt: fs.serverTimestamp()
  }));
  return await Promise.race([
    write.then(ref => ref.id),
    new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 12000))
  ]);
}

// ===== 상담 접수: allpick-43f78 (default) DB의 'consultations'에 저장 =====
// 광고 클릭값은 첫 방문 주소에만 붙으므로 처음 본 값을 기억해 둠
// oppref = ChatGPT(OpenAI) 광고 클릭 ID (구글 gclid와 같은 역할, 광고가 자동으로 붙임)
const TRACK_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'nclid', 'gclid', 'oppref'];
function remember() {
  try {
    const qs = new URLSearchParams(location.search);
    // 새 광고로 들어오면 이전 광고의 값이 섞이지 않게 한 번에 교체
    if (!TRACK_KEYS.some(k => qs.get(k))) return;
    TRACK_KEYS.forEach(k => {
      const v = qs.get(k);
      if (v) sessionStorage.setItem('ap_' + k, v.slice(0, 200));
      else sessionStorage.removeItem('ap_' + k);
    });
  } catch (e) {}
}
remember();
function tracking(k) {
  try { return (new URLSearchParams(location.search).get(k) || sessionStorage.getItem('ap_' + k) || '').slice(0, 200); } catch (e) { return ''; }
}

const CARRIER_NAME = { 'KT': 'KT', 'LG': 'LGU+', 'LG U+': 'LGU+', 'LGU+': 'LGU+', 'LG유플러스': 'LGU+', 'SK': 'SK', 'SKB': 'SK', 'SK브로드밴드': 'SK', 'LG헬로비전': '헬로비전', '헬로비전': '헬로비전', 'KT스카이라이프': '스카이라이프', '스카이라이프': '스카이라이프' };

export async function addConsult(payload) {
  const phone = String(payload.phone || '').replace(/[^0-9]/g, '');
  if (!/^01[016789][0-9]{7,8}$/.test(phone)) throw new Error('invalid phone');
  const sel = payload.sel || {};
  const detail = String(payload.detail || '').trim();
  const parts = detail.split('/').map(s => s.trim()).filter(Boolean);
  const head = parts.find(p => CARRIER_NAME[p]) || '';
  const s = (v, n) => String(v == null ? '' : v).slice(0, n);
  const message = [payload.memo, detail ? '선택 조건: ' + detail : ''].filter(Boolean).join('\n');

  const data = {
    name: s(payload.name, 50),
    phone: phone,
    carrier: s(CARRIER_NAME[sel.carrier] || sel.carrier || CARRIER_NAME[head] || payload.carrier || '', 20),
    productCondition: s(sel.productCondition, 20),
    internetSpeed: s(sel.internetSpeed, 50),
    tvProduct: s(sel.tvProduct, 100),
    bundleDiscount: s(sel.bundleDiscount, 100),
    estimatedMonthly: s(sel.estimatedMonthly, 30),
    message: s(message, 2000),
    source: 'allpick',
    formType: s(payload.source || '상담신청', 50),
    pageUrl: s(location.href, 500),
    referrer: s(document.referrer, 500),
    utm_source: tracking('utm_source'),
    utm_medium: tracking('utm_medium'),
    utm_campaign: tracking('utm_campaign'),
    utm_content: tracking('utm_content'),
    utm_term: tracking('utm_term'),
    nclid: tracking('nclid'),
    gclid: tracking('gclid'),
    oppref: tracking('oppref')
  };

  // 1) 메일 알림 + 사무실 서버 전달 (기존과 동일, 병렬 실행·keepalive)
  try {
    const office = {
      phoneHyphen: phone.replace(/(\d{3})(\d{3,4})(\d{4})/, '$1-$2-$3'),
      carrier: data.carrier,
      serviceType: data.formType,
      serviceDetail: detail ? '[선택 상품]\n- ' + parts.join('\n- ') : '(선택 상품 없음)',
      interest: detail || data.formType,
      memo: String(payload.memo || '')
    };
    fetch('/api/send-inquiry-mail', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.assign({}, data, office, { source: data.formType, consent: true })),
      keepalive: true
    }).catch(e => console.warn('mail api', e));
  } catch (e) { console.warn('mail api', e); }

  // 네이버 광고 전환(상담 신청 = lead)
  try {
    if (window.wcs) {
      if (!window.wcs_add) window.wcs_add = {};
      window.wcs_add['wa'] = 's_5690b1882884';
      window.wcs.trans({ type: 'lead' });
    }
  } catch (e) { console.warn('naver conv', e); }

  // 구글 광고 전환(상담 신청)
  try {
    window.dataLayer = window.dataLayer || [];
    if (!window.gtag) window.gtag = function () { window.dataLayer.push(arguments); };
    // 구글 광고 태그가 아직 없으면 불러와서 설정
    if (!document.querySelector('script[src*="gtag/js?id=AW-18370404531"]')) {
      const g = document.createElement('script');
      g.async = true;
      g.src = 'https://www.googletagmanager.com/gtag/js?id=AW-18370404531';
      document.head.appendChild(g);
      window.gtag('js', new Date());
      window.gtag('config', 'AW-18370404531');
    }
    window.gtag('event', 'conversion', {
      send_to: 'AW-18370404531/L2ZxCK3CsuEcELPB2LdE',
      transaction_id: Date.now() + '-' + phone.slice(-4)
    });
  } catch (e) { console.warn('google conv', e); }

  // ChatGPT(OpenAI) 광고 전환: 픽셀 코드를 받으면 여기에 추가 (oppref는 위 data에 이미 저장됨)

  // 2) Firestore 저장 (allpick-43f78). 최대 8초만 기다리고, 이후엔 SDK가 재시도
  const { fs, db } = await load();
  const write = fs.addDoc(fs.collection(db, 'consultations'), Object.assign({}, data, { createdAt: fs.serverTimestamp() }));
  write.catch(e => console.error('consultations write', e && e.code, e && e.message));
  return await Promise.race([
    write.then(ref => ref.id),
    new Promise(r => setTimeout(() => r('queued'), 8000))
  ]);
}

export async function bumpViews(name, id, current) {
  // 조회수는 저장하지 않음 (규칙에서 views 필드 차단)
}

export async function replyTo(name, id, text) {
  const { fs, adminDb: db } = await load();
  await fs.updateDoc(fs.doc(db, name, id), { adminResponse: text, status: 'answered' });
}

export async function uploadImage(file, pathPrefix) {
  const [app, st] = await Promise.all([
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-app.js`),
    import(`https://www.gstatic.com/firebasejs/${V}/firebase-storage.js`)
  ]);
  const instance = app.getApps().length ? app.getApp() : app.initializeApp(CFG);
  const storage = st.getStorage(instance);
  const safe = (file.name || 'photo').replace(/[^\w.\-]/g, '_');
  const ref = st.ref(storage, `${pathPrefix}/${Date.now()}_${safe}`);
  await st.uploadBytes(ref, file);
  return await st.getDownloadURL(ref);
}

export async function watchAuth(cb) {
  const { auth, authInstance } = await load();
  return auth.onAuthStateChanged(authInstance, (u) => {
    cb(u ? { email: u.email, name: u.displayName, isAdmin: ADMIN_EMAILS.includes(u.email) } : null);
  });
}

export async function signInGoogle() {
  const { auth, authInstance } = await load();
  await auth.signInWithPopup(authInstance, new auth.GoogleAuthProvider());
}

export async function signOutNow() {
  const { auth, authInstance } = await load();
  await auth.signOut(authInstance);
}
