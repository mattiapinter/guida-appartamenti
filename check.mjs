// Uso: node check.mjs   (controlla le tre guide prima del deploy)
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';
let bad = 0;
const fail = m => { console.log('ERRORE', m); bad++; };
const src = f => readFileSync(f, 'utf8');
try { new vm.Script(src('public/guida.js'), { filename: 'guida.js' }); } catch (e) { fail('guida.js: ' + e.message); }
for (const h of ['casatone', 'casamarika', 'casamattia']) {
  const f = `public/${h}/index.html`, s = src(f);
  [...s.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].forEach((m, i) => {
    try { new vm.Script(m[1], { filename: `${h}#${i}` }); } catch (e) { fail(`${h} script ${i}: ${e.message}`); }
  });
  // ogni testo a blocchi deve esistere in it, en e de
  const n = l => (s.match(new RegExp(`data-l="${l}"`, 'g')) || []).length;
  const [it, en, de] = ['it', 'en', 'de'].map(n);
  if (it !== en || it !== de) fail(`${h}: blocchi data-l it=${it} en=${en} de=${de}`);
  const ni = l => (s.match(new RegExp(`data-li="${l}"`, 'g')) || []).length;
  if (ni('it') !== ni('en') || ni('it') !== ni('de')) fail(`${h}: data-li it=${ni('it')} en=${ni('en')} de=${ni('de')}`);
  // link interni
  for (const [, u] of s.matchAll(/(?:href|src)="(\/[^"#?]*)/g)) {
    const p = 'public' + u;
    if (!(existsSync(p) || existsSync(p + 'index.html') || existsSync(p + '/index.html'))) fail(`${h}: link rotto ${u}`);
  }
  // ogni goTo punta a un id esistente
  for (const [, id] of s.matchAll(/goTo\('([^']+)'\)/g)) if (!s.includes(`id="${id}"`)) fail(`${h}: goTo senza sezione ${id}`);
}
if (process.argv.includes('--web')) { // link esterni: HEAD
  const urls = new Set();
  for (const h of ['casatone', 'casamarika', 'casamattia']) for (const [, u] of src(`public/${h}/index.html`).matchAll(/href="(https?:[^"]+)"/g)) urls.add(u);
  for (const u of urls) { try { const r = await fetch(u, { method: 'HEAD', signal: AbortSignal.timeout(8000) }); if (r.status >= 400 && r.status !== 405 && r.status !== 403) fail(`${u} -> ${r.status}`); } catch (e) { fail(`${u} -> ${e.message}`); } }
}
console.log(bad ? `${bad} problemi` : 'tutto ok');
process.exit(bad ? 1 : 0);
