import { auth, db, START_COINS, TELEGRAM_LINK, roundInfo, ended, colorsOf, payout, ensureResult, levelOf, dot, esc, authError } from './firebase.js';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword, signOut, onAuthStateChanged } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { doc, setDoc, onSnapshot, collection, query, where, orderBy, limit, runTransaction, serverTimestamp, increment } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const $ = id => document.getElementById(id);
let me = null, profile = null, roundSec = 30, pick = null, myBets = [], results = [], board = [];
let unsubs = [], lastP = null, busy = false;
const settling = new Set();

// ---------- Login / Sign up ----------
let signup = false;
function setMode(s) {
  signup = s;
  $('tLogin').classList.toggle('on', !s); $('tSign').classList.toggle('on', s);
  $('aName').classList.toggle('hide', !s); $('aName').required = s;
  $('aBtn').textContent = s ? 'Sign Up' : 'Login'; $('aMsg').textContent = '';
}
$('tLogin').onclick = () => setMode(false);
$('tSign').onclick = () => setMode(true);

$('authForm').onsubmit = async e => {
  e.preventDefault();
  const email = $('aEmail').value.trim().toLowerCase(), pass = $('aPass').value, msg = t => $('aMsg').textContent = t;
  $('aBtn').disabled = true; msg('Please wait...');
  try {
    if (signup) {
      if (localStorage.getItem('cp_device_uid')) { msg('An account was already created on this device. Please login.'); return; }
      const name = $('aName').value.trim().slice(0, 30);
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      await setDoc(doc(db, 'users', cred.user.uid), { name, coins: START_COINS, played: 0, blocked: false, joined: serverTimestamp() });
      await setDoc(doc(db, 'emails', cred.user.uid), { email: cred.user.email });
      localStorage.setItem('cp_device_uid', cred.user.uid);
    } else {
      await signInWithEmailAndPassword(auth, email, pass);
    }
    msg('');
  } catch (err) { msg(authError(err.code)); }
  finally { $('aBtn').disabled = false; }
};
$('logout').onclick = () => signOut(auth);

// ---------- Live data ----------
// Shows a problem on the login box (the game box is hidden when there is a problem).
function showProblem(text) {
  $('game').classList.add('hide'); $('auth').classList.remove('hide');
  $('aMsg').textContent = text;
}

onAuthStateChanged(auth, user => {
  unsubs.forEach(u => u()); unsubs = []; me = user; profile = null;
  $('auth').classList.toggle('hide', !!user);
  $('game').classList.add('hide');
  if (!user) return;
  $('aMsg').textContent = '';
  const err = e => showProblem('Database error: ' + e.code + '. Check Firestore rules, then refresh.');
  let created = false;
  unsubs.push(onSnapshot(doc(db, 'users', user.uid), async s => {
    if (!s.exists()) {
      // Profile missing (sign up was interrupted, or admin deleted it): create a fresh one.
      if (created) return;
      created = true;
      try {
        await setDoc(doc(db, 'users', user.uid), { name: (user.email || 'Player').split('@')[0].slice(0, 30), coins: START_COINS, played: 0, blocked: false, joined: serverTimestamp() });
        await setDoc(doc(db, 'emails', user.uid), { email: user.email }).catch(() => {});
      } catch (e) { showProblem('Could not create your profile: ' + e.code + '. Check Firestore rules.'); }
      return;
    }
    profile = s.data();
    if (profile.blocked) { await signOut(auth); showProblem('Your account is blocked by admin.'); return; }
    $('auth').classList.add('hide'); $('game').classList.remove('hide'); render();
  }, err));
  unsubs.push(onSnapshot(doc(db, 'config', 'settings'), s => { roundSec = s.data()?.roundSec || 30; render(); }, () => {}));
  unsubs.push(onSnapshot(query(collection(db, 'bets'), where('uid', '==', user.uid)), s => {
    myBets = s.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.time?.toMillis?.() || Date.now()) - (a.time?.toMillis?.() || Date.now()));
    render();
  }, err));
  unsubs.push(onSnapshot(query(collection(db, 'results'), orderBy('created', 'desc'), limit(10)), s => {
    results = s.docs.map(d => d.data()); render();
  }, err));
  unsubs.push(onSnapshot(query(collection(db, 'users'), orderBy('coins', 'desc'), limit(10)), s => {
    board = s.docs.map(d => d.data()).filter(x => !x.blocked).slice(0, 5); render();
  }, err));
});

// ---------- Game ----------
$('nums').innerHTML = [...Array(10).keys()].map(n =>
  `<button class="pick num ${colorsOf(n).join(' ')}" data-p="${n}">${n}</button>`).join('');
