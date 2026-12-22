import { initializeApp } from "firebase/app";
import { initializeAuth, indexedDBLocalPersistence, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, updateProfile, GoogleAuthProvider, signInWithCredential, deleteUser } from "firebase/auth";
import { initializeFirestore, persistentLocalCache, doc, setDoc, getDocs, deleteDoc, collection, onSnapshot, writeBatch } from "firebase/firestore";
import { Capacitor, CapacitorHttp, registerPlugin } from "@capacitor/core";
import { FirebaseAppCheck } from "@capacitor-firebase/app-check";
import { initializeAppCheck, CustomProvider } from "firebase/app-check";
const WidgetBridge = registerPlugin("WidgetBridge");
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import { Geolocation } from "@capacitor/geolocation";
import { LocalNotifications } from "@capacitor/local-notifications";
import { App } from "@capacitor/app";
import { Coordinates, CalculationMethod, PrayerTimes, Madhab } from "adhan";
import { FIREBASE_CONFIG } from "./firebase-config.js";

const VERSION = "1.1";
const P = [["f","الفجر","fajr"],["d","الظهر","dhuhr"],["a","العصر","asr"],["m","المغرب","maghrib"],["i","العشاء","isha"]];
const X = [["rw","السنن الرواتب"],["wt","الوتر"],["dh","الضحى"],["qr","ورد القرآن"],["am","أذكار الصباح"],["pm","أذكار المساء"]];
const ORD = ["الأول","الثاني","الثالث","الرابع","الخامس","السادس","السابع","الثامن","التاسع","العاشر","الحادي عشر","الثاني عشر","الثالث عشر","الرابع عشر","الخامس عشر","السادس عشر","السابع عشر","الثامن عشر","التاسع عشر","العشرون"];
const DN = ["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];
const CITIES = [["مكة المكرمة",21.4225,39.8262],["المدينة المنورة",24.4672,39.6111],["الرياض",24.7136,46.6753],["جدة",21.5433,39.1728],["الدمام",26.4207,50.0888],["الطائف",21.2703,40.4158],["تبوك",28.3838,36.555],["أبها",18.2164,42.5053],["بريدة",26.3592,43.9818],["حائل",27.5114,41.7208],["جازان",16.8892,42.5511],["نجران",17.4924,44.1277],["الكويت",29.3759,47.9774],["الدوحة",25.2854,51.531],["المنامة",26.2285,50.586],["أبوظبي",24.4539,54.3773],["دبي",25.2048,55.2708],["مسقط",23.588,58.3829],["عمّان",31.9539,35.9106],["القاهرة",30.0444,31.2357],["الجزائر",36.7538,3.0588],["الرباط",34.0209,-6.8416],["تونس",36.8065,10.1815],["الخرطوم",15.5007,32.5599],["إسطنبول",41.0082,28.9784]];
const DEF = { scores:{ j:20, t:15, l:10 }, ws:5, theme:"auto", remind:{ on:true, after:20, debt:true }, method:"UmmAlQura", madhab:"shafi", hadj:0, old:{ t:{}, l:{} } };

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => "&#" + c.charCodeAt(0) + ";");
const pad = n => String(n).padStart(2, "0");
const key = d => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
const parse = k => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
const addD = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const today = () => { const t = new Date(); return new Date(t.getFullYear(), t.getMonth(), t.getDate()); };
const fmtT = d => d.toLocaleTimeString("ar-SA-u-nu-latn", { hour: "numeric", minute: "2-digit" });
let hijriF; try { hijriF = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura-nu-latn", { day: "numeric", month: "long", year: "numeric" }); } catch (e) { hijriF = null; }
const gregF = new Intl.DateTimeFormat("ar-u-nu-latn", { day: "numeric", month: "long", year: "numeric" });
let hijriS; try { hijriS = new Intl.DateTimeFormat("ar-SA-u-ca-islamic-umalqura-nu-latn", { day: "numeric", month: "long" }); } catch (e) { hijriS = null; }
const gregS = new Intl.DateTimeFormat("ar-u-nu-latn", { day: "numeric", month: "long" });
const hadj = d => addD(d, Number(settings.hadj) || 0);
const hijri = d => hijriF ? hijriF.format(hadj(d)) : gregF.format(d);
const hijriShort = d => hijriS ? hijriS.format(hadj(d)) : gregS.format(d);
const pname = (p, n, d) => (p === "d" && d && d.getDay() === 5) ? "الجمعة" : n;
const LS = { get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

const data = {};
let settings = JSON.parse(JSON.stringify(DEF));
let loc = LS.get("loc", null);
let cur = today(), view = "today", wOff = 0;
let fb = null, auth = null, db = null, uid = null, user = null, ready = false, unsubs = [];

function status(t) { const s = $("status"); s.textContent = t || ""; s.hidden = !t; }
function confirmDlg(text) { return new Promise(res => { $("dlgt").textContent = text; $("dlg").hidden = false; const done = v => { $("dlg").hidden = true; $("dlgok").onclick = $("dlgno").onclick = null; res(v); }; $("dlgok").onclick = () => done(true); $("dlgno").onclick = () => done(false); }); }

function applyTheme() { const t = settings.theme; const dark = t === "dark" || (t === "auto" && matchMedia("(prefers-color-scheme: dark)").matches); document.documentElement.classList.toggle("dark", dark); }

/* ---------- weeks ---------- */
const wStartOf = d => addD(d, -((d.getDay() - settings.ws + 7) % 7));
const dayOf = k => data[k] || {};
const isNum = v => typeof v === "number";
const sum = r => P.reduce((s, [p]) => s + (isNum(r[p]) ? r[p] : 0), 0);
const filled = r => P.filter(([p]) => isNum(r[p])).length;
function firstWeek() { let m = null; for (const k in data) if (P.some(([p]) => isNum(data[k][p]))) { const s = wStartOf(parse(k)); if (!m || s < m) m = s; } return m || wStartOf(today()); }
function wName(start) { const i = Math.round((start - firstWeek()) / 864e5 / 7); return i < 0 ? "أسبوع سابق" : "الأسبوع " + (ORD[i] || String(i + 1)); }
function weekInfo(start) { let s = 0, c = 0; const days = []; for (let j = 0; j < 7; j++) { const d = addD(start, j), r = dayOf(key(d)); s += sum(r); c += filled(r); days.push([d, r]); } return { days, avg: Math.round(s / 7 / 10 * 10) / 10, complete: c === 35, count: c }; }

/* ---------- prayer times ---------- */
function timesFor(d) { if (!loc) return null; const m = (CalculationMethod[settings.method] || CalculationMethod.UmmAlQura)(); m.madhab = settings.madhab === "hanafi" ? Madhab.Hanafi : Madhab.Shafi; return new PrayerTimes(new Coordinates(loc.lat, loc.lng), d, m); }
function nextPrayer() { const now = new Date(); for (const off of [0, 1]) { const t = timesFor(addD(today(), off)); if (!t) return null; const dd = addD(today(), off); for (const [p, n, a] of P) if (t[a] > now) return { p, n: pname(p, n, dd), at: t[a] }; } return null; }
function renderNext() { const np = nextPrayer(); if (!np) { $("next").innerHTML = '<span>فعّل الموقع لعرض المواقيت</span>'; return; } const ms = np.at - new Date(), h = Math.floor(ms / 36e5), m = Math.floor(ms % 36e5 / 6e4); $("next").innerHTML = `<span>باقٍ على ${esc(np.n)} (${fmtT(np.at)})</span><strong>${h ? h + ":" + pad(m) : m + " دقيقة"}</strong>`; }
function curPrayer() { const t = timesFor(today()); if (!t) return null; const now = new Date(); let c = null; for (const [p, n, a] of P) if (t[a] <= now) c = p; return c; }

async function getJSON(url) { if (Capacitor.isNativePlatform()) { const r = await CapacitorHttp.get({ url, headers: { "User-Agent": "IlzamSalatak/1.0 (Android)", "Accept-Language": "ar" }, connectTimeout: 8000, readTimeout: 8000 }); return typeof r.data === "string" ? JSON.parse(r.data) : r.data; } const r = await fetch(url); return r.json(); }
function nearCity(lat, lng) { let b = null; for (const c of CITIES) { const d = dist({ lat, lng }, { lat: c[1], lng: c[2] }); if (!b || d < b[1]) b = [c[0], d]; } return b && b[1] < 60 ? b[0] : ""; }
async function revCity(lat, lng) {
  try { const j = await getJSON(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${lat}&longitude=${lng}&localityLanguage=ar`); const c = j.city || j.locality || j.principalSubdivision; if (c) return c; } catch (e) { }
  try { const j = await getJSON(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&zoom=10&accept-language=ar`); const a = j.address || {}; const c = a.city || a.town || a.village || a.county || a.state; if (c) return c; } catch (e) { }
  return nearCity(lat, lng);
}
function dist(a, b) { const R = 6371, t = x => x * Math.PI / 180, dl = t(b.lat - a.lat), dg = t(b.lng - a.lng); const h = Math.sin(dl / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(dg / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); }
async function updateLocation(force) {
  try {
    if (Capacitor.isNativePlatform()) { const p = await Geolocation.checkPermissions(); if (p.coarseLocation !== "granted" && p.location !== "granted") { const r = await Geolocation.requestPermissions({ permissions: ["coarseLocation"] }); if (r.coarseLocation !== "granted" && r.location !== "granted") return; } }
    const pos = await Geolocation.getCurrentPosition({ enableHighAccuracy: false, timeout: 15000, maximumAge: 30 * 60000 });
    const n = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    if (!force && loc && !loc.manual && loc.city && loc.city !== "موقعك الحالي" && dist(loc, n) < 5) return;
    n.city = await revCity(n.lat, n.lng) || (loc && loc.city) || "موقعك الحالي";
    loc = n; LS.set("loc", loc); renderHeader(); renderSettings(); scheduleReminders();
  } catch (e) { if (force) status("تعذّر تحديد الموقع. تأكد من تشغيل خدمة الموقع، أو اختر مدينتك من الإعدادات."); }
}

/* ---------- notifications ---------- */
let schedTimer = null;
function scheduleReminders() { clearTimeout(schedTimer); schedTimer = setTimeout(doSchedule, 800); }
async function doSchedule() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const pend = await LocalNotifications.getPending(); if (pend.notifications.length) await LocalNotifications.cancel({ notifications: pend.notifications.map(n => ({ id: n.id })) });
    if (!loc || !uid || (!settings.remind.on && !settings.remind.debt)) return;
    let perm = await LocalNotifications.checkPermissions(); if (perm.display !== "granted") perm = await LocalNotifications.requestPermissions(); if (perm.display !== "granted") return;
    const list = [], now = new Date();
    for (let o = 0; o < 7; o++) {
      const d = addD(today(), o), t = timesFor(d), k = key(d);
      if (settings.remind.on) P.forEach(([p, n, a], i) => { const at = new Date(t[a].getTime() + settings.remind.after * 6e4); if (at > now && !isNum(dayOf(k)[p])) list.push({ id: o * 10 + i + 1, title: "الزم صلاتك", body: `هل صليت ${pname(p, n, d)}؟ سجّلها الآن`, schedule: { at, allowWhileIdle: true }, smallIcon: "ic_stat_icon", actionTypeId: "PRAY", extra: { k, p } }); });
      if (settings.remind.debt && o === 0) { const nDebt = debts().length; const at = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 21, 0); if (nDebt && at > now) list.push({ id: 99, title: "ديون الصلوات", body: `عليك ${nDebt} من الصلوات لم تُقضَ بعد`, schedule: { at, allowWhileIdle: true }, smallIcon: "ic_stat_icon" }); }
    }
    if (list.length) await LocalNotifications.schedule({ notifications: list });
  } catch (e) { }
}
async function setupActions() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.registerActionTypes({ types: [{ id: "PRAY", actions: [{ id: "j", title: "جماعة" }, { id: "t", title: "في الوقت" }, { id: "l", title: "متأخرة" }] }] });
  } catch (e) { }
}

