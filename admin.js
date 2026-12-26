const $ = id => document.getElementById(id);
let isAdmin = sessionStorage.getItem('cp_admin') === '1';

function showLogin() {
  const first = !settings().adminHash;
  $('lTitle').textContent = first ? 'Create Admin Password' : 'Admin Login';
  $('lBtn').textContent = first ? 'Save Password' : 'Login';
}

$('lForm').onsubmit = async e => {
  e.preventDefault();
  const s = settings(), h = await hash($('lPass').value);
  if (!s.adminHash) { s.adminHash = h; DB.set('settings', s); }
  else if (s.adminHash !== h) return $('lMsg').textContent = 'Wrong password.';
  isAdmin = true; sessionStorage.setItem('cp_admin', '1'); show();
};
$('out').onclick = () => { isAdmin = false; sessionStorage.removeItem('cp_admin'); show(); };

$('roundSec').onchange = e => {
  settle();
  const s = settings(); s.roundSec = Number(e.target.value); DB.set('settings', s); render();
};

function act(email, what) {
  const u = users(); if (!u[email]) return;
  if (what === 'add') {
    const n = Math.floor(Number(document.querySelector(`[data-add="${CSS.escape(email)}"]`).value));
    if (!(n > 0)) return alert('Enter coins to add.');
    u[email].coins += n;
  }
  if (what === 'reset') u[email].coins = START_COINS;
  if (what === 'block') u[email].blocked = !u[email].blocked;
  if (what === 'delete') { if (!confirm('Delete ' + email + '?')) return; delete u[email]; }
  saveUsers(u); render();
}

function render() {
  settle();
  const u = users(), bets = DB.get('bets', []);
  $('sUsers').textContent = Object.keys(u).length;
  $('sBets').textContent = bets.length;
  $('sCoins').textContent = Object.values(u).reduce((a, x) => a + x.coins, 0);
  $('roundSec').value = settings().roundSec;

  $('uList').innerHTML = Object.entries(u).map(([email, x]) => `<tr class="${x.blocked ? 'blocked' : ''}">
    <td>${esc(x.name)}</td><td>${esc(email)}</td><td>${x.coins}</td>
    <td><input type="number" min="1" style="width:70px" data-add="${esc(email)}"> <button data-e="${esc(email)}" data-w="add">Add</button></td>
    <td><button data-e="${esc(email)}" data-w="block">${x.blocked ? 'Unblock' : 'Block'}</button>
        <button data-e="${esc(email)}" data-w="reset">Reset to ${START_COINS}</button>
        <button data-e="${esc(email)}" data-w="delete">Delete</button></td></tr>`).join('')
    || '<tr><td colspan="5">No users yet.</td></tr>';
  document.querySelectorAll('#uList button').forEach(b => b.onclick = () => act(b.dataset.e, b.dataset.w));

  $('rList').innerHTML = recentResults(15).map(r => {
    const rb = bets.filter(b => b.key === r.key);
    return `<tr><td>${r.key.split(':')[1]}</td><td><b>${r.n}</b> ${dot(r.n)}</td><td>${new Set(rb.map(b => b.user)).size}</td>
      <td>${rb.reduce((a, b) => a + b.amt, 0)}</td><td>${rb.reduce((a, b) => a + (b.win || 0), 0)}</td></tr>`;
  }).join('');
}

function show() {
  $('login').classList.toggle('hide', isAdmin);
  $('panel').classList.toggle('hide', !isAdmin);
  if (isAdmin) render(); else showLogin();
}
setInterval(() => { if (isAdmin && !document.activeElement.matches('input')) render(); }, 3000);
show();

