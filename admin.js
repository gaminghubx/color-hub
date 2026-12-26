import { auth, db, OWNER_EMAIL, START_COINS, dot, esc, authError } from './firebase.js';
import { signInWithEmailAndPassword, signOut, onAuthStateChanged, sendEmailVerification } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, collection, query, orderBy, limit, increment } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const $ = id => document.getElementById(id);
let usersList = [], emails = {}, bets = [], results = [], admins = new Set(), unsubs = [], owner = false;
const view = id => ['login', 'verify', 'panel'].forEach(x => $(x).classList.toggle('hide', x !== id));

$('lForm').onsubmit = async e => {
  e.preventDefault();
  $('lMsg').textContent = 'Please wait...';
  try { await signInWithEmailAndPassword(auth, $('lEmail').value.trim().toLowerCase(), $('lPass').value); $('lMsg').textContent = ''; }
  catch (err) { $('lMsg').textContent = authError(err.code); }
};
$('out').onclick = $('vOut').onclick = () => signOut(auth);
$('vSend').onclick = async () => {
  try { await sendEmailVerification(auth.currentUser); $('vMsg').textContent = 'Email sent. Open it, click the link, then press "I have verified".'; }
  catch (err) { $('vMsg').textContent = authError(err.code); }
};
$('vDone').onclick = async () => { await auth.currentUser.reload(); start(auth.currentUser); };

onAuthStateChanged(auth, start);

async function start(user) {
  unsubs.forEach(u => u()); unsubs = [];
  if (!user) return view('login');
  owner = (user.email || '').toLowerCase() === OWNER_EMAIL;
  if (owner && !user.emailVerified) { $('vEmail').textContent = user.email; return view('verify'); }
  let ok = owner;
  if (!ok) { try { ok = (await getDoc(doc(db, 'admins', user.uid))).exists(); } catch { ok = false; } }
  if (!ok) { $('lMsg').textContent = 'This account is not an admin.'; signOut(auth); return; }
  view('panel');
  if (owner) unsubs.push(onSnapshot(collection(db, 'admins'), s => { admins = new Set(s.docs.map(d => d.id)); render(); }, () => {}));
  const err = e => { $('pMsg').textContent = 'Database error: ' + e.code + '. Check the Firestore rules.'; };
  unsubs.push(onSnapshot(collection(db, 'users'), s => { usersList = s.docs.map(d => ({ id: d.id, ...d.data() })); render(); }, err));
  unsubs.push(onSnapshot(collection(db, 'emails'), s => { emails = Object.fromEntries(s.docs.map(d => [d.id, d.data().email])); render(); }, err));
  unsubs.push(onSnapshot(query(collection(db, 'bets'), orderBy('time', 'desc')), s => { bets = s.docs.map(d => d.data()); render(); }, err));
  unsubs.push(onSnapshot(query(collection(db, 'results'), orderBy('created', 'desc'), limit(15)), s => { results = s.docs.map(d => d.data()); render(); }, err));
  unsubs.push(onSnapshot(doc(db, 'config', 'settings'), s => { $('roundSec').value = String(s.data()?.roundSec || 30); }, err));
}

$('roundSec').onchange = e => setDoc(doc(db, 'config', 'settings'), { roundSec: Number(e.target.value) }).catch(err);
const err = e => alert('Failed: ' + e.code);

async function act(id, what) {
  const ref = doc(db, 'users', id), u = usersList.find(x => x.id === id);
  if (!u) return;
  if (what === 'add') {
    const n = Math.floor(Number(document.querySelector(`[data-add="${id}"]`).value));
    if (!(n > 0)) return alert('Enter coins to add.');
    return updateDoc(ref, { coins: increment(n) }).catch(err);
  }
  if (what === 'reset') return updateDoc(ref, { coins: START_COINS }).catch(err);
  if (what === 'block') return updateDoc(ref, { blocked: !u.blocked }).catch(err);
  if (what === 'admin') {
    if (admins.has(id)) { if (confirm('Remove admin rights from ' + (emails[id] || u.name) + '?')) await deleteDoc(doc(db, 'admins', id)).catch(err); }
    else if (confirm('Make ' + (emails[id] || u.name) + ' an admin? They will see all users and can change coins.')) await setDoc(doc(db, 'admins', id), { email: emails[id] || '' }).catch(err);
    return;
  }
  if (what === 'delete' && confirm('Delete ' + (emails[id] || u.name) + '?')) {
    await deleteDoc(ref).catch(err); await deleteDoc(doc(db, 'emails', id)).catch(() => {});
  }
}