/* ---------- saving ---------- */
let chain = Promise.resolve();
function save(k) { if (!ready || !uid) { status("لم يكتمل التحميل بعد، أعد المحاولة بعد لحظات."); return; } const o = Object.assign({}, data[k]); chain = chain.then(() => setDoc(doc(db, "users", uid, "days", k), o)).then(() => status("")).catch(() => status("تعذّر الحفظ. سيُعاد المحاولة عند توفّر الاتصال.")); scheduleReminders(); }
function saveSettings() { LS.set("settings", settings); if (uid) setDoc(doc(db, "users", uid), { settings }, { merge: true }).catch(() => {}); }
function setVal(p, v, t, kind, kk) { const k = kk || key(cur); const r = Object.assign({}, data[k]); delete r["s_" + p]; delete r["k_" + p]; if (v === null) delete r[p]; else { r[p] = v; if (t) r["s_" + p] = t; else if (kind) r["k_" + p] = kind; } data[k] = r; save(k); render(); }
const debts = () => { const L = []; for (const k of Object.keys(data).sort()) for (const [p, n] of P) if (data[k]["s_" + p] === "m") L.push([k, p, n]); return L; };

/* ---------- render ---------- */
function renderHeader() { const t = new Date(); $("hijri").textContent = hijri(t); $("greg").textContent = DN[t.getDay()] + " · " + gregF.format(t); $("city").textContent = loc ? (loc.city || "") : "الموقع غير محدد"; renderNext(); }
function renderToday() {
  const k = key(cur), r = dayOf(k), tot = sum(r), isT = +cur === +today();
  $("dname").textContent = DN[cur.getDay()] + (isT ? " · اليوم" : "");
  $("ddate").textContent = hijriShort(cur) + " · " + gregS.format(cur);
  $("dnext").disabled = +cur >= +today();
  $("dtotal").textContent = tot; $("dbar").style.width = tot + "%";
  const L = debts(); $("dcount").textContent = L.length; $("debts").classList.toggle("none", !L.length); $("payall").hidden = L.length < 2;
  $("dlist").innerHTML = L.length ? L.map(([k2, p, n]) => { const d = parse(k2); return `<li><span><b>${pname(p, n, d)}</b> · ${DN[d.getDay()]} ${esc(hijriShort(d))}</span><button data-dk="${k2}" data-dp="${p}">تم قضاؤها</button></li>`; }).join("") : '<li class="empty">لا ديون عليك، الحمد لله.</li>';
  const t = timesFor(cur), cp = isT ? curPrayer() : null, S = settings.scores;
  const O = [[S.j, "جماعة", "", "j"], [S.t, "في الوقت", "", "t"], [S.l, "متأخرة", "", "l"], [0, "قضاء", "q", "q"], [0, "فاتت", "m", "m"]];
  $("prayers").innerHTML = P.map(([p, n, a]) => {
    const v = r[p], st = r["s_" + p] || "", kind = r["k_" + p] || "";
    const pressed = o => { if (!isNum(v)) return false; if (o[2]) return st === o[2] || (o[2] === "m" && st === "md"); return !st && (kind ? kind === o[3] : v === o[0]); };
    const anyStd = O.some(pressed);
    return `<div class="pr${cp === p ? " now" : ""}" id="pr-${p}"><h3><span>${pname(p, n, cur)}${cp === p ? '<span class="tag">الآن</span>' : ""}${t ? `<small>${fmtT(t[a])}</small>` : ""}</span><em>${isNum(v) ? esc(v) + " / 20" : "—"}</em></h3>
    <div class="opts">${O.map(o => `<button data-p="${p}" data-s="${o[0]}" data-t="${o[2]}" data-k="${o[3]}" class="${o[2] === "m" ? "miss" : ""}" aria-pressed="${pressed(o)}"><b>${o[0]}</b>${o[1]}</button>`).join("")}<button data-p="${p}" data-s="" aria-pressed="false"><b>×</b>مسح</button></div>
    <div class="custom">درجة أخرى: <input type="number" inputmode="decimal" min="0" max="20" step="0.5" data-p="${p}" value="${isNum(v) && !anyStd ? esc(v) : ""}" aria-label="درجة أخرى لصلاة ${n}"></div></div>`;
  }).join("");
  renderOld();
  if (scrollNow && cp) { scrollNow = false; const el = $("pr-" + cp); if (el) setTimeout(() => el.scrollIntoView({ block: "center", behavior: "smooth" }), 150); }
  $("extras").innerHTML = X.map(([x, l]) => `<label><input type="checkbox" data-x="${x}" ${r[x] ? "checked" : ""}>${l}</label>`).join("");
}
let scrollNow = true;
function renderOld() {
  const O = settings.old || { t: {}, l: {} }, has = P.some(([p]) => (O.t[p] || 0) > 0);
  $("old").hidden = !has; if (!has) return;
  $("olist").innerHTML = P.map(([p, n]) => { const tt = O.t[p] || 0, l = O.l[p] ?? tt; if (!tt) return ""; return `<div class="orow"><span>${n}<small>بقي ${l} من ${tt}</small></span><div class="t"><i style="width:${tt ? (tt - l) / tt * 100 : 0}%"></i></div><span><button data-od="${p}" ${l <= 0 ? "disabled" : ""}>قضيت واحدة</button> <button data-ou="${p}" aria-label="تراجع" ${l >= tt ? "disabled" : ""}>↶</button></span></div>`; }).join("") + '<p class="mut small">يُعدّل العدد الكلي من الإعدادات.</p>';
}
function renderWeek() {
  const start = addD(wStartOf(today()), wOff * 7), w = weekInfo(start);
  $("wtitle").textContent = wName(start); $("wdates").textContent = hijri(start) + " — " + hijri(addD(start, 6));
  $("wnext").disabled = wOff >= 0;
  $("wavg").textContent = w.count ? w.avg : "—"; $("wstate").textContent = w.complete ? "من 10 · مكتمل" : `من 10 · لم يكتمل (${w.count} من 35)`;
  $("wbody").innerHTML = w.days.map(([d, r]) => `<tr data-k="${key(d)}" class="${+d === +today() ? "sel" : ""}"><td>${DN[d.getDay()]}</td>${P.map(([p]) => `<td class="${r["s_" + p] === "m" ? "m" : ""}">${isNum(r[p]) ? esc(r[p]) : "·"}</td>`).join("")}<td class="n">${sum(r)}</td></tr>`).join("");
}
function renderStats() {
  const first = firstWeek(), last = wStartOf(today()), weeks = [];
  for (let s = first; s <= last; s = addD(s, 7)) weeks.push([s, weekInfo(s)]);
  const done = weeks.filter(w => w[1].complete), best = done.reduce((b, w) => !b || w[1].avg > b[1].avg ? w : b, null);
  let streak = 0; for (let d = today(); ; d = addD(d, -1)) { const r = dayOf(key(d)); if (filled(r) === 5 && !P.some(([p]) => (r["s_" + p] || "").startsWith("m"))) streak++; else if (+d === +today()) continue; else break; if (streak > 3650) break; }
  const avgAll = done.length ? Math.round(done.reduce((s, w) => s + w[1].avg, 0) / done.length * 10) / 10 : "—";
  $("kpis").innerHTML = [[avgAll, "المعدل العام من 10"], [best ? best[1].avg : "—", "أفضل أسبوع"], [streak, "أيام متتالية بلا فوات"], [debts().length, "صلوات في الديون"]].map(([v, l]) => `<div class="kpi"><b>${esc(v)}</b><span>${l}</span></div>`).join("");
  const last12 = weeks.slice(-12);
  $("chart").innerHTML = `<div class="bars">${last12.map(([s, w]) => `<div><em>${w.count ? w.avg : ""}</em><i class="${w.complete ? "" : "open"}" style="height:${w.count ? w.avg * 10 : 0}%"></i>${s.getDate()}/${s.getMonth() + 1}</div>`).join("")}</div>`;
  const per = P.map(([p, n]) => { let s = 0, c = 0; for (let i = 0; i < 30; i++) { const r = dayOf(key(addD(today(), -i))); if (isNum(r[p])) { s += r[p]; c++; } } return [n, c ? Math.round(s / c * 10) / 10 : null]; });
  const valid = per.filter(x => x[1] !== null), low = valid.length ? valid.reduce((a, b) => b[1] < a[1] ? b : a) : null;
  $("perprayer").innerHTML = per.map(([n, v]) => `<div class="hb ${low && low[0] === n && valid.length > 1 ? "low" : ""}"><span>${n}</span><div class="t"><i style="width:${v === null ? 0 : v * 5}%"></i></div><b>${v === null ? "—" : v}</b></div>`).join("") + (low && valid.length > 1 ? `<p class="mut small">${low[0]} أقل صلواتك درجة في آخر 30 يوماً، فاحرص عليها.</p>` : "");
  $("log").innerHTML = weeks.slice().reverse().map(([s, w]) => `<div class="lg"><span>${wName(s)}<br><small>${esc(hijri(s))}${w.complete ? "" : " · جارٍ"}</small></span><b>${w.count ? w.avg : "—"}</b></div>`).join("") || '<p class="mut">لا توجد بيانات بعد.</p>';
}
function renderSettings() {
  $("who").textContent = user ? (user.displayName ? user.displayName + " · " : "") + (user.email || "") : "";
  $("s-j").value = settings.scores.j; $("s-t").value = settings.scores.t; $("s-l").value = settings.scores.l;
  $("s-ws").value = settings.ws; $("s-th").value = settings.theme;
  $("s-ron").checked = settings.remind.on; $("s-rafter").value = settings.remind.after; $("s-rdebt").checked = settings.remind.debt;
  P.forEach(([p]) => { const O = settings.old || { t: {}, l: {} }; $("o-" + p).value = (O.l[p] ?? O.t[p]) || ""; });
  $("s-method").value = settings.method; $("s-madhab").value = settings.madhab; $("s-hadj").value = String(settings.hadj || 0);
  $("locinfo").textContent = loc ? `الموقع: ${loc.city || ""}${loc.manual ? " (يدوي)" : " (تلقائي)"}` : "لم يُحدد الموقع بعد.";
  $("ver").textContent = "الإصدار " + VERSION;
}
function updateWidget() { if (!Capacitor.isNativePlatform()) return; try { const items = []; for (const off of [0, 1]) { const d = addD(today(), off), t = timesFor(d); if (!t) break; for (const [p, n, a] of P) items.push({ n: pname(p, n, d), at: t[a].getTime() }); } WidgetBridge.update({ items: JSON.stringify(items), total: uid ? sum(dayOf(key(today()))) : -1, day: key(today()), city: loc ? loc.city || "" : "" }).catch(() => { }); } catch (e) { } }
function render() { updateWidget(); renderHeader(); if (view === "today") renderToday(); if (view === "week") renderWeek(); if (view === "stats") renderStats(); if (view === "settings") renderSettings(); }

