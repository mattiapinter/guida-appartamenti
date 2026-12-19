/* Script condiviso delle guide. Ogni pagina imposta window.GUIDA prima di caricarlo:
   { season: true|false, weather: { lat, lon, humidity: true|false, snow: true|false } } */
const GUIDA = window.GUIDA || {};

if (new URLSearchParams(location.search).has('pet')) document.documentElement.classList.add('has-pet');

let markers = [], openPopup = null, openPlace = null;
const refreshPopup = () => { if (openPopup && openPlace) openPopup.setHTML(popHtml(openPlace)); };

/* ---------- Lingua ---------- */
let lang = 'it';
function setLang(l) {
  lang = l;
  document.querySelectorAll('[data-l]').forEach(e => e.classList.toggle('on', e.dataset.l === l));
  document.querySelectorAll('[data-li]').forEach(e => e.classList.toggle('on', e.dataset.li === l));
  document.querySelectorAll('.lang-btn').forEach(b => b.classList.toggle('on', b.textContent.trim().toLowerCase() === l));
  document.documentElement.lang = l;
  refreshPopup();
  showWeather();
}
{ // l'ospite straniero apre la guida già nella sua lingua
  const n = (navigator.language || 'it').slice(0, 2);
  if (n === 'en' || n === 'de') setLang(n);
}

/* ---------- Stagione (solo Casa Tone) ---------- */
function getSeason() { const m = new Date().getMonth() + 1; return (m >= 5 && m <= 10) ? 'summer' : 'winter'; }
let season = getSeason();
function applySeason() {
  document.body.classList.toggle('winter', season === 'winter');
  document.body.classList.toggle('summer', season === 'summer');
  markers.forEach(m => { if (m._cat === 'skibus') m.getElement().style.display = season === 'winter' ? '' : 'none'; });
}
function toggleSeason() { season = season === 'winter' ? 'summer' : 'winter'; applySeason(); refreshPopup(); }
if (GUIDA.season) applySeason();

