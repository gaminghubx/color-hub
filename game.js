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
onAuthStateChanged(auth, user => {
  unsubs.forEach(u => u()); unsubs = []; me = user; profile = null;
  $('auth').classList.toggle('hide', !!user);
  $('game').classList.toggle('hide', true);
  if (!user) return;
  const err = e => { $('gMsg').textContent = 'Database error: ' + e.code; };
  unsubs.push(onSnapshot(doc(db, 'users', user.uid), s => {
    if (!s.exists()) {
      // New sign up: profile is being created. If it never appears, the admin deleted it.
      setTimeout(() => { if (!profile && me) { $('aMsg').textContent = 'This account was removed by admin.'; signOut(auth); } }, 5000);
      return;
    }
    profile = s.data();
    if (profile.blocked) { $('aMsg').textContent = 'Your account is blocked by admin.'; signOut(auth); return; }
    $('game').classList.remove('hide'); render();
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
  unsubs.push(onSnapshot(query(collection(db, 'results'), orderBy('created', 'desc'), limit(10)), s => {
    results = s.docs.map(d => d.data()); render();
  }, err));
  unsubs.push(onSnapshot(query(collection(db, 'users'), orderBy('coins', 'desc'), limit(10)), s => {
    board = s.docs.map(d => d.data()).filter(x => !x.blocked).slice(0, 5); render();
  }, err));
});

