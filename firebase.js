// Firebase setup + shared game logic (online version).
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js';
import { getFirestore, doc, runTransaction, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js';

const firebaseConfig = {
  apiKey: "AIzaSyBuJvgM6nNyFVUW9UJFjqOHKOs4ygE1mlE",
  authDomain: "color-hub-27607.firebaseapp.com",
  projectId: "color-hub-27607",
  storageBucket: "color-hub-27607.firebasestorage.app",
  messagingSenderId: "449568537758",
  appId: "1:449568537758:web:d450b6e12ad28567c88f8f"
};

// Owner email (small letters). The owner can make other users admin from the admin panel.
// The same email must also be written in the Firestore rules.
export const OWNER_EMAIL = 'rudrawelturkar@gmail.com';
export const TELEGRAM_LINK = 'https://t.me/GaminghubxCS';
export const START_COINS = 30;

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export function roundInfo(s) {
  const p = Math.floor(Date.now() / (s * 1000));
  return { s, p, left: Math.ceil(((p + 1) * s * 1000 - Date.now()) / 1000) };
}
export const ended = (s, p) => (p + 1) * s * 1000 <= Date.now();

export function colorsOf(n) {
  if (n === 0) return ['red', 'violet'];
  if (n === 5) return ['green', 'violet'];
  return n % 2 ? ['green'] : ['red'];
}
export function payout(pick, n) {
  const c = colorsOf(n);
  if (pick === 'violet') return c.includes('violet') ? 4.5 : 0;
  if (pick === 'red' || pick === 'green') return c.includes(pick) ? 2 : 0;
  return String(n) === pick ? 9 : 0;
}

// The first player who asks after a round ends creates a random result.
// The database rules make it impossible to change a result afterwards.
export async function ensureResult(s, p) {
  if (!ended(s, p)) return null;
  const ref = doc(db, 'results', s + '_' + p);
  try {
    return await runTransaction(db, async t => {
      const snap = await t.get(ref);
      if (snap.exists()) return snap.data().n;
      const a = new Uint32Array(1); crypto.getRandomValues(a);
      const n = a[0] % 10;
      t.set(ref, { n, s, p, created: serverTimestamp() });
      return n;
    });
  } catch { return null; } // clock not synced yet, try again next second
}

export const LEVELS = [
  { n: 1, name: 'Beginner', need: 0 },
  { n: 2, name: 'Silver', need: 90 },
  { n: 3, name: 'Gold', need: 300 },
  { n: 4, name: 'Diamond', need: 1000 }
];
export function levelOf(played) {
  let cur = LEVELS[0];
  for (const l of LEVELS) if ((played || 0) >= l.need) cur = l;
  return { cur, next: LEVELS.find(l => l.n === cur.n + 1) || null };
}

export const dot = n => colorsOf(n).map(c => `<i class="dot ${c}"></i>`).join('');
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');

export function authError(code) {
  return ({
    'auth/email-already-in-use': 'This email is already registered. Please login.',
    'auth/invalid-email': 'Please enter a valid email.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/invalid-credential': 'Wrong email or password.',
    'auth/wrong-password': 'Wrong email or password.',
    'auth/user-not-found': 'Wrong email or password.',
    'auth/too-many-requests': 'Too many tries. Please wait a few minutes.',
    'auth/network-request-failed': 'No internet connection.'
  })[code] || 'Something went wrong (' + code + ').';
}