/* ---------- events ---------- */
document.addEventListener("click", async e => {
  const b = e.target.closest("button"); if (!b) { const tr = e.target.closest("#wbody tr"); if (tr) { cur = parse(tr.dataset.k); if (cur > today()) cur = today(); go("today"); } return; }
  if (b.dataset.p) { if (!ready) return; const s = b.dataset.s; if (s === "") { setVal(b.dataset.p, null); return; } setVal(b.dataset.p, Number(s), b.dataset.t || "", b.dataset.k || ""); return; }
  if (b.dataset.od || b.dataset.ou) { const p = b.dataset.od || b.dataset.ou, O = settings.old, tt = O.t[p] || 0; let l = O.l[p] ?? tt; l = b.dataset.od ? Math.max(0, l - 1) : Math.min(tt, l + 1); O.l[p] = l; saveSettings(); render(); return; }
  if (b.dataset.dk) { if (!ready) return; const k = b.dataset.dk; data[k] = Object.assign({}, data[k], { ["s_" + b.dataset.dp]: "md" }); save(k); render(); return; }
  if (b.dataset.v) { go(b.dataset.v); return; }
  switch (b.id) {
    case "dprev": cur = addD(cur, -1); render(); break;
    case "dnext": if (cur < today()) { cur = addD(cur, 1); render(); } break;
    case "wprev": wOff--; render(); break;
    case "wnext": if (wOff < 0) { wOff++; render(); } break;
    case "payall": if (await confirmDlg("هل قضيت جميع الصلوات المسجلة في الديون؟")) { const ks = new Set(); for (const [k, p] of debts()) { data[k] = Object.assign({}, data[k], { ["s_" + p]: "md" }); ks.add(k); } ks.forEach(save); render(); } break;
    case "locnow": loc = loc && loc.manual ? null : loc; await updateLocation(true); break;
    case "exp": { const t = JSON.stringify({ app: "salah-tracker", v: 1, days: data }); try { await navigator.clipboard.writeText(t); status(""); alertMsg("نُسخت بياناتك. الصقها في مكان آمن (ملاحظة أو رسالة لنفسك)."); } catch (x) { $("impt").value = t; alertMsg("انسخ النص الظاهر في خانة الاستيراد."); } break; }
    case "imp": importData(); break;
    case "osave": { const O = { t: {}, l: {} }; P.forEach(([p]) => { const v = Math.max(0, Math.min(50000, parseInt($("o-" + p).value) || 0)); if (v) { O.t[p] = v; O.l[p] = v; } }); settings.old = O; saveSettings(); render(); alertMsg("حُفظت الأعداد، وستجدها في شاشة اليوم."); break; }
    case "donate": alertMsg("زر الدعم سيُفعَّل بعد نشر التطبيق في متجر Google Play، جزاك الله خيراً."); break;
    case "logout": await doSignOut(); break;
    case "delacc": deleteAccount(); break;
  }
});
function alertMsg(t) { $("dlgt").textContent = t; $("dlg").hidden = false; $("dlgok").hidden = true; $("dlgno").textContent = "حسناً"; $("dlgno").onclick = () => { $("dlg").hidden = true; $("dlgok").hidden = false; $("dlgno").textContent = "إلغاء"; }; }
document.addEventListener("change", e => {
  const t = e.target;
  if (t.dataset.x && ready) { const k = key(cur); data[k] = Object.assign({}, data[k], { [t.dataset.x]: t.checked }); save(k); return; }
  if (t.dataset.p && t.type === "number" && ready) { if (t.value === "") return; const v = Math.max(0, Math.min(20, Number(t.value))); if (isNaN(v)) return; setVal(t.dataset.p, v, "", ""); return; }
  const S = settings;
  switch (t.id) {
    case "s-j": case "s-t": case "s-l": { const v = Math.max(0, Math.min(20, Number(t.value) || 0)); S.scores[t.id.slice(2)] = v; t.value = v; break; }
    case "s-ws": S.ws = Number(t.value); wOff = 0; break;
    case "s-th": S.theme = t.value; applyTheme(); break;
    case "s-ron": S.remind.on = t.checked; break;
    case "s-rafter": S.remind.after = Number(t.value); break;
    case "s-rdebt": S.remind.debt = t.checked; break;
    case "s-method": S.method = t.value; break;
    case "s-madhab": S.madhab = t.value; break;
    case "s-hadj": S.hadj = Number(t.value); break;
    case "s-city": { const c = CITIES.find(x => x[0] === t.value); if (c) { loc = { city: c[0], lat: c[1], lng: c[2], manual: true }; LS.set("loc", loc); } break; }
    default: return;
  }
  saveSettings(); scheduleReminders(); render();
});
function go(v) { view = v; document.querySelectorAll("#tabs button").forEach(x => x.setAttribute("aria-pressed", x.dataset.v === v)); ["today", "week", "stats", "settings"].forEach(x => $("v-" + x).hidden = x !== v); if (v === "today") { cur = cur > today() ? today() : cur; scrollNow = true; } render(); scrollTo(0, 0); }