/* ---------- Menu a scorrimento ---------- */
const TABS = [...document.querySelectorAll('.nt')].map(t => ({ t, id: ((t.getAttribute('onclick') || '').match(/'([^']+)'/) || [])[1] }));
const SIDS = [...new Set(TABS.map(x => x.id))];
const navOffset = () => {
  const s = getComputedStyle(document.documentElement);
  return (parseFloat(s.getPropertyValue('--bar-h')) || 58) + (parseFloat(s.getPropertyValue('--tab-h')) || 46);
};
function goTo(id) {
  const e = document.getElementById(id);
  if (e) window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - navOffset() - 12, behavior: 'smooth' });
}
let curSec = null;
window.addEventListener('scroll', () => {
  const o = navOffset() + 50;
  let cur = SIDS[0];
  SIDS.forEach(id => { const e = document.getElementById(id); if (e && e.getBoundingClientRect().top <= o) cur = id; });
  if (cur === curSec) return;
  curSec = cur;
  TABS.forEach(x => x.t.classList.toggle('on', x.id === cur));
  const on = TABS.find(x => x.id === cur && x.t.offsetParent); // il tab visibile (Ski o Estate)
  const wrap = document.querySelector('.nav-wrap');
  if (on && wrap) wrap.scrollTo({ left: on.t.offsetLeft - (wrap.clientWidth - on.t.offsetWidth) / 2, behavior: 'smooth' });
}, { passive: true });

/* ---------- Copia (Wi-Fi) ---------- */
function cpText(t, b) {
  const done = () => {
    const o = b.innerHTML;
    b.textContent = { it: 'Copiato', en: 'Copied', de: 'Kopiert' }[lang];
    setTimeout(() => { b.innerHTML = o; }, 1800);
  };
  const fallback = () => { // senza HTTPS o senza permesso la Clipboard API non c'è
    const a = document.createElement('textarea');
    a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.appendChild(a);
    a.select(); try { document.execCommand('copy'); done(); } catch (e) {} a.remove();
  };
  if (navigator.clipboard) navigator.clipboard.writeText(t).then(done, fallback); else fallback();
}

/* ---------- Pulsante con la cornetta ---------- */
function fabToggle() {
  const f = document.querySelector('.fab'), open = !f.classList.contains('open');
  f.classList.toggle('open', open);
  document.getElementById('fabOpts').classList.toggle('on', open);
  document.getElementById('fabBtn').setAttribute('aria-expanded', open);
}
document.addEventListener('click', e => {
  const f = document.querySelector('.fab');
  if (f.classList.contains('open') && !e.target.closest('.fab')) fabToggle();
});

/* ---------- Contatti, fisarmoniche, schede ---------- */
function ciToggle(id) {
  const a = document.getElementById(id + '-actions'), r = document.getElementById(id + '-arr'), o = a.classList.contains('on');
  a.classList.toggle('on', !o); r.style.transform = o ? '' : 'rotate(180deg)';
}
function accToggle(b) {
  const d = b.nextElementSibling, o = d.classList.contains('on');
  b.classList.toggle('on', !o); d.classList.toggle('on', !o);
}
function petToggle(c) { c.classList.toggle('open'); }
function othersToggle() {
  document.getElementById('others-trig').classList.toggle('on');
  document.getElementById('others-body').classList.toggle('on');
}

/* ---------- Meteo (Open-Meteo, senza chiave) ---------- */
const WMO = [ // [codici, icona, {it,en,de}]
  [[0], '☀️', ['Sereno', 'Clear', 'Klar']],
  [[1], '🌤', ['Poche nuvole', 'Mostly clear', 'Überwiegend klar']],
  [[2], '⛅', ['Nuvoloso', 'Partly cloudy', 'Teils bewölkt']],
  [[3], '☁️', ['Coperto', 'Overcast', 'Bedeckt']],
  [[45, 48], '🌫', ['Nebbia', 'Fog', 'Nebel']],
  [[51, 53, 55, 56, 57], '🌦', ['Pioggerella', 'Drizzle', 'Nieselregen']],
  [[61, 63, 65, 66, 67], '🌧', ['Pioggia', 'Rain', 'Regen']],
  [[71, 73, 75, 77], '🌨', ['Neve', 'Snow', 'Schnee']],
  [[80, 81, 82], '🌦', ['Rovesci', 'Showers', 'Schauer']],
  [[85, 86], '🌨', ['Rovesci di neve', 'Snow showers', 'Schneeschauer']],
  [[95, 96, 99], '⛈', ['Temporale', 'Thunderstorm', 'Gewitter']],
];
let wxNow = null;
const $ = id => document.getElementById(id);
function showWeather() {
  const c = wxNow; if (!c || !$('wxTemp')) return;
  const w = WMO.find(x => x[0].includes(c.weather_code)), i = ['it', 'en', 'de'].indexOf(lang);
  $('wxTemp').textContent = Math.round(c.temperature_2m);
  $('wxIcon').textContent = w ? w[1] : '🌡';
  $('wxIcon').title = w ? w[2][i] : '';
  $('wxWind').textContent = Math.round(c.wind_speed_10m);
  if ($('wxHumid')) $('wxHumid').textContent = Math.round(c.relative_humidity_2m);
  if ($('wxSnow')) $('wxSnow').textContent = Math.round((c.snow_depth || 0) * 100);
}
function loadWeather(retry) {
  const W = GUIDA.weather; if (!W) return;
  const cur = ['temperature_2m', 'wind_speed_10m', 'weather_code', W.humidity ? 'relative_humidity_2m' : '', W.snow ? 'snow_depth' : ''].filter(Boolean).join(',');
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${W.lat}&longitude=${W.lon}&current=${cur}&timezone=Europe%2FRome`;
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 8000);
  fetch(url, { signal: ctl.signal })
    .then(r => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(d => { wxNow = d.current; showWeather(); })
    .catch(() => { if (!retry) setTimeout(() => loadWeather(true), 5000); })
    .finally(() => clearTimeout(timer));
}
loadWeather();