// Win / loss totals per player, from finished bets.
function statsByUser() {
  const m = {};
  for (const b of bets) {
    if (!b.done) continue;
    const x = m[b.uid] || (m[b.uid] = { bet: 0, won: 0, wins: 0, losses: 0 });
    x.bet += b.amt; x.won += b.win || 0;
    if (b.win) x.wins++; else x.losses++;
  }
  return m;
}
const net = n => `<span class="${n > 0 ? 'win' : n < 0 ? 'lose' : ''}">${n > 0 ? '+' : ''}${n}</span>`;

function render() {
  const st = statsByUser(), all = Object.values(st);
  const totBet = all.reduce((a, x) => a + x.bet, 0), totWon = all.reduce((a, x) => a + x.won, 0);
  $('sUsers').textContent = usersList.length;
  $('sBets').textContent = bets.length;
  $('sCoins').textContent = usersList.reduce((a, x) => a + (x.coins || 0), 0);
  $('sBet').textContent = totBet;
  $('sWon').textContent = totWon;
  $('sNet').innerHTML = net(totWon - totBet);
  const q = $('search').value.trim().toLowerCase();
  // Don't redraw the table while the admin is typing coins in it.
  if (!document.activeElement?.closest?.('#uList')) $('uList').innerHTML = usersList
    .filter(x => !q || (x.name || '').toLowerCase().includes(q) || (emails[x.id] || '').includes(q))
    .sort((a, b) => (b.joined?.toMillis?.() || 0) - (a.joined?.toMillis?.() || 0))
    .map(x => `<tr class="${x.blocked ? 'blocked' : ''}">
      <td>${esc(x.name)}</td><td>${esc(emails[x.id] || '-')}</td><td><b>${x.coins}</b></td><td>${x.played || 0}</td>
      <td>${st[x.id]?.won || 0} <small>(${st[x.id]?.wins || 0}W / ${st[x.id]?.losses || 0}L)</small></td>
      <td>${net((st[x.id]?.won || 0) - (st[x.id]?.bet || 0))}</td>
      <td><input type="number" min="1" style="width:70px" data-add="${x.id}"> <button data-e="${x.id}" data-w="add">Add</button></td>
      <td><button data-e="${x.id}" data-w="block">${x.blocked ? 'Unblock' : 'Block'}</button>
          <button data-e="${x.id}" data-w="reset">Reset to ${START_COINS}</button>
          <button data-e="${x.id}" data-w="delete">Delete</button>
          ${owner ? `<button data-e="${x.id}" data-w="admin">${admins.has(x.id) ? 'Remove admin' : 'Make admin'}</button>` : ''}
          ${admins.has(x.id) ? '<small> · admin</small>' : ''}</td></tr>`).join('')
    || '<tr><td colspan="8">No users yet.</td></tr>';
  document.querySelectorAll('#uList button').forEach(b => b.onclick = () => act(b.dataset.e, b.dataset.w));
  $('rList').innerHTML = results.map(r => {
    const rb = bets.filter(b => b.s === r.s && b.p === r.p);
    return `<tr><td>${r.p}</td><td><b>${r.n}</b> ${dot(r.n)}</td><td>${new Set(rb.map(b => b.uid)).size}</td>
      <td>${rb.reduce((a, b) => a + b.amt, 0)}</td><td>${rb.reduce((a, b) => a + (b.win || 0), 0)}</td></tr>`;
  }).join('');
}
$('search').oninput = render;