async function importData() {
  let j; try { j = JSON.parse($("impt").value.trim()); } catch (e) { alertMsg("النص غير صحيح. تأكد من لصقه كاملاً."); return; }
  const days = j.days || j; let n = 0; const batch = writeBatch(db);
  for (const k in days) { if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue; const r = clean(days[k]); if (!Object.keys(r).length) continue; data[k] = Object.assign({}, data[k], r); batch.set(doc(db, "users", uid, "days", k), data[k]); n++; if (n >= 450) break; }
  if (!n) { alertMsg("لم أجد بيانات صالحة للاستيراد."); return; }
  try { await batch.commit(); $("impt").value = ""; alertMsg(`تم استيراد ${n} يوماً بنجاح.`); render(); } catch (e) { alertMsg("تعذّر الاستيراد، تحقق من الاتصال وأعد المحاولة."); }
}
function clean(r) { const o = {}; for (const [p] of P) { if (isNum(r[p]) && r[p] >= 0 && r[p] <= 20) o[p] = r[p]; if (["q", "m", "md"].includes(r["s_" + p])) o["s_" + p] = r["s_" + p]; if (["j", "t", "l"].includes(r["k_" + p])) o["k_" + p] = r["k_" + p]; } for (const [x] of X) if (typeof r[x] === "boolean") o[x] = r[x]; return o; }

