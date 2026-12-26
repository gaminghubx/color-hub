let me = DB.get('session', null), signup = false, pick = null;
const $ = id => document.getElementById(id);

// ---------- Login / Sign up ----------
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
  const email = $('aEmail').value.trim().toLowerCase(), h = await hash($('aPass').value), u = users();
  if (signup) {
    if (u[email]) return $('aMsg').textContent = 'This email is already registered.';
    // One account per device: remember the account created on this device.
    const dev = DB.get('device_account', null);
    if (dev && u[dev]) return $('aMsg').textContent = 'An account was already created on this device. Please login.';
    u[email] = { name: $('aName').value.trim(), pass: h, coins: START_COINS, blocked: false, joined: Date.now() };
    saveUsers(u); DB.set('device_account', email);
  } else {
    if (!u[email] || u[email].pass !== h) return $('aMsg').textContent = 'Wrong email or password.';
  }
  if (u[email].blocked) return $('aMsg').textContent = 'Your account is blocked by admin.';
  me = email; DB.set('session', me); show();
};
$('logout').onclick = () => { me = null; DB.set('session', null); show(); };

// ---------- Game ----------
$('nums').innerHTML = [...Array(10).keys()].map(n =>
  `<button class="pick num ${colorsOf(n).join(' ')}" data-p="${n}">${n}</button>`).join('');
document.querySelectorAll('.pick').forEach(b => b.onclick = () => {
  document.querySelectorAll('.pick').forEach(x => x.classList.remove('chosen'));
  b.classList.add('chosen'); pick = b.dataset.p; $('sel').textContent = pick;
});
document.querySelectorAll('.amt button').forEach(b => b.onclick = () => $('amt').value = b.dataset.a);

$('betBtn').onclick = () => {
  const u = users(), r = curRound(), amt = Math.floor(Number($('amt').value));
  const msg = t => $('gMsg').textContent = t;
  if (u[me].blocked) return msg('Your account is blocked.');
  if (pick === null) return msg('Choose a color or number first.');
  if (!(amt >= 1)) return msg('Enter at least 1 coin.');
  if (amt > u[me].coins) return msg('Not enough coins.');
  if (r.left <= 5) return msg('Betting closed for this round. Wait for the next one.');
  const before = levelOf(u[me].played).cur.n;
  u[me].coins -= amt; u[me].played = (u[me].played || 0) + amt; saveUsers(u);
  const after = levelOf(u[me].played).cur;
  const bets = DB.get('bets', []);
  bets.push({ user: me, key: r.key, pick, amt, done: false, time: Date.now() });
  DB.set('bets', bets);
  msg(`Bet placed: ${amt} coins on ${pick}.` + (after.n > before ? ` 🎉 Level ${after.n} (${after.name}) unlocked!` : '')); render();
};

function render() {
  settle();
  const u = users(), r = curRound();
  if (!u[me] || u[me].blocked) { me = null; DB.set('session', null); return show(); }
  $('who').textContent = u[me].name;
  $('bal').textContent = u[me].coins;
  const lv = levelOf(u[me].played), played = u[me].played || 0;
  $('lvl').textContent = `Level ${lv.cur.n} · ${lv.cur.name}`;
  $('lvlBar').style.width = lv.next ? Math.min(100, (played - lv.cur.need) / (lv.next.need - lv.cur.need) * 100) + '%' : '100%';
  $('silverBox').classList.toggle('hide', lv.cur.n < 2);
  $('tgLink').href = TELEGRAM_LINK;
  $('lvlTxt').textContent = lv.next ? `Play ${lv.next.need - played} more coins to unlock Level ${lv.next.n} (${lv.next.name})` : 'Max level reached!';
  $('rid').textContent = r.p;
  $('timer').textContent = String(r.left).padStart(2, '0');
  $('timer').classList.toggle('closing', r.left <= 5);
  $('betBtn').disabled = r.left <= 5;

  $('results').innerHTML = recentResults(10).map(x =>
    `<div><span>${x.key.split(':')[1]}</span><b>${x.n}</b>${dot(x.n)}</div>`).join('') || '<p class="small">No results yet.</p>';

  $('myBets').innerHTML = DB.get('bets', []).filter(b => b.user === me).slice(-15).reverse().map(b =>
    `<tr><td>${b.key.split(':')[1]}</td><td>${esc(b.pick)}</td><td>${b.amt}</td>
     <td>${b.done ? b.result : 'waiting'}</td><td class="${b.done ? (b.win ? 'win' : 'lose') : ''}">${b.done ? (b.win ? '+' + b.win : '0') : '-'}</td></tr>`).join('');

  $('board').innerHTML = Object.values(u).filter(x => !x.blocked).sort((a, b) => b.coins - a.coins).slice(0, 5)
    .map(x => `<li>${esc(x.name)} <small>L${levelOf(x.played).cur.n}</small> <b>${x.coins}</b></li>`).join('');
}

function show() {
  $('auth').classList.toggle('hide', !!me);
  $('game').classList.toggle('hide', !me);
  $('who').textContent = '';
  if (me) render();
}
setInterval(() => { if (me) render(); }, 1000);
show();