document.querySelectorAll('.pick').forEach(b => b.onclick = () => {
  document.querySelectorAll('.pick').forEach(x => x.classList.remove('chosen'));
  b.classList.add('chosen'); pick = b.dataset.p; $('sel').textContent = pick;
});
document.querySelectorAll('.amt button').forEach(b => b.onclick = () => $('amt').value = b.dataset.a);

$('betBtn').onclick = async () => {
  const msg = t => $('gMsg').textContent = t;
  const r = roundInfo(roundSec), amt = Math.floor(Number($('amt').value));
  if (!profile) return;
  if (pick === null) return msg('Choose a color or number first.');
  if (!(amt >= 1)) return msg('Enter at least 1 coin.');
  if (amt > profile.coins) return msg('Not enough coins.');
  if (r.left <= 5) return msg('Betting closed for this round. Wait for the next one.');
  const before = levelOf(profile.played).cur.n;
  busy = true; render();
  try {
    await runTransaction(db, async t => {
      const uref = doc(db, 'users', me.uid), u = (await t.get(uref)).data();
      if (u.blocked) throw new Error('blocked');
      if (u.coins < amt) throw new Error('coins');
      t.update(uref, { coins: u.coins - amt, played: (u.played || 0) + amt });
      t.set(doc(collection(db, 'bets')), { uid: me.uid, s: r.s, p: r.p, pick, amt, done: false, time: serverTimestamp() });
    });
    const after = levelOf((profile.played || 0) + amt).cur;
    msg(`Bet placed: ${amt} coins on ${pick}.` + (after.n > before ? ` 🎉 Level ${after.n} (${after.name}) unlocked!` : ''));
  } catch (e) {
    msg(e.message === 'coins' ? 'Not enough coins.' : e.message === 'blocked' ? 'Your account is blocked.' : 'Bet failed. Betting may be closed, try the next round.');
  }
  busy = false; render();
};

async function settleBet(b) {
  if (settling.has(b.id)) return;
  settling.add(b.id);
  const n = await ensureResult(b.s, b.p);
  if (n !== null) {
    const win = Math.floor(b.amt * payout(b.pick, n));
    try {
      await runTransaction(db, async t => {
        const bref = doc(db, 'bets', b.id), bs = await t.get(bref);
        if (!bs.exists() || bs.data().done) return;
        t.update(bref, { done: true, result: n, win });
        if (win) t.update(doc(db, 'users', me.uid), { coins: increment(win) });
      });
    } catch { /* try again next second */ }
  }
  settling.delete(b.id);
}

function tick() {
  if (!me || !profile) return;
  const r = roundInfo(roundSec);
  if (r.p !== lastP) { lastP = r.p; ensureResult(r.s, r.p - 1); }
  myBets.filter(b => !b.done && ended(b.s, b.p)).forEach(settleBet);
  render();
}
setInterval(tick, 1000);

function render() {
  if (!profile) return;
  const r = roundInfo(roundSec), played = profile.played || 0, lv = levelOf(played);
  $('who').textContent = profile.name;
  $('bal').textContent = profile.coins;
  $('lvl').textContent = `Level ${lv.cur.n} · ${lv.cur.name}`;
  $('lvlBar').style.width = lv.next ? Math.min(100, (played - lv.cur.need) / (lv.next.need - lv.cur.need) * 100) + '%' : '100%';
  $('lvlTxt').textContent = lv.next ? `Play ${lv.next.need - played} more coins to unlock Level ${lv.next.n} (${lv.next.name})` : 'Max level reached!';
  $('silverBox').classList.toggle('hide', lv.cur.n < 2);
  $('tgLink').href = TELEGRAM_LINK;
  $('rid').textContent = r.p;
  $('timer').textContent = String(r.left).padStart(2, '0');
  $('timer').classList.toggle('closing', r.left <= 5);
  $('betBtn').disabled = busy || r.left <= 5;

  $('results').innerHTML = results.map(x => `<div><span>${x.p}</span><b>${x.n}</b>${dot(x.n)}</div>`).join('') || '<p class="small">No results yet.</p>';
  $('myBets').innerHTML = myBets.slice(0, 15).map(b =>
    `<tr><td>${b.p}</td><td>${esc(b.pick)}</td><td>${b.amt}</td><td>${b.done ? b.result : 'waiting'}</td>
     <td class="${b.done ? (b.win ? 'win' : 'lose') : ''}">${b.done ? (b.win ? '+' + b.win : '0') : '-'}</td></tr>`).join('');
  $('board').innerHTML = board.map(x => `<li>${esc(x.name)} <small>L${levelOf(x.played).cur.n}</small> <b>${x.coins}</b></li>`).join('');
}