async function deleteAccount() {
  if (!await confirmDlg("سيُحذف حسابك وكل صلواتك المسجلة نهائياً، ولا يمكن استرجاعها. هل أنت متأكد؟")) return;
  try {
    status("جارٍ حذف الحساب…");
    const snap = await getDocs(collection(db, "users", uid, "days")); let batch = writeBatch(db), c = 0;
    for (const d of snap.docs) { batch.delete(d.ref); if (++c % 450 === 0) { await batch.commit(); batch = writeBatch(db); } }
    await batch.commit(); await deleteDoc(doc(db, "users", uid));
    await deleteUser(auth.currentUser); try { await FirebaseAuthentication.signOut(); } catch (e) { }
    status(""); alertMsg("حُذف حسابك وجميع بياناتك.");
  } catch (e) { status(""); alertMsg(e.code === "auth/requires-recent-login" ? "لأمان حسابك: سجّل الخروج ثم ادخل من جديد، ثم أعد محاولة الحذف. (بياناتك حُذفت، وبقي الحساب فقط)" : "تعذّر الحذف، تحقق من الاتصال وأعد المحاولة."); }
}
async function doSignOut() { try { await FirebaseAuthentication.signOut(); } catch (e) { } await signOut(auth); }

/* ---------- auth ---------- */
const AE = { "auth/invalid-credential": "البريد أو كلمة المرور غير صحيحة.", "auth/wrong-password": "كلمة المرور غير صحيحة.", "auth/user-not-found": "لا يوجد حساب بهذا البريد.", "auth/email-already-in-use": "هذا البريد مسجّل مسبقاً، سجّل الدخول به.", "auth/weak-password": "كلمة المرور قصيرة، اجعلها 6 أحرف على الأقل.", "auth/invalid-email": "البريد الإلكتروني غير صحيح.", "auth/network-request-failed": "لا يوجد اتصال بالإنترنت.", "auth/too-many-requests": "محاولات كثيرة، انتظر قليلاً ثم أعد المحاولة.", "auth/account-exists-with-different-credential": "هذا البريد مسجّل بطريقة دخول أخرى." };
let mode = "in";
const amsg = t => $("amsg").textContent = t;
$("aswitch").onclick = () => { mode = mode === "in" ? "up" : "in"; const up = mode === "up"; $("aname").hidden = !up; $("asubmit").textContent = up ? "إنشاء الحساب" : "دخول"; $("aswitch").textContent = up ? "لديك حساب؟ سجّل الدخول" : "ليس لديك حساب؟ أنشئ حساباً"; $("apass").autocomplete = up ? "new-password" : "current-password"; amsg(""); };
$("aform").onsubmit = async e => { e.preventDefault(); const em = $("aemail").value.trim(), pw = $("apass").value; if (!em || !pw) { amsg("اكتب البريد وكلمة المرور."); return; } amsg("لحظة…"); try { if (mode === "up") { const c = await createUserWithEmailAndPassword(auth, em, pw); const n = $("aname").value.trim(); if (n) await updateProfile(c.user, { displayName: n }); } else await signInWithEmailAndPassword(auth, em, pw); amsg(""); $("apass").value = ""; } catch (x) { amsg(AE[x.code] || "حدث خطأ، أعد المحاولة."); } };
$("areset").onclick = async () => { const em = $("aemail").value.trim(); if (!em) { amsg("اكتب بريدك الإلكتروني أولاً."); return; } try { await sendPasswordResetEmail(auth, em); amsg("أرسلنا رابط تغيير كلمة المرور إلى بريدك."); } catch (x) { amsg(AE[x.code] || "حدث خطأ، أعد المحاولة."); } };
$("google").onclick = async () => { amsg("لحظة…"); try { const r = await FirebaseAuthentication.signInWithGoogle(); const cred = GoogleAuthProvider.credential(r.credential && r.credential.idToken); await signInWithCredential(auth, cred); amsg(""); } catch (x) { amsg(/cancel/i.test(String(x && x.message)) ? "" : (AE[x.code] || "تعذّر الدخول بحساب Google، أعد المحاولة.")); } };

