// Shared data layer. Demo version: everything is saved in this browser (localStorage).
const START_COINS = 30;
const DB = {
  get(k, d) { try { const v = JSON.parse(localStorage.getItem('cp_' + k)); return v ?? d; } catch { return d; } },
  set(k, v) { localStorage.setItem('cp_' + k, JSON.stringify(v)); }
};
const settings = () => DB.get('settings', { roundSec: 30, adminHash: null });
const users = () => DB.get('users', {});
const saveUsers = u => DB.set('users', u);

async function hash(s) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

// Round key = "roundSeconds:periodNumber"
function curRound() {
  const s = settings().roundSec, p = Math.floor(Date.now() / (s * 1000));
  return { s, p, key: s + ':' + p, left: Math.ceil(((p + 1) * s * 1000 - Date.now()) / 1000) };
}
const roundEnded = key => { const [s, p] = key.split(':').map(Number); return (p + 1) * s * 1000 <= Date.now(); };

function colorsOf(n) {
  if (n === 0) return ['red', 'violet'];
  if (n === 5) return ['green', 'violet'];
  return n % 2 ? ['green'] : ['red'];
}

// Result is random and is only created after the round has ended. Nobody can choose it.
function resultFor(key) {
  if (!roundEnded(key)) return null;
  const r = DB.get('results', {});
  if (r[key] === undefined) {
    const a = new Uint32Array(1); crypto.getRandomValues(a);
    r[key] = a[0] % 10; DB.set('results', r);
  }
  return r[key];
}

function payout(pick, n) {
  const c = colorsOf(n);
  if (pick === 'violet') return c.includes('violet') ? 4.5 : 0;
  if (pick === 'red' || pick === 'green') return c.includes(pick) ? 2 : 0;
  return String(n) === pick ? 9 : 0;
}

// Pays out every finished bet.
function settle() {
  const bets = DB.get('bets', []), u = users();
  let changed = false;
  for (const b of bets) {
    if (b.done || !roundEnded(b.key)) continue;
    const n = resultFor(b.key);
    b.result = n; b.win = Math.floor(b.amt * payout(b.pick, n)); b.done = true;
    if (u[b.user]) u[b.user].coins += b.win;
    changed = true;
  }
  if (changed) { DB.set('bets', bets); saveUsers(u); }
  const c = curRound();
  resultFor(c.s + ':' + (c.p - 1)); // keep result history even when nobody played
}

function recentResults(limit) {
  const r = DB.get('results', {});
  return Object.entries(r)
    .map(([key, n]) => { const [s, p] = key.split(':').map(Number); return { key, n, end: (p + 1) * s }; })
    .sort((a, b) => b.end - a.end).slice(0, limit);
}

function dot(n) {
  return colorsOf(n).map(c => `<i class="dot ${c}"></i>`).join('');
}
const esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

// ---------- Levels: based on total coins played ----------
const LEVELS = [
  { n: 1, name: 'Beginner', need: 0 },
  { n: 2, name: 'Silver', need: 90 },
  { n: 3, name: 'Gold', need: 300 },
  { n: 4, name: 'Diamond', need: 1000 }
];
function levelOf(played) {
  let cur = LEVELS[0];
  for (const l of LEVELS) if ((played || 0) >= l.need) cur = l;
  const next = LEVELS.find(l => l.n === cur.n + 1) || null;
  return { cur, next };
}

// Telegram link shown to players from Level 2 (Silver). Replace with your own link.
const TELEGRAM_LINK = 'https://t.me/TUMHARA_USERNAME';