const pendingAct = [];
function flushActs() { if (!ready) return; while (pendingAct.length) { const [k, p, kind] = pendingAct.shift(); setVal(p, settings.scores[kind], "", kind, k); } }
const ONB = [
  ["M6 21V11C6 6.5 9 3.8 12 3c3 .8 6 3.5 6 8v10", "أهلاً بك في «الزم صلاتك»", "بعد كل صلاة اضغط درجتها: جماعة، أو في الوقت، أو متأخرة. وكل صلاة من 20، فيكون اليوم من 100، والأسبوع من 10."],
  ["M4 6h16M4 12h16M4 18h10", "الديون والقضاء", "الصلاة الفائتة تُضاف إلى «ديون الصلوات» حتى تقضيها. وإن كانت عليك فوائت قديمة، فاكتب عددها في الإعدادات وتابع قضاءها يوماً بيوم."],
  ["M12 22s7-6.5 7-12a7 7 0 1 0-14 0c0 5.5 7 12 7 12zM12 10h.01", "المواقيت والتذكير", "يحتاج التطبيق موقعك التقريبي لحساب مواقيت الصلاة في مدينتك، وإذن الإشعارات ليذكّرك بتسجيل كل صلاة. لا يُحفظ موقعك في أي خادم."]];
let onbI = 0;
function maybeOnboard() { if (LS.get("onb", false)) return; onbI = 0; drawOnb(); $("onb").hidden = false; }
function drawOnb() { const [ic, h, tx] = ONB[onbI], last = onbI === ONB.length - 1; $("onb").innerHTML = `<div class="ic"><svg viewBox="0 0 24 24"><path d="${ic}"/></svg></div><h2>${h}</h2><p>${tx}</p><div class="dots">${ONB.map((x, i) => `<i class="${i === onbI ? "on" : ""}"></i>`).join("")}</div><button class="btn" id="onbnext">${last ? "السماح بالموقع والإشعارات" : "التالي"}</button><button class="lnk" id="onbskip">${last ? "لاحقاً" : "تخطٍّ"}</button>`; }
$("onb").addEventListener("click", async e => { const b = e.target.closest("button"); if (!b) return; e.stopPropagation(); const last = onbI === ONB.length - 1; if (b.id === "onbnext" && !last) { onbI++; drawOnb(); return; } LS.set("onb", true); $("onb").hidden = true; if (b.id === "onbnext") { await updateLocation(true); try { await LocalNotifications.requestPermissions(); } catch (x) { } scheduleReminders(); } });
/* ---------- boot ---------- */
function boot() {
  const s = LS.get("settings", null); if (s) settings = Object.assign(JSON.parse(JSON.stringify(DEF)), s);
  applyTheme(); matchMedia("(prefers-color-scheme: dark)").addEventListener("change", applyTheme);
  $("s-city").insertAdjacentHTML("beforeend", CITIES.map(c => `<option>${c[0]}</option>`).join(""));
  fb = initializeApp(FIREBASE_CONFIG);
  if (Capacitor.isNativePlatform()) { try { FirebaseAppCheck.initialize({ isTokenAutoRefreshEnabled: true }).catch(() => { }); initializeAppCheck(fb, { provider: new CustomProvider({ getToken: async () => { const r = await FirebaseAppCheck.getToken(); return { token: r.token, expireTimeMillis: r.expireTimeMillis }; } }), isTokenAutoRefreshEnabled: true }); } catch (e) { } }
  auth = initializeAuth(fb, { persistence: indexedDBLocalPersistence });
  db = initializeFirestore(fb, { localCache: persistentLocalCache() });
  onAuthStateChanged(auth, u => {
    unsubs.forEach(f => f()); unsubs = []; for (const k in data) delete data[k]; ready = false; user = u;
    if (!u) { uid = null; $("auth").hidden = false; scheduleReminders(); return; }
    uid = u.uid; $("auth").hidden = true; status("جارٍ تحميل بياناتك…");
    const tm = setTimeout(() => { if (!ready) status("التحميل يأخذ وقتاً أطول من المعتاد… تحقق من الاتصال."); }, 10000);
    unsubs.push(onSnapshot(doc(db, "users", uid), snap => { const d = snap.data(); if (d && d.settings) { settings = Object.assign(JSON.parse(JSON.stringify(DEF)), d.settings, { scores: Object.assign({}, DEF.scores, d.settings.scores), remind: Object.assign({}, DEF.remind, d.settings.remind), old: Object.assign({ t: {}, l: {} }, d.settings.old) }); LS.set("settings", settings); applyTheme(); render(); } }, () => { }));
    unsubs.push(onSnapshot(collection(db, "users", uid, "days"), snap => { for (const d of snap.docs) data[d.id] = Object.assign({}, d.data()); ready = true; clearTimeout(tm); status(""); flushActs(); maybeOnboard(); if (!document.activeElement || document.activeElement.type !== "number") render(); scheduleReminders(); }, () => { clearTimeout(tm); status("تعذّر تحميل البيانات، تحقق من الاتصال وأعد فتح التطبيق."); }));
    render(); updateLocation(false);
  });
  App.addListener("appStateChange", st => { if (st.isActive) { if (+cur !== +today() && view === "today") cur = today(); render(); if (uid) updateLocation(false); } });
  App.addListener("backButton", () => { if (!$("dlg").hidden) { $("dlg").hidden = true; return; } if (view !== "today") go("today"); else App.minimizeApp(); });
  setupActions();
  LocalNotifications.addListener("localNotificationActionPerformed", a => { const ex = (a.notification && a.notification.extra) || {}; if (["j", "t", "l"].includes(a.actionId) && ex.k && ex.p) pendingAct.push([ex.k, ex.p, a.actionId]); flushActs(); cur = today(); go("today"); }).catch(() => { });
  setInterval(renderNext, 30000);
  render();
}
boot();
