// Hubkeeper: the app. Pages render from S, a copy of the hub's data loaded from Supabase (see db.js).
// Each change updates S, re-renders straight away, and is saved to the database in the background.
import * as db from './db.js';
import COUNTRIES, { countryCode } from './countries.js';
import { languagesOf, languageName } from './languages.js';
import { brandMark } from './brand.js';
import { flag, locate, weather, worldReady, loadWorld, worldMap } from './visuals.js';
{
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const iso = x => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
const parse = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const today = () => iso(new Date());
const fmt = (s, o = { day: 'numeric', month: 'short', year: 'numeric' }) => s ? parse(s).toLocaleDateString(undefined, o) : '';
const uid = () => crypto.randomUUID();
const ini = n => String(n || '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase();
const size = b => b > 1e6 ? (b / 1e6).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1e3)) + ' KB';
const time12 = t => { if (!t) return ''; const [h, m] = t.split(':').map(Number); return `${(h % 12) || 12}:${pad(m)} ${h < 12 ? 'am' : 'pm'}`; };

const AGE_LIMIT = 30; // members age out on this birthday
const ageOf = b => { if (!b) return null; const x = parse(b), n = new Date(); let a = n.getFullYear() - x.getFullYear(); if (n.getMonth() < x.getMonth() || (n.getMonth() === x.getMonth() && n.getDate() < x.getDate())) a--; return a; };
const ageOut = b => { if (!b) return ''; const x = parse(b); return iso(new Date(x.getFullYear() + AGE_LIMIT, x.getMonth(), x.getDate())); };
const monthsTo = s => { const x = parse(s), n = new Date(); return (x.getFullYear() - n.getFullYear()) * 12 + x.getMonth() - n.getMonth() - (x.getDate() < n.getDate() ? 1 : 0); };
function ageNote(b, m) {
  if (!b) return ['No birthday saved', 'gray'];
  if (m?.status === 'Alumni') return ['Alumni' + (m.alumniSince ? ' since ' + fmt(m.alumniSince, { month: 'short', year: 'numeric' }) : ''), 'gray'];
  const o = ageOut(b), days = Math.round((parse(o) - parse(today())) / 864e5), mths = Math.floor(days / 30.44);
  if (days <= 0) return ['Aged out ' + fmt(o, { month: 'short', year: 'numeric' }), 'bad'];
  if (days < 60) return [`Ages out in ${days} day${days > 1 ? 's' : ''}`, days < 31 ? 'bad' : 'warn'];
  if (days < 365) return [`Ages out in ${mths} months`, 'warn'];
  return ['Ages out ' + fmt(o, { month: 'short', year: 'numeric' }), 'gray'];
}
// Members move to Alumni automatically once they reach the age limit. Leaving earlier is a manual change.
// The database also runs this check every day for every hub. Callers save the members it returns.
function autoAlumni() {
  const moved = S.members.filter(m => m.status !== 'Alumni' && m.birthday && ageOut(m.birthday) <= today());
  moved.forEach(m => { m.status = 'Alumni'; m.role = 'Alumni'; m.alumniSince = ageOut(m.birthday); m.autoAlumni = true; });
  return moved;
}
const STATUS = { Active: 'ok', 'On leave': 'warn', Inactive: 'bad', Alumni: 'gray' };
const PSTATUS = { Planning: 'gray', 'In progress': 'acc', 'On hold': 'warn', Completed: 'ok' };
const ETYPES = { 'Monthly meeting': 'var(--accent)', 'Project meeting': '#0e8a9c', Social: '#c26a00', Workshop: '#8a3ffc', 'Cross-hub': '#d6127e', Other: '#596075' };
const RESP = { yes: ['Going', 'ok'], maybe: ['Maybe', 'warn'], no: ['Declined', 'bad'], none: ['No reply', 'gray'] };
const ATT = { present: ['✓', 'Present'], absent: ['✕', 'Absent'], excused: ['E', 'Excused'] };
const ROLES = ['Curator', 'Vice-Curator', 'Impact Officer', 'Member', 'Alumni'];
const THEMES = [
  { name: 'Default', side: '#0f1b4d', accent: '#1240e0' },
  { name: 'Aubergine', side: '#3f0e40', accent: '#1164a3' },
  { name: 'Harbour', side: '#0b3b4a', accent: '#0e8a9c' },
  { name: 'Evergreen', side: '#183a2b', accent: '#2f8f5b' },
  { name: 'Ember', side: '#3a1210', accent: '#d9480f' },
  { name: 'Graphite', side: '#1d1f24', accent: '#4c6ef5' },
  { name: 'Daylight', side: '#eef1f7', accent: '#1240e0' },
  { name: 'Sakura', side: '#fbe9ef', accent: '#c2185b' }
];
const NAV = [['home', 'Home'], ['members', 'Members'], ['attendance', 'Attendance'], ['reports', 'Reports'], ['projects', 'Projects'], ['calendar', 'Calendar'], ['documents', 'Documents'], ['money', 'Finances'], ['messages', 'Messages'], ['account', 'Account']];
const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  members: '<circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6M16 4.5a3 3 0 0 1 0 6M21 20c0-2.6-1.6-4.8-4-5.6"/>',
  attendance: '<path d="M4 5h16v15H4zM4 9.5h16M8 3v4M16 3v4M8.5 14.5l2.2 2.2 4.5-4.5"/>',
  projects: '<path d="M4 4h6v16H4zM14 4h6v10h-6z"/>',
  calendar: '<path d="M4 5h16v15H4zM4 10h16M8 3v4M16 3v4"/>',
  documents: '<path d="M3 6a1 1 0 0 1 1-1h5l2 2h9a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z"/>',
  messages: '<path d="M4 5h16v11H9l-5 4z"/>',
  account: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8"/>',
  admin: '<path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  chevron: '<path d="M6 9l6 6 6-6"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>',
  out: '<path d="M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10"/>',
  trash: '<path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/>',
  sunset: '<path d="M4 18h16M7 14a5 5 0 0 1 10 0M12 4v4M9.5 6.5L12 4l2.5 2.5M3 14h1.5M19.5 14H21M5.6 8.6l1 1M18.4 8.6l-1 1"/>',
  sunrise: '<path d="M4 18h16M7 14a5 5 0 0 1 10 0M12 8V4M9.5 5.5L12 8l2.5-2.5M3 14h1.5M19.5 14H21M5.6 8.6l1 1M18.4 8.6l-1 1"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9s1.3-6.4 3.8-9z"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM13 7l4 4"/>',
  left: '<path d="M15 5l-7 7 7 7"/>',
  right: '<path d="M9 5l7 7-7 7"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  cake: '<path d="M4 21h16v-8H4zM4 16c2 1.5 4 1.5 6 0s4-1.5 6 0 3 1 4 0M12 13V9M12 6.5a1 1 0 0 1 0-.1"/>',
  reports: '<path d="M4 20h16M7 16v-5M12 16V6M17 16v-8"/>',
  money: '<path d="M4 7.5A1.5 1.5 0 0 1 5.5 6H18a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2zM4 7.5 15.5 4v2M15.5 13h.01"/><path d="M16.5 10H20v6h-3.5a3 3 0 0 1 0-6z"/>',
  receipt: '<path d="M6 3h12v18l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3L6 21zM9 8h6M9 12h6M9 16h3"/>',
  clip: '<path d="M20 11.5l-7.8 7.8a5 5 0 0 1-7.1-7.1l8.5-8.5a3.3 3.3 0 0 1 4.7 4.7l-8.5 8.5a1.7 1.7 0 0 1-2.4-2.4l7.8-7.8"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  star: '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"/>',
  lock: '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>'
};
const svg = k => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k] || ''}</svg>`;
const opts = (list, sel) => list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${v === sel ? ' selected' : ''}>${esc(l)}</option>`; }).join('');
const pill = (text, cls) => `<span class="pill ${cls}">${esc(text)}</span>`;

let S;
const DEFAULT_HOME = ['upcoming', 'members', 'attendance', 'projects', 'tasks', 'docs', 'messages', 'map'];
const blankHub = () => ({ id: null, name: 'Hubkeeper', city: '', country: '', region: '', email: '', website: '', about: '', logo: '', theme: { ...THEMES[0] }, home: [...DEFAULT_HOME], memberCols: ['status', 'age', 'attendance', 'projects', 'toplink'] });
// phase: loading | out (signed out) | nohub (signed in, no hub yet) | pending | recovery (setting a new password) | in
const fresh = () => ({
  phase: 'loading', auth: false, admin: false, email: '', provider: '', declined: false, lead: null,
  hub: blankHub(), notif: { added: true, assigned: true, reminder: true },
  members: [], events: [], projects: [], folders: [], convs: [], hubDirectory: [], pending: [], approvedCount: 0,
  ui: { route: '', q: '', status: 'All', toplink: 'All', atype: 'All', aupto: '', rperiod: 'year', mperiod: 'fy', mfrom: '', mto: '', mkind: 'all', mcat: '', mq: '', wper: {}, wall: {}, folder: 'all', conv: '', cal: '', edit: false, drag: '' }
});
const H = () => S.hub.id;
/* Project leads see only these pages, and change only their own projects, meetings and folders */
const LEAD_PAGES = ['projects', 'project', 'calendar', 'documents'];
const mine = p => !S.lead || (p && S.lead.projects.includes(p.id || p));
const myEvent = e => !S.lead || (e && S.lead.projects.includes(e.project));
const myFolder = f => !S.lead || (f && f.project && S.lead.projects.includes(f.project));

/* ---------- Saving ---------- */
// Run a database write. Pages have already updated, so on failure say so and reload what's really saved.
// A change saved in the background. If it deleted something, the message offers Undo.
const isId = x => typeof x === 'string' && /^[0-9a-f-]{36}$/.test(x);
function save(fn, done) {
  return Promise.resolve().then(fn).then(r => {
    const undo = isId(r) ? r : isId(r?.trash) ? r.trash : null;
    if (undo) S.trash = undefined;
    if (done) toast(done, undo);
  }).catch(err => {
    console.error(err);
    reportProblem(`A change couldn’t be saved: ${err.message || err}`, err.stack || [err.code, err.details, err.hint].filter(Boolean).join(' · '));
    toast(`Couldn’t save that change (${err.message || 'connection problem'}). Showing what’s saved.`);
    return boot();
  });
}
const saveHub = patch => save(() => db.saveHub(H(), patch));
const saveMembers = list => list.length && save(() => db.upsertMembers(list, H()));

/* ---------- Time zones ---------- */
const BROWSER_TZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
const myTz = () => S.hub.timezone || BROWSER_TZ;
const ZONES = (() => { try { return Intl.supportedValuesOf('timeZone'); } catch { return []; } })();
const tzPlace = tz => tz.split('/').pop().replace(/_/g, ' ');
// One choice per distinct time zone, named after major cities (the full list has over 400)
const TZ_CHOICES = [
  ['Pacific/Apia', 'Apia'], ['Pacific/Honolulu', 'Honolulu'], ['America/Anchorage', 'Anchorage'],
  ['America/Los_Angeles', 'Los Angeles, Seattle, San Francisco'], ['America/Vancouver', 'Vancouver'], ['America/Phoenix', 'Phoenix'], ['America/Denver', 'Denver, Calgary'],
  ['America/Mexico_City', 'Mexico City'], ['America/Guatemala', 'Guatemala City, San Salvador, San José'], ['America/Chicago', 'Chicago, Houston, Winnipeg'],
  ['America/Bogota', 'Bogotá, Lima, Panama City'], ['America/New_York', 'New York, Toronto, Washington DC'], ['America/Havana', 'Havana'],
  ['America/Caracas', 'Caracas'], ['America/Santo_Domingo', 'Santo Domingo, San Juan'], ['America/La_Paz', 'La Paz, Manaus'], ['America/Halifax', 'Halifax'],
  ['America/Santiago', 'Santiago'], ['America/Asuncion', 'Asunción'], ['America/St_Johns', 'St. John’s'],
  ['America/Sao_Paulo', 'São Paulo, Rio de Janeiro'], ['America/Argentina/Buenos_Aires', 'Buenos Aires'], ['America/Montevideo', 'Montevideo'],
  ['Atlantic/Cape_Verde', 'Praia'], ['Atlantic/Azores', 'Azores'], ['Africa/Abidjan', 'Accra, Dakar, Abidjan'], ['UTC', 'UTC (no daylight saving)'],
  ['Europe/London', 'London, Dublin, Lisbon'], ['Africa/Casablanca', 'Casablanca'], ['Africa/Lagos', 'Lagos, Kinshasa, Algiers'],
  ['Europe/Paris', 'Paris, Berlin, Madrid, Rome, Amsterdam, Warsaw'], ['Africa/Johannesburg', 'Johannesburg, Harare, Lusaka'], ['Africa/Cairo', 'Cairo'],
  ['Europe/Athens', 'Athens, Helsinki, Kyiv, Bucharest'], ['Asia/Beirut', 'Beirut'], ['Asia/Jerusalem', 'Jerusalem, Tel Aviv'], ['Asia/Amman', 'Amman, Damascus'],
  ['Europe/Istanbul', 'Istanbul'], ['Europe/Moscow', 'Moscow, Minsk'], ['Asia/Riyadh', 'Riyadh, Doha, Kuwait City'], ['Africa/Nairobi', 'Nairobi, Addis Ababa, Kampala'],
  ['Asia/Baghdad', 'Baghdad'], ['Asia/Tehran', 'Tehran'], ['Asia/Dubai', 'Dubai, Abu Dhabi, Muscat'], ['Asia/Baku', 'Baku, Tbilisi, Yerevan'], ['Asia/Kabul', 'Kabul'],
  ['Asia/Karachi', 'Karachi, Islamabad, Lahore'], ['Asia/Tashkent', 'Tashkent, Almaty'], ['Asia/Kolkata', 'Delhi, Mumbai, Bengaluru, Colombo'], ['Asia/Kathmandu', 'Kathmandu'],
  ['Asia/Dhaka', 'Dhaka'], ['Asia/Yangon', 'Yangon'], ['Asia/Bangkok', 'Bangkok, Hanoi, Jakarta'], ['Asia/Shanghai', 'Beijing, Hong Kong, Taipei'],
  ['Asia/Singapore', 'Singapore, Kuala Lumpur, Manila'], ['Australia/Perth', 'Perth'], ['Asia/Tokyo', 'Tokyo, Seoul'], ['Australia/Darwin', 'Darwin'],
  ['Australia/Adelaide', 'Adelaide'], ['Australia/Brisbane', 'Brisbane'], ['Australia/Sydney', 'Sydney, Melbourne, Canberra'], ['Pacific/Port_Moresby', 'Port Moresby, Guam'],
  ['Pacific/Noumea', 'Nouméa, Honiara'], ['Pacific/Auckland', 'Auckland, Wellington'], ['Pacific/Fiji', 'Suva'], ['Pacific/Tongatapu', 'Nukuʻalofa']
].filter(([z]) => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return true; } catch { return false; } });
const utcLabel = (tz, d = new Date()) => { const m = tzOffset(d, tz), a = Math.abs(m); return `UTC${m < 0 ? '−' : '+'}${Math.floor(a / 60)}${a % 60 ? ':' + pad(a % 60) : ''}`; };
// Two time zones that keep the same clocks all year (checked through the year, so daylight-saving dates match too)
const sameClock = (a, b) => { const y = new Date().getFullYear(); for (let m = 0; m < 12; m++) for (const day of [1, 15]) { const d = new Date(Date.UTC(y, m, day, 12)); if (tzOffset(d, a) !== tzOffset(d, b)) return false; } return true; };
// The choice to show selected for a hub's time zone (its own zone added to the list if none matches)
function tzOptions(cur) {
  const list = TZ_CHOICES.map(([z, c]) => [z, c, tzOffset(new Date(), z)]);
  let pick = list.find(([z]) => z === cur)?.[0];
  if (!pick && cur) { try { pick = list.find(([z]) => sameClock(z, cur))?.[0]; } catch { /* unknown zone */ } }
  if (!pick && cur) { try { list.push([cur, tzPlace(cur), tzOffset(new Date(), cur)]); pick = cur; } catch { /* unknown zone */ } }
  list.sort((a, b) => a[2] - b[2] || a[1].localeCompare(b[1]));
  return opts(list.map(([z, c]) => [z, `${utcLabel(z)} · ${c}`]), pick);
}
// Minutes a time zone is ahead of UTC at a given moment
function tzOffset(d, tz) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(d).map(x => [x.type, +x.value]));
  return (Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) - Math.floor(d.getTime() / 60000) * 60000) / 60000;
}
// A date and clock time in one time zone, as a moment
function zoned(date, time, tz) {
  const guess = Date.parse(`${date}T${time.slice(0, 5)}:00Z`); if (isNaN(guess)) return null;
  let d = new Date(guess - tzOffset(new Date(guess), tz) * 60000);
  const again = tzOffset(d, tz); d = new Date(guess - again * 60000);
  return d;
}
const clockIn = (d, tz) => d.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit' }).replace(' AM', ' am').replace(' PM', ' pm');
const dayIn = (d, tz) => d.toLocaleDateString('en-CA', { timeZone: tz }); // YYYY-MM-DD
// "Wed 3:00 am–4:30 am in London", or '' when they share our time zone (or we don't know theirs)
function theirTime(date, start, end, tz, place) {
  const mine = myTz();
  if (!tz || !mine || !date || !start || !ZONES.length) return '';
  try {
    const a = zoned(date, start, mine), b = zoned(date, end || start, mine); if (!a) return '';
    if (tzOffset(a, tz) === tzOffset(a, mine)) return '';
    const other = dayIn(a, tz) !== date ? a.toLocaleDateString('en-GB', { timeZone: tz, weekday: 'short' }) + ' ' : '';
    return `${other}${clockIn(a, tz)}${end ? '–' + clockIn(b, tz) : ''} in ${place || tzPlace(tz)}`;
  } catch { return ''; }
}
const nowIn = tz => { try { return clockIn(new Date(), tz); } catch { return ''; } };
// Fill in the local-time tags in the event form as the date and times change
function hubTimes() {
  const date = $('#ef-date')?.value, start = $('#ef-start')?.value, end = $('#ef-end')?.value;
  document.querySelectorAll('.hubtz').forEach(el => { const t = theirTime(date, start, end, el.dataset.tz, el.dataset.place); el.textContent = t; el.hidden = !t; });
}

/* ---------- Home: greeting, cover photo, weather ---------- */
const hourThere = () => { try { return +new Intl.DateTimeFormat('en-US', { timeZone: myTz() || undefined, hour: 'numeric', hourCycle: 'h23' }).format(new Date()) % 24; } catch { return new Date().getHours(); } };
// Only a photo saved by Hubkeeper itself is used as a background
const coverUrl = c => /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(c || '') ? c : '';
// Resize a photo in the browser to at most 2800×1600, as a JPEG small enough to save (under about 1 MB)
function shrinkPhoto(file) {
  return new Promise((ok, no) => {
    const src = URL.createObjectURL(file), img = new Image();
    img.onerror = () => { URL.revokeObjectURL(src); no(new Error('unreadable')); };
    img.onload = () => {
      const k = Math.min(1, 2800 / img.naturalWidth, 1600 / img.naturalHeight), c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(src);
      let q = 0.9, url = c.toDataURL('image/jpeg', q);
      while (url.length > 1300000 && q > 0.5) { q -= 0.05; url = c.toDataURL('image/jpeg', q); }
      url.length > 1300000 ? no(new Error('too big')) : ok(url);
    };
    img.src = src;
  });
}
// Look up where the hub is from its city (once, and again when the city changes)
let placing = false;
function placeHub() {
  if (placing || !H() || !S.hub.city || S.hub.lat != null) return;
  placing = true;
  locate(S.hub.city, S.hub.country).then(p => {
    if (!p) return;
    Object.assign(S.hub, p); S.wx = null;
    db.saveHub(H(), p).catch(() => {}); // quietly, like the time zone
    if (!dlg.open) render();
  }).catch(err => console.warn('Location lookup:', err.message)).finally(() => { placing = false; });
}
// Today's date, local time and weather, each in its own small chip under the hub's name
function infoChips() {
  const h = S.hub, hr = hourThere(), now = new Date(), tz = myTz() || undefined;
  const chip = (icon, text, title = '') => `<span class="infochip"${title ? ` title="${esc(title)}"` : ''}>${svg(icon)}${esc(text)}</span>`;
  const d = wxData();
  return `<div class="infochips">${chip('calendar', now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz }))}${chip(hr >= 6 && hr < 18 ? 'sun' : 'moon', clockIn(now, tz) + (h.city ? ' in ' + h.city : ''))}${d ? chip('cloud', `${d.temp}, ${d.sky}`) + (d.next ? chip(d.next[0] === 'sunset' ? 'sunset' : 'sunrise', `${d.next[0] === 'sunset' ? 'Sunset' : 'Sunrise'} ${time12(d.next[1].slice(11, 16))}`) : '') + '<a class="wxcredit" href="https://open-meteo.com/" target="_blank" rel="noopener noreferrer">Weather: Open-Meteo</a>' : ''}</div>`;
}
// The weather where the hub is, fetched in the background (null until it arrives)
function wxData() {
  const h = S.hub; if (!h.city) return null;
  const key = `${h.lat},${h.lon}`, w = S.wx?.key === key ? S.wx : null;
  if (h.lat != null && (!w || (!w.busy && Date.now() - w.at > 20 * 60000))) {
    S.wx = { key, busy: true, at: Date.now(), data: w?.data };
    weather(h.lat, h.lon, h.country).then(data => { S.wx = { key, at: Date.now(), data }; })
      .catch(() => { S.wx = { key, at: Date.now(), data: null }; })
      .finally(() => { if (S.ui.route === 'home' && !dlg.open) render(); });
  }
  return w?.data || null;
}

/* ---------- Lookups ---------- */
const mem = id => S.members.find(m => m.id === id);
const proj = id => S.projects.find(p => p.id === id);
const evt = id => S.events.find(e => e.id === id);
const sorted = () => [...S.events].sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
const past = () => sorted().filter(e => e.date < today());
const upcoming = () => sorted().filter(e => e.date >= today());
const name = id => mem(id)?.name || 'Former member';
// Attendance rules: monthly meetings count for everyone; project meetings count for that project's team;
// showing up to any event always earns credit; excused absences never count.
function expected(e, id) {
  if (e.type === 'Monthly meeting') return true;
  if (e.type === 'Project meeting') { const p = e.project && proj(e.project); return p ? p.team.includes(id) : e.guests.includes(id); }
  return false;
}
const counts = (e, id) => { const v = e.att?.[id]; return v === 'present' || (v === 'absent' && expected(e, id)); };
function attStats(id, list = past()) {
  let p = 0, n = 0;
  list.forEach(e => { if (counts(e, id)) { n++; if (e.att[id] === 'present') p++; } });
  return { p, n, pct: n ? Math.round(p / n * 100) : null };
}
const rateCls = pct => pct === null ? '' : pct === 100 ? 'r100' : pct >= 75 ? 'r75' : pct >= 50 ? 'r50' : 'r0';
const meter = pct => pct === null ? '<span class="mute">No events yet</span>' : `<span class="meter ${rateCls(pct)}"><span class="track"><i style="width:${pct}%"></i></span><b>${pct}%</b></span>`;
function eventRate(e) {
  const v = Object.values(e.att || {}); const n = v.filter(x => x !== 'excused').length;
  return n ? Math.round(v.filter(x => x === 'present').length / n * 100) : 0;
}
const where = e => [e.location, e.meet ? 'Google Meet' : ''].filter(Boolean).join(' · ') || 'No location';
const meetHref = u => /^https?:\/\//i.test(u) ? u : 'https://' + u;
const hubName = id => S.hubDirectory.find(h => h.id === id)?.name || 'A hub that left';
const hubTz = id => S.hubDirectory.find(h => h.id === id)?.timezone || '';
// Replies from invited members and other guests (invited hubs are listed separately)
const tally = e => { const t = { yes: 0, maybe: 0, no: 0, none: 0 }; [...Object.values(e.resp || {}), ...guestEmails(e).map(x => e.xresp?.[x] || 'none')].forEach(r => t[r]++); return t; };
// The hub's own logo, or its initials; before any hub is signed in (welcome page, an admin without a hub), the Hubkeeper bee
const logo = (px = 36) => !S.hub.id && !S.hub.logo ? brandMark(px) : S.hub.logo
  ? `<img class="logo" src="${esc(S.hub.logo)}" alt="${esc(S.hub.name)} logo" style="width:${px}px;height:${px}px">`
  : `<span class="logo" style="width:${px}px;height:${px}px;font-size:${px * .38}px" aria-hidden="true">${esc(ini(S.hub.name))}</span>`;
const av = (id, cls = '') => `<span class="av ${cls}" aria-hidden="true">${esc(ini(name(id)))}</span>`;
const dateBox = s => `<span class="date"><b>${parse(s).getDate()}</b><small>${parse(s).toLocaleDateString(undefined, { month: 'short' })}</small></span>`;

/* ---------- Theme ---------- */
function lum(hex) {
  const n = parseInt(hex.slice(1), 16); const c = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
  return .2126 * c[0] + .7152 * c[1] + .0722 * c[2];
}
/* Light or dark mode: follows the device until someone picks one with the sun/moon button (remembered on this device) */
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => (localStorage.getItem('hk.mode') || (darkQuery.matches ? 'dark' : 'light')) === 'dark';
function applyMode() { const m = localStorage.getItem('hk.mode'); if (m) document.documentElement.dataset.theme = m; else delete document.documentElement.dataset.theme; }
applyMode();
darkQuery.addEventListener('change', () => { if (!localStorage.getItem('hk.mode') && S.auth) render(); });
function applyTheme() {
  const t = S.hub.theme, r = document.documentElement.style;
  r.setProperty('--side', t.side); r.setProperty('--accent', t.accent);
  r.setProperty('--side-ink', lum(t.side) > .4 ? '#0b0d14' : '#ffffff');
  r.setProperty('--accent-ink', lum(t.accent) > .4 ? '#0b0d14' : '#ffffff');
}

/* ---------- Shell ---------- */
const PUBLIC = ['welcome', 'login', 'register', 'submitted', 'reset', 'loading', 'lead', 'leadoff', 'notlead'];
const HIST = []; let goingBack = false; // pages visited, for the Back button
function route() {
  let h = location.hash.slice(1);
  // A file shared with an event's guests: opens for anyone with the link, signed in or not
  if (/^file-[0-9a-f]{64}$/.test(h)) { S.ui.route = h; render(); openShared(h.slice(5)); return; }
  const P = S.phase;
  if (P === 'loading') h = 'loading';
  else if (P === 'out') { if (!['welcome', 'login', 'register', 'lead'].includes(h.split('-')[0]) || (h.includes('-') && !h.startsWith('lead-'))) h = 'welcome'; }
  else if (P === 'leadoff') h = 'leadoff';
  else if (P === 'notlead') h = 'notlead';
  else if (P === 'nohub') h = 'register';
  else if (P === 'pending') h = 'submitted';
  else if (P === 'recovery') h = 'reset';
  else {
    if (!h || PUBLIC.includes(h)) h = S.lead ? 'projects' : 'home';
    if (S.lead && !LEAD_PAGES.includes(h.split('-')[0])) h = 'projects';
    if (S.lead && location.hash.slice(1) !== h) history.replaceState(null, '', '#' + h); // the address bar shows where they are
    if (!H() && !['admin', 'messages'].includes(h)) h = 'admin'; // a global admin without a hub of their own
  }
  if (h === 'admin' && !S.admin) h = 'home';
  const changed = S.ui.route !== h, prev = S.ui.route;
  if (changed && S.auth && prev && !PUBLIC.includes(prev) && !PUBLIC.includes(h) && !goingBack) { HIST.push(prev); if (HIST.length > 50) HIST.shift(); }
  goingBack = false;
  if (S.ui.route !== h) S.ui.wjust = '';
  S.ui.route = h;
  document.body.classList.remove('menu');
  render();
  if (changed) { $('#wrap').scrollTop = 0; window.scrollTo(0, 0); }
}
/* ---------- Unread messages ----------
   Counted per conversation (db.loadConversations). Shown in the menu, on the phone's menu button, in the
   browser tab's title and icon, and as a notice when a message arrives while you're on another page.
   A conversation is only marked read while it's on screen in a tab you're looking at. */
const unreadTotal = () => S.convs.reduce((a, c) => a + (c.unread || 0), 0);
const countLabel = n => n > 99 ? '99+' : String(n);
let iconImg = null, iconShown = -1;
function tabBadge() {
  const n = S.auth ? unreadTotal() : 0;
  const t = `${TITLES[S.ui.route.split('-')[0]] && S.auth ? TITLES[S.ui.route.split('-')[0]] + ' · ' : ''}Hubkeeper`;
  document.title = n ? `(${countLabel(n)}) ${t}` : t;
  if (n === iconShown) return; iconShown = n;
  const links = document.querySelectorAll('link[rel=icon]');
  if (!n) { links.forEach(l => { if (l.dataset.orig) l.href = l.dataset.orig; }); return; }
  const draw = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
    g.drawImage(iconImg, 0, 0, 64, 64); g.beginPath(); g.arc(48, 16, 15, 0, 7); g.fillStyle = '#d92d20'; g.fill(); g.lineWidth = 4; g.strokeStyle = '#fff'; g.stroke();
    const url = c.toDataURL('image/png'); links.forEach(l => { l.dataset.orig ??= l.getAttribute('href'); l.href = url; }); };
  if (iconImg?.complete) draw(); else { iconImg = new Image(); iconImg.onload = draw; iconImg.src = '/favicon-32.png?v=2'; }
}
const lookingAt = id => S.ui.route === 'messages' && document.visibilityState === 'visible' && (S.ui.conv || S.convs[0]?.id) === id;
// A live update: reload the conversations, and say so if someone else wrote and it isn't on screen
async function newMessage(row) {
  const before = unreadTotal();
  await refreshConvs(); render();
  const c = row && S.convs.find(x => x.id === row.conversation_id);
  if (c && row.sender_hub_id !== H() && !lookingAt(c.id) && unreadTotal() > before)
    toast(`New message ${c.kind === 'channel' ? 'in All hubs' : `from ${c.name}`}`, null, { label: 'Open', act: 'conv', id: c.id, go: 'messages' });
}

function side() {
  const r = S.ui.route.split('-')[0];
  const active = k => r === k || (k === 'members' && r === 'member') || (k === 'projects' && r === 'project');
  const unread = unreadTotal();
  return `<div class="brand">${logo(38)}<div><b>${esc(S.hub.name)} ${flag(S.hub.country)}</b><small>${S.lead ? `Project lead · ${esc(name(S.lead.memberId))}` : esc([S.hub.city, S.hub.country].filter(Boolean).join(', '))}</small></div></div>
  <nav>${(S.lead ? NAV.filter(([k]) => LEAD_PAGES.includes(k)) : H() ? NAV : NAV.filter(([k]) => k === 'messages')).map(([k, l]) => `<a href="#${k}" class="${active(k) ? 'on' : ''}"${active(k) ? ' aria-current="page"' : ''}>${svg(k)}<span>${l}</span>${k === 'messages' && unread ? `<i aria-label="${unread} unread">${countLabel(unread)}</i>` : ''}</a>`).join('')}</nav>
  <div class="grow"></div>
  ${S.admin ? `<a href="#admin" class="${r === 'admin' ? 'on' : ''}">${svg('admin')}<span>Global admin</span>${S.pending.length ? `<i>${S.pending.length}</i>` : ''}</a>` : ''}
  <button class="navbtn" data-act="signout">${svg('out')}<span>Sign out</span></button>`;
}
const TITLES = { home: 'Home', members: 'Members', member: 'Member profile', attendance: 'Attendance', reports: 'Reports', projects: 'Projects', project: 'Project', calendar: 'Calendar', documents: 'Documents', money: 'Finances', messages: 'Messages', account: 'Account', admin: 'Global admin' };
// The conversation on screen is read: done before drawing, so the menu's count is already right
function markOpenRead() {
  if (S.ui.route !== 'messages' || document.visibilityState !== 'visible') return;
  const c = S.convs.find(x => x.id === S.ui.conv) || S.convs[0];
  if (c?.unread) { c.unread = 0; if (H()) db.markRead(c.id, H()).catch(console.error); }
}
/* ---------- Finances ----------
   Bookkeeping for the hub: income and expenses, a profit and loss statement for any period, and a
   spreadsheet to send to a fiscal sponsor or use for a tax return. Only the hub's own account sees it:
   project leads don't get the page, and the database doesn't let them (or global admins) read it. */
const MONEY_CATS = {
  in: ['Donations', 'Grants', 'Sponsorships', 'Fundraising events', 'Ticket sales', 'Membership fees', 'Interest', 'Other income'],
  out: ['Events and venues', 'Food and drinks', 'Website and software', 'Fiscal sponsor fees', 'Bank and payment fees', 'Printing and supplies',
    'Marketing', 'Travel', 'Gifts and awards', 'Project costs', 'Other expenses']
};
const KIND = { in: 'Income', out: 'Expense' };
const MONTHS = [...Array(12)].map((_, i) => new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'long' }));
const moneySet = () => ({ currency: S.moneySet?.currency || homeCurrency(), yearStart: S.moneySet?.yearStart || 1,
  opening: S.moneySet?.opening ?? null, openingDate: S.moneySet?.openingDate || '', categories: S.moneySet?.categories || null,
  ...(S.moneyWins ? { dismissed: S.moneySet?.dismissed || [] } : {}),
  ...(S.moneyBudgets ? { budgets: S.moneySet?.budgets || {}, quarterEmail: S.moneySet?.quarterEmail ?? true } : {}) });
/* Project budgets: optional, set by the hub's main login, compared with the project's expenses in Finances.
   Stored with the finance settings, so project leads never see them. */
const budgetsOn = () => !S.lead && S.moneyBudgets && S.money;
function projectMoney(pid) {
  const es = (S.money || []).filter(e => e.project === pid), b = moneySet().budgets?.[pid];
  return { budget: b == null ? null : +b, spent: total(es.filter(e => e.kind === 'out')), income: total(es.filter(e => e.kind === 'in')), n: es.length };
}
function budgetPanel(p) {
  if (!budgetsOn()) return '';
  const { budget, spent, income, n } = projectMoney(p.id);
  if (budget === null && !n) return `<section class="panel" id="budget"><h2>Budget</h2><p class="mute">No budget set.</p>
    <button class="btn ghost sm" data-act="budgetForm" data-id="${p.id}">${svg('plus')}Add a budget</button><p class="note">Optional. Only your hub’s main login sees budgets and spending; project leads don’t.</p></section>`;
  const pct = budget ? Math.round(spent / budget * 100) : 0, over = budget !== null && spent > budget;
  return `<section class="panel" id="budget"><h2>Budget</h2>
    ${budget !== null ? `<div class="budgetline"><b>${cash(spent)}</b><span class="mute">spent of ${cash(budget)}</span></div>
      <div class="track${over ? ' over' : ''}" role="img" aria-label="${pct}% of the budget spent"><i style="width:${Math.min(pct, 100)}%"></i></div>
      <p class="note">${over ? `<b class="neg">${cash(spent - budget)} over budget</b>` : `${cash(budget - spent)} left (${pct}% spent)`}</p>`
      : `<p>${cash(spent)} spent. <span class="mute">No budget set.</span></p>`}
    ${income ? `<p class="note">${cash(income)} income recorded for this project.</p>` : ''}
    <div class="bar" style="margin:8px 0 0"><button class="btn ghost sm" data-act="budgetForm" data-id="${p.id}">${budget === null ? `${svg('plus')}Add a budget` : 'Change budget'}</button>
      ${n ? `<button class="linkbtn" data-act="projMoney" data-id="${p.id}">See in Finances</button>` : ''}</div>
    <p class="note">From expenses linked to this project in Finances. Only your hub’s main login sees this.</p></section>`;
}
// Finances page: each project's budget against what it has spent, over the project's whole life
function projectsMoney() {
  if (!budgetsOn()) return '';
  const rows = S.projects.map(p => ({ p, ...projectMoney(p.id) })).filter(x => x.budget !== null || x.n)
    .sort((a, b) => (a.p.status === 'Completed') - (b.p.status === 'Completed') || a.p.name.localeCompare(b.p.name));
  if (!rows.length) return '';
  return `<section class="panel" id="projmoney"><h2>Projects</h2><p class="note">All time, from income and expenses linked to each project. Add or change a budget on the project’s page.</p>
    <div class="tablewrap"><table class="stack mtable"><thead><tr><th>Project</th><th class="num">Budget</th><th class="num">Spent</th><th class="num">Left</th><th class="num">Income</th></tr></thead><tbody>
    ${rows.map(x => `<tr><td><a href="#project-${x.p.id}">${esc(x.p.name)}</a>${x.p.status === 'Completed' ? ' <small class="mute">Completed</small>' : ''}</td>
      <td class="num" data-label="Budget">${x.budget === null ? '<span class="mute">–</span>' : cash(x.budget)}</td><td class="num" data-label="Spent">${cash(x.spent)}</td>
      <td class="num${x.budget !== null && x.spent > x.budget ? ' neg' : ''}" data-label="Left">${x.budget === null ? '<span class="mute">–</span>' : cash(x.budget - x.spent)}</td>
      <td class="num pos" data-label="Income">${x.income ? cash(x.income) : '<span class="mute">–</span>'}</td></tr>`).join('')}</tbody></table></div></section>`;
}
function budgetForm(pid) {
  const p = proj(pid), b = moneySet().budgets[pid];
  open(`Budget for ${p.name}`, `<label>Budget (${esc(moneySet().currency)})<input name="budget" id="bf-amount" type="number" inputmode="decimal" step="0.01" min="0" max="999999999999" value="${b == null ? '' : (+b).toFixed(2)}" placeholder="Leave empty for no budget"></label>
    <p class="note">What the hub plans to spend on this project. Expenses in Finances linked to the project count against it. Only your hub’s main login sees it.</p>`,
  { ok: 'Save budget', cb: fd => {
    const raw = String(fd.get('budget') || '').trim(), v = raw === '' ? null : Math.round(parseFloat(raw.replace(',', '.')) * 100) / 100;
    if (v !== null && !(v >= 0)) { toast('The budget should be a number.'); return false; }
    const budgets = { ...moneySet().budgets }; if (v === null) delete budgets[pid]; else budgets[pid] = v;
    S.moneySet = { ...moneySet(), budgets }; render();
    save(() => db.saveMoneySettings(S.moneySet, H()), v === null ? 'Budget removed' : 'Budget saved');
  } });
}
/* Money raised in project wins, suggested as income. A win counts once it has an income entry linked to it
   or the hub marked it "Not hub income". Only the hub's main login sees any of this. */
const winRaised = w => (w.figures || []).filter(f => f.k === 'money' && +f.n > 0);
function winsToRecord() {
  if (!S.moneyWins || !S.money) return [];
  const linked = new Set(S.money.map(e => e.win).filter(Boolean)), no = new Set(moneySet().dismissed), cur = moneySet().currency;
  return S.projects.flatMap(p => (p.wins || []).filter(w => winRaised(w).length && !linked.has(w.id) && !no.has(w.id)).map(w => {
    const figs = winRaised(w), mine = figs.filter(f => (f.cur || cur) === cur);
    return { w, p, amount: mine.reduce((a, f) => a + +f.n, 0), other: figs.filter(f => (f.cur || cur) !== cur) };
  })).sort((a, b) => b.w.date.localeCompare(a.w.date));
}
// A likely income category from what the win says
function winCategory(w) {
  const t = `${w.title} ${w.details || ''}`, cats = moneyCats('in'), has = c => cats.includes(c) && c;
  return (/grant/i.test(t) && has('Grants')) || (/sponsor/i.test(t) && has('Sponsorships')) || (/ticket/i.test(t) && has('Ticket sales'))
    || (/fundrais|gala|auction|raffle|bake sale/i.test(t) && has('Fundraising events')) || has('Donations') || cats[0];
}
const winEntry = (w, p, amount) => ({ kind: 'in', date: w.date, amount, category: winCategory(w), desc: w.title.slice(0, 300), party: '', ref: '',
  project: p.id, notes: `Money raised, from the project win “${w.title}” in ${p.name}.`.slice(0, 3000), win: w.id });
function winsPanel() {
  const list = winsToRecord();
  if (!list.length) return '';
  const all = S.ui.wfinAll, shown = all ? list : list.slice(0, 4);
  return `<section class="panel noprint" id="winmoney"><h2>Money raised in project wins <small class="mute">${list.length} to check</small></h2>
    <p class="note">Wins recorded on projects with money raised that isn’t in Finances yet. Add the ones the hub received as income. If the money went somewhere else, like a partner charity, mark it “Not hub income”.</p>
    <ul class="winmoney">${shown.map(({ w, p, amount, other }) => `<li><span class="winmark">${svg('star')}</span><div class="grow"><b>${esc(w.title)}</b>
      <small class="mute">${esc(p.name)} · ${fmt(w.date)}</small></div>
      <span class="num pos">${amount ? cash(amount) : ''}${other.map(f => `<small class="mute">${esc(money(f.n, f.cur))}</small>`).join('')}</span>
      <span class="acts"><button class="btn sm" data-act="winIncome" data-w="${w.id}">Add as income</button><button class="btn ghost sm" data-act="winNotIncome" data-w="${w.id}">Not hub income</button></span></li>`).join('')}</ul>
    ${list.length > 4 ? `<button class="linkbtn" data-act="winFinAll">${all ? 'Show fewer' : `Show all ${list.length}`}</button>` : ''}</section>`;
}
// The hub's categories for income or expenses, plus any still used by an entry
function moneyCats(kind) {
  const own = moneySet().categories?.[kind];
  return [...new Set([...(own?.length ? own : MONEY_CATS[kind]), ...(S.money || []).filter(e => e.kind === kind).map(e => e.category)])];
}
// Amounts always show cents (or whatever the currency uses), so columns line up
const cash = (n, sign = false) => { const c = moneySet().currency;
  let t; try { t = Math.abs(n).toLocaleString(undefined, { style: 'currency', currency: c }); } catch { t = `${Math.abs(n).toFixed(2)} ${c}`; }
  return n < 0 ? '−' + t : sign && n > 0 ? '+' + t : t; };
const cents = n => Math.round(n * 100); // add up in cents, so 0.1 + 0.2 is 0.30
const total = list => list.reduce((a, e) => a + cents(e.amount), 0) / 100;

// Periods follow the hub's financial year
const MPERIODS = () => {
  const cal = moneySet().yearStart === 1;
  return [['fy', cal ? 'This year' : 'This financial year'], ['lastfy', cal ? 'Last year' : 'Last financial year'], ['q', 'This quarter'], ['lastq', 'Last quarter'],
    ['m', 'This month'], ['lastm', 'Last month'], ['all', 'All time'], ['custom', 'Choose dates…']];
};
function moneyRange(k) {
  const ys = moneySet().yearStart, t = today(), y = +t.slice(0, 4), m = +t.slice(5, 7);
  const d = (yy, mm, dd = 1) => iso(new Date(yy, mm - 1, dd));
  const end = (yy, mm) => d(yy, mm + 1, 0); // the last day of a month
  const fyY = m >= ys ? y : y - 1; // the year this financial year started in
  const fyLabel = yy => ys === 1 ? String(yy) : `${MONTHS[ys - 1].slice(0, 3)} ${yy} – ${MONTHS[(ys + 10) % 12].slice(0, 3)} ${yy + 1}`;
  if (k === 'fy' || k === 'lastfy') { const s = k === 'fy' ? fyY : fyY - 1; return { from: d(s, ys), to: d(s + 1, ys, 0), label: ys === 1 ? '' : fyLabel(s) }; }
  if (k === 'q' || k === 'lastq') {
    let qs = ys + 3 * Math.floor(((m - ys + 12) % 12) / 3), qy = y; // the month this financial quarter starts
    if (qs > 12) qs -= 12; if (qs > m) qy--;
    if (k === 'lastq') { qs -= 3; if (qs < 1) { qs += 12; qy--; } }
    return { from: d(qy, qs), to: d(qy, qs + 3, 0) };
  }
  if (k === 'm') return { from: d(y, m), to: end(y, m) };
  if (k === 'lastm') return { from: d(y, m - 1), to: d(y, m, 0) };
  if (k === 'custom') { const f = S.ui.mfrom || d(fyY, ys), to = S.ui.mto || t; return f <= to ? { from: f, to } : { from: to, to: f }; }
  const ds = (S.money || []).map(e => e.date).sort();
  return { from: ds[0] || t, to: ds.length && ds[ds.length - 1] > t ? ds[ds.length - 1] : t, all: true };
}
const periodText = r => r.all ? 'All time' : `${fmt(r.from)} to ${fmt(r.to)}`;
function moneyData(r) {
  const list = S.money.filter(e => e.date >= r.from && e.date <= r.to);
  const inc = list.filter(e => e.kind === 'in'), exp = list.filter(e => e.kind === 'out');
  const byCat = l => [...l.reduce((m, e) => m.set(e.category, (m.get(e.category) || 0) + cents(e.amount)), new Map())].map(([c, v]) => [c, v / 100]).sort((a, b) => b[1] - a[1]);
  const st = moneySet();
  // The bank balance at the end of the period, from the opening balance onwards
  const balance = st.opening === null || !st.openingDate || r.to < st.openingDate ? null
    : (cents(st.opening) + S.money.filter(e => e.date >= st.openingDate && e.date <= r.to).reduce((a, e) => a + (e.kind === 'in' ? 1 : -1) * cents(e.amount), 0)) / 100;
  // Month by month (most recent 24 at most)
  const ms = []; for (let c = r.from.slice(0, 7), last = [r.to, today()].sort()[0].slice(0, 7); c <= last && ms.length < 400; c = iso(new Date(+c.slice(0, 4), +c.slice(5, 7), 1)).slice(0, 7)) ms.push(c);
  const months = ms.map(mo => { const l = list.filter(e => e.date.startsWith(mo)); const i = total(l.filter(e => e.kind === 'in')), o = total(l.filter(e => e.kind === 'out')); return { mo, i, o, net: (cents(i) - cents(o)) / 100 }; });
  const ti = total(inc), to = total(exp);
  return { list, inc, exp, ti, to, net: (cents(ti) - cents(to)) / 100, incCats: byCat(inc), expCats: byCat(exp), balance, months };
}

function moneyView() {
  if (S.money === null) return `<section class="panel"><h2>Finances</h2><p>Finances need a database update before they can be used.</p>
    <p class="note">In Supabase, open the SQL editor and run <code>supabase/migrations/20270105000000_finances.sql</code>, then reload this page.</p></section>`;
  const k = S.ui.mperiod, r = moneyRange(k), D = moneyData(r), st = moneySet(), label = MPERIODS().find(x => x[0] === k)[1];
  const nolist = !S.money.length;
  const plRows = (cats, t, kind) => `${cats.map(([c, v]) => `<tr><td>${esc(c)}</td><td class="num">${cash(v)}</td><td class="num mute">${t ? Math.round(v / t * 100) + '%' : ''}</td></tr>`).join('')
    || `<tr><td colspan="3" class="mute">No ${kind} in this period.</td></tr>`}`;
  return `<div class="bar noprint">
    <select aria-label="Period" id="mperiod" data-input="mperiod">${opts(MPERIODS(), k)}</select>
    ${k === 'custom' ? `<input type="date" aria-label="From" id="mfrom" value="${esc(r.from)}" data-change="mrange"><span class="mute">to</span><input type="date" aria-label="To" id="mto" value="${esc(r.to)}" data-change="mrange">` : ''}
    <span class="grow"></span>
    <button class="btn" data-act="moneyForm" data-kind="in">${svg('plus')}Add income</button>
    <button class="btn" data-act="moneyForm" data-kind="out">${svg('plus')}Add expense</button>
    <button class="btn ghost" data-act="importStart" data-kind="money">${svg('upload')}Import</button>
    <button class="btn ghost" data-act="exportMoney" ${nolist ? 'disabled' : ''}>${svg('download')}Download</button>
    <button class="btn ghost" data-act="printReport" ${nolist ? 'disabled' : ''} title="Print, or save as a PDF from the print window">${svg('documents')}Print</button>
    <button class="icon" data-act="moneySettings" aria-label="Finance settings" title="Settings: currency, financial year, opening balance, categories">${svg('gear')}</button></div>
  <div class="printhead"><b>${esc(S.hub.name)}</b> · Profit and loss · ${esc(label)}${r.label ? ' ' + esc(r.label) : ''} (${esc(periodText(r))}) · Amounts in ${esc(st.currency)} · Made with Hubkeeper on ${fmt(today())}</div>
  ${nolist ? `<section class="panel moneyintro"><h2>Keep your hub’s books here</h2>
    <p>Record money coming in (donations, grants, sponsorships) and going out (events, food, website, fiscal sponsor fees). Attach a photo or PDF of each receipt.
    Hubkeeper adds it all up into a profit and loss statement for any period, ready to download for your fiscal sponsor or tax return.</p>
    <p>Already keep a spreadsheet? <button class="linkbtn" data-act="importStart" data-kind="money">Import it</button> (Excel, Google Sheets or CSV).</p>
    <p class="note">Only your hub’s main login sees Finances. Project leads don’t, and neither do Hubkeeper’s administrators.
    ${S.moneySet ? '' : `Amounts are in ${esc(st.currency)}; you can change that in <button class="linkbtn" data-act="moneySettings">settings</button>, along with when your financial year starts.`}</p></section>` : ''}
  <p class="note noprint" style="margin:-6px 0 14px">${esc(periodText(r))}${r.label ? ` (financial year ${esc(r.label)})` : ''}. Amounts in ${esc(st.currency)}.</p>
  ${winsPanel()}
  <div class="tiles">
    <div class="tile"><span>Income</span><b class="pos">${cash(D.ti)}</b><small class="mute">${D.inc.length} entr${D.inc.length === 1 ? 'y' : 'ies'}</small></div>
    <div class="tile"><span>Expenses</span><b>${cash(D.to)}</b><small class="mute">${D.exp.length} entr${D.exp.length === 1 ? 'y' : 'ies'}</small></div>
    <div class="tile"><span>${D.net < 0 ? 'Deficit' : 'Surplus'}</span><b class="${D.net < 0 ? 'neg' : 'pos'}">${cash(D.net)}</b><small class="mute">income minus expenses</small></div>
    <div class="tile"><span>Bank balance</span>${D.balance === null ? `<b>—</b><small class="mute noprint">${st.opening === null ? `<button class="linkbtn" data-act="moneySettings">Add an opening balance</button> to see it` : `starts ${fmt(st.openingDate)}`}</small>`
      : `<b class="${D.balance < 0 ? 'neg' : ''}">${cash(D.balance)}</b><small class="mute">on ${fmt(r.to < today() ? r.to : today())}</small>`}</div>
  </div>
  <div class="rgrid">
    <section class="panel" id="pl"><h2>Profit and loss</h2><p class="note">${esc(periodText(r))}</p>
      <table class="pl"><thead><tr><th>Income</th><th class="num">Amount</th><th class="num"><span class="sr">Share</span></th></tr></thead><tbody>${plRows(D.incCats, D.ti, 'income')}</tbody>
        <tbody><tr class="sum"><td>Total income</td><td class="num">${cash(D.ti)}</td><td></td></tr></tbody>
        <thead><tr><th>Expenses</th><th></th><th></th></tr></thead><tbody>${plRows(D.expCats, D.to, 'expenses')}</tbody>
        <tbody><tr class="sum"><td>Total expenses</td><td class="num">${cash(D.to)}</td><td></td></tr>
        <tr class="net"><td>${D.net < 0 ? 'Deficit' : 'Surplus'} (income minus expenses)</td><td class="num ${D.net < 0 ? 'neg' : ''}">${cash(D.net)}</td><td></td></tr></tbody></table></section>
    <section class="panel" id="bymonth"><h2>Month by month</h2><p class="note">Months with something recorded${D.months.filter(x => x.i || x.o).length > 24 ? ' (the most recent 24; the download has them all)' : ''}.</p>
      <div class="tablewrap"><table class="mmonths"><thead><tr><th>Month</th><th class="num">Income</th><th class="num">Expenses</th><th class="num">Difference</th></tr></thead>
      <tbody>${D.months.filter(x => x.i || x.o).slice(-24).reverse().map(x => `<tr><td>${fmt(x.mo + '-01', { month: 'short', year: 'numeric' })}</td><td class="num">${x.i ? cash(x.i) : '<span class="mute">–</span>'}</td><td class="num">${x.o ? cash(x.o) : '<span class="mute">–</span>'}</td><td class="num ${x.net < 0 ? 'neg' : ''}">${cash(x.net, true)}</td></tr>`).join('') || '<tr><td colspan="4" class="mute">Nothing recorded in this period.</td></tr>'}</tbody></table></div></section>
  </div>
  ${projectsMoney()}
  ${moneyList(D)}`;
};

function moneyList(D) {
  const kf = S.ui.mkind, cf = S.ui.mcat, q = plain(S.ui.mq || '');
  let list = D.list.filter(e => (kf === 'all' || (kf === 'noreceipt' ? e.kind === 'out' && !e.receipt?.ok : e.kind === kf)) && (!cf || e.category === cf)
    && (!q || plain([e.desc, e.party, e.category, e.ref, e.notes, proj(e.project)?.name].join(' ')).includes(q)));
  const noRec = D.exp.filter(e => !e.receipt?.ok).length;
  const shown = list.slice(0, 300);
  const cats = [...new Set(D.list.map(e => e.category))].sort();
  return `<section class="panel" id="moneylist"><h2>Income and expenses <small class="mute">${list.length} in this period</small></h2>
    <div class="bar noprint" style="margin:8px 0 10px">
      <select aria-label="Show" id="mkind" data-input="mkind">${opts([['all', 'Everything'], ['in', 'Income'], ['out', 'Expenses'], ['noreceipt', `Expenses without a receipt (${noRec})`]], kf)}</select>
      <select aria-label="Category" id="mcat" data-input="mcat">${opts([['', 'All categories'], ...cats.map(c => [c, c])], cats.includes(cf) ? cf : '')}</select>
      <input type="search" id="mq" placeholder="Search" aria-label="Search income and expenses" value="${esc(S.ui.mq || '')}" data-input="mq"></div>
    ${list.length ? `<div class="tablewrap"><table class="stack mtable"><thead><tr><th>Date</th><th>Description</th><th>Category</th><th>Project</th><th><span class="sr">Receipt</span></th><th class="num">Amount</th></tr></thead><tbody>
      ${shown.map(e => `<tr id="money-${e.id}"${S.ui.flash === e.id ? ' class="flash"' : ''}><td class="nowrap">${fmt(e.date)}</td>
        <td><button class="linkbtn" data-act="moneyForm" data-id="${e.id}">${esc(e.desc)}</button>${e.party || e.ref ? `<small class="mute">${esc([e.party, e.ref && '#' + e.ref.replace(/^#/, '')].filter(Boolean).join(' · '))}</small>` : ''}</td>
        <td>${esc(e.category)}</td><td>${e.project ? esc(proj(e.project)?.name || '') : ''}</td>
        <td class="rcpt">${e.receipt?.ok ? `<button class="icon" data-act="openReceipt" data-id="${e.id}" aria-label="Open the receipt for ${esc(e.desc)}" title="Receipt: ${esc(e.receipt.name)}">${svg('receipt')}</button>`
          : e.kind === 'out' ? `<button class="icon faint" data-act="pickReceipt" data-id="${e.id}" aria-label="Attach a receipt to ${esc(e.desc)}" title="No receipt yet: attach one">${svg('clip')}</button>` : ''}</td>
        <td class="num ${e.kind === 'in' ? 'pos' : ''}">${cash(e.kind === 'in' ? e.amount : -e.amount)}</td></tr>`).join('')}
      </tbody>${kf !== 'all' || cf || q ? `<tfoot><tr><td colspan="5">Total shown</td><td class="num">${cash((cents(total(list.filter(e => e.kind === 'in'))) - cents(total(list.filter(e => e.kind === 'out')))) / 100, true)}</td></tr></tfoot>` : ''}</table></div>
      ${list.length > shown.length ? `<p class="note">Showing the first ${shown.length}. Narrow it down with the filters, or download them all.</p>` : ''}`
    : `<p class="mute">${S.money.length ? 'Nothing matches in this period.' : 'Nothing recorded yet.'}</p>`}</section>`;
}

function moneyForm(d) {
  const e = S.money.find(x => x.id === d.id) || { kind: d.kind || 'out', date: today(), amount: '', category: '', desc: '', party: '', ref: '', project: '', notes: '', receipt: null, ...d.prefill };
  const catOpts = kind => opts([...moneyCats(kind).map(c => [c, c]), ['__new', 'New category…']], e.category || moneyCats(kind)[0]);
  open(e.id ? `Edit ${KIND[e.kind].toLowerCase()}` : `Add ${KIND[e.kind].toLowerCase()}`, `<div class="fields">
    <fieldset class="full kindpick"><legend class="sr">Type</legend>${['in', 'out'].map(k => `<label class="kchip${e.kind === k ? ' on' : ''}"><input type="radio" name="kind" value="${k}"${e.kind === k ? ' checked' : ''} data-change="moneyKind">${k === 'in' ? 'Income (money in)' : 'Expense (money out)'}</label>`).join('')}</fieldset>
    <label>Date<input type="date" id="mf-date" name="date" value="${esc(e.date)}" required></label>
    <label>Amount (${esc(moneySet().currency)})<input id="mf-amount" name="amount" type="number" inputmode="decimal" step="0.01" min="0.01" max="999999999999" value="${e.amount === '' ? '' : e.amount.toFixed(2)}" required placeholder="0.00"></label>
    <label class="full">Description<input id="mf-desc" name="desc" value="${esc(e.desc)}" maxlength="300" required placeholder="${e.kind === 'in' ? 'e.g. Donation from the spring fundraiser' : 'e.g. Pizza for the March monthly meeting'}"></label>
    <label>Category<select id="mf-cat" name="category" data-change="moneyCat">${catOpts(e.kind)}</select></label>
    <label id="mf-newcat" hidden>New category<input name="newcat" maxlength="80" placeholder="e.g. Volunteer thank-yous"></label>
    <label><span id="mf-partyl">${e.kind === 'in' ? 'Received from' : 'Paid to'}</span><input id="mf-party" name="party" value="${esc(e.party)}" maxlength="200"></label>
    <label>Reference<input id="mf-ref" name="ref" value="${esc(e.ref)}" maxlength="100" placeholder="Invoice, cheque or transfer number"></label>
    <label>Project<select id="mf-proj" name="project">${opts([['', 'None'], ...S.projects.map(p => [p.id, p.name])], e.project)}</select></label>
    <div class="full rcptfield"><span class="lbl">Receipt</span>${e.receipt?.ok ? `<span class="rcptnow">${svg('receipt')}<button type="button" class="linkbtn" data-act="openReceipt" data-id="${e.id}">${esc(e.receipt.name)}</button>
      <small class="mute">${size(e.receipt.size)}</small><button type="button" class="btn ghost sm" data-act="removeReceipt" data-id="${e.id}">Remove</button></span>
      <label class="sm mute">Replace it<input type="file" name="receipt" accept="image/*,application/pdf"></label>`
      : `<input type="file" name="receipt" id="mf-receipt" accept="image/*,application/pdf" aria-label="Receipt"><small class="mute">A photo or PDF, up to 50 MB.</small>`}</div>
    <label class="full">Notes<textarea id="mf-notes" name="notes" maxlength="3000">${esc(e.notes)}</textarea></label>
    ${e.win && !e.id ? `<p class="note full">From a project win. Check the date is when the money arrived, and the amount is what the hub received.</p>` : ''}</div>`,
  { ok: e.id ? 'Save' : `Add ${KIND[e.kind].toLowerCase()}`,
    left: e.id ? `<button type="button" class="btn ghost danger" data-act="delMoney" data-id="${e.id}">${svg('trash')}Delete</button>` : '',
    cb: fd => {
      const kind = fd.get('kind'), amount = Math.round(parseFloat(String(fd.get('amount')).replace(',', '.')) * 100) / 100;
      if (!(amount > 0)) { toast('Enter an amount above zero.'); return false; }
      let category = fd.get('category');
      if (category === '__new') { category = String(fd.get('newcat') || '').trim(); if (!category) { toast('Name the new category.'); return false; } }
      const row = { id: e.id || uid(), kind, date: fd.get('date'), amount, category, desc: String(fd.get('desc')).trim(), party: String(fd.get('party') || '').trim(),
        ref: String(fd.get('ref') || '').trim(), project: fd.get('project') || '', notes: String(fd.get('notes') || '').trim(), win: e.win || '' };
      const file = fd.get('receipt'), hasFile = file && file.size;
      if (file && file.name && !file.size) { toast(`“${file.name}” is empty.`); return false; }
      if (hasFile && file.size > MAX_UPLOAD) { toast(`“${file.name}” is over 50 MB.`); return false; }
      save(async () => {
        const saved = await db.saveMoney(row, H());
        const i = S.money.findIndex(x => x.id === saved.id); if (i >= 0) S.money[i] = saved; else S.money.unshift(saved);
        S.money.sort((a, b) => b.date.localeCompare(a.date));
        render();
        if (hasFile) await attachReceipt(saved, file);
      }, e.id ? 'Saved' : `${KIND[kind]} added`);
    } });
}
async function attachReceipt(entry, file) {
  try {
    toast(`Uploading ${file.name}…`);
    const { url } = await db.files('receiptUpload', { entryId: entry.id, name: file.name, size: file.size, type: file.type });
    entry.receipt = { name: file.name, size: file.size, ok: false };
    await putFile(url, file, pct => toast(`Uploading ${file.name} · ${pct}%`));
    await db.files('receiptDone', { entryId: entry.id });
    entry.receipt.ok = true;
    toast(`Receipt attached: ${file.name}`);
  } catch (err) { toast(`The entry is saved, but the receipt didn’t upload (${err.message}). Attach it again from the list.`); }
  if (!dlg.open) render();
}
function moneySettings() {
  const st = moneySet(), cats = k => moneySet().categories?.[k]?.length ? moneySet().categories[k] : MONEY_CATS[k];
  open('Finance settings', `<div class="fields">
    <label>Currency<select name="currency" id="ms-cur">${opts(CURRENCIES.includes(st.currency) ? CURRENCIES : [st.currency, ...CURRENCIES], st.currency)}</select></label>
    <label>Financial year starts in<select name="yearStart" id="ms-ys">${opts(MONTHS.map((m, i) => [String(i + 1), m]), String(st.yearStart))}</select></label>
    <p class="note full">Use the same financial year as your fiscal sponsor or tax agency. Changing the currency doesn’t convert amounts already recorded.</p>
    <label>Opening bank balance<input name="opening" id="ms-open" type="number" step="0.01" inputmode="decimal" value="${st.opening === null ? '' : st.opening.toFixed(2)}" placeholder="Optional"></label>
    <label>On<input name="openingDate" id="ms-odate" type="date" value="${esc(st.openingDate)}"></label>
    <p class="note full">What was in the hub’s account on that day. With it, Finances shows your bank balance: the opening balance plus income, minus expenses, from that day on.</p>
    <label class="full">Income categories<textarea name="catin" id="ms-catin" rows="6">${esc(cats('in').join('\n'))}</textarea></label>
    <label class="full">Expense categories<textarea name="catout" id="ms-catout" rows="8">${esc(cats('out').join('\n'))}</textarea></label>
    <p class="note full">One per line. Renaming or removing a category here doesn’t change entries already in it.</p>
    ${S.moneyBudgets ? `<label class="check full"><input type="checkbox" name="quarterEmail" id="ms-quarter"${st.quarterEmail !== false ? ' checked' : ''}><span>Quarterly email<br><small class="mute">At the start of each quarter of your financial year, an email to ${esc(S.email || 'your hub’s login address')} with last quarter’s totals and any expenses missing a receipt.</small></span></label>` : ''}
    ${st.dismissed?.length ? `<p class="note full">${st.dismissed.length} project win${st.dismissed.length === 1 ? '' : 's'} with money raised ${st.dismissed.length === 1 ? 'is' : 'are'} marked “Not hub income”. <button type="button" class="linkbtn" data-act="winUndismiss">Suggest ${st.dismissed.length === 1 ? 'it' : 'them'} again</button></p>` : ''}</div>`,
  { ok: 'Save', cb: fd => {
    const list = k => [...new Set(String(fd.get(k) || '').split('\n').map(x => x.trim().slice(0, 80)).filter(Boolean))].slice(0, 60);
    const ob = String(fd.get('opening') || '').trim(), next = { currency: fd.get('currency'), yearStart: +fd.get('yearStart'),
      opening: ob === '' ? null : Math.round(parseFloat(ob.replace(',', '.')) * 100) / 100, openingDate: fd.get('openingDate') || '', categories: { in: list('catin'), out: list('catout') }, ...(S.moneyWins ? { dismissed: moneySet().dismissed } : {}),
      ...(S.moneyBudgets ? { budgets: moneySet().budgets, quarterEmail: fd.has('quarterEmail') } : {}) };
    if (next.opening !== null && isNaN(next.opening)) { toast('The opening balance should be a number.'); return false; }
    if (next.opening !== null && !next.openingDate) { toast('Add the date of the opening balance.'); return false; }
    S.moneySet = next;
    save(async () => { await db.saveMoneySettings(next, H()); render(); }, 'Finance settings saved');
  } });
}
function moneySheets(r) {
  const D = moneyData(r), c = moneySet().currency, amt = `Amount (${c})`;
  const pl = [{ Line: 'Income', [amt]: '' }, ...D.incCats.map(([k, v]) => ({ Line: '   ' + k, [amt]: v })), { Line: 'Total income', [amt]: D.ti }, { Line: '', [amt]: '' },
    { Line: 'Expenses', [amt]: '' }, ...D.expCats.map(([k, v]) => ({ Line: '   ' + k, [amt]: v })), { Line: 'Total expenses', [amt]: D.to }, { Line: '', [amt]: '' },
    { Line: D.net < 0 ? 'Deficit (income minus expenses)' : 'Surplus (income minus expenses)', [amt]: D.net },
    ...(D.balance === null ? [] : [{ Line: `Bank balance on ${r.to}`, [amt]: D.balance }])];
  const tx = [...D.list].sort((a, b) => a.date.localeCompare(b.date)).map(e => ({ Date: e.date, Type: KIND[e.kind], Category: e.category, Description: e.desc,
    'Received from / paid to': e.party, Reference: e.ref, Project: proj(e.project)?.name || '', [`Income (${c})`]: e.kind === 'in' ? e.amount : '',
    [`Expense (${c})`]: e.kind === 'out' ? e.amount : '', Receipt: e.receipt?.ok ? e.receipt.name : '', Notes: e.notes }));
  const months = D.months.map(x => ({ Month: x.mo, [`Income (${c})`]: x.i, [`Expenses (${c})`]: x.o, [`Difference (${c})`]: x.net }));
  return { 'Profit and loss': pl, Transactions: tx, 'By month': months };
}
async function exportMoney() {
  try { await loadScript(XLSX_URL); } catch { return toast('The spreadsheet tool couldn’t load. Check your connection and try again.'); }
  const k = S.ui.mperiod, r = moneyRange(k), X = window.XLSX, wb = X.utils.book_new(), sheets = moneySheets(r);
  const head = [[`${S.hub.name}: Profit and loss`], [periodText(r) + (r.label && !r.all ? ` (${r.label})` : '')], [`Amounts in ${moneySet().currency}. Made with Hubkeeper on ${today()}.`], []];
  for (const [n, rows] of Object.entries(sheets)) {
    const ws = n === 'Profit and loss' ? X.utils.aoa_to_sheet(head) : X.utils.json_to_sheet(rows.length ? rows : [{ [n]: 'Nothing in this period' }]);
    if (n === 'Profit and loss') X.utils.sheet_add_json(ws, rows, { origin: head.length });
    const keys = Object.keys(rows[0] || { [n]: '' });
    ws['!cols'] = keys.map(key => ({ wch: Math.min(48, Math.max(key.length, ...rows.map(x => String(x[key] ?? '').length)) + 2) }));
    // Amounts as numbers with two decimals, so the spreadsheet can add them up
    for (const cell of Object.keys(ws)) if (cell[0] !== '!' && typeof ws[cell].v === 'number') ws[cell].z = '#,##0.00';
    if (n === 'Transactions' && rows.length) ws['!autofilter'] = { ref: ws['!ref'] };
    X.utils.book_append_sheet(wb, ws, n);
  }
  X.writeFile(wb, `${S.hub.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Hub'} - Finances - ${r.all ? 'all time' : r.from + ' to ' + r.to}.xlsx`);
  toast('Finances downloaded');
}
function pickReceipt(id) {
  const entry = S.money.find(x => x.id === id); if (!entry) return;
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*,application/pdf';
  inp.onchange = () => { const f = inp.files[0]; if (!f) return; if (!f.size) return toast(`“${f.name}” is empty.`); if (f.size > MAX_UPLOAD) return toast(`“${f.name}” is over 50 MB.`); attachReceipt(entry, f); };
  inp.click();
}

/* ---------- Hubs by country and language (global admin) ----------
   Where approved hubs are, and the main languages of their countries, to choose which languages to
   translate Hubkeeper into. A hub counts once for each main language of its country. */
function hubsWorld() {
  const hubs = S.adminHubs || [], total = hubs.length;
  const byCountry = new Map(), byLang = new Map();
  hubs.forEach(h => {
    const c = (h.country || '').trim() || 'Country not set';
    byCountry.set(c, (byCountry.get(c) || 0) + 1);
    const langs = languagesOf(countryCode(h.country));
    (langs.length ? langs : ['?']).forEach(l => { const x = byLang.get(l) || { hubs: 0, countries: new Set() }; x.hubs++; x.countries.add(c); byLang.set(l, x); });
  });
  const countries = [...byCountry].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const langs = [...byLang].map(([l, x]) => ({ l, name: l === '?' ? 'Unknown (country not set)' : languageName(l), hubs: x.hubs, countries: [...x.countries] })).sort((a, b) => b.hubs - a.hubs || a.name.localeCompare(b.name));
  return { total, countries, langs };
}
function hubsWorldPanel() {
  if (!S.adminHubs) return '';
  const { total, countries, langs } = hubsWorld();
  if (!total) return `<section class="panel" id="hubsworld"><h2>Hubs by country and language</h2><p class="mute">No approved hubs yet.</p></section>`;
  const pct = n => Math.round(n / total * 100);
  const notEn = langs.filter(x => x.l !== 'en' && x.l !== '?'), en = langs.find(x => x.l === 'en')?.hubs || 0;
  const row = (label, n, sub = '') => `<li class="row"><span><span>${label}</span>${sub ? `<small class="mute">${sub}</small>` : ''}</span><span class="track"><i style="width:${pct(n)}%"></i></span><b>${n}</b></li>`;
  return `<section class="panel" id="hubsworld" style="grid-column:1/-1"><h2>Hubs by country and language</h2>
    <p class="note">${total} approved hub${total === 1 ? '' : 's'} in ${countries.filter(c => c[0] !== 'Country not set').length} countr${countries.length === 1 ? 'y' : 'ies'}. ${en ? `${en} (${pct(en)}%) ${en === 1 ? 'is' : 'are'} in countries where English is a main language.` : ''}</p>
    <div class="worldcols"><div><h3>Languages that would help the most hubs</h3>
    <p class="note">Each hub counts once for every main language of its country, so these add up to more than ${total}.</p>
    ${notEn.length ? `<ul class="rows langrows">${notEn.slice(0, 10).map(x => row(esc(x.name), x.hubs, `${x.countries.length} countr${x.countries.length === 1 ? 'y' : 'ies'}`)).join('')}</ul>` : '<p class="mute">Every hub so far is in a country where English is a main language.</p>'}
    ${notEn.length > 10 ? `<details class="howto"><summary>All ${notEn.length} languages</summary><ul class="rows langrows">${notEn.slice(10).map(x => row(esc(x.name), x.hubs)).join('')}</ul></details>` : ''}
    </div><div><h3>Countries</h3><p class="note">Where approved hubs are.</p>
    <ul class="rows langrows">${countries.slice(0, 10).map(([c, n]) => row(`${flag(c)} ${esc(c)}`, n)).join('')}</ul>
    ${countries.length > 10 ? `<details class="howto"><summary>All ${countries.length} countries</summary><ul class="rows langrows">${countries.slice(10).map(([c, n]) => row(`${flag(c)} ${esc(c)}`, n)).join('')}</ul></details>` : ''}</div></div>
    <div class="bar" style="margin:14px 0 0"><button class="btn ghost" data-act="exportWorld">${svg('download')}Download</button><span class="note">Country and language counts only; nothing from inside hubs.</span></div></section>`;
}
async function exportWorld() {
  try { await loadScript(XLSX_URL); } catch { return toast('The spreadsheet tool couldn’t load. Check your connection and try again.'); }
  const { total, countries, langs } = hubsWorld(), X = window.XLSX, wb = X.utils.book_new();
  const add = (n, rows) => { const ws = X.utils.json_to_sheet(rows); ws['!cols'] = Object.keys(rows[0] || {}).map(k => ({ wch: Math.max(k.length, ...rows.map(r => String(r[k] ?? '').length)) + 2 })); X.utils.book_append_sheet(wb, ws, n); };
  add('Languages', langs.map(x => ({ Language: x.name, Hubs: x.hubs, '% of hubs': Math.round(x.hubs / total * 100) + '%', Countries: x.countries.join(', ') })));
  add('Countries', countries.map(([c, n]) => ({ Country: c, Hubs: n, 'Main languages': languagesOf(countryCode(c)).map(languageName).join(', ') })));
  X.writeFile(wb, `Hubkeeper - hubs by country and language - ${today()}.xlsx`);
  toast('Downloaded');
}

/* ---------- Reading Hubkeeper in another language ----------
   Browsers can translate any page (Chrome, Edge, Safari, Firefox). Names people typed in (members, hubs,
   files) and email addresses are marked "don't translate", so "Grace Lee" doesn't become "Gracia Lee"
   and a file keeps the name it downloads with. Everything else translates. */
let keepRe = null, keepKey = '';
const escRe = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function keepPattern() {
  const words = [S.hub?.name, ...(S.members || []).map(m => m.name), ...(S.hubDirectory || []).map(h => h.name),
    ...(S.folders || []).flatMap(f => (f.files || []).map(x => x.name)), 'Hubkeeper', 'Toplink', 'Google Meet', 'Global Shapers']
    .filter(w => w && w.trim().length > 1).map(w => w.trim());
  const key = words.join('\u0001');
  if (key !== keepKey) {
    keepKey = key;
    const alts = [...new Set(words)].sort((a, b) => b.length - a.length).map(escRe).join('|');
    keepRe = new RegExp(`[^\\s@<>()"',;:]+@[^\\s@<>()"',;:]+\\.[a-z]{2,}|(?<![\\p{L}\\p{N}])(?:${alts})(?![\\p{L}\\p{N}])`, 'giu');
  }
  return keepRe;
}
function keepNames(root = document.body) {
  if (!S.auth || !root) return;
  const re = keepPattern(), skip = '[translate=no],script,style,textarea,select,title,svg,code,kbd';
  const tw = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => n.nodeValue.trim().length > 1 && !n.parentElement?.closest(skip) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
  const hits = []; while (tw.nextNode()) { re.lastIndex = 0; if (re.test(tw.currentNode.nodeValue)) hits.push(tw.currentNode); }
  for (const n of hits) {
    const t = n.nodeValue, parent = n.parentElement;
    re.lastIndex = 0; const ms = [...t.matchAll(re)];
    // The whole text is a name: mark its element rather than adding a wrapper
    if (ms.length === 1 && ms[0][0] === t.trim() && parent.childNodes.length === 1 && !parent.matches('button,a,label,h1,h2,h3')) { parent.translate = false; continue; }
    const frag = document.createDocumentFragment(); let i = 0;
    for (const m of ms) { frag.append(t.slice(i, m.index)); const sp = document.createElement('span'); sp.translate = false; sp.textContent = m[0]; frag.append(sp); i = m.index + m[0].length; }
    frag.append(t.slice(i)); n.replaceWith(frag);
  }
  // Dropdown choices can't hold a wrapper: a choice that's just a name is marked itself
  root.querySelectorAll?.('option').forEach(o => { re.lastIndex = 0; const m = o.text.trim().match(re); if (m && m[0] === o.text.trim()) o.translate = false; });
}
const BROWSER = (() => { const u = navigator.userAgent, phone = /Android|iPhone|iPad|Mobile/.test(u);
  return /Edg\//.test(u) ? 'edge' : /Firefox\//.test(u) ? 'firefox' : /Chrome\/|CriOS/.test(u) ? (phone ? 'chromephone' : 'chrome') : /Safari\//.test(u) ? (phone ? 'safariphone' : 'safari') : 'other'; })();
const HOWTO = {
  chrome: 'In Chrome, right-click anywhere on the page and choose <b>Translate to…</b>, or click the translate icon at the right of the address bar.',
  edge: 'In Edge, click the translate icon in the address bar, or right-click the page and choose <b>Translate to…</b>.',
  safari: 'In Safari, open the <b>View</b> menu and choose <b>Translation</b>, or click the translate icon in the address bar.',
  safariphone: 'In Safari, tap <b>aA</b> (or the page menu) in the address bar, then <b>Translate to…</b>.',
  chromephone: 'In Chrome, tap the <b>⋮</b> menu, then <b>Translate…</b>.',
  firefox: 'In Firefox, click the translation icon in the address bar (or open the menu and choose <b>Translate page…</b>).',
  other: 'Most browsers can translate the page from their menu: look for <b>Translate</b>.'
};
const myLang = () => (navigator.languages?.[0] || navigator.language || 'en').toLowerCase();
const otherLang = () => !myLang().startsWith('en');
const langLabel = () => { try { return new Intl.DisplayNames([myLang()], { type: 'language' }).of(myLang().split('-')[0]); } catch { return ''; } };
// Shown once (until closed) to people whose browser is set to another language, on Home or Projects
function translateTip() {
  if (!otherLang() || localStorage.getItem('hk.trtip') || !['home', 'projects'].includes(S.ui.route.split('-')[0])) return '';
  return `<section class="trtip" id="trtip"><span class="trico">${svg('globe')}</span><div class="grow"><b>Read Hubkeeper in ${esc(langLabel() || 'your language')}</b>
    <p>Hubkeeper is written in English, and your browser can translate it for you. ${HOWTO[BROWSER]} Names, email addresses and file names stay as they are.</p></div>
    <button class="icon" data-act="hideTrTip" aria-label="Close" title="Close">${svg('x')}</button></section>`;
}
const translatePanel = () => `<section class="panel" id="language"><h2>Language</h2>
  <p class="note">Hubkeeper is written in English, and your browser can show it in your language. ${HOWTO[BROWSER]}</p>
  <details class="howto"><summary>Other browsers and phones</summary><ul>${['chrome', 'edge', 'safari', 'firefox', 'chromephone', 'safariphone'].filter(k => k !== BROWSER).map(k => `<li>${HOWTO[k]}${/phone/.test(k) ? ' (on a phone)' : ''}</li>`).join('')}</ul></details>
  <p class="note" style="margin-top:10px">The translation is done by your browser, so it can be a little clumsy. Names, email addresses and file names stay as they are. Anything you type is saved as you typed it.</p></section>`;

// On phones, table rows become cards: each value shows its column's name (from the table's headings)
function labelCells() {
  document.querySelectorAll('table.stack').forEach(t => {
    const heads = [...t.querySelectorAll('thead th')].map((th, i) => i ? th.textContent.replace(/[↕↑↓▲▼]/g, '').trim() : '');
    t.querySelectorAll('tbody tr').forEach(tr => [...tr.children].forEach((td, i) => { if (td.colSpan === 1 && heads[i] && !td.hasAttribute('data-l')) td.dataset.l = heads[i]; }));
  });
}
function render() {
  if (S.auth) markOpenRead();
  const a = document.activeElement, keep = a?.id && $('#main').contains(a) ? [a.id, a.selectionStart] : null;
  document.body.classList.toggle('out', !S.auth);
  const r = S.ui.route, base = r.split('-')[0];
  if (S.auth) {
    $('#side').innerHTML = side();
    $('#top').innerHTML = `<button class="icon menu" data-act="menu" aria-label="Open menu${unreadTotal() ? `, ${unreadTotal()} unread messages` : ''}">${svg('menu')}${unreadTotal() ? `<i class="mbadge" aria-hidden="true">${countLabel(unreadTotal())}</i>` : ''}</button>${base !== (S.lead ? 'projects' : 'home') ? `<button class="backbtn" data-act="back" aria-label="Go back">${svg('left')}<span>Back</span></button>` : ''}<h1 class="pt">${TITLES[base] || 'Home'}</h1><span class="grow"></span>${H() || S.lead ? '<span class="gslot"></span>' : ''}<button class="icon modebtn" data-act="mode" aria-label="${isDark() ? 'Switch to light mode' : 'Switch to dark mode'}" title="${isDark() ? 'Light mode' : 'Dark mode'}">${svg(isDark() ? 'sun' : 'moon')}</button>`;
  }
  const v = VIEWS[base] || VIEWS.home;
  $('#main').innerHTML = termsBar() + (S.auth ? deletionBanner() + translateTip() : '') + v(r.slice(base.length + 1));
  if (keep) { const el = document.getElementById(keep[0]); if (el) { el.focus(); try { el.setSelectionRange(keep[1], keep[1]); } catch { } } }
  const feed = $('.feed'); if (feed) feed.scrollTop = feed.scrollHeight;
  if (S.auth) mountSearch();
  tabBadge();
  labelCells();
  keepNames(document.body);
  // Kept for a few seconds, so a page that redraws itself while loading (Account) keeps pointing
  if (S.ui.pulse) { const p = S.ui.pulse, el = Date.now() < p.until && $('#main').querySelector(p.sel);
    if (!el || Date.now() >= p.until) { if (Date.now() >= p.until) S.ui.pulse = ''; }
    else { el.classList.add('pulse'); el.style.animationDelay = `${(p.start - Date.now()) / 1000}s`; if (!p.shown) { p.shown = true; el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } } }
  if (S.ui.flash) { const el = document.getElementById(`file-${S.ui.flash}`) || document.getElementById(`task-${S.ui.flash}`) || document.getElementById(`money-${S.ui.flash}`) || document.getElementById(`win-${S.ui.flash}`); S.ui.flash = '';
    if (el) { el.scrollIntoView({ block: 'center' }); setTimeout(() => el.classList.remove('flash'), 2600); } }
  if (!S.auth && $('[data-gsi]')) mountGoogle(); // sign in, register and the lead sign-up page
}
function toast(msg, undo, action) {
  const t = $('#toast'), host = dlg.open ? dlg : document.body; // inside an open dialog so it isn't hidden behind it
  if (t.parentNode !== host) host.append(t);
  t.innerHTML = esc(msg) + (undo ? ` <button type="button" class="undo" data-act="undo" data-id="${esc(undo)}">Undo</button>` : '')
    + (action ? ` <button type="button" class="undo" data-act="toastGo" data-a="${esc(action.act)}" data-id="${esc(action.id)}" data-go="${esc(action.go)}">${esc(action.label)}</button>` : '');
  t.classList.toggle('acts', !!(undo || action)); t.classList.add('show'); keepNames(t);
  clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('show'), undo || action ? 10000 : 3600);
}

// Put back something from Recently deleted. Upcoming one-off events that were in Google Calendar are
// sent again (guests get a new invitation); repeating ones aren't, so guests don't get one per date.
async function restoreItem(id) {
  $('#toast').classList.remove('show');
  try {
    const r = await db.restoreTrash(id);
    let sent = 0;
    for (const e of S.hub.google ? (r.google || []).filter(e => !e.series) : []) { try { await db.google('event', { eventId: e.id, meet: e.meet }); sent++; } catch (err) { console.error(err); } }
    const series = (r.google || []).some(e => e.series);
    S.trash = undefined; await boot();
    toast(`Brought back${sent ? ' and sent to Google Calendar again' : ''}.${series ? ' Repeating events aren’t sent to Google Calendar again: save one to send its invite.' : ''}`);
  } catch (err) { toast(err.message || 'That couldn’t be brought back. Try again.'); }
}

/* ---------- Dialog ---------- */
const dlg = $('#dlg'), dform = $('#dlgForm');
let onOk = null;
function open(title, body, { ok = 'Save', danger = false, cb = null, left = '' } = {}) {
  dform.innerHTML = `<h2>${title}</h2>${body}<div class="dlgacts">${left ? `<span class="left">${left}</span>` : ''}<button type="button" class="btn ghost" data-close>${ok ? 'Cancel' : 'Close'}</button>${ok ? `<button class="btn${danger ? ' danger' : ''}" value="ok">${ok}</button>` : ''}</div>`;
  onOk = cb;
  dlg.showModal();
  const first = dform.querySelector('input:not([type=checkbox]):not([type=radio]),select,textarea'); if (first) first.focus();
  if ($('.hubtz')) hubTimes();
  keepNames(dform);
}
function confirmBox(title, text, ok, cb) { open(title, `<p>${text}</p>`, { ok, danger: true, cb }); }
dform.addEventListener('submit', e => {
  e.preventDefault();
  if (onOk && onOk(new FormData(dform)) === false) return;
  dlg.close(); render();
});
dform.addEventListener('click', e => { if (e.target.closest('[data-close]')) dlg.close(); });

/* ---------- Terms of use ----------
   Agreeing is recorded on the account (its user details): when signing up with email, straight away;
   with Google, from the register or lead page, at the first sign-in. Accounts that haven't agreed to
   this version yet (made before the terms existed, or after they change) see a bar asking them to. */
const TERMS_VERSION = '2026-12-27b'; // b: Finances added
const termsAgreed = () => ({ terms_version: TERMS_VERSION, terms_agreed_at: new Date().toISOString() });
function noteTermsAgreed() { if (['register', 'lead'].includes(S.ui.route.split('-')[0])) localStorage.setItem('hk.terms', TERMS_VERSION); }
async function checkTerms(user) {
  S.termsUpdated = !!user.user_metadata?.terms_version; // agreed to an earlier version
  if (user.user_metadata?.terms_version === TERMS_VERSION) return false;
  if (localStorage.getItem('hk.terms') === TERMS_VERSION) {
    localStorage.removeItem('hk.terms');
    return !!(await db.sb.auth.updateUser({ data: termsAgreed() })).error;
  }
  return true;
}
// At the top of the page (not floating), so it never covers buttons such as Undo
function termsBar() {
  if (!S.needTerms || !['in', 'pending', 'leadoff'].includes(S.phase)) return '';
  return `<div id="termsbar" role="region" aria-label="Terms of use"><span>${S.termsUpdated ? `The <a href="/terms" target="_blank">Terms of use</a> and <a href="/privacy" target="_blank">Privacy policy</a> have been updated for the new Finances page. Please read the changes and agree to keep using Hubkeeper.`
    : `Hubkeeper now has <a href="/terms" target="_blank">Terms of use</a>. Please read them, along with the updated <a href="/privacy" target="_blank">Privacy policy</a>, and agree to keep using Hubkeeper.`}</span>
    <button type="button" class="btn sm" data-act="agreeTerms">I agree</button></div>`;
}

/* ---------- Deleting accounts ---------- */
// While a hub is waiting to be deleted, every page says so, with a way to keep it
function deletionBanner() {
  if (!H() || !S.hub.deleteAfter) return '';
  return `<div class="delbanner" role="alert">${svg('trash')}<span><b>${esc(S.hub.name)} will be deleted on ${fmt(S.hub.deleteAfter.slice(0, 10))}</b>, with everything in it. Download a spreadsheet from the Account page first if you want a copy.</span>
    <button type="button" class="btn sm" data-act="keepHub">Keep the hub</button></div>`;
}
function deletePanel() {
  return `<section class="panel dangerzone" id="delete-hub"><h2>Delete this hub</h2>
    ${S.hub.deleteAfter ? `<p>This hub will be deleted on <b>${fmt(S.hub.deleteAfter.slice(0, 10))}</b>.</p><div class="bar" style="margin:12px 0 0"><button class="btn" data-act="keepHub">Keep the hub</button></div>`
    : `<p class="note" style="margin-bottom:12px">Deletes the hub’s account and everything in it: members, attendance, projects, tasks, events, documents and files, and your conversations with other hubs. The hub is deleted 7 days after you ask, and you can change your mind until then.</p>
    <div class="bar" style="margin:0"><button class="btn ghost danger" data-act="deleteHub">${svg('trash')}Delete this hub…</button></div>`}</section>`;
}
// Only for a hub email whose request is waiting or was declined. Project leads can't delete their
// account themselves (their hub, or a global admin, can be asked); their access ends with their project.
const deleteMineBtn = () => `<button type="button" class="linkbtn danger" data-act="deleteMine">Delete my account</button>`;

/* ---------- Views ---------- */
const VIEWS = {};

VIEWS.loading = () => `<p class="empty">Loading Hubkeeper…</p>`;

VIEWS.welcome = () => {
  // An illustration of the dashboard, not real data
  const att = [['September', 82], ['October', 76], ['November', 88]];
  const up = [[8, 'Jan', 'Monthly hub meeting', 14, 3], [17, 'Jan', 'Grant writing workshop', 9, 6]];
  const pj = [['Planning', 'gray', 2], ['In progress', 'acc', 3], ['On hold', 'warn', 1], ['Completed', 'ok', 4]];
  return `<div class="public">
  <section class="copy">
    <span>${logo(48)}</span>
    <h1>Hubkeeper</h1>
    <p>One place for each hub’s leadership team to track members and attendance, run projects, schedule events through Google Calendar, keep documents and talk to other hubs.</p>
    <ul class="feat">
      <li>${svg('members')}Member profiles</li><li>${svg('attendance')}Attendance</li>
      <li>${svg('projects')}Projects and tasks</li><li>${svg('calendar')}Calendar invites</li>
      <li>${svg('documents')}Document cabinet</li><li>${svg('messages')}Hub messaging</li>
    </ul>
    <div class="cta"><a class="btn" href="#login">Sign in</a><a class="btn ghost" href="#register">Register your hub</a></div>
    <small class="mute">For Global Shapers hubs. Each hub signs in with its shared hub account. <a href="/terms">Terms of use</a> · <a href="/privacy">Privacy policy</a></small>
  </section>
  <section class="art" aria-hidden="true">
    <div class="mock">
      <div class="ms"><i class="on"></i><i></i><i></i><i></i><i></i><i></i></div>
      <div class="mm">
        <div class="mc"><b>Monthly meeting attendance</b>${att.map(([m, r]) => `<div class="row"><span>${m}</span><span class="track"><i style="width:${r}%"></i></span><b>${r}%</b></div>`).join('')}</div>
        <div class="mc"><b>Coming up</b>${up.map(([d, m, t, y, n]) => `<div class="li"><span class="date"><b>${d}</b><small>${m}</small></span><span class="t"><b>${t}</b><small>${y} going · ${n} no reply</small></span></div>`).join('')}</div>
        <div class="mc"><b>Projects</b><div class="chips">${pj.map(([s, c, n]) => pill(`${s} ${n}`, c)).join('')}</div></div>
      </div>
    </div>
  </section></div>`;
};

VIEWS.login = () => `<div class="auth"><form class="authcard" data-form="login">
  <a href="#welcome" class="back">← Back</a>
  <h1>Sign in to your hub</h1>
  <p class="mute">Use your hub’s shared email account. Project leads use their own email.</p>
  <div class="gsi" data-gsi><button type="button" class="btn gbtn" data-act="google"><svg viewBox="0 0 24 24" aria-hidden="true" style="stroke:none"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"/><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"/><path fill="#FBBC05" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2z"/><path fill="#EA4335" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10c.8-2.4 3-4.1 5.6-4.1z"/></svg>Continue with Google</button></div>
  <div class="or">or use email and password</div>
  <label>Email<input id="lemail" name="email" type="email" autocomplete="username" placeholder="hub@example.com" required></label>
  <label>Password<input id="lpass" name="password" type="password" autocomplete="current-password" required></label>
  <button class="btn full">Sign in</button>
  <p class="err" id="loginerr" role="alert"></p>
  <p class="note"><button type="button" class="linkbtn" data-act="forgot">Forgot your password?</button> A reset link goes to that email. New hub? <a href="#register">Register here</a>. Invited as a project lead? <a href="#lead">Create your account</a>.</p>
</form></div>`;

const GOOGLE_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true" style="stroke:none"><path fill="#4285F4" d="M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4a4.6 4.6 0 0 1-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z"/><path fill="#34A853" d="M12 22c2.7 0 5-.9 6.6-2.4l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.8-1.8-5.6-4.1H3.1v2.6A10 10 0 0 0 12 22z"/><path fill="#FBBC05" d="M6.4 14c-.2-.6-.3-1.3-.3-2s.1-1.4.3-2V7.4H3.1a10 10 0 0 0 0 9.2z"/><path fill="#EA4335" d="M12 5.9c1.5 0 2.8.5 3.8 1.5l2.9-2.9A10 10 0 0 0 3.1 7.4L6.4 10c.8-2.4 3-4.1 5.6-4.1z"/></svg>`;
const pendingHub = () => { try { return JSON.parse(localStorage.getItem('hk.pendingHub')) || {}; } catch { return {}; } };
VIEWS.register = () => {
  if (S.phase === 'out') localStorage.removeItem(LEADFLOW); // chose to register a hub, not to be a lead
  const p = pendingHub(), inside = S.phase === 'nohub';
  return `<div class="auth"><form class="authcard" data-form="register">
  ${inside ? `<button type="button" class="linkbtn back" data-act="signout">← Sign out</button>` : `<a href="#welcome" class="back">← Back</a>`}
  <h1>Register your hub</h1>
  ${S.declined ? `<p class="err">Your last request wasn’t approved. Check the details and try again, or message a global admin.</p>` : ''}
  <p class="mute">One account per hub, using the hub’s shared email${inside ? ` (you’re signed in as <b>${esc(S.email)}</b>)` : ''}. A global admin approves each new hub.</p>
  <label>Hub name<input id="rname" name="name" required maxlength="120" placeholder="e.g. Lisbon Hub" value="${esc(p.name)}"></label>
  <div class="fields"><label>City<input id="rcity" name="city" required maxlength="120" value="${esc(p.city)}"></label><label>Country<select id="rcountry" name="country" required>${opts([['', 'Choose a country'], ...COUNTRIES], p.country || '')}</select></label></div>
  ${inside ? `<button class="btn full">Send request</button>` : `
  <div class="gsi" data-gsi><button class="btn gbtn full" name="via" value="google">${GOOGLE_ICON}Continue with Google</button></div>
  <div class="or">or, if the hub email isn’t a Google account</div>
  <label>Hub email<input id="remail" name="email" type="email" autocomplete="username" placeholder="hub@example.com"></label>
  <label>Choose a password<input id="rpass" name="password" type="password" autocomplete="new-password" minlength="10" placeholder="At least 10 characters"></label>
  <button class="btn ghost full" name="via" value="password">Register with email and password</button>`}
  <p class="err" id="regerr" role="alert"></p>
  ${inside && S.declined ? `<p class="note">Not registering again? ${deleteMineBtn()}</p>` : ''}
  <p class="note terms">By registering, you agree to Hubkeeper’s <a href="/terms" target="_blank">Terms of use</a> and confirm you’ve read the <a href="/privacy" target="_blank">Privacy policy</a>.</p>
</form></div>`;
};

// Project leads create their own account; the database gives them access while they lead a project
// The invite link carries the invited address (#lead-name%40example.org), so the form and Google's chooser start with it.
// Remembered on this device, so signing in with a different account explains itself instead of offering to register a hub.
const LEADFLOW = 'hk.leadFlow';
const leadFlow = () => { try { return JSON.parse(localStorage.getItem(LEADFLOW)); } catch { return null; } };
const leadHint = arg => { let e = ''; try { e = decodeURIComponent(arg || '').trim(); } catch { } return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : ''; };
VIEWS.lead = arg => {
  const hint = leadHint(arg) || leadFlow()?.email || '';
  localStorage.setItem(LEADFLOW, JSON.stringify({ email: hint }));
  return `<div class="auth"><form class="authcard" data-form="leadSignup" novalidate>
  <a href="#welcome" class="back">← Back</a>
  <h1>Project lead account</h1>
  <p class="mute">If your hub has made you the lead of a project, create your account with the email address your hub has for you${hint ? `: <b>${esc(hint)}</b>` : ''}. You’ll see your hub’s projects, calendar and your project’s documents.</p>
  <div class="gsi" data-gsi><button type="button" class="btn gbtn full" data-act="google">${GOOGLE_ICON}Continue with Google</button></div>
  <div class="or">or, if that email isn’t a Google account</div>
  <label>Your email<input id="leemail" name="email" type="email" autocomplete="username" value="${esc(hint)}" required></label>
  <label>Choose a password<input id="lepass" name="password" type="password" autocomplete="new-password" minlength="10" placeholder="At least 10 characters" required></label>
  <button class="btn full">Create account</button>
  <p class="err" id="leaderr" role="alert"></p>
  <p class="note terms">By creating an account, you agree to Hubkeeper’s <a href="/terms" target="_blank">Terms of use</a> and confirm you’ve read the <a href="/privacy" target="_blank">Privacy policy</a>.</p>
  <p class="note">Already have an account? <a href="#login">Sign in</a>.</p>
</form></div>`;
};

// Signed in from the lead page, but that address isn't a project lead (often a different Google account)
VIEWS.notlead = () => { const want = leadFlow()?.email; return `<div class="auth"><div class="authcard">
  <h1>That account isn’t a project lead</h1>
  <p>You’re signed in as <b>${esc(S.email)}</b>, but no hub has made that address the lead of a project.</p>
  <p>${want ? `Your invite was sent to <b>${esc(want)}</b>. Sign out, then sign in or create your account with that address.` : 'Sign out, then sign in or create your account with the address your invite was sent to.'}
    If you used Continue with Google, choose the Google account with that address.</p>
  <button class="btn full" data-act="leadRetry">Sign out and try again</button>
  <button class="btn ghost full" data-act="recheck">Check again</button>
  <p class="note">Registering a new hub instead? <button class="linkbtn" data-act="notLead">Continue to hub registration</button></p></div></div>`; };

VIEWS.leadoff = () => `<div class="auth"><div class="authcard">
  <h1>No active project right now</h1>
  <p>You’re signed in as <b>${esc(S.email)}</b>, but you aren’t leading an active project at the moment, so there’s nothing to show. When your hub makes you the lead of a project again, sign in and it will open straight away.</p>
  <button class="btn full" data-act="recheck">Check again</button>
  <button class="btn ghost full" data-act="signout">Sign out</button></div></div>`;

VIEWS.file = () => `<div class="auth"><div class="authcard"><h1 id="fileh">Opening the file…</h1><p id="fileinfo" class="mute" aria-live="polite">One moment.</p>
  <p class="note">Shared by a hub on Hubkeeper with an event invite.</p></div></div>`;

VIEWS.submitted = () => `<div class="auth"><div class="authcard">
  <h1>Thanks, request sent</h1>
  <p>A global admin will review <b>${esc(S.hub.name)}</b>, usually within a few days. Sign in again any time to check: once it’s approved, your hub opens straight away.</p>
  <button class="btn full" data-act="recheck">Check again</button>
  <button class="btn ghost full" data-act="signout">Sign out</button>
  <p class="note">Changed your mind? ${deleteMineBtn()} (this withdraws the request).</p></div></div>`;

VIEWS.reset = () => `<div class="auth"><form class="authcard" data-form="newpass">
  <h1>Choose a new password</h1>
  <p class="mute">For ${esc(S.email)}. After a leadership handover, also use “Sign out of all devices” on the Account page.</p>
  <label>New password<input id="npass" name="password" type="password" autocomplete="new-password" minlength="10" required></label>
  <button class="btn full">Save password</button>
</form></div>`;

// Each box on the home page. Hubs choose which to show and in what order (saved in hub.home).
const BOXES = {
  map: { title: 'Hubs around the world', icon: 'globe', href: 'messages', full: true, body: () => {
    if (!worldReady()) { loadWorld().then(() => { if (S.ui.route === 'home' && !dlg.open) render(); }).catch(err => console.warn('Map:', err.message)); return '<div class="mapwait"></div>'; }
    const placed = S.hubDirectory.filter(h => h.lat != null && h.lon != null);
    const dots = placed.map(h => ({ lat: h.lat, lon: h.lon, label: esc(`${h.name} · ${[h.city, h.country].filter(Boolean).join(', ')}${h.timezone ? ` · ${nowIn(h.timezone)} there` : ''}`) }));
    if (S.hub.lat != null) dots.push({ me: true, lat: S.hub.lat, lon: S.hub.lon, label: esc(`${S.hub.name} (your hub)`) });
    const n = S.hubDirectory.length + 1;
    return `${worldMap(dots)}<p class="mute maptext">${n === 1 ? 'Yours is the first hub on Hubkeeper so far.' : `Your hub is one of ${n} on Hubkeeper. Point at a dot to see the hub and its local time.`}</p>`;
  } },
  upcoming: { title: 'Coming up', icon: 'calendar', href: 'calendar', wide: true, body: () => {
    const up = upcoming();
    return up.slice(0, 4).map(e => { const t = tally(e); return `<div class="li">${dateBox(e.date)}<span class="t"><b>${esc(e.title)}</b><small>${time12(e.start)} · ${esc(where(e))}</small></span><span class="tally">${pill(t.yes + ' going', 'ok')}${t.none ? pill(t.none + ' no reply', 'gray') : ''}</span></div>`; }).join('') || '<p class="mute">Nothing scheduled.</p>';
  } },
  members: { title: 'Members', icon: 'members', href: 'members', body: () => {
    const act = S.members.filter(m => m.status === 'Active').length;
    return `<p class="big">${act}<small>active of ${S.members.length}</small></p><div class="chips">${Object.keys(STATUS).map(s => pill(`${s} ${S.members.filter(m => m.status === s).length}`, STATUS[s])).join('')}</div>`;
  } },
  attendance: { title: 'Monthly meeting attendance', icon: 'attendance', href: 'attendance', body: () =>
    `<ul class="rows">${past().filter(e => e.type === 'Monthly meeting').slice(-4).map(e => `<li class="row"><span>${fmt(e.date, { month: 'long' })}</span><span class="track"><i style="width:${eventRate(e)}%"></i></span><b>${eventRate(e)}%</b></li>`).join('') || '<li class="mute">No meetings yet.</li>'}</ul>` },
  projects: { title: 'Projects', icon: 'projects', href: 'projects', body: () =>
    `<ul class="rows">${Object.keys(PSTATUS).map(s => { const n = S.projects.filter(p => p.status === s).length; return `<li class="row"><span>${s}</span><span class="track"><i style="width:${S.projects.length ? n / S.projects.length * 100 : 0}%"></i></span><b>${n}</b></li>`; }).join('')}</ul>` },
  tasks: { title: 'Next tasks', icon: 'check', href: 'projects', body: () => {
    const list = S.projects.flatMap(p => p.tasks.filter(t => !t.done).map(t => ({ ...t, p }))).sort((a, b) => (a.due || '9').localeCompare(b.due || '9')).slice(0, 3);
    return list.map(t => `<div class="li"><span class="t"><b>${esc(t.title)}</b><small>${esc(t.p.name)} · ${esc(assigned(t))}${t.due ? ' · due ' + fmt(t.due, { day: 'numeric', month: 'short' }) : ''}</small></span></div>`).join('') || '<p class="mute">All tasks done.</p>';
  } },
  docs: { title: 'Recent documents', icon: 'documents', href: 'documents', body: () =>
    S.folders.flatMap(f => f.files.map(x => ({ ...x, folder: f.name }))).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3)
      .map(f => `<div class="li"><span class="ftype">${esc(f.name.split('.').pop().slice(0, 4))}</span><span class="t"><b>${esc(f.name)}</b><small>${esc(f.folder)} · ${fmt(f.date, { day: 'numeric', month: 'short' })}</small></span></div>`).join('') || '<p class="mute">No documents yet.</p>' },
  messages: { title: 'Messages', icon: 'messages', href: 'messages', body: () => {
    const unread = unreadTotal();
    const last = S.convs.flatMap(c => c.msgs.map(m => ({ ...m, conv: c.name }))).sort((a, b) => b.at.localeCompare(a.at))[0];
    return `<p class="big">${unread}<small>unread</small></p>${last ? `<p class="mute"><b>${esc(last.from)}</b> in ${esc(last.conv)}: ${esc(last.text)}</p>` : ''}`;
  } },
  ageing: { title: 'Ageing out in the next year', icon: 'cake', href: 'members', body: () => {
    const list = S.members.filter(m => m.status !== 'Alumni' && m.birthday && (parse(ageOut(m.birthday)) - parse(today())) / 864e5 < 365).sort((a, b) => ageOut(a.birthday).localeCompare(ageOut(b.birthday)));
    return list.map(m => `<div class="li">${av(m.id)}<span class="t"><b>${esc(m.name)}</b><small>Turns ${AGE_LIMIT} on ${fmt(ageOut(m.birthday))}</small></span>${pill(...ageNote(m.birthday))}</div>`).join('') || '<p class="mute">No one ages out in the next 12 months.</p>';
  } }
};
/* ---------- Getting started ----------
   A checklist at the top of Home for each hub, ticked off from what the hub has already done. It goes
   away when everything is done or the hub hides it (saved on the hub's account, so the same on every
   device; Customise brings it back). Each step opens the right page and points at the button to press. */
const GUIDE = [
  { k: 'details', title: 'Make Hubkeeper yours', text: 'Add your logo, a cover photo and a few words about your hub. Other hubs see your name and city.', btn: 'Open Account', go: 'account', pulse: 'label[for=logoUp]', done: () => !!(S.hub.logo || S.hub.cover || S.hub.about) },
  { k: 'members', title: 'Add your members', text: 'One by one, or import them all from a spreadsheet (Excel, Google Sheets or CSV).', btn: 'Add members', go: 'members', pulse: '[data-act=importStart][data-kind=members]', done: () => S.members.length > 0 },
  { k: 'google', title: 'Connect Google Calendar and Gmail', text: 'Events go into your hub’s Google Calendar with a Meet link, Google emails the invites, and you see who’s coming.', btn: 'Connect', go: 'account', pulse: '[data-act=gConnect]', done: () => !!S.hub.google },
  { k: 'event', title: 'Schedule your first event', text: 'A monthly meeting, workshop or social. Afterwards, take attendance in a couple of taps.', btn: 'New event', go: 'calendar', pulse: '[data-act=eventForm]:not([data-id])', done: () => S.events.length > 0 },
  { k: 'project', title: 'Start a project', text: 'Give it a lead and a team, split it into tasks, and follow it from planning to done.', btn: 'New project', go: 'projects', pulse: '[data-act=projectForm]:not([data-id])', done: () => S.projects.length > 0 },
  { k: 'docs', title: 'Add your documents', text: 'Handover notes, templates, photos and minutes, in folders, kept safe when leadership changes.', btn: 'Open Documents', go: 'documents', pulse: '[data-act=uploadForm]', done: () => S.folders.some(f => f.files?.length) }
];
function guidePanel() {
  if (!H() || S.lead || S.guideHidden || S.ui.edit) return '';
  const done = GUIDE.filter(g => g.done()).length;
  if (done === GUIDE.length) return '';
  const next = GUIDE.find(g => !g.done());
  return `<section class="panel guide" id="guide" aria-labelledby="guideh">
    <div class="guidehead"><div class="grow"><h2 id="guideh">${done ? 'Getting started' : 'Welcome to Hubkeeper!'}</h2>
      <p class="note">${done ? 'Keep going: here’s what’s left to set up your hub.' : 'Here’s how to set up your hub. Each step takes a few minutes, in any order.'}</p></div>
      <span class="guidecount"><b>${done} of ${GUIDE.length}</b> done</span>
      <button class="icon" data-act="hideGuide" aria-label="Hide getting started" title="Hide">${svg('x')}</button></div>
    <span class="track guidebar" aria-hidden="true"><i style="width:${done / GUIDE.length * 100}%"></i></span>
    <ol class="steps">${GUIDE.map(g => { const ok = g.done(); return `<li class="${ok ? 'ok' : ''}${g === next ? ' next' : ''}">
      <span class="tick" aria-hidden="true">${ok ? svg('check') : ''}</span>
      <span class="grow"><b>${g.title}</b>${ok ? '<small class="mute">Done</small>' : `<small class="mute">${g.text}</small>`}</span>
      ${ok ? '<span class="sr">Done</span>' : `<button class="btn${g === next ? '' : ' ghost'} sm" data-act="guideGo" data-k="${g.k}">${g.btn}</button>`}</li>`; }).join('')}</ol></section>`;
}
const guideHide = hidden => { S.guideHidden = hidden; db.sb.auth.updateUser({ data: { guide_hidden: hidden } }).catch(() => {}); };

VIEWS.home = () => {
  const act = S.members.filter(m => m.status === 'Active').length;
  const order = S.hub.home.filter(k => BOXES[k]), hidden = Object.keys(BOXES).filter(k => !order.includes(k)), ed = S.ui.edit;
  const card = (k, i) => { const b = BOXES[k], h = `<h3>${svg(b.icon)}${b.title}</h3>`;
    const cls = b.full ? ' full' : b.wide ? ' wide' : '';
    return ed ? `<div class="card edit${cls}" draggable="true" data-box="${k}">
        <div class="tools"><span class="grip" title="Drag to move">${svg('grip')}</span>${h}<span class="grow"></span>
        <button class="icon" data-act="boxMove" data-k="${k}" data-d="-1" aria-label="Move ${b.title} earlier"${i ? '' : ' disabled'}>${svg('left')}</button>
        <button class="icon" data-act="boxMove" data-k="${k}" data-d="1" aria-label="Move ${b.title} later"${i < order.length - 1 ? '' : ' disabled'}>${svg('right')}</button>
        <button class="icon" data-act="boxRemove" data-k="${k}" aria-label="Remove ${b.title}">${svg('x')}</button></div>${b.body()}</div>`
      : `<a class="card${cls}" href="#${b.href}">${h}${b.body()}</a>`; };
  const cover = coverUrl(S.hub.cover);
  return `<section class="hello${cover ? ' hascover' : ''}"${cover ? ` style="--cover:url('${cover}')"` : ''}>${logo(60)}<div class="grow"><h1>${esc(S.hub.name)}</h1></div>
    ${ed ? `<button class="btn" data-act="editHome">${svg('check')}Done</button>` : `<button class="btn ghost" data-act="editHome">Customise</button>`}
    ${infoChips()}</section>
  ${ed ? `<div class="editbar"><p>Drag boxes to reorder them, or use the arrows. Remove the ones you don’t need.</p>
    ${hidden.length ? `<div class="chips"><span class="mute">Add a box:</span>${hidden.map(k => `<button class="btn ghost" data-act="boxAdd" data-k="${k}">${svg('plus')}${BOXES[k].title}</button>`).join('')}</div>` : ''}
    <span class="chips"><button class="btn ghost" data-act="boxReset">Reset to default layout</button>${H() && S.guideHidden && GUIDE.some(g => !g.done()) ? `<button class="btn ghost" data-act="showGuide">Show getting started</button>` : ''}</span></div>` : ''}
  ${guidePanel()}
  <div class="cards" id="homecards">${order.map(card).join('') || `<p class="empty">No boxes on your home page. Click Customise to add some.</p>`}</div>`;
};

// Columns a hub can show on the Members page (Customise columns). Name is always shown.
const MCOLS = {
  role: { label: 'Role', cell: m => esc(m.role), sort: m => m.role },
  status: { label: 'Status', cell: m => pill(m.status, STATUS[m.status]), sort: m => Object.keys(STATUS).indexOf(m.status) },
  age: { label: 'Age', cell: m => m.birthday ? `<b>${ageOf(m.birthday)}</b> <small class="mute">· ${esc(ageNote(m.birthday, m)[0].replace('Ages out', 'out'))}</small>` : '<span class="mute">—</span>', sort: m => m.birthday ? -parse(m.birthday) : null, up: 'Youngest first', down: 'Oldest first' },
  ageout: { label: 'Ages out', cell: m => m.birthday ? fmt(ageOut(m.birthday)) : '—', sort: m => ageOut(m.birthday) || null, up: 'Soonest first', down: 'Latest first' },
  birthday: { label: 'Birthday', cell: m => m.birthday ? fmt(m.birthday) : '—', sort: m => m.birthday ? m.birthday.slice(5) : null, up: 'January to December', down: 'December to January' },
  attendance: { label: 'Attendance', cell: m => meter(attStats(m.id).pct), sort: m => attStats(m.id).pct, first: 'desc', up: 'Lowest first', down: 'Highest first' },
  projects: { label: 'Projects', cell: m => `${activeProjects(m.id)} active`, sort: m => activeProjects(m.id), first: 'desc', up: 'Fewest first', down: 'Most first' },
  toplink: { label: 'Toplink access', cell: m => m.toplink ? pill('Yes', 'ok') : pill('No', 'gray'), sort: m => m.toplink ? 1 : 0, first: 'desc', up: 'No first', down: 'Yes first' },
  email: { label: 'Email', cell: m => esc(m.email), sort: m => m.email },
  phone: { label: 'Phone', cell: m => esc(m.phone) || '—', sort: m => m.phone },
  focus: { label: 'Focus area', cell: m => esc(m.focus) || '—', sort: m => m.focus },
  location: { label: 'Location', cell: m => esc(m.location) || '—', sort: m => m.location },
  joined: { label: 'Joined', cell: m => m.joined ? fmt(m.joined) : '—', sort: m => m.joined || null, up: 'Earliest first', down: 'Most recent first' }
};
const activeProjects = id => S.projects.filter(p => p.team.includes(id) && p.status !== 'Completed').length;
const NAMECOL = { label: 'Name', sort: m => m.name };
const sortCol = k => k === 'name' ? NAMECOL : MCOLS[k];
const sortLabel = (k, dir) => { const c = sortCol(k); return `${c.label}: ${dir === 'asc' ? c.up || 'A to Z' : c.down || 'Z to A'}`; };
// Sorting is remembered in this browser. Members without a value (no birthday, say) always come last.
let MSORT = (() => { try { return JSON.parse(localStorage.getItem('hk.msort')) || { k: '', dir: 'asc' }; } catch { return { k: '', dir: 'asc' }; } })();
function sortMembers(list) {
  const c = sortCol(MSORT.k); if (!c) return list;
  const blank = v => v === null || v === undefined || v === '' || Number.isNaN(v);
  const vals = new Map(list.map(m => [m, c.sort(m)])), sign = MSORT.dir === 'desc' ? -1 : 1;
  return [...list].sort((a, b) => {
    const x = vals.get(a), y = vals.get(b);
    if (blank(x) || blank(y)) return blank(x) - blank(y) || a.name.localeCompare(b.name);
    const d = typeof x === 'string' ? x.localeCompare(y, undefined, { sensitivity: 'base', numeric: true }) : x - y;
    return sign * d || a.name.localeCompare(b.name);
  });
}
function setSort(k, dir) { MSORT = k ? { k, dir } : { k: '', dir: 'asc' }; localStorage.setItem('hk.msort', JSON.stringify(MSORT)); render(); }
const sortTh = (k, label) => {
  const on = MSORT.k === k, dir = on ? MSORT.dir : '';
  return `<th${on ? ` aria-sort="${dir === 'asc' ? 'ascending' : 'descending'}"` : ''}><button class="sortbtn${on ? ' on' : ''}" data-act="msort" data-k="${k}" title="${on ? sortLabel(k, dir) + '. Click to ' + (dir === (sortCol(k).first || 'asc') ? 'reverse' : 'turn off sorting') : 'Sort by ' + esc(label)}">${esc(label)}<i aria-hidden="true">${on ? (dir === 'asc' ? '▲' : '▼') : '↕'}</i></button></th>`;
};
VIEWS.members = () => {
  const q = S.ui.q.toLowerCase(), st = S.ui.status;
  const tl = S.ui.toplink, cols = S.hub.memberCols.filter(k => MCOLS[k]);
  if (MSORT.k && MSORT.k !== 'name' && !cols.includes(MSORT.k)) MSORT = { k: '', dir: 'asc' }; // its column was hidden
  const list = sortMembers(S.members.filter(m => (st === 'All' || m.status === st) && (tl === 'All' || (tl === 'Yes') === !!m.toplink)
    && (!q || [m.name, m.role, m.email, m.focus, m.location, m.phone].join(' ').toLowerCase().includes(q))));
  const sorts = ['name', ...cols].flatMap(k => { const f = sortCol(k).first || 'asc'; return [f, f === 'asc' ? 'desc' : 'asc'].map(d => [k + ':' + d, sortLabel(k, d)]); });
  return `<div class="bar">
    <input id="msearch" type="search" placeholder="Search members" aria-label="Search members" value="${esc(S.ui.q)}" data-input="q">
    <select id="mstatus" aria-label="Filter by status" data-input="status">${opts([['All', 'All statuses'], ...Object.keys(STATUS)], st)}</select>
    <select id="mtoplink" aria-label="Filter by Toplink access" data-input="toplink">${opts([['All', 'Any Toplink access'], ['Yes', 'Toplink: yes'], ['No', 'Toplink: no']], tl)}</select>
    <select id="msortsel" class="phoneonly" aria-label="Sort members" data-change="msortSel">${opts([['', 'Sort: none'], ...sorts], MSORT.k ? MSORT.k + ':' + MSORT.dir : '')}</select>
    <span class="grow"></span>
    <button class="btn ghost" data-act="colsForm">Customise columns</button>
    <button class="btn ghost" data-act="importStart" data-kind="members">${svg('upload')}Import</button>
    ${S.lead ? '' : `<button class="btn ghost" data-act="exportHub" data-first="Members">${svg('download')}Download</button>`}
    <button class="btn" data-act="memberForm">${svg('plus')}Add member</button>
  </div>
  <div class="tablewrap"><table class="stack"><thead><tr>${sortTh('name', 'Name')}${cols.map(k => sortTh(k, MCOLS[k].label)).join('')}</tr></thead>
  <tbody>${list.map(m => `<tr data-go="member-${m.id}" tabindex="0">
    <td><span class="who">${av(m.id)}<span><b>${esc(m.name)}</b><small>${esc(m.role)}</small></span></span></td>
    ${cols.map(k => `<td>${MCOLS[k].cell(m)}</td>`).join('')}</tr>`).join('') || (!S.members.length ? `<tr><td colspan="${cols.length + 1}" class="empty"><b>No members yet.</b> ${S.lead ? '' : 'Add them one by one with <b>Add member</b>, or bring them all in from a spreadsheet with <b>Import</b>.'}</td></tr>` : '') || `<tr><td colspan="${cols.length + 1}" class="empty">No members match.${q || st !== 'All' || tl !== 'All' ? ' <button class="linkbtn" data-act="mclear">Clear search and filters</button>' : ''}</td></tr>`}</tbody></table></div>`;
};

VIEWS.member = id => {
  const m = mem(id); if (!m) return `<p class="empty">That member was removed. <a href="#members">Back to members</a></p>`;
  const ps = S.projects.filter(p => p.team.includes(id));
  const hist = past().filter(e => e.att && id in e.att).reverse();
  const a = attStats(id);
  const tasks = S.projects.flatMap(p => p.tasks.filter(t => t.owners.includes(id) && !t.done).map(t => ({ ...t, p })));
  return `<section class="hello">${av(id, 'xl')}<div class="grow"><h1>${esc(m.name)}</h1><p class="mute">${esc(m.role)}${m.focus ? ' · ' + esc(m.focus) : ''}${m.birthday ? ` · ${ageOf(m.birthday)} years old` : ''}</p><p style="margin-top:8px">${pill(...ageNote(m.birthday, m))}</p></div>
    <label>Activity status<select id="pstatus-${id}" data-change="memberStatus" data-id="${id}">${opts(Object.keys(STATUS), m.status)}</select></label></section>
  <div class="bar"><button class="btn ghost" data-act="memberForm" data-id="${id}">Edit details</button><button class="btn ghost danger" data-act="delMember" data-id="${id}">${svg('trash')}Remove</button></div>
  <div class="cols">
    <section class="panel"><h2>Details</h2><dl>
      <dt>Email</dt><dd>${esc(m.email)}</dd><dt>Phone</dt><dd>${esc(m.phone) || '—'}</dd>
      <dt>Birthday</dt><dd>${m.birthday ? fmt(m.birthday, { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}</dd>
      <dt>Age</dt><dd>${m.birthday ? ageOf(m.birthday) : '—'}</dd>
      <dt>${m.status === 'Alumni' && m.autoAlumni ? 'Alumni since' : 'Ages out'}</dt><dd>${m.birthday ? `${fmt(ageOut(m.birthday), { day: 'numeric', month: 'long', year: 'numeric' })} <small class="mute">(${m.autoAlumni ? 'moved automatically at ' + AGE_LIMIT : 'turns ' + AGE_LIMIT})</small>` : '—'}</dd>
      <dt>Location</dt><dd>${esc(m.location) || '—'}</dd><dt>Joined</dt><dd>${fmt(m.joined)}</dd>
      <dt>Toplink access</dt><dd>${m.toplink ? pill('Yes', 'ok') : pill('No', 'gray')}</dd>
      <dt>Notes</dt><dd>${esc(m.notes) || '—'}</dd></dl></section>
    <section class="panel"><h2>Projects</h2>
      ${ps.map(p => `<a class="li" href="#project-${p.id}" style="color:inherit;text-decoration:none"><span class="t"><b>${esc(p.name)}</b><small>${p.lead === id ? 'Lead' : 'Team member'}</small></span>${pill(p.status, PSTATUS[p.status])}</a>`).join('') || '<p class="mute">Not on any projects yet.</p>'}
      ${tasks.length ? `<hr><h3 style="margin-bottom:8px">Open tasks</h3>${tasks.map(t => `<div class="li"><span class="t"><b>${esc(t.title)}</b><small>${esc(t.p.name)} · due ${fmt(t.due, { day: 'numeric', month: 'short' })}</small></span></div>`).join('')}` : ''}</section>
    <section class="panel"><h2>Attendance</h2>
      <p class="big ${rateCls(a.pct)}">${a.pct ?? '—'}${a.pct === null ? '' : '%'}<small>${a.p} of ${a.n} events</small></p>
      ${a.pct !== null ? `<div class="meter ${rateCls(a.pct)}" style="margin-top:10px"><span class="track"><i style="width:${a.pct}%"></i></span></div>` : ''}
      <p class="note" style="margin:8px 0 12px">Counts monthly meetings, meetings of their own projects, and any event they came to. Excused absences don’t count.</p>
      ${hist.slice(0, 8).map(e => { const v = e.att[id], c = counts(e, id); return `<div class="li"><span class="t"><b>${esc(e.title)}</b><small>${fmt(e.date)}${!e.guests.includes(id) ? ' · walk-in' : ''}${v === 'absent' && !c ? ' · optional, not counted' : ''}</small></span>${pill(ATT[v][1], { present: 'ok', absent: c ? 'bad' : 'gray', excused: 'warn' }[v])}</div>`; }).join('') || '<p class="mute">No past events.</p>'}</section>
  </div>`;
};

const ATT_PAGE = 8;
VIEWS.attendance = () => {
  const t = S.ui.atype;
  const main = ['Monthly meeting', 'Project meeting'];
  const all = past().filter(e => e.att && (t === 'All' || e.type === t || (t === 'Other' && !main.includes(e.type))));
  // A window of 8 events ending on the chosen date (or the latest), so older attendance can be corrected
  const upto = S.ui.aupto, end = upto ? all.filter(e => e.date <= upto).length : all.length, start = Math.max(0, end - ATT_PAGE);
  const evs = all.slice(start, end), latest = end >= all.length;
  const ms = S.members.filter(m => m.status !== 'Alumni');
  const range = evs.length ? `${fmt(evs[0].date)} to ${fmt(evs.at(-1).date)}` : '';
  return `<div class="bar">
    <select id="atype" aria-label="Event type" data-input="atype">${opts([['All', 'All event types'], ...main, ['Other', 'Other events']], t)}</select>
    <span class="attnav"><button class="btn ghost sm" data-act="attPage" data-d="${start ? all[start - 1].date : ''}"${start ? '' : ' disabled'} aria-label="Earlier events">‹ Earlier</button>
      <input id="aupto" type="date" aria-label="Show events up to this date" value="${esc(upto)}" max="${today()}" data-change="attUpto" title="Show events up to this date">
      <button class="btn ghost sm" data-act="attPage" data-d="${latest ? '' : (all[end + ATT_PAGE - 1] || {}).date || ''}"${latest ? ' disabled' : ''} aria-label="Later events">Later ›</button>
      ${latest ? '' : `<button class="linkbtn" data-act="attPage" data-d="">Latest</button>`}</span>
    <button class="btn ghost" data-act="importStart" data-kind="events">${svg('upload')}Import past events</button>
    ${S.lead ? '' : `<button class="btn ghost" data-act="exportHub" data-first="Attendance">${svg('download')}Download</button>`}</div>
  <p class="note" style="margin:-6px 0 12px">${evs.length ? `${latest ? 'Latest' : 'Showing'} ${evs.length} of ${all.length} past events, ${range}.` : ''} Click a box to change it. For someone not invited (·), clicks go present, absent, excused, then back to ·.${latest ? '' : ' Rates here count only the events shown.'}</p>
  ${evs.length ? `<div class="tablewrap"><table class="agrid"><thead><tr><th>Member</th>${evs.map(e => `<th title="${esc(e.title)}">${fmt(e.date, { day: 'numeric', month: 'short' })}<small>${esc(e.type.replace(' meeting', ''))}</small></th>`).join('')}<th>Rate</th></tr></thead>
  <tbody>${ms.map(m => { const a = attStats(m.id, evs); return `<tr><td><a href="#member-${m.id}" class="who" style="color:inherit;text-decoration:none">${av(m.id)}<b>${esc(m.name)}</b></a></td>
    ${evs.map(e => { const v = e.att[m.id], inv = e.guests.includes(m.id); return `<td>${v === undefined
      ? `<button class="att none" data-act="att" data-e="${e.id}" data-m="${m.id}" title="Not invited. Click to mark them present." aria-label="${esc(m.name)}, ${esc(e.title)}: not invited. Mark present">·</button>`
      : `<button class="att ${v}${inv ? '' : ' walkin'}${v === 'absent' && !counts(e, m.id) ? ' nc' : ''}" data-act="att" data-e="${e.id}" data-m="${m.id}" title="${inv ? ATT[v][1] : 'Not invited: ' + ATT[v][1].toLowerCase()}${v === 'absent' && !counts(e, m.id) ? ' (optional event, not counted)' : ''}" aria-label="${esc(m.name)}, ${esc(e.title)}: ${inv ? ATT[v][1] : 'not invited, ' + ATT[v][1].toLowerCase()}">${ATT[v][0]}</button>`}</td>`; }).join('')}
    <td><span class="rate ${rateCls(a.pct)}">${a.pct === null ? '—' : a.pct + '%'}</span></td></tr>`; }).join('')}</tbody></table></div>
  <div class="legend">${Object.entries(ATT).map(([k, [s, l]]) => `<span><span class="att ${k}" style="display:grid;place-items:center">${s}</span>${l}</span>`).join('')}
    <span><span class="att present walkin" style="display:grid;place-items:center">✓</span>Dotted: not invited (walk-in)</span>
    <span><span class="att absent nc" style="display:grid;place-items:center">✕</span>Not counted (optional event or not on the project)</span><span>· Not invited</span></div>
  <div class="legend"><b style="color:var(--ink)">Rate colours:</b>${[['r100', '100%'], ['r75', '75–99%'], ['r50', '50–74%'], ['r0', 'Under 50%']].map(([c, l]) => `<span><span class="rate ${c}">${l}</span></span>`).join('')}</div>
  <p class="note" style="margin-top:12px">How rates work: monthly meetings count for everyone, and project meetings count for that project’s team. Coming to any other event (or a walk-in) counts as attended and raises the rate; missing an optional event has no effect. Excused absences never count.</p>`
  : `<p class="empty">${all.length ? 'No events of this type on or before that date.' : 'No past events of this type yet.'}</p>`}`;
};

/* ---------- Project impact ----------
   Each project keeps its "wins": what it achieved, with optional figures (people reached, money raised,
   volunteer hours…). Hub leadership and the project's lead add them; Reports adds the figures up. */
const MEASURES = {
  people: { label: 'People reached', short: n => `${n === 1 ? 'person' : 'people'} reached` },
  money: { label: 'Money raised', short: () => 'raised' },
  volunteers: { label: 'Volunteers involved', short: n => n === 1 ? 'volunteer' : 'volunteers' },
  hours: { label: 'Volunteer hours', short: n => `volunteer hour${n === 1 ? '' : 's'}` },
  partners: { label: 'Partners or clients worked with', short: n => `partner${n === 1 ? '' : 's'} or client${n === 1 ? '' : 's'}` },
  items: { label: 'Items donated or given out', short: n => `item${n === 1 ? '' : 's'} given out` },
  custom: { label: 'Something else…', short: () => '' }
};
const CURRENCIES = ['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'NZD', 'CHF', 'JPY', 'CNY', 'INR', 'SGD', 'HKD', 'AED', 'SAR', 'EGP', 'MAD', 'NGN', 'GHS', 'KES', 'UGX', 'RWF', 'ZAR', 'BRL', 'MXN', 'COP', 'ARS', 'CLP', 'PEN', 'TRY', 'PKR', 'BDT', 'IDR', 'PHP', 'THB', 'VND', 'MYR', 'KRW', 'SEK', 'NOK', 'DKK', 'PLN', 'CZK', 'HUF', 'RON', 'UAH', 'ILS'];
const CUR_BY_COUNTRY = { us: 'USD', gb: 'GBP', ca: 'CAD', au: 'AUD', nz: 'NZD', ch: 'CHF', jp: 'JPY', cn: 'CNY', in: 'INR', sg: 'SGD', hk: 'HKD', ae: 'AED', sa: 'SAR', eg: 'EGP', ma: 'MAD', ng: 'NGN', gh: 'GHS', ke: 'KES', ug: 'UGX', rw: 'RWF', za: 'ZAR', br: 'BRL', mx: 'MXN', co: 'COP', ar: 'ARS', cl: 'CLP', pe: 'PEN', tr: 'TRY', pk: 'PKR', bd: 'BDT', id: 'IDR', ph: 'PHP', th: 'THB', vn: 'VND', my: 'MYR', kr: 'KRW', se: 'SEK', no: 'NOK', dk: 'DKK', pl: 'PLN', cz: 'CZK', hu: 'HUF', ro: 'RON', ua: 'UAH', il: 'ILS',
  at: 'EUR', be: 'EUR', cy: 'EUR', de: 'EUR', ee: 'EUR', es: 'EUR', fi: 'EUR', fr: 'EUR', gr: 'EUR', hr: 'EUR', ie: 'EUR', it: 'EUR', lt: 'EUR', lu: 'EUR', lv: 'EUR', mt: 'EUR', nl: 'EUR', pt: 'EUR', si: 'EUR', sk: 'EUR' };
const homeCurrency = () => localStorage.getItem('hk.cur') || CUR_BY_COUNTRY[countryCode(S.hub.country)] || 'USD';
const num = n => Number(n).toLocaleString(undefined, { maximumFractionDigits: 2 });
const money = (n, cur) => { try { return Number(n).toLocaleString(undefined, { style: 'currency', currency: cur, maximumFractionDigits: n % 1 ? 2 : 0 }); } catch { return `${num(n)} ${cur}`; } };
// "300 people reached", "$5,000 raised", "40 trees planted"
const figText = f => f.k === 'money' ? `${money(f.n, f.cur)} raised` : f.k === 'custom' ? `${num(f.n)} ${f.label}` : `${num(f.n)} ${(MEASURES[f.k] || MEASURES.custom).short(f.n)}`;
// What a figure adds up with: the same measure (and currency, or name for "something else")
const figKey = f => f.k === 'money' ? 'money:' + f.cur : f.k === 'custom' ? 'custom:' + plain(f.label) : f.k;
function sumFigures(wins) {
  const t = new Map();
  wins.forEach(w => w.figures.forEach(f => { const k = figKey(f), x = t.get(k) || { ...f, n: 0, wins: 0 }; x.n += +f.n; x.wins++; t.set(k, x); }));
  const order = Object.keys(MEASURES);
  return [...t.values()].sort((a, b) => order.indexOf(a.k) - order.indexOf(b.k) || b.n - a.n);
}
const figChips = list => list.length ? `<div class="chips figs">${list.map(f => `<span class="fig">${esc(figText(f))}</span>`).join('')}</div>` : '';
const completedOn = p => [...p.history].reverse().find(h => h.to === 'Completed')?.date;
function impactPanel(p, can) {
  if (!S.impactReady) return '';
  if (!p.wins) p.wins = []; // a project just added here
  // A long list shows the latest 3, with "Show all" and, past 3 wins, a period to look at
  if (S.ui.flash && p.wins.some(w => w.id === S.ui.flash)) { S.ui.wper[p.id] = 'all'; S.ui.wjust = S.ui.flash; } // a win opened from search, or just saved: keep it in view
  const per = S.ui.wper[p.id] || 'all', r = per === 'all' ? null : reportRange(per);
  const list = r ? p.wins.filter(w => inRange(w.date, r)) : p.wins, more = S.ui.wall[p.id];
  const shown = list.filter((w, i) => i < 3 || more || w.id === S.ui.flash || w.id === S.ui.wjust);
  const totals = sumFigures(list);
  return `<section class="panel" id="impact"><div class="bar" style="margin:0 0 10px"><h2 style="margin:0">Impact <small class="mute">${r ? `${list.length} of ${p.wins.length}` : p.wins.length} win${p.wins.length === 1 ? '' : 's'}</small></h2>
    <span class="grow"></span>${p.wins.length > 3 ? `<select aria-label="Wins from" data-change="winPer" data-p="${p.id}" style="width:auto">${opts(RPERIODS.map(([k, l]) => [k, l]), per)}</select>` : ''}</div>
    ${totals.length ? `<div class="impacttotals">${totals.map(f => `<div><b>${f.k === 'money' ? esc(money(f.n, f.cur)) : esc(num(f.n))}</b><span>${esc(f.k === 'money' ? `raised (${f.cur})` : f.k === 'custom' ? f.label : MEASURES[f.k].short(f.n))}</span></div>`).join('')}</div>` : ''}
    ${shown.map(w => `<div class="win${S.ui.flash === w.id ? ' flash' : ''}" id="win-${w.id}"><span class="winmark">${svg('star')}</span>
      <${can ? `button class="t taskbtn" data-act="winForm" data-p="${p.id}" data-w="${w.id}"` : 'div class="t taskbtn"'}><b>${esc(w.title)}</b>${w.details ? `<span class="tdet">${esc(w.details)}</span>` : ''}${figChips(w.figures)}<small class="mute">${fmt(w.date)}</small></${can ? 'button' : 'div'}>
      ${can ? `<button class="icon" data-act="delWin" data-p="${p.id}" data-w="${w.id}" aria-label="Delete win ${esc(w.title)}">${svg('trash')}</button>` : ''}</div>`).join('')
      + (list.length > shown.length || (more && list.length > 3) ? `<button class="linkbtn winsmore" data-act="winsMore" data-p="${p.id}">${more ? 'Show only the latest 3' : `Show all ${list.length} wins`}</button>` : '')
      || (r ? `<p class="mute">No wins in this period.</p>` : '')
      || `<p class="mute">${can ? 'No wins yet. Add what this project achieved: people reached, money raised, partners worked with, or anything else worth celebrating.' : 'No wins added yet.'}</p>`}
    ${can ? `<div class="bar" style="margin:14px 0 0"><button class="btn" data-act="winForm" data-p="${p.id}">${svg('plus')}Add a win</button><span class="note">${S.lead && p.status === 'Completed' ? `You can add wins until ${fmt(addDays(completedOn(p) || today(), 30))}, 30 days after the project was completed.` : 'Wins and their figures add up on the Reports page.'}</span></div>` : ''}</section>`;
}
const figRow = (f = { k: 'people', n: '' }) => `<div class="figrow">
  <select name="fk" aria-label="What was measured" data-change="figKind">${opts(Object.entries(MEASURES).map(([k, m]) => [k, m.label]), f.k)}</select>
  <input name="flabel" aria-label="What it is, e.g. trees planted" placeholder="e.g. trees planted" maxlength="40" value="${esc(f.label || '')}"${f.k === 'custom' ? '' : ' hidden'}>
  <select name="fcur" aria-label="Currency"${f.k === 'money' ? '' : ' hidden'}>${opts([...new Set([f.cur || homeCurrency(), ...CURRENCIES])], f.cur || homeCurrency())}</select>
  <input name="fn" type="number" min="0" step="any" inputmode="decimal" aria-label="How many" placeholder="How many" value="${esc(f.n)}">
  <button type="button" class="icon" data-act="figRemove" aria-label="Remove this figure">${svg('x')}</button></div>`;
function winForm(pid, wid) {
  const p = proj(pid); p.wins ||= []; const w = p.wins.find(x => x.id === wid) || { date: today(), title: '', details: '', figures: [] };
  // Only the hub's main login, which sees Finances
  const toFin = !S.lead && S.moneyWins && S.money, linked = toFin && wid && S.money.find(e => e.win === wid);
  open(wid ? 'Edit win' : 'Add a win', `<label>What happened<input name="title" maxlength="200" value="${esc(w.title)}" required placeholder="e.g. Delivered 300 food boxes to three shelters"></label>
    <label>Date<input name="date" type="date" value="${esc(w.date)}" max="${addDays(today(), 366)}" required style="max-width:220px"></label>
    <label>Details (optional)<textarea name="details" maxlength="3000" placeholder="Who it helped, who you worked with, links to photos or press…">${esc(w.details || '')}</textarea></label>
    <div><div class="pickhead"><b>Figures</b> <span class="mute">optional: numbers that add up on the Reports page</span></div>
      <div id="figs">${w.figures.map(figRow).join('')}</div>
      <button type="button" class="btn ghost sm" data-act="figAdd">${svg('plus')}Add a figure</button></div>
    ${toFin ? (linked ? `<p class="note">${svg('money')} The money raised is in Finances as income (${cash(linked.amount)}). Change it there if the amount changed.</p>`
      : `<label class="check"><input type="checkbox" name="tofin" checked> If there’s money raised, also add it to Finances as income</label>`) : ''}`,
    { ok: wid ? 'Save win' : 'Add win', cb: fd => {
      const before = toFin ? moneySet().dismissed : null;
      const ks = fd.getAll('fk'), ls = fd.getAll('flabel'), cs = fd.getAll('fcur'), ns = fd.getAll('fn');
      const figures = ks.map((k, i) => ({ k, n: ns[i] === '' ? NaN : +ns[i], ...(k === 'money' ? { cur: cs[i] } : {}), ...(k === 'custom' ? { label: ls[i].trim() } : {}) }))
        .filter(f => isFinite(f.n) && f.n >= 0 && (f.k !== 'custom' || f.label));
      const m = figures.find(f => f.k === 'money'); if (m) localStorage.setItem('hk.cur', m.cur);
      const d = { title: fd.get('title').trim(), date: fd.get('date'), details: fd.get('details').trim(), figures };
      let win = p.wins.find(x => x.id === wid);
      if (win) Object.assign(win, d); else { win = { id: uid(), ...d }; p.wins.push(win); }
      p.wins.sort((a, b) => b.date.localeCompare(a.date)); S.ui.flash = win.id;
      // Also into Finances: the amount raised in the hub's currency. Other currencies wait on the Finances page.
      const cur = toFin && moneySet().currency, raised = toFin ? winRaised(win) : [], amount = Math.round(raised.filter(f => (f.cur || cur) === cur).reduce((a, f) => a + +f.n, 0) * 100) / 100;
      const addFin = toFin && !linked && fd.get('tofin') && amount > 0, entry = addFin && { id: uid(), ...winEntry(win, p, amount) };
      if (toFin && !linked && raised.length && !fd.get('tofin') && !moneySet().dismissed.includes(win.id)) S.moneySet = { ...moneySet(), dismissed: [...moneySet().dismissed, win.id] };
      else if (toFin && fd.get('tofin') && moneySet().dismissed.includes(win.id)) S.moneySet = { ...moneySet(), dismissed: moneySet().dismissed.filter(x => x !== win.id) };
      const settingsChanged = toFin && S.moneySet && JSON.stringify(S.moneySet.dismissed) !== JSON.stringify(before);
      save(async () => {
        await db.saveWin(win, p.id, H());
        if (entry) { const saved = await db.saveMoney(entry, H()); S.money.unshift(saved); S.money.sort((a, b) => b.date.localeCompare(a.date)); }
        if (settingsChanged) await db.saveMoneySettings(moneySet(), H());
        render();
      }, `${wid ? 'Win saved' : 'Win added'}${entry ? ` and ${cash(amount)} added to Finances as income` : ''}`);
    } });
  if (!wid) $('#figs').insertAdjacentHTML('beforeend', figRow());
}

/* ---------- Reports ----------
   How the hub is doing over a period: events held, attendance trends, most and least active members,
   members joining and leaving, projects started and completed. Everything is worked out in the browser
   from the hub's own data, so nothing new is stored. Print it (or save as PDF) or download it as a spreadsheet. */
const RPERIODS = [['year', 'This year'], ['12m', 'Last 12 months'], ['lastyear', 'Last year'], ['all', 'All time']];
const addDays = (s, n) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
function reportRange(k, offset = 0) {
  const t = today(), y = +t.slice(0, 4);
  if (k === 'year') return { from: `${y - offset}-01-01`, to: offset ? `${y - offset}-${t.slice(5)}` : t, label: offset ? 'this time last year' : String(y) };
  if (k === 'lastyear') return { from: `${y - 1 - offset}-01-01`, to: `${y - 1 - offset}-12-31`, label: String(y - 1 - offset) };
  if (k === '12m') { const to = addDays(t, -365 * offset); return { from: addDays(to, -364), to, label: offset ? 'the 12 months before' : 'the last 12 months' }; }
  return { from: '0000-01-01', to: t, label: 'all time' };
}
const inRange = (d, r) => !!d && d >= r.from && d <= r.to;
const avg = a => a.length ? Math.round(a.reduce((x, y) => x + y, 0) / a.length) : null;
function reportData(r) {
  const evs = past().filter(e => inRange(e.date, r)), taken = evs.filter(e => e.att);
  const monthly = taken.filter(e => e.type === 'Monthly meeting');
  const people = S.members.filter(m => m.status !== 'Alumni' || inRange(m.alumniSince, r))
    .map(m => ({ m, ...attStats(m.id, taken) })).filter(x => x.n);
  const rank = [...people].sort((a, b) => b.pct - a.pct || b.p - a.p || a.m.name.localeCompare(b.m.name));
  const done = S.projects.map(p => ({ p, date: [...p.history].reverse().find(h => h.to === 'Completed')?.date })).filter(x => x.p.status === 'Completed' && inRange(x.date, r));
  return {
    evs, taken, monthly, rank,
    rate: avg(monthly.map(eventRate)), allRate: avg(taken.map(eventRate)),
    joined: S.members.filter(m => inRange(m.joined, r)), left: S.members.filter(m => inRange(m.alumniSince, r)),
    done: done.sort((a, b) => b.date.localeCompare(a.date)),
    started: S.projects.filter(p => inRange(p.history[0]?.date, r)),
    wins: S.projects.flatMap(p => (p.wins || []).filter(w => inRange(w.date, r)).map(w => ({ ...w, p }))).sort((a, b) => b.date.localeCompare(a.date)),
    noRecord: S.members.filter(m => m.status !== 'Alumni' && !people.some(x => x.m.id === m.id)).length
  };
}
// A change against the same stretch of the year before, e.g. "▲ 6 points on 2025"
function delta(now, before, unit, label) {
  if (now === null || before === null || S.ui.rperiod === 'all') return '';
  const d = now - before;
  return `<small class="delta ${d > 0 ? 'up' : d < 0 ? 'down' : ''}">${d ? `${d > 0 ? '▲' : '▼'} ${Math.abs(d)} ${unit}${Math.abs(d) === 1 ? '' : 's'} ${unit === 'point' ? (d > 0 ? 'higher' : 'lower') : d > 0 ? 'more' : 'fewer'} than` : 'Same as'} ${esc(label)}</small>`;
}
// Thin bars with a light grid; point at (or tab to) a bar to see its value
function bars(list, max, title, unit = '') {
  if (!list.length) return '<p class="mute">Nothing to show for this period.</p>';
  const mid = max / 2, lab = v => (Number.isInteger(v) ? v : '') + (Number.isInteger(v) ? unit : '');
  return `<div class="chart" role="img" aria-label="${esc(title)}"><div class="yaxis" aria-hidden="true"><span>${lab(max)}</span><span>${lab(mid)}</span><span>${lab(0)}</span></div><div class="bars" style="--n:${list.length}">${list.map(b =>
    `<div class="bcol" tabindex="0" data-tip="${esc(b.tip)}"><i style="height:${max ? Math.max(b.v ? 2 : 0, b.v / max * 100) : 0}%"></i></div>`).join('')}</div>
    <div></div><div class="blabels" style="--n:${list.length}">${list.map((b, i) => `<span>${list.length > 14 && i % 2 ? '' : esc(b.label)}</span>`).join('')}</div></div>
    <details class="astable"><summary>Show as a table</summary><table><tbody>${list.map(b => `<tr><td>${esc(b.tip.split(': ')[0])}</td><td>${esc(b.tip.split(': ').slice(1).join(': '))}</td></tr>`).join('')}</tbody></table></details>`;
}
function months(r, evs) {
  const first = r.from === '0000-01-01' ? (evs[0]?.date || today()) : r.from, out = [];
  for (let d = parse(first.slice(0, 7) + '-01'); iso(d) <= r.to; d.setMonth(d.getMonth() + 1)) out.push(iso(d).slice(0, 7));
  return out.slice(-24);
}
const memberRow = x => `<li class="li"><a href="#member-${x.m.id}" class="who">${av(x.m.id)}<span class="t"><b>${esc(x.m.name)}</b><small>${x.p} of ${x.n} event${x.n === 1 ? '' : 's'}${x.m.status === 'Alumni' ? ' · now alumni' : ''}</small></span></a>${meter(x.pct)}</li>`;
VIEWS.reports = () => {
  const k = S.ui.rperiod, r = reportRange(k), D = reportData(r);
  const prevR = reportRange(k, 1), P = k === 'all' ? null : reportData(prevR);
  const top = D.rank.slice(0, 5), low = D.rank.slice(Math.max(5, D.rank.length - 5)).reverse();
  const mm = D.monthly.slice(-24), ms = months(r, D.evs);
  const perMonth = ms.map(m => ({ m, n: D.evs.filter(e => e.date.startsWith(m)).length }));
  const byType = Object.keys(ETYPES).map(t => [t, D.evs.filter(e => (ETYPES[e.type] ? e.type : 'Other') === t).length]).filter(x => x[1]);
  const period = k === 'all' ? 'All time' : `${fmt(r.from)} to ${fmt(r.to)}`;
  return `<div class="bar noprint"><select aria-label="Period" data-input="rperiod">${opts(RPERIODS, k)}</select><span class="grow"></span>
    <button class="btn ghost" data-act="printReport">${svg('documents')}Print or save as PDF</button>
    <button class="btn ghost" data-act="exportReport">${svg('download')}Download</button></div>
  <div class="printhead"><b>${esc(S.hub.name)}</b> · Hub report · ${esc(RPERIODS.find(x => x[0] === k)[1])} (${esc(period)}) · Made with Hubkeeper on ${fmt(today())}</div>
  <p class="note noprint" style="margin:-6px 0 14px">${esc(period)}.${P ? ` Compared with ${esc(prevR.label)}.` : ''} Worked out from your events, attendance, members and projects.</p>
  <div class="tiles">
    <div class="tile"><span>Events held</span><b>${D.evs.length}</b>${P ? delta(D.evs.length, P.evs.length, 'event', prevR.label) : ''}</div>
    <div class="tile"><span>Monthly meeting attendance</span><b>${D.rate === null ? '—' : D.rate + '%'}</b>${P ? delta(D.rate, P.rate, 'point', prevR.label) : ''}<small class="mute">${D.monthly.length ? `average of ${D.monthly.length} meeting${D.monthly.length === 1 ? '' : 's'}` : 'no attendance taken yet'}</small></div>
    <div class="tile"><span>Members</span><b>${S.members.filter(m => m.status === 'Active').length}<small> active now</small></b><small class="mute">${D.joined.length} joined · ${D.left.length} became alumni</small></div>
    <div class="tile"><span>Projects completed</span><b>${D.done.length}</b>${P ? delta(D.done.length, P.done.length, 'project', prevR.label) : ''}<small class="mute">${D.started.length} started · ${S.projects.filter(p => p.status === 'In progress').length} in progress now</small></div>
  </div>
  <div class="rgrid">
    <section class="panel"><h2>Monthly meeting attendance</h2><p class="note">Share of invited members who came to each monthly meeting (excused absences left out).</p>
      ${bars(mm.map(e => ({ v: eventRate(e), label: fmt(e.date, { month: 'short' }), tip: `${fmt(e.date)}: ${eventRate(e)}% (${Object.values(e.att).filter(v => v === 'present').length} came)` })), 100, 'Attendance at each monthly meeting', '%')}</section>
    <section class="panel"><h2>Events per month</h2><p class="note">${byType.map(([t, n]) => `${esc(t)} ${n}`).join(' · ') || 'No events in this period.'}</p>
      ${D.evs.length ? bars(perMonth.map(x => ({ v: x.n, label: parse(x.m + '-01').toLocaleDateString(undefined, { month: 'short' }), tip: `${parse(x.m + '-01').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}: ${x.n} event${x.n === 1 ? '' : 's'}` })), Math.max(2, ...perMonth.map(x => x.n + x.n % 2)), 'Events held each month') : ''}</section>
    <section class="panel"><h2>Most active</h2><p class="note">Best attendance rate in this period, counted the same way as the Attendance page.</p>
      ${top.length ? `<ul class="plain">${top.map(memberRow).join('')}</ul>` : '<p class="mute">No attendance taken in this period.</p>'}</section>
    <section class="panel"><h2>Least active</h2><p class="note">Lowest attendance rate: a good list for a friendly check-in.</p>
      ${low.length ? `<ul class="plain">${low.map(memberRow).join('')}</ul>` : `<p class="mute">${top.length ? 'Not enough members to compare yet.' : 'No attendance taken in this period.'}</p>`}
      ${D.noRecord ? `<p class="note">${D.noRecord} current member${D.noRecord === 1 ? ' has' : 's have'} no attendance counted in this period.</p>` : ''}</section>
    ${S.impactReady ? impactReport(D, r) : ''}
    <section class="panel wide"><h2>Projects completed</h2>
      ${D.done.length ? `<ul class="plain">${D.done.map(({ p, date }) => `<li class="li"><a href="#project-${p.id}" class="t" style="color:inherit;text-decoration:none"><b>${esc(p.name)}</b><small>Completed ${fmt(date)}${p.lead ? ` · led by ${esc(name(p.lead))}` : ''} · ${p.team.length} on the team${p.tasks.length ? ` · ${p.tasks.filter(t => t.done).length} of ${p.tasks.length} tasks done` : ''}</small></a></li>`).join('')}</ul>` : '<p class="mute">No projects completed in this period.</p>'}</section>
  </div>`;
};
function impactReport(D, r) {
  const totals = sumFigures(D.wins), projects = [...new Set(D.wins.map(w => w.p))];
  const head = `<h2>Impact</h2><p class="note">${D.wins.length ? `${D.wins.length} win${D.wins.length === 1 ? '' : 's'} across ${projects.length} project${projects.length === 1 ? '' : 's'}, from the Impact section of each project.` : 'Wins added in the Impact section of each project show here, with their figures added up.'}</p>`;
  if (!D.wins.length) return `<section class="panel wide" id="impactreport">${head}<p class="mute">No wins in this period yet. Open a project and choose <b>Add a win</b>.</p></section>`;
  const keys = totals.map(figKey), sel = keys.includes(S.ui.rmeasure) ? S.ui.rmeasure : keys[0], cur = totals.find(f => figKey(f) === sel);
  const asc = [...D.wins].reverse(), ms = months(r, asc);
  const per = ms.map(m => ({ m, n: D.wins.filter(w => w.date.startsWith(m)).flatMap(w => w.figures).filter(f => figKey(f) === sel).reduce((a, f) => a + +f.n, 0) }));
  const label = f => f.k === 'money' ? `Money raised (${f.cur})` : f.k === 'custom' ? f.label[0].toUpperCase() + f.label.slice(1) : MEASURES[f.k].label;
  const val = (f, n) => f.k === 'money' ? money(n, f.cur) : num(n);
  const top = Math.max(...per.map(x => x.n)), nice = top ? (() => { const e = 10 ** Math.floor(Math.log10(top)), c = [1, 2, 2.5, 5, 10].find(c => c * e >= top); return c * e; })() : 1;
  return `<section class="panel wide" id="impactreport">${head}
    <div class="impacttotals large">${totals.map(f => `<div><b>${esc(val(f, f.n))}</b><span>${esc(f.k === 'money' ? `raised (${f.cur})` : f.k === 'custom' ? f.label : MEASURES[f.k].short(f.n))}</span><small class="mute">from ${f.wins} win${f.wins === 1 ? '' : 's'}</small></div>`).join('') || '<p class="mute">No figures added to these wins.</p>'}</div>
    ${cur ? `<div class="impactchart"><div class="bar" style="margin:16px 0 0"><h3 style="margin:0">By month</h3><span class="grow"></span>${totals.length > 1 ? `<select class="noprint" aria-label="Figure to chart" data-input="rmeasure">${opts(totals.map(f => [figKey(f), label(f)]), sel)}</select>` : `<span class="mute">${esc(label(cur))}</span>`}</div>
      ${bars(per.map(x => ({ v: x.n, label: parse(x.m + '-01').toLocaleDateString(undefined, { month: 'short' }), tip: `${parse(x.m + '-01').toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}: ${val(cur, x.n)}` })), nice, `${label(cur)} each month`)}</div>` : ''}
    <div class="impactsplit">
      <div><h3>By project</h3><ul class="plain">${projects.map(p => { const ws = D.wins.filter(w => w.p === p); return `<li class="li"><a href="#project-${p.id}" class="t" style="color:inherit;text-decoration:none"><b>${esc(p.name)}</b><small>${ws.length} win${ws.length === 1 ? '' : 's'}</small>${figChips(sumFigures(ws))}</a></li>`; }).join('')}</ul></div>
      <div><h3>Latest wins${D.wins.length > 5 ? ` <small class="mute">${S.ui.rwinsAll ? D.wins.length : `5 of ${D.wins.length}`}</small>` : ''}</h3><ul class="plain">${D.wins.slice(0, S.ui.rwinsAll ? D.wins.length : 5).map(w => `<li class="li"><a href="#project-${w.p.id}" class="t" data-act="openWin" data-p="${w.p.id}" data-w="${w.id}" style="color:inherit;text-decoration:none"><b>${esc(w.title)}</b><small>${fmt(w.date)} · ${esc(w.p.name)}</small>${figChips(w.figures)}</a></li>`).join('')}</ul>${D.wins.length > 5 ? `<button class="linkbtn noprint" data-act="rwinsAll">${S.ui.rwinsAll ? 'Show only the latest 5' : `Show all ${D.wins.length} wins`}</button>` : ''}
        ${D.wins.length > 8 ? `<p class="note">${D.wins.length - 8} more in the download.</p>` : ''}</div>
    </div></section>`;
}
async function exportReport() {
  try { await loadScript(XLSX_URL); } catch { return toast('The spreadsheet tool couldn’t load. Check your connection and try again.'); }
  const k = S.ui.rperiod, r = reportRange(k), D = reportData(r), X = window.XLSX, wb = X.utils.book_new();
  const add = (n, rows) => { const ws = X.utils.json_to_sheet(rows.length ? rows : [{ [n]: 'Nothing in this period' }]); ws['!cols'] = Object.keys(rows[0] || { [n]: '' }).map(c => ({ wch: Math.min(48, Math.max(c.length, ...rows.map(x => String(x[c] ?? '').length)) + 2) })); X.utils.book_append_sheet(wb, ws, n); };
  add('Summary', [
    { Measure: 'Period', Value: k === 'all' ? 'All time' : `${r.from} to ${r.to}` },
    { Measure: 'Events held', Value: D.evs.length },
    { Measure: 'Monthly meeting attendance (average)', Value: D.rate === null ? '' : D.rate + '%' },
    { Measure: 'Attendance at all events (average)', Value: D.allRate === null ? '' : D.allRate + '%' },
    { Measure: 'Active members now', Value: S.members.filter(m => m.status === 'Active').length },
    { Measure: 'Members joined', Value: D.joined.length }, { Measure: 'Members who became alumni', Value: D.left.length },
    { Measure: 'Projects started', Value: D.started.length }, { Measure: 'Projects completed', Value: D.done.length }]);
  add('Member attendance', D.rank.map(x => ({ Member: x.m.name, Status: x.m.status, Attended: x.p, Counted: x.n, Rate: x.pct + '%' })));
  add('Events', D.evs.map(e => ({ Date: e.date, Event: e.title, Type: e.type, 'Attendance taken': e.att ? 'Yes' : 'No', Attendance: e.att ? eventRate(e) + '%' : '' })));
  add('Impact totals', sumFigures(D.wins).map(f => ({ Figure: f.k === 'money' ? `Money raised (${f.cur})` : f.k === 'custom' ? f.label : MEASURES[f.k].label, Total: f.n, 'From wins': f.wins })));
  add('Wins', D.wins.map(w => ({ Date: w.date, Project: w.p.name, Win: w.title, Figures: w.figures.map(figText).join('; '), Details: w.details })));
  add('Projects completed', D.done.map(({ p, date }) => ({ Project: p.name, Completed: date, Lead: p.lead ? name(p.lead) : '', Team: p.team.length, 'Tasks done': `${p.tasks.filter(t => t.done).length} of ${p.tasks.length}` })));
  X.writeFile(wb, `${S.hub.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Hub'} - Hub report - ${k === 'all' ? 'all time' : r.from + ' to ' + r.to}.xlsx`);
  toast('Report downloaded');
}

// The first time a project lead signs in: what they can see and do
const leadWelcome = () => !S.lead || !S.leadWelcome ? '' : `<section class="panel guide" id="leadwelcome"><div class="guidehead"><div class="grow">
  <h2>Welcome, ${esc(name(S.lead.memberId).split(' ')[0])}!</h2><p class="note">${esc(S.hub.name)} has made you a project lead on Hubkeeper. Here’s what you can do:</p></div></div>
  <ul class="steps plain">
    <li><span class="tick">${svg('projects')}</span><span class="grow"><b>Run your project</b><small class="mute">Update its status, add tasks, and assign them to your team${S.lead.projects.length ? `: ${S.projects.filter(p => S.lead.projects.includes(p.id)).map(p => esc(p.name)).join(', ')}` : ''}.</small></span></li>
    <li><span class="tick">${svg('calendar')}</span><span class="grow"><b>Schedule project meetings</b><small class="mute">They go on the hub’s calendar, and your team is invited.</small></span></li>
    <li><span class="tick">${svg('documents')}</span><span class="grow"><b>Keep your project’s files</b><small class="mute">In its folder on the Documents page, plus any folders the hub shares with project leads.</small></span></li>
  </ul>
  <p class="note">You see the hub’s projects and calendar while you lead an active project, and for 30 days after it’s completed, so you can add its wins. Members’ details, attendance and messages stay with the hub’s leadership team.</p>
  <div class="bar" style="margin:12px 0 0"><button class="btn" data-act="leadWelcomeOk">Got it</button></div></section>`;

VIEWS.projects = () => `${leadWelcome()}<div class="bar"><p class="mute">${S.lead ? `${S.projects.length} projects. You can update the ${S.lead.projects.length === 1 ? 'one' : 'ones'} you lead.` : `${S.projects.length} projects. Open one to update its status and tasks.`}</p><span class="grow"></span>${S.lead ? '' : `<button class="btn ghost" data-act="importStart" data-kind="projects">${svg('upload')}Import</button><button class="btn" data-act="projectForm">${svg('plus')}New project</button>`}</div>
  <div class="board">${Object.keys(PSTATUS).map(s => { const list = S.projects.filter(p => p.status === s); return `<section class="lane"><h3><span>${s}</span><span class="mute">${list.length}</span></h3>
  ${list.map(p => { const d = p.tasks.filter(t => t.done).length, n = p.tasks.length; return `<a class="pcard" href="#project-${p.id}"><b>${esc(p.name)}${S.lead && mine(p) ? ` ${pill('You lead', 'acc')}` : ''}</b>
    <span class="meter"><span class="track"><i style="width:${n ? d / n * 100 : 0}%"></i></span><small>${d}/${n}</small></span>
    <span class="pmeta">${av(p.lead)}<span>${esc(name(p.lead))}</span><span class="grow"></span><span>${p.due ? 'Due ' + fmt(p.due, { day: 'numeric', month: 'short' }) : ''}</span></span></a>`; }).join('') || '<p class="note" style="padding:4px">None</p>'}</section>`; }).join('')}</div>`;

VIEWS.project = id => {
  const p = proj(id); if (!p) return `<p class="empty">That project was deleted. <a href="#projects">Back to projects</a></p>`;
  const d = p.tasks.filter(t => t.done).length, n = p.tasks.length;
  const meets = sorted().filter(e => e.project === id), can = mine(p), ro = can ? '' : ' disabled';
  const lm = mem(p.lead);
  return `<section class="hello"><div class="grow"><h1>${esc(p.name)}</h1><p class="mute">Led by ${esc(name(p.lead))}${p.due ? ' · due ' + fmt(p.due) : ''}${!S.lead && lm && p.status !== 'Completed' ? ` · <button class="linkbtn" data-act="leadInvite" data-id="${id}">Invite ${esc(lm.name.split(' ')[0])} to Hubkeeper</button>` : ''}</p></div>
    ${can ? `<label>Status<select id="projstatus-${id}" data-change="projStatus" data-id="${id}">${opts(Object.keys(PSTATUS), p.status)}</select></label>` : pill(p.status, 'gray')}</section>
  ${can ? `<div class="bar"><button class="btn ghost" data-act="projectForm" data-id="${id}">Edit project</button><button class="btn ghost" data-act="eventForm" data-project="${id}">${svg('calendar')}Schedule meeting</button>${S.lead ? '' : `<button class="btn ghost danger" data-act="delProject" data-id="${id}">${svg('trash')}Delete</button>`}</div>` : `<p class="note" style="margin-bottom:16px">You can see this project. Only its lead and the hub’s leadership can change it.</p>`}
  <div class="projgrid"><div class="pcol pmain">
    <section class="panel" id="tasks"><h2>Tasks <small class="mute">${d} of ${n} done</small></h2>
      <div class="track" style="margin-bottom:14px"><i style="width:${n ? d / n * 100 : 0}%"></i></div>
      ${p.tasks.map(t => `<div class="task${t.done ? ' done' : ''}${S.ui.flash === t.id ? ' flash' : ''}" id="task-${t.id}"><input type="checkbox" id="t-${t.id}" data-change="task" data-p="${id}" data-t="${t.id}"${t.done ? ' checked' : ''}${ro} aria-label="Done: ${esc(t.title)}">
        <${can ? `button class="t taskbtn" data-act="taskForm" data-p="${id}" data-t="${t.id}"` : 'div class="t taskbtn"'}><b>${esc(t.title)}</b>${t.details ? `<span class="tdet">${esc(t.details)}</span>` : ''}<small class="mute">${esc(assigned(t))}${t.due ? ' · due ' + fmt(t.due, { day: 'numeric', month: 'short' }) : ''}</small></${can ? 'button' : 'div'}>
        ${can ? `<button class="icon" data-act="delTask" data-p="${id}" data-t="${t.id}" aria-label="Delete task ${esc(t.title)}">${svg('trash')}</button>` : ''}</div>`).join('') || '<p class="mute">No tasks yet.</p>'}
      ${can ? `<div class="bar" style="margin:14px 0 0"><button class="btn" data-act="taskForm" data-p="${id}">${svg('plus')}Add task</button><span class="note">Click a task to see or edit its details.</span></div>` : ''}</section>
    ${impactPanel(p, !S.lead || S.lead.winProjects.includes(p.id))}
  </div><div class="pcol pside">
    <section class="panel"><h2>About</h2><p>${esc(p.desc) || '<span class="mute">No description.</span>'}</p><hr>
      <h3 style="margin-bottom:10px">Team</h3><div class="chips">${p.team.map(m => S.lead ? `<span class="chipm">${av(m)}${esc(name(m))}</span>` : `<a class="chipm" href="#member-${m}">${av(m)}${esc(name(m))}</a>`).join('')}</div></section>
    ${budgetPanel(p)}
    <section class="panel"><h2>Meetings</h2>${meets.map(e => `<button class="li" data-act="viewEvent" data-id="${e.id}" style="width:100%;background:none;border-left:0;border-right:0;border-bottom:0;text-align:left;cursor:pointer">${dateBox(e.date)}<span class="t"><b>${esc(e.title)}</b><small>${time12(e.start)}</small></span></button>`).join('') || '<p class="mute">No meetings scheduled.</p>'}</section>
    <section class="panel"><h2>Status history</h2><ul class="timeline">${[...p.history].reverse().map(h => `<li><b>${h.from ? `${esc(h.from)} → ${esc(h.to)}` : `Created as ${esc(h.to)}`}</b><br><small class="mute">${fmt(h.date)}</small></li>`).join('')}</ul></section>
  </div></div>`;
};

VIEWS.calendar = () => {
  syncReplies();
  const c = S.ui.cal || today().slice(0, 7); const [y, m] = c.split('-').map(Number);
  const first = new Date(y, m - 1, 1), lead = (first.getDay() + 6) % 7, days = new Date(y, m, 0).getDate();
  const weeks = Math.ceil((lead + days) / 7), t = today();
  const cells = Array.from({ length: weeks * 7 }, (_, i) => iso(new Date(y, m - 1, 1 - lead + i)));
  return `<div class="calhead">
    <button class="icon" data-act="calMove" data-d="-1" aria-label="Previous month">${svg('left')}</button>
    <h2>${first.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2>
    <button class="icon" data-act="calMove" data-d="1" aria-label="Next month">${svg('right')}</button>
    <button class="btn ghost" data-act="calMove" data-d="0">Today</button><span class="grow"></span>
    ${S.lead ? '' : `<button class="btn ghost" data-act="importStart" data-kind="events">${svg('upload')}Import</button>`}
    ${S.lead && !S.lead.projects.length ? '' : `<button class="btn" data-act="eventForm">${svg('plus')}${S.lead ? 'New project meeting' : 'New event'}</button>`}</div>
  ${S.hub.google ? `<p class="sync"><span class="dot"></span>Events go into the Google Calendar of ${esc(S.hub.google)}, which emails the invites. Replies update here.</p>`
    : `<p class="sync"><span class="dot" style="background:var(--warn)"></span>Events are saved in Hubkeeper only. ${S.lead ? 'Invites are emailed once the hub’s leadership connects Google.' : '<a href="#account">Connect Google</a> to send invites with a Meet link and see guests’ replies.'}</p>`}
  <div class="grid7 dows">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => `<div>${d}</div>`).join('')}</div>
  <div class="grid7 month">${cells.map(d => { const evs = sorted().filter(e => e.date === d); return `<div class="day${d.slice(0, 7) !== c ? ' other' : ''}${d === t ? ' today' : ''}" data-act="eventForm" data-date="${d}" aria-label="${fmt(d, { weekday: 'long', day: 'numeric', month: 'long' })}">
    <span class="dn">${parse(d).getDate()}</span>${evs.map(e => `<button class="chip" style="--c:${ETYPES[e.type] || ETYPES.Other}" data-act="viewEvent" data-id="${e.id}" title="${esc(e.title)}">${time12(e.start).replace(':00', '').replace(' ', '')} ${esc(e.title)}</button>`).join('')}</div>`; }).join('')}</div>
  <section class="agenda"><h2>Upcoming</h2>${upcoming().map(e => { const r = tally(e); return `<button class="li" data-act="viewEvent" data-id="${e.id}" style="width:100%;background:none;border-left:0;border-right:0;border-bottom:0;text-align:left;cursor:pointer;color:inherit">${dateBox(e.date)}<span class="t"><b>${esc(e.title)}</b><small>${esc(e.type)} · ${time12(e.start)}–${time12(e.end)} · ${esc(where(e))}</small></span><span class="tally">${pill(r.yes + ' going', 'ok')}${r.maybe ? pill(r.maybe + ' maybe', 'warn') : ''}${r.no ? pill(r.no + ' declined', 'bad') : ''}${r.none ? pill(r.none + ' no reply', 'gray') : ''}</span></button>`; }).join('') || '<p class="mute">Nothing scheduled.</p>'}</section>`;
};

VIEWS.documents = () => {
  const f = S.ui.folder;
  const all = S.folders.flatMap(x => x.files.map(file => ({ ...file, folder: x })));
  const list = (f === 'all' ? all : all.filter(x => x.folder.id === f)).sort((a, b) => b.date.localeCompare(a.date));
  const used = all.reduce((a, x) => a + x.size, 0);
  const writable = S.folders.filter(myFolder), cur = S.folders.find(x => x.id === f), curProj = cur?.project && proj(cur.project);
  return `<div class="bar"><p class="mute">${S.lead ? 'Your project’s folder, and folders the hub has opened to project leads.' : `${all.length} files · ${size(used)} used`}</p><span class="grow"></span>
    ${S.lead ? '' : `<button class="btn ghost" data-act="folderForm">${svg('plus')}New folder</button>`}
    <button class="btn" data-act="uploadForm"${writable.length ? '' : ` disabled title="${S.lead ? 'You can add files to your project’s folder' : 'Create a folder first'}"`}>${svg('upload')}Upload files</button></div>
  <div class="folders" role="tablist" aria-label="Folders"><button class="${f === 'all' ? 'on' : ''}" data-act="folder" data-id="all" role="tab" aria-selected="${f === 'all'}">All files <span>${all.length}</span></button>
    ${S.folders.map(x => `<button class="${f === x.id ? 'on' : ''}" data-act="folder" data-id="${x.id}" role="tab" aria-selected="${f === x.id}"${x.project ? ' title="This project’s own folder"' : x.open ? ' title="Open to project leads"' : ''}>${svg(x.project ? 'projects' : 'documents')}${esc(x.name)}${!S.lead && x.open ? ' <small class="openmark">leads</small>' : ''} <span>${x.files.length}</span></button>`).join('')}</div>
  ${cur && !S.lead ? `<div class="bar foldbar"><p class="note">${curProj ? `${esc(curProj.name)}’s own folder. Its lead can open it and add files.` : cur.open ? 'Project leads can open this folder (but not change it).' : 'Only the hub’s leadership can open this folder.'}</p><span class="grow"></span>
    ${curProj ? '' : `<button class="btn ghost sm" data-act="folderOpen" data-id="${f}">${svg(cur.open ? 'x' : 'check')}${cur.open ? 'Close to project leads' : 'Open to project leads'}</button>`}
    <button class="btn ghost sm" data-act="folderRename" data-id="${f}">${svg('edit')}Rename folder</button>${curProj ? '' : `<button class="btn ghost sm danger" data-act="folderDelete" data-id="${f}">${svg('trash')}Delete folder</button>`}</div>`
    : cur && S.lead && !myFolder(cur) ? '<p class="note foldbar">You can open the files in this folder. Only the hub’s leadership can change it.</p>' : ''}
  <div class="tablewrap"><table class="stack"><thead><tr><th>Name</th><th>Folder</th><th>Size</th><th>Added</th><th><span class="mute">Actions</span></th></tr></thead><tbody>
  ${list.map(x => `<tr id="file-${x.id}"${S.ui.flash === x.id ? ' class="flash"' : ''}><td><span class="who"><span class="ftype">${esc(x.name.split('.').pop().slice(0, 4))}</span><button class="linkbtn" data-act="openFile" data-id="${x.id}" title="Open"><b>${esc(x.name)}</b></button></span></td><td>${esc(x.folder.name)}</td><td>${size(x.size)}</td><td>${fmt(x.date)}</td>
    <td><span class="acts"><button class="icon" data-act="openFile" data-dl="1" data-id="${x.id}" aria-label="Download ${esc(x.name)}" title="Download">${svg('download')}</button>${myFolder(x.folder) ? `<button class="icon" data-act="fileForm" data-id="${x.id}" aria-label="Rename or move ${esc(x.name)}" title="Rename or move">${svg('edit')}</button><button class="icon" data-act="delFile" data-f="${x.folder.id}" data-id="${x.id}" aria-label="Delete ${esc(x.name)}" title="Delete">${svg('trash')}</button>` : ''}</span></td></tr>`).join('') || `<tr><td colspan="5" class="empty">${f === 'all' ? 'No files yet. Use Upload files, or drop files here.' : 'This folder is empty. Drop files here to upload them.'}</td></tr>`}
  </tbody></table></div>
  <p class="note" style="margin-top:12px">Files up to 50 MB each. Only your hub can open them; links to a file work for a few minutes, so share the file itself rather than the link.</p>`;
};

VIEWS.messages = () => {
  const c = S.convs.find(x => x.id === S.ui.conv) || S.convs[0];
  const canPost = c && (c.kind !== 'channel' || (S.admin && !S.ui.asHub));
  const mine = (cv, m) => cv.kind === 'channel' ? m.from === 'Global admin' && m.hub === H() && S.admin && !S.ui.asHub : m.hub === H();
  const draft = S.ui.draft || ''; S.ui.draft = '';
  return `<div class="bar"><p class="mute">Private conversations with other hubs. “All hubs” is for announcements from global admins.</p><span class="grow"></span>${H() ? `<button class="btn" data-act="convForm">${svg('plus')}New conversation</button>` : ''}</div>
  <div class="msgs">
    <div class="list">${S.convs.map(x => { const l = x.msgs[x.msgs.length - 1]; return `<button class="conv${x === c ? ' on' : ''}" data-act="conv" data-id="${x.id}">
      <span class="logo" style="width:36px;height:36px;font-size:13px;${x.kind === 'channel' ? '' : 'background:var(--pale);color:var(--accent)'}">${x.kind === 'channel' ? '#' : esc(ini(x.name))}</span>
      <span class="t"><b>${esc(x.name)}</b><small>${l ? esc(mine(x, l) ? 'You: ' + l.text : l.text) : 'No messages yet'}</small></span>${x.unread ? `<span class="badge" aria-label="${x.unread} unread">${countLabel(x.unread)}</span>` : ''}</button>`; }).join('')}</div>
    ${c ? `<div class="thread"><header><b>${esc(c.name)}</b>${c.kind === 'channel' ? pill('Announcements', 'acc') : ''}${c.other && hubTz(c.other) && hubTz(c.other) !== myTz() ? ` <small class="tztag" title="${esc(hubTz(c.other))}">${esc(nowIn(hubTz(c.other)))} there now</small>` : ''}<span class="grow"></span>
        ${c.kind === 'channel' && S.admin ? `<label class="check" style="font-weight:400"><input type="checkbox" id="ashub" data-change="asHub"${S.ui.asHub ? ' checked' : ''}>Preview as a hub</label>` : ''}</header>
      <div class="feed">${c.msgs.map((m, i) => { const me = mine(c, m); const [d, t] = m.at.split('T'); return `<div class="msg${me ? ' me' : ''}"><small>${me ? 'You' : esc(m.from)} · ${fmt(d, { day: 'numeric', month: 'short' })}, ${time12(t)}</small><p>${esc(m.text)}</p>
        ${c.kind === 'channel' && !canPost && m.hub && m.hub !== H() ? `<button class="linkbtn" data-act="replyPriv" data-i="${i}">Reply privately</button>` : ''}</div>`; }).join('') || '<p class="empty">Say hello.</p>'}</div>
      ${canPost ? `<form class="composer" data-form="msg" data-id="${c.id}"><input id="msgtext" name="text" value="${esc(draft)}" placeholder="${c.kind === 'channel' ? 'Post an announcement to all hubs' : 'Message ' + esc(c.name)}" aria-label="Message" autocomplete="off" required><button class="btn">${c.kind === 'channel' ? 'Post' : 'Send'}</button></form>`
        : `<p class="readonly">${svg('lock')}Only global admins can post here. Use Reply privately to respond.</p>`}</div>` : ''}
  </div>`;
};

VIEWS.account = () => {
  const h = S.hub, t = h.theme;
  if (GOOGLE_ID && !h.google) loadGsi().catch(() => {}); // ready before the button is clicked, so Google's window isn't blocked
  return `<div class="cols">
  <div class="stack-y">
    <form class="panel" data-form="hub"><h2>Hub details</h2><div class="fields">
      <label class="full">Hub name<input id="h-name" name="name" value="${esc(h.name)}" required></label>
      <label>City<input id="h-city" name="city" value="${esc(h.city)}"></label>
      <label>Country<select id="h-country" name="country">${opts(COUNTRIES.includes(h.country) ? COUNTRIES : [h.country, ...COUNTRIES], h.country)}</select></label>
      <label>Region<input id="h-region" name="region" value="${esc(h.region)}"></label>
      <label>Website<input id="h-website" name="website" value="${esc(h.website)}" placeholder="https://"></label>
      ${ZONES.length ? `<label class="full">Time zone<select id="h-tz" name="timezone">${tzOptions(myTz())}</select><small class="mute">Pick the city nearest you with the same time. Other hubs see your events’ times converted to their own time, and your calendar invites use this time zone.</small></label>` : ''}
      <label class="full">About<textarea id="h-about" name="about">${esc(h.about)}</textarea></label>
      <label class="full">Hub email (used to sign in)<input id="h-email" value="${esc(h.email)}" disabled></label>
    </div><div class="bar" style="margin:16px 0 0"><button class="btn">Save details</button></div></form>
    <section class="panel"><h2>Logo</h2><div class="logobox">${logo(72)}
      <label class="btn ghost" for="logoUp" style="font-size:16px">${svg('upload')}Upload logo</label><input type="file" id="logoUp" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden>
      ${h.logo ? `<button class="btn ghost danger" data-act="logoRemove">Remove</button>` : ''}</div>
      <p class="note" style="margin-top:10px">PNG, JPG or SVG, up to 1 MB. Square, at least <b>256 × 256 pixels</b>, stays sharp (SVG is always sharp).</p></section>
    <section class="panel"><h2>Cover photo</h2>
      ${coverUrl(h.cover) ? `<div class="coverprev" style="--cover:url('${coverUrl(h.cover)}')"></div>` : '<p class="note">A photo across the top of your Home page, such as your city’s skyline or your hub together.</p>'}
      <div class="logobox" style="margin-top:12px"><label class="btn ghost" for="coverUp" style="font-size:16px">${svg('upload')}${h.cover ? 'Change photo' : 'Upload photo'}</label><input type="file" id="coverUp" accept="image/*" hidden>
      ${h.cover ? `<button class="btn ghost danger" data-act="coverRemove">Remove</button>` : ''}</div>
      <p class="note" style="margin-top:10px">For a sharp banner, use a wide (landscape) photo at least <b>2400 × 800 pixels</b>, such as one straight from a phone or camera. Small or cropped images, like ones saved from social media, look blurry. Only your hub sees it.</p></section>
  </div>
  <div class="stack-y">
    <section class="panel"><h2>Colour theme</h2>
      <div class="themes">${THEMES.map((x, i) => `<button class="theme${x.side === t.side && x.accent === t.accent ? ' on' : ''}" data-act="preset" data-i="${i}" aria-pressed="${x.side === t.side && x.accent === t.accent}"><span class="sw"><i style="background:${x.side}"></i><i style="background:${x.accent}"></i></span><span>${x.name}</span></button>`).join('')}</div>
      <hr><h3 style="margin-bottom:10px">Custom colours</h3>
      <div class="fields"><label>Sidebar<input type="color" id="c-side" value="${esc(t.side)}" data-live="side"></label><label>Accent<input type="color" id="c-accent" value="${esc(t.accent)}" data-live="accent"></label></div>
      <p class="note" style="margin-top:10px">Pick your city’s or country’s colours. Text colour adjusts automatically so it stays readable.</p></section>
    <section class="panel"><h2>Google Calendar and Gmail</h2>
      ${h.google ? `<p>Connected to <b>${esc(h.google)}</b>.</p>
      <p class="note">Events go into this account’s Google Calendar with a Meet link, Google emails the invites, and guests’ replies show in Hubkeeper. Notification emails are sent from this address, so members can reply straight to the hub.</p>
      <div class="bar" style="margin:14px 0 0"><button class="btn ghost danger" data-act="gDisconnect">Disconnect</button></div>`
      : `<p class="note">Connect your hub’s Google account${h.email.endsWith('@gmail.com') ? ` (${esc(h.email)})` : ''} so events go into its Google Calendar with a Meet link, Google emails the invites, guests’ replies show here, and notification emails go out from the hub’s Gmail. Tick both boxes on Google’s screen.</p>
      <div class="bar" style="margin:14px 0 0"><button class="btn" data-act="gConnect"${GOOGLE_ID ? '' : ' disabled'}>Connect Google</button></div>`}</section>
    <section class="panel"><h2>Email notifications</h2>
      <p class="note" style="margin-bottom:12px">${h.google ? `Emails are sent from ${esc(h.google)}` : 'Emails are sent from your hub’s Gmail once Google is connected (above)'}, so members can reply straight to the hub. These are the defaults; each form also has its own “Notify by email” box.</p>
      ${[['added', 'When someone is added to a project'], ['assigned', 'When someone is assigned a task'], ['reminder', 'Reminder 2 days before a task is due'], ['leadweek', 'Monday summary to each project lead of tasks due that week']].map(([k, l]) => `<label class="check" style="font-weight:400;margin-bottom:10px"><input type="checkbox" id="n-${k}" data-change="notif" data-k="${k}"${(k === 'leadweek' ? S.notif[k] !== false : S.notif[k]) ? ' checked' : ''}>${l}</label>`).join('')}
</section>
    <section class="panel"><h2>Your hub’s data</h2>
      <p class="note" style="margin-bottom:12px">Download everything as an Excel spreadsheet (it opens in Google Sheets and Numbers too): members, attendance, events, projects and tasks, one sheet each. Handy for reports, handovers, or keeping your own copy.</p>
      <div class="bar" style="margin:0"><button class="btn ghost" data-act="exportHub">${svg('download')}Download as spreadsheet</button></div></section>
    ${trashPanel()}
    ${translatePanel()}
    <section class="panel"><h2>Security and handover</h2>
      <dl><dt>Sign-in</dt><dd>${S.provider === 'google' ? 'Google account' : 'Email and password'} (${esc(S.email)})</dd></dl>
      <p class="note" style="margin:12px 0">When leadership changes: pass on the hub email login and its backup codes, change the password, then sign out all devices so last year’s team is logged out.</p>
      <div class="bar" style="margin:0"><button class="btn ghost danger" data-act="signoutAll">${svg('lock')}Sign out of all devices</button></div>
      <p class="note" style="margin-top:12px"><a href="/terms" target="_blank">Terms of use</a> · <a href="/privacy" target="_blank">Privacy policy</a></p></section>
    ${deletePanel()}
  </div></div>`;
};

// Recently deleted: anything deleted in the last 30 days, with everything that went with it
const TRASH_KINDS = { member: 'Member', project: 'Project', task: 'Task', event: 'Event', folder: 'Folder', file: 'File', win: 'Project win', money: 'Income or expense' };
function trashPanel() {
  if (S.trash === undefined) { S.trash = 'loading'; db.loadTrash().then(t => { S.trash = t; render(); }); }
  if (S.trash?.error) return `<section class="panel" id="recently-deleted"><h2>Recently deleted</h2>
    <p class="note warn">Recently deleted couldn’t be loaded, so deletes can’t be undone yet. The database said: ${esc(S.trash.error)}</p>
    <p class="note">If this mentions the “schema cache”, run <code>notify pgrst, 'reload schema';</code> in the Supabase SQL editor, then reload this page.</p></section>`;
  const list = Array.isArray(S.trash) ? S.trash : [];
  const left = x => Math.max(1, 30 - Math.floor((Date.now() - Date.parse(x.deleted_at)) / 86400000));
  return `<section class="panel" id="recently-deleted"><h2>Recently deleted</h2>
    <p class="note" style="margin-bottom:12px">Deleted members, projects, tasks, events, folders and files stay here for 30 days, with everything that went with them (attendance, tasks, files…). Then they’re deleted for good.</p>
    ${S.trash === 'loading' ? '<p class="mute">Loading…</p>' : list.length ? `<ul class="trashlist">${list.map(x => `<li>
      <span class="grow"><b>${esc(x.label)}</b><small class="mute">${TRASH_KINDS[x.kind] || ''} · deleted ${fmt(x.deleted_at.slice(0, 10))} · ${left(x)} day${left(x) === 1 ? '' : 's'} left</small></span>
      <button class="btn ghost" data-act="restoreTrash" data-id="${esc(x.id)}">Restore</button>
      <button class="icon" data-act="forgetTrash" data-id="${esc(x.id)}" aria-label="Delete ${esc(x.label)} for good" title="Delete for good">${svg('trash')}</button></li>`).join('')}</ul>`
      : '<p class="mute">Nothing deleted in the last 30 days.</p>'}</section>`;
}

// Nightly backups of the whole database, kept in the private file storage. Admins see when they ran, not what's in them.
const when = ts => new Date(ts).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
function backupPanel() {
  const b = S.backups;
  if (b === undefined) return '';
  const last = b?.[0], stale = last && Date.now() - Date.parse(last.made_at) > 36 * 3600000;
  return `<section class="panel" style="grid-column:1/-1"><h2>Backups</h2>
    ${b === null ? '<p class="note">Backups aren’t set up yet: run the database update for them (see the README).</p>'
    : last ? `<p>Last backup: <b>${when(last.made_at)}</b> (${size(last.size)}). ${b.length} kept: every day for the last 14 days, and one a month for a year.</p>
      ${stale ? '<p class="note warn">No backup in the last day and a half. Check the nightly job in Supabase (see the README).</p>' : ''}`
    : '<p class="note">No backup yet. The first one runs tonight at 02:40 UTC, or start one now.</p>'}
    <p class="note" style="margin:8px 0 14px">A full copy of every hub’s data goes into Hubkeeper’s private file storage each night. Admins can bring back a hub’s missing records from a backup without seeing them.</p>
    <div class="bar" style="margin:0"><button class="btn ghost" data-act="backupNow"${b === null ? ' disabled' : ''}>Back up now</button>
      <button class="btn ghost" data-act="restoreHubForm"${b?.length ? '' : ' disabled'}>Restore a hub…</button></div></section>`;
}
// Problems people ran into, reported by the app and the functions. New ones are emailed to the admins.
const PROBLEM_SOURCE = { app: 'In the app', google: 'Google Calendar and Gmail', files: 'File storage and backups' };
function problemsPanel() {
  const list = S.problems;
  if (list === undefined) return '';
  return `<section class="panel" style="grid-column:1/-1" id="problems"><h2>Problems${list?.length ? ` <small class="mute">${list.length}</small>` : ''}</h2>
    ${list === null ? '<p class="note">Error alerts aren’t set up yet: run the database update for them (see the README).</p>'
    : list.length ? `<p class="note" style="margin-bottom:10px">Things that went wrong for someone. Each new one is emailed to the global admins once; repeats are counted here. Copy the details to send to whoever fixes it, then mark it fixed. If it happens again, it comes back.</p>
      <ul class="problist">${list.map(p => `<li><span class="grow"><b>${esc(p.message)}</b>
        <small class="mute">${PROBLEM_SOURCE[p.source] || esc(p.source)}${p.page ? ` · ${p.source === 'app' ? 'page' : 'action'}: ${esc(p.page)}` : ''}${p.hubs?.name ? ` · ${esc(p.hubs.name)}` : ''} · ${p.count} time${p.count === 1 ? '' : 's'}, last ${when(p.last_seen)}</small></span>
        <button class="btn ghost" data-act="copyProblem" data-id="${p.id}">Copy details</button>
        <button class="btn ghost" data-act="fixProblem" data-id="${p.id}">Mark fixed</button></li>`).join('')}</ul>`
    : '<p class="mute">No problems reported. New ones are emailed to the global admins within the hour.</p>'}</section>`;
}

const TABLE_NAMES = { hubs: ['hub’s details', 'hub’s details'], members: ['member', 'members'], projects: ['project', 'projects'], project_team: ['project team place', 'project team places'],
  project_history: ['project status change', 'project status changes'], tasks: ['task', 'tasks'], task_assignees: ['task assignment', 'task assignments'], folders: ['folder', 'folders'],
  files: ['file', 'files'], events: ['event', 'events'], event_people: ['attendance or invitation record', 'attendance and invitation records'], event_hubs: ['hub invitation', 'hub invitations'],
  event_files: ['event attachment', 'event attachments'], conversations: ['conversation', 'conversations'], conversation_reads: ['read marker', 'read markers'], messages: ['message', 'messages'] };
const tableCount = (t, n) => t === 'hubs' ? 'the hub’s details' : `${n} ${(TABLE_NAMES[t] || [t, t])[n === 1 ? 0 : 1]}`;

VIEWS.money = moneyView;
VIEWS.admin = () => `<div class="cols">
  <section class="panel" style="grid-column:1/-1"><h2>Hubs waiting for approval</h2>
    ${S.pending.length ? `<div class="tablewrap"><table class="stack"><thead><tr><th>Hub</th><th>Location</th><th>Hub email</th><th>Requested</th><th><span class="mute">Decision</span></th></tr></thead><tbody>
    ${S.pending.map(p => `<tr><td><b>${esc(p.name)}</b></td><td>${esc(p.city)}, ${esc(p.country)}</td><td>${esc(p.email)}</td><td>${fmt(p.date)}</td><td><span class="bar" style="margin:0;flex-wrap:nowrap"><button class="btn" data-act="approve" data-id="${p.id}">Approve</button><button class="btn ghost danger" data-act="decline" data-id="${p.id}">Decline</button></span></td></tr>`).join('')}
    </tbody></table></div>` : '<p class="mute">No requests waiting.</p>'}</section>
  ${problemsPanel()}
  ${backupPanel()}
  <section class="panel"><h2>Hubs on the platform</h2><p class="big">${S.approvedCount}<small>approved hubs</small></p></section>
  ${hubsWorldPanel()}
  <section class="panel"><h2>Global admins</h2><div class="li"><span class="av">You</span><span class="t"><b>You</b><small>Can approve hubs and post announcements. Cannot see inside hubs’ data.</small></span></div>
    <p class="note" style="margin-top:10px">Admins are added in the database (see the README).</p></section>
  ${H() ? '' : `<section class="panel"><h2>Announcements</h2><p class="note">Post to every hub from <a href="#messages">Messages</a>, in “All hubs”.</p></section>`}
</div>`;

/* ---------- Forms ---------- */
function memberForm(id) {
  const m = mem(id) || { name: '', role: 'Member', status: 'Active', email: '', phone: '', location: '', focus: '', joined: today(), birthday: '', notes: '' };
  open(id ? 'Edit member' : 'Add member', `<div class="fields">
    <label class="full">Full name<input id="f-name" name="name" value="${esc(m.name)}" required></label>
    <label>Role<select id="f-role" name="role">${opts(ROLES, m.role)}</select></label>
    <label>Activity status<select id="f-status" name="status">${opts(Object.keys(STATUS), m.status)}</select></label>
    <label>Email<input id="f-email" name="email" type="email" value="${esc(m.email)}" required></label>
    <label>Phone<input id="f-phone" name="phone" type="tel" value="${esc(m.phone)}"></label>
    <label>Location<input id="f-loc" name="location" value="${esc(m.location)}" placeholder="e.g. a neighbourhood or part of town"></label>
    <label>Focus area<input id="f-focus" name="focus" value="${esc(m.focus)}"></label>
    <label>Birthday<input id="f-bday" name="birthday" type="date" value="${esc(m.birthday)}" max="${today()}" required></label>
    <label>Joined<input id="f-joined" name="joined" type="date" value="${esc(m.joined)}"></label>
    <label>Toplink access<select id="f-toplink" name="toplink">${opts([['yes', 'Yes'], ['no', 'No']], m.toplink ? 'yes' : 'no')}</select></label>
    <p class="note full">Members move to Alumni automatically on their ${AGE_LIMIT}th birthday. If someone leaves earlier, change their status by hand.</p>
    <label class="full">Notes<textarea id="f-notes" name="notes">${esc(m.notes)}</textarea></label></div>`,
    { ok: id ? 'Save' : 'Add member', cb: fd => {
      const d = Object.fromEntries(fd); d.toplink = d.toplink === 'yes';
      let m = mem(id); if (m) Object.assign(m, d); else { m = { id: uid(), ...d }; S.members.push(m); toast(`${d.name} added`); }
      const moved = autoAlumni(); if (moved.length) toast(`${moved.map(m => m.name).join(', ')} is ${AGE_LIMIT} or older, so moved to Alumni`);
      saveMembers([...new Set([m, ...moved])]);
    } });
}
function projectForm(id) {
  const p = proj(id) || { name: '', desc: '', lead: S.members[0]?.id, team: [], due: '', status: 'Planning' };
  const ms = S.members.filter(m => m.status !== 'Alumni' || p.team.includes(m.id));
  open(id ? 'Edit project' : 'New project', `<div class="fields">
    <label class="full">Project name<input id="pf-name" name="name" value="${esc(p.name)}" required></label>
    ${S.lead ? `<label>Lead<input value="${esc(name(p.lead))}" disabled><input type="hidden" name="lead" value="${esc(p.lead)}"></label>` : `<label>Lead<select id="pf-lead" name="lead">${opts(ms.map(m => [m.id, m.name]), p.lead)}</select></label>`}
    <label>Due date<input id="pf-due" name="due" type="date" value="${esc(p.due)}"></label>
    <label class="full">Description<textarea id="pf-desc" name="desc">${esc(p.desc)}</textarea></label>
    ${budgetsOn() ? `<label>Budget (${esc(moneySet().currency)}, optional)<input id="pf-budget" name="budget" type="number" inputmode="decimal" step="0.01" min="0" value="${id && moneySet().budgets[id] != null ? (+moneySet().budgets[id]).toFixed(2) : ''}"><small class="mute">Only your hub’s main login sees it</small></label>` : ''}</div>
    <div><b style="font-size:14px">Team</b><div class="checks">${ms.map(m => `<label><input type="checkbox" name="team" value="${m.id}"${p.team.includes(m.id) ? ' checked' : ''}>${esc(m.name)}</label>`).join('')}</div></div>
    <label class="check"><input type="checkbox" id="pf-notify" name="notify"${S.notif.added ? ' checked' : ''}><span>Notify by email<br><small class="mute">People newly added to the team get an email with the project description, lead and due date.</small></span></label>
    ${S.lead ? '' : `<label class="check"><input type="checkbox" id="pf-invite" name="invite" checked><span>Invite a new lead to Hubkeeper<br><small class="mute">If the lead changes, they get an email with a link to create their project lead account.</small></span></label>`}`,
    { ok: id ? 'Save' : 'Create project', cb: fd => {
      const d = { name: fd.get('name'), lead: fd.get('lead'), due: fd.get('due'), desc: fd.get('desc'), team: fd.getAll('team') };
      const braw = budgetsOn() ? String(fd.get('budget') || '').trim() : null, bv = braw ? Math.round(parseFloat(braw.replace(',', '.')) * 100) / 100 : null;
      if (braw && !(bv >= 0)) { toast('The budget should be a number.'); return false; }
      if (d.lead && !d.team.includes(d.lead)) d.team.unshift(d.lead);
      const added = d.team.filter(m => !p.team.includes(m));
      let pr = proj(id);
      if (pr) Object.assign(pr, d);
      else { pr = { id: uid(), status: 'Planning', tasks: [], history: [{ date: today(), to: 'Planning' }], ...d }; S.projects.push(pr); location.hash = 'project-' + pr.id; }
      // A new project gets its own folder in the database, so fetch the folders again afterwards
      const budgets = budgetsOn() && { ...moneySet().budgets }, bOld = budgets ? budgets[pr.id] ?? null : null;
      if (budgets) { if (bv === null) delete budgets[pr.id]; else budgets[pr.id] = bv; S.moneySet = { ...moneySet(), budgets }; }
      save(async () => { await db.saveProject(pr, H()); if (!id) S.folders = await db.loadFolders(H()); if (budgets && bOld !== bv) await db.saveMoneySettings(S.moneySet, H()); });
      // A new lead gets the invite to create their account (which also tells them about the project)
      const invite = fd.has('invite') && d.lead && d.lead !== p.lead && pr.status !== 'Completed' && mem(d.lead);
      if (invite) sendEmails([d.lead], `You’re invited to Hubkeeper as lead of ${d.name}`, leadInviteText(pr, mem(d.lead)));
      const rest = invite ? added.filter(m => m !== d.lead) : added;
      if (fd.has('notify') && rest.length) setTimeout(() => sendEmails(rest, `You’ve been added to ${d.name}`, projectEmail(pr)), invite ? 1500 : 0);
    } });
}
// Emails go out from the hub's own Gmail, through the server-side function
function leadInviteText(p, m) {
  return `Hi ${m.name.split(' ')[0]},

${S.hub.name} has made you the lead of “${p.name}” on Hubkeeper, where the hub keeps its projects, calendar and documents.

To get started, open ${location.origin}/#lead-${encodeURIComponent(m.email.trim())} and create your account with this email address (${m.email}), or choose Continue with Google if it’s a Google account.

You’ll be able to update ${p.name}’s tasks and team, schedule its meetings, and add files to its folder. Your access lasts while you lead an active project, plus 30 days after it’s completed to add its impact.

${S.hub.name}`;
}

/* ---------- File uploads ---------- */
const MAX_UPLOAD = 50 * 1024 * 1024;
// Each file: ask the server for a one-time upload link, send the file straight to storage, then confirm
async function uploadFiles(list, folderId) {
  const folder = S.folders.find(f => f.id === folderId);
  if (!folder) return toast('Choose a folder first.');
  const ok = list.filter(f => f.size > 0 && f.size <= MAX_UPLOAD);
  const failed = list.filter(f => !ok.includes(f)).map(f => `${f.name} (${f.size ? 'over 50 MB' : 'empty'})`);
  let done = 0; const rows = [];
  for (const [i, file] of ok.entries()) {
    const label = ok.length > 1 ? `Uploading ${i + 1} of ${ok.length}: ${file.name}` : `Uploading ${file.name}`;
    toast(label + '…');
    try {
      const { id, url } = await db.files('upload', { folderId: folder.id, name: file.name, size: file.size, type: file.type });
      await putFile(url, file, pct => toast(`${label} · ${pct}%`));
      const { file: row } = await db.files('done', { fileId: id });
      folder.files.unshift({ id: row.id, name: row.name, size: row.size, type: row.type, date: row.date, token: row.token || '' }); rows.push(row);
      done++; if (!dlg.open) render();
    } catch (err) { failed.push(`${file.name} (${err.message})`); }
  }
  toast(failed.length ? `${done ? `Uploaded ${done} to ${folder.name}. ` : ''}Not uploaded: ${failed.join('; ')}` : `Uploaded ${done === 1 ? ok[0].name : done + ' files'} to ${folder.name}`);
  return rows;
}
function putFile(url, file, progress) {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('PUT', url);
    if (file.type) x.setRequestHeader('Content-Type', file.type);
    x.upload.onprogress = e => { if (e.lengthComputable) progress(Math.round(e.loaded / e.total * 100)); };
    x.onload = () => x.status < 300 ? ok() : no(new Error(`storage refused it (${x.status})`));
    x.onerror = () => no(new Error('connection problem'));
    x.send(file);
  });
}
// Files dropped on the Documents page: straight into the open folder, or into the upload box
const canDrop = e => S.auth && S.ui.route === 'documents' && S.folders.length && [...(e.dataTransfer?.types || [])].includes('Files');
document.addEventListener('dragover', e => { if (canDrop(e)) { e.preventDefault(); document.body.classList.add('dropping'); } });
document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dropping'); });
document.addEventListener('drop', e => {
  document.body.classList.remove('dropping');
  if (!canDrop(e)) return;
  e.preventDefault();
  const list = [...e.dataTransfer.files]; if (!list.length) return;
  if (!dlg.open && S.ui.folder !== 'all') return uploadFiles(list, S.ui.folder);
  if (!$('#up-files')) A.uploadForm();
  const input = $('#up-files'), dt = new DataTransfer(); list.forEach(f => dt.items.add(f)); input.files = dt.files; CHANGES.upChosen(input);
});

function sendEmails(ids, subject, text) {
  const people = ids.map(mem).filter(m => m?.email);
  const none = ids.length - people.length;
  if (!people.length) return none && setTimeout(() => toast('Saved. No email went out: add an email address to their member profile.'), 50);
  if (!S.hub.google) return setTimeout(() => toast('Saved. Connect Google on the Account page to send emails.'), 50);
  db.google('email', { to: people.map(m => m.id), subject, text })
    .then(r => toast(`Saved and emailed ${r.sent === 1 ? people[0].name : r.sent + ' people'}${none ? ` (${none} without an email address)` : ''}`))
    .catch(err => toast(`Saved, but the email wasn’t sent: ${err.message}`));
}
function projectEmail(p) {
  const due = p.due ? `\nDue: ${fmt(p.due, { day: 'numeric', month: 'long', year: 'numeric' })}` : '';
  return `Hi,\n\nYou’ve been added to the team for “${p.name}” at ${S.hub.name}.\n\nLead: ${name(p.lead) || 'not set'}${due}${p.desc ? `\n\nAbout the project:\n${p.desc}` : ''}\n\nQuestions? Just reply to this email.\n${S.hub.name}`;
}
// Who a task is for, in a line: "General task", "Ana Lima", "Ana Lima and Ben Cho", "Ana Lima and 2 others"
const assigned = t => { const n = t.owners.map(name).filter(Boolean); return !n.length ? 'General task' : n.length === 1 ? n[0] : n.length === 2 ? n.join(' and ') : `${n[0]} and ${n.length - 1} others`; };
function taskEmail(p, t, to) {
  const first = (mem(to)?.name || 'there').split(' ')[0], others = t.owners.filter(x => x !== to).map(name).filter(Boolean);
  const also = others.length ? `\n\nAlso on this task: ${others.join(', ')}.` : '';
  return { subject: `New task: ${t.title || '(task title)'}`, body: `Hi ${first},\n\n${S.hub.name} assigned you a task on the project “${p.name}”:\n\n${t.title || '(task title)'}${t.due ? `\nDue: ${fmt(t.due, { weekday: 'long', day: 'numeric', month: 'long' })}` : ''}${t.details ? `\n\nDetails:\n${t.details}` : ''}${also}\n\nQuestions? Just reply to this email.\n${S.hub.name}` };
}
// One email per person, each greeted by name
async function sendTaskEmails(p, t) {
  const people = t.owners.map(mem).filter(m => m?.email), none = t.owners.length - people.length;
  if (!people.length) return setTimeout(() => toast('Saved. No email went out: add an email address to their member profile.'), 50);
  if (!S.hub.google) return setTimeout(() => toast('Saved. Connect Google on the Account page to send emails.'), 50);
  let sent = 0, err = null;
  for (const m of people) {
    const e = taskEmail(p, t, m.id);
    try { sent += (await db.google('email', { to: [m.id], subject: e.subject, text: e.body })).sent || 0; } catch (x) { err = x; }
  }
  const miss = none ? ` (${none} without an email address)` : '';
  toast(err && !sent ? `Saved, but the email wasn’t sent: ${err.message}` : `Saved and emailed ${sent === 1 ? people.find(Boolean).name : sent + ' people'}${miss}${err ? `. Some emails failed: ${err.message}` : ''}`);
}
function taskPreview() {
  const box = $('#tk-prev'); if (!box) return;
  const f = dform.elements, p = proj(box.dataset.p); // use .elements: form.title is the form's own title attribute
  const t = { title: f.title.value.trim(), details: f.details.value.trim(), owners: [...dform.querySelectorAll('input[name=owners]:checked')].map(x => x.value), due: f.due.value };
  // Nobody assigned: a general task, so there's no one to email
  f.notify.disabled = !t.owners.length; $('#tk-who').textContent = t.owners.length ? `${t.owners.length} assigned` : 'General task: nobody assigned';
  const on = f.notify.checked && t.owners.length;
  box.hidden = !on;
  if (on) { const e = taskEmail(p, t, t.owners[0]), to = t.owners.map(mem).map(m => m?.email).filter(Boolean);
    box.innerHTML = `<small class="mute">Email preview · from ${esc(S.hub.google || 'your hub’s Gmail, once Google is connected')} to ${esc(to.join(', ') || 'nobody yet: no email addresses')}${t.owners.length > 1 ? '. Each person gets their own email, greeted by name' : ''}</small><b>${esc(e.subject)}</b><p>${esc(e.body)}</p>`; }
  $('#tk-count').textContent = `${f.title.value.length}/120`;
}
function taskForm(pid, tid) {
  const p = proj(pid), t = p.tasks.find(x => x.id === tid) || { title: '', details: '', owners: [], due: '' };
  const who = [...new Set([...p.team, ...t.owners])].filter(mem); // the team, plus anyone already on the task
  open(tid ? 'Edit task' : 'New task', `<label>Task<input id="tk-title" name="title" maxlength="120" value="${esc(t.title)}" required placeholder="A short title, e.g. Book the venue"></label>
    <small class="mute count" id="tk-count"></small>
    <label>Details (optional)<textarea id="tk-details" name="details" maxlength="2000" placeholder="What needs doing, useful links, who to contact…">${esc(t.details || '')}</textarea></label>
    <label>Due date<input id="tk-due" name="due" type="date" value="${esc(t.due)}" style="max-width:220px"></label>
    <div><div class="pickhead"><b>Assigned to</b> <span class="mute" id="tk-who"></span><span class="grow"></span>
      ${who.length > 1 ? '<button type="button" class="btn ghost sm" data-act="checkAll" data-v="all" data-name="owners">Whole team</button>' : ''}<button type="button" class="btn ghost sm" data-act="checkAll" data-v="none" data-name="owners">Nobody</button></div>
      ${who.length ? `<div class="checks">${who.map(m => `<label><input type="checkbox" name="owners" value="${m}"${t.owners.includes(m) ? ' checked' : ''}>${esc(name(m))}${p.team.includes(m) ? '' : ' <small class="mute">(not on the team)</small>'}</label>`).join('')}</div>` : '<p class="note">Add people to the project’s team to assign them tasks.</p>'}
      <p class="note">Leave everyone unticked for a general task.</p></div>
    <label class="check"><input type="checkbox" id="tk-notify" name="notify"${!tid && S.notif.assigned ? ' checked' : ''}><span>${tid ? 'Email everyone assigned about these changes' : 'Notify by email (everyone assigned)'}</span></label>
    <div class="emailprev" id="tk-prev" data-p="${pid}"></div>`,
    { ok: tid ? 'Save task' : 'Add task', cb: fd => {
      const d = { title: fd.get('title').trim(), details: fd.get('details').trim(), owners: fd.getAll('owners'), due: fd.get('due') };
      let task = p.tasks.find(x => x.id === tid);
      if (task) Object.assign(task, d); else { task = { id: uid(), done: false, ...d }; p.tasks.push(task); }
      save(() => db.saveTask(task, p.id, H()));
      if (fd.has('notify') && task.owners.length) sendTaskEmails(p, task);
    } });
  taskPreview();
}
function eventForm(id, preset = {}) {
  EFUP = [];
  const e = evt(id) || { title: '', type: preset.project ? 'Project meeting' : 'Monthly meeting', date: preset.date || today(), start: '18:00', end: '19:00', location: '', meet: '', guests: preset.project ? proj(preset.project).team : S.members.filter(m => m.status === 'Active').map(m => m.id), hubs: [], extra: '', project: preset.project || '', notes: '' };
  const ms = S.members.filter(m => m.status !== 'Alumni');
  open(id ? 'Edit event' : 'New event', `<div class="fields">
    <label class="full">Title<input id="ef-title" name="title" value="${esc(e.title)}" required></label>
    <label>Type<select id="ef-type" name="type">${opts(Object.keys(ETYPES), e.type)}</select></label>
    <label>Date<input id="ef-date" name="date" type="date" value="${esc(e.date)}" required${id ? '' : ' data-change="efRepeat"'}></label>
    <label>Starts<input id="ef-start" name="start" type="time" value="${esc(e.start)}" required></label>
    <label>Ends<input id="ef-end" name="end" type="time" value="${esc(e.end)}" required></label>
    ${S.hub.google ? `<label class="check full"><input type="checkbox" id="ef-gmeet" name="gmeet"${!e.meet || isMeet(e.meet) ? ' checked' : ''}><span>Add a Google Meet video call<br><small class="mute">${isMeet(e.meet) ? 'Keeps the existing Meet link.' : 'Google creates the link and puts it in the invite.'}</small></span></label>` : ''}
    <label class="full">${S.hub.google ? 'Or another video call link' : 'Video call link'} (optional)<input id="ef-meet" name="meet" value="${esc(isMeet(e.meet) && S.hub.google ? '' : e.meet)}" maxlength="300" placeholder="e.g. a Zoom link"></label>
    <label class="full">Location (optional)<input id="ef-loc" name="location" value="${esc(e.location)}" placeholder="Address or room, for in-person events"></label>
    ${id ? (e.series ? `<p class="note full">${seriesNote(e)} Changes here apply to this date only.</p>` : '') : `<div class="full repeat">
      <label>Repeat<select id="ef-repeat" name="repeat" data-change="efRepeat">${opts(repeatChoices(e.date), '')}</select></label>
      <span class="repeatends" hidden><label>Ends<select id="ef-ends" name="ends" data-change="efRepeat">${opts([['count', 'After a number of dates'], ['until', 'On a date']], 'count')}</select></label>
      <label class="endcount">Dates<input id="ef-count" name="count" type="number" min="2" max="${MAX_SERIES}" value="6" data-change="efRepeat"></label>
      <label class="enduntil" hidden>Last date<input id="ef-until" name="until" type="date" data-change="efRepeat"></label></span>
      <p class="note" id="ef-reppreview" aria-live="polite"></p></div>`}
    <label class="full">Linked project<select id="ef-proj" name="project"${S.lead ? ' required' : ''}>${opts(S.lead ? S.projects.filter(mine).map(p => [p.id, p.name]) : [['', 'None'], ...S.projects.map(p => [p.id, p.name])], e.project || (S.lead ? S.lead.projects[0] : ''))}</select></label></div>
    <div><div class="pickhead"><b>Invite members</b><span class="grow"></span>
        <button type="button" class="btn ghost sm" data-act="checkAll" data-v="all">Invite all</button>
        <button type="button" class="btn ghost sm" data-act="checkAll" data-v="active">Active only</button>
        <button type="button" class="btn ghost sm" data-act="checkAll" data-v="none">Clear</button></div>
      <div class="checks">${ms.map(m => `<label><input type="checkbox" name="guests" value="${m.id}" data-status="${esc(m.status)}"${e.guests.includes(m.id) ? ' checked' : ''}>${esc(m.name)}${m.status !== 'Active' ? ` <small class="mute">(${esc(m.status)})</small>` : ''}</label>`).join('')}</div></div>
    <div class="hubpick"><div class="pickhead"><b>Invite other hubs</b> <span class="mute" id="hubcount">${hubCountText(e.hubs.length)}</span></div>
      ${S.hubDirectory.length ? `<div class="combo"><input id="ef-hubsearch" type="text" role="combobox" aria-expanded="false" aria-controls="hubopts" aria-autocomplete="list" autocomplete="off" placeholder="Type a hub, city or country, or open the list" aria-label="Find a hub to invite">
        <button type="button" class="combobtn" data-act="hubToggle" aria-label="Show all hubs" tabindex="-1">${svg('chevron')}</button>
        <ul class="comboopts" id="hubopts" role="listbox" aria-label="Hubs" hidden></ul></div>` : `<div class="combo"><input type="text" disabled placeholder="No other hubs on Hubkeeper yet" aria-label="Find a hub to invite"></div>`}
      <div class="chips hubchips" id="hubchips">${e.hubs.map(hubChip).join('')}</div>
      <p class="note">${S.hubDirectory.length ? `Any of the ${S.hubDirectory.length} hub${S.hubDirectory.length === 1 ? '' : 's'} signed up on Hubkeeper. The tags show this event’s time where each hub is.` : 'Once other hubs sign up and are approved, you’ll be able to pick them here.'}</p></div>
    <label>Other guests (optional)<input id="ef-extra" name="extra" value="${esc(e.extra)}" placeholder="Emails, separated by commas, e.g. a guest speaker"></label>
    <label>Description<textarea id="ef-notes" name="notes">${esc(e.notes)}</textarea></label>
    ${eventFilesField(e)}
    <p class="note">${S.hub.google ? `Google Calendar (${esc(S.hub.google)}) emails the invites, and updates guests when you change or delete the event. Past events aren’t sent.` : S.lead ? 'Invites aren’t emailed until the hub’s leadership connects Google.' : 'Invites aren’t emailed: <a href="#account" data-close>connect Google</a> on the Account page to send them.'}</p>`,
    { ok: id ? 'Save changes' : 'Create event', cb: fd => {
      const d = Object.fromEntries(fd); d.guests = fd.getAll('guests'); d.hubs = fd.getAll('hubs'); d.meet = d.meet.trim(); d.gmeet = fd.has('gmeet');
      const files = [...new Set(fd.getAll('efiles'))], ups = [...EFUP], rep = !id && d.repeat ? repeatPlan(fd) : null;
      ['efiles', 'repeat', 'ends', 'count', 'until'].forEach(k => delete d[k]);
      if (rep?.error) { toast(rep.error); return false; }
      if (d.gmeet) d.meet = isMeet(evt(id)?.meet) ? evt(id).meet : ''; // Google adds or keeps the Meet link
      delete d.gmeet; const gmeet = fd.has('gmeet');
      if (d.end <= d.start) { toast('The end time must be after the start time.'); return false; }
      if (id) {
        const ev = evt(id); const resp = {}; d.guests.forEach(g => resp[g] = ev.resp[g] || 'none');
        const hresp = {}; d.hubs.forEach(h => hresp[h] = ev.hresp?.[h] || 'none');
        // Keep walk-ins' marks; newly invited guests start as absent
        Object.assign(ev, d, { resp, hresp }); if (ev.att) { const att = {}; d.guests.forEach(g => att[g] = ev.att[g] || 'absent'); Object.entries(ev.att).forEach(([g, v]) => { if (!d.guests.includes(g) && v === 'present') att[g] = v; }); ev.att = att; }
        save(async () => { await db.saveEvent(ev, H()); await attachFiles([ev], files, ups); toast(await calSync(ev, gmeet, 'Event updated')); });
      } else {
        const resp = {}; d.guests.forEach(g => resp[g] = 'none');
        const make = (date, series) => ({ id: uid(), ...d, date, series, resp: { ...resp }, att: date < today() ? Object.fromEntries(d.guests.map(g => [g, 'absent'])) : null, hresp: Object.fromEntries(d.hubs.map(h => [h, 'none'])) });
        S.ui.cal = d.date.slice(0, 7);
        if (rep) {
          const sid = uid(), evs = rep.dates.map(x => make(x, sid)); S.events.push(...evs);
          save(async () => { for (const ev of evs) await db.saveEvent(ev, H()); await attachFiles(evs, files, ups); toast(await seriesSync(evs, sid, rep.rule, gmeet)); });
          return;
        }
        const ev = make(d.date, ''), isPast = ev.att !== null;
        S.events.push(ev);
        save(async () => { await db.saveEvent(ev, H()); await attachFiles([ev], files, ups); toast(isPast ? 'Past event added. Record attendance on the Attendance page.' : await calSync(ev, gmeet, `Event created with ${d.guests.length} member${d.guests.length === 1 ? '' : 's'} invited`)); });
      }
    } });
}
/* ---------- Recurring events ---------- */
// Each date is its own event (own attendance) sharing a series id; Google Calendar gets one recurring event.
const MAX_SERIES = 52, WDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
// The weekday options follow the chosen date; a series starts on the first date that fits the rule
function repeatChoices(date) {
  const d = parse(date), wd = WDAYS[d.getDay()];
  return [['', 'Doesn’t repeat'], ['weekly', `Weekly (every ${wd})`], ['day', `Monthly (the ${ordinal(d.getDate())} of each month)`], ['biweekly', `Every 2 weeks (every other ${wd})`],
    ['first', `First ${wd} of the month`], ['last', `Last ${wd} of the month`]];
}
function repeatRule(kind, date) {
  const d = parse(date);
  return { weekly: { freq: 'weekly', interval: 1 }, biweekly: { freq: 'weekly', interval: 2 }, first: { freq: 'monthly', nth: 1, weekday: d.getDay() },
    last: { freq: 'monthly', nth: -1, weekday: d.getDay() }, day: { freq: 'monthly', monthday: d.getDate() } }[kind];
}
// The same dates Google's rule gives: months without that day (say the 31st) are skipped
function seriesDates(start, rule, count, until) {
  const out = [], d0 = parse(start), ok = x => out.length < count && (!until || x <= until);
  if (rule.freq === 'weekly') { for (let d = new Date(d0); ok(iso(d)) && out.length < MAX_SERIES; d.setDate(d.getDate() + 7 * rule.interval)) out.push(iso(d)); return out; }
  for (let k = 0; k < 240 && out.length < MAX_SERIES; k++) {
    const y = d0.getFullYear() + Math.floor((d0.getMonth() + k) / 12), m = (d0.getMonth() + k) % 12, dim = daysIn(y, m);
    let day;
    if (rule.monthday) day = rule.monthday <= dim ? rule.monthday : 0;
    else { const first = (rule.weekday - new Date(y, m, 1).getDay() + 7) % 7 + 1; day = rule.nth === -1 ? first + 7 * Math.floor((dim - first) / 7) : first + 7 * (rule.nth - 1); if (day > dim) day = 0; }
    if (!day) continue;
    const x = iso(new Date(y, m, day)); if (x < start) continue;
    if (!ok(x)) break; out.push(x);
  }
  return out;
}
function repeatPlan(fd) {
  const date = fd.get('date'), rule = repeatRule(fd.get('repeat'), date);
  if (!date || !rule) return { error: 'Choose a date first.' };
  const byDate = fd.get('ends') === 'until', until = fd.get('until');
  if (byDate && (!until || until <= date)) return { error: 'Choose a last date after the first one.' };
  const count = byDate ? MAX_SERIES : Math.min(MAX_SERIES, Math.max(2, +fd.get('count') || 0));
  const dates = seriesDates(date, rule, count, byDate ? until : '');
  if (dates.length < 2) return { error: 'That gives only one date. Choose a later last date.' };
  return { rule, dates, moved: dates[0] !== date, capped: byDate && dates.length === MAX_SERIES && dates.at(-1) < until };
}
function repeatPreview() {
  const box = $('#ef-reppreview'); if (!box) return;
  const f = dform.elements, was = f.repeat.value;
  // Keep the wording in step with the date (e.g. "second Tuesday")
  f.repeat.innerHTML = opts(repeatChoices(f.date.value || today()), was);
  if (![...f.repeat.options].some(o => o.value === was)) f.repeat.value = '';
  $('.repeatends').hidden = !f.repeat.value; $('.endcount').hidden = f.ends.value === 'until'; $('.enduntil').hidden = f.ends.value !== 'until';
  if (!f.repeat.value) { box.textContent = ''; return; }
  const p = repeatPlan(new FormData(dform));
  if (p.error) { box.textContent = p.error; return; }
  const yr = f.date.value.slice(0, 4), short = x => fmt(x, { day: 'numeric', month: 'short', ...(x.slice(0, 4) === yr ? {} : { year: 'numeric' }) });
  const list = p.dates.length > 6 ? [...p.dates.slice(0, 4).map(short), '…', short(p.dates.at(-1))].join(', ') : p.dates.map(short).join(', ');
  box.textContent = `${p.moved ? `Starts ${fmt(p.dates[0], { weekday: 'short', day: 'numeric', month: 'short' })}, the first date that fits. ` : ''}${p.dates.length} dates: ${list}.${p.capped ? ` Up to ${MAX_SERIES} dates at a time.` : ''} Each date gets its own attendance${S.hub.google ? ', and Google Calendar sends one invite for the whole series' : ''}.`;
}
const seriesNote = e => { const all = S.events.filter(x => x.series === e.series).sort((a, b) => a.date.localeCompare(b.date)); return `Date ${all.findIndex(x => x.id === e.id) + 1} of ${all.length} in a repeating series.`; };
async function seriesSync(evs, sid, rule, meet) {
  const later = evs.filter(e => e.date >= today()), said = `Series created: ${evs.length} dates`;
  if (!S.hub.google || !later.length) return said + '.';
  try {
    const r = await db.google('series', { seriesId: sid, meet, rule });
    later.forEach(e => { e.gid = r.linked?.[e.id] || ''; if (r.meet) e.meet = r.meet; }); render();
    return `${said}. ${r.invited ? 'Google Calendar sent one invite for the series' : 'Added to Google Calendar'}${r.meet && meet ? ', with a Meet link' : ''}.`;
  } catch (err) { return `${said} in Hubkeeper, but not in Google Calendar: ${err.message}`; }
}

/* ---------- Files on events ---------- */
// Guests open them from a link in the invite (no sign-in), while the file stays attached to the event.
let EFUP = []; // files chosen in the event form, uploaded when it's saved
const fileById = id => { for (const f of S.folders) { const x = f.files.find(x => x.id === id); if (x) return { ...x, folder: f }; } return null; };
function eventFilesField(e) {
  const have = e.files || [];
  const pick = S.folders.flatMap(f => f.files.map(x => ({ ...x, folder: f }))).filter(x => !S.lead || myFolder(x.folder) || have.includes(x.id));
  const hidden = have.filter(h => !pick.some(x => x.id === h));
  return `<details class="multi"${have.length ? ' open' : ''}><summary><b>Files</b> <span class="mute">${have.length ? have.length + ' attached' : 'Optional: a deck or agenda for guests'}</span></summary>
    <p class="note">Guests can open these from a link in the invite, without signing in. The link stops working if the file is removed from the event or deleted.</p>
    <div class="bar" style="margin:8px 0"><label class="btn ghost sm" for="ef-upload">${svg('upload')}Upload a file</label><input type="file" id="ef-upload" multiple hidden data-change="efUpload"><span class="note">Up to 50 MB. It’s also kept in Documents.</span></div>
    <ul class="reslist" id="ef-uploads"></ul>
    ${pick.length ? `<input type="search" placeholder="Or choose from Documents" aria-label="Search Documents" data-filter="#ef-docs"><div class="checks" id="ef-docs">${pick.map(x => `<label data-name="${esc(x.name.toLowerCase())}"><input type="checkbox" name="efiles" value="${x.id}"${have.includes(x.id) ? ' checked' : ''}><span>${esc(x.name)}<br><small class="mute">${esc(x.folder.name)}</small></span></label>`).join('')}</div>` : ''}
    ${hidden.map(h => `<input type="hidden" name="efiles" value="${h}">`).join('')}</details>`;
}
function showUploads() {
  const box = $('#ef-uploads'); if (!box) return;
  box.innerHTML = EFUP.map((f, i) => `<li>${esc(f.name)} <small class="mute">(${size(f.size)}, uploads when you save)</small> <button type="button" class="linkbtn" data-act="efUnstage" data-i="${i}">Remove</button></li>`).join('');
}
// Where an event's new files go: its project's folder, else an "Event files" folder (made when first needed)
async function eventFolder(projectId) {
  const pf = S.folders.find(f => projectId && f.project === projectId) || (S.lead && S.folders.find(myFolder));
  if (pf) return pf;
  let f = S.folders.find(f => !f.project && f.name === 'Event files');
  if (!f) { f = { id: uid(), name: 'Event files', project: '', open: false, files: [] }; await db.createFolder(f, H(), S.folders.length); S.folders.push(f); }
  return f;
}
async function attachFiles(evs, ids, ups) {
  const before = evs[0].files || [];
  if (ups.length) { const rows = await uploadFiles(ups, (await eventFolder(evs[0].project)).id) || []; ids = [...ids, ...rows.map(r => r.id)]; }
  if (!ups.length && ids.length === before.length && ids.every(x => before.includes(x))) return;
  for (const ev of evs) { await db.setEventFiles(ev.id, ids, H()); ev.files = [...ids]; }
}
const shareUrl = tok => `${location.origin}${location.pathname}#file-${tok}`;
let openedShare = '';
async function openShared(tok) {
  if (openedShare === tok) return; openedShare = tok;
  try {
    const r = await db.files('shared', { token: tok });
    const box = $('#fileinfo'); if (!box) return;
    $('#fileh').textContent = r.name;
    box.innerHTML = `Opening… If nothing happens, <a href="${esc(r.url)}">open it here</a>.`;
    location.replace(r.url);
  } catch (err) { openedShare = ''; $('#fileh').textContent = 'Can’t open this file'; $('#fileinfo').textContent = err.message; }
}

/* ---------- Search across the app ----------
   Everything the hub can see is already loaded, so results come straight from it as you type: members,
   projects, tasks, events, files, messages and pages. Built once and moved back into the header after
   each redraw, so what's typed survives. */
const searchBox = (() => {
  const d = document.createElement('div'); d.className = 'gsearch';
  d.innerHTML = `<button type="button" class="icon gsopen" data-act="searchOpen" aria-label="Search">${svg('search')}</button>
    <span class="gsfield">${svg('search')}<input id="gq" type="search" role="combobox" aria-expanded="false" aria-controls="gres" aria-autocomplete="list" autocomplete="off"
      placeholder="Search" aria-label="Search members, projects, tasks, events, files and messages"><kbd>${/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd></span>
    <div class="gres" id="gres" role="listbox" aria-label="Search results" hidden></div>`;
  return d;
})();
let gActive = 0, gList = [];
function mountSearch() {
  const slot = $('#top .gslot'); if (!slot) return;
  const q = searchBox.querySelector('#gq'), had = document.activeElement === q, at = [q.selectionStart, q.selectionEnd];
  slot.replaceWith(searchBox);
  if (had) { q.focus(); try { q.setSelectionRange(...at); } catch { } }
}
function openSearch() { $('#top').classList.add('searching'); const q = $('#gq'); q.focus(); q.select(); if (q.value.trim()) searchResults(); }
function closeSearch() {
  const box = $('#gres'); if (!box || box.hidden && !$('#top').classList.contains('searching')) return;
  box.hidden = true; $('#gq').setAttribute('aria-expanded', 'false'); if (!$('#gq').value) $('#top').classList.remove('searching');
}
const SEARCH_PAGES = () => (S.lead ? NAV.filter(([k]) => LEAD_PAGES.includes(k)) : NAV).map(([k, l]) => ({ k, l }));
function searchItems(q) {
  const words = plain(q).split(/\s+/).filter(Boolean);
  const hit = (...f) => { const t = plain(f.filter(Boolean).join(' ')); return words.every(w => t.includes(w)); };
  const first = t => plain(t).startsWith(words[0]) ? 0 : 1; // names that start with what's typed come first
  const by = (list, nameOf) => list.sort((a, b) => first(nameOf(a)) - first(nameOf(b)) || nameOf(a).localeCompare(nameOf(b)));
  const groups = [
    ['Pages', SEARCH_PAGES().filter(p => hit(p.l)).map(p => ({ icon: p.k, title: p.l, sub: 'Page', go: () => goto(p.k) }))],
    ['Members', by(S.members.filter(m => hit(m.name, m.email, m.role, m.focus, m.location, m.phone)), m => m.name)
      .map(m => ({ av: m.name, title: m.name, sub: [m.role, m.status, m.email].filter(Boolean).join(' · '), go: () => goto('member-' + m.id) }))],
    ['Projects', by(S.projects.filter(p => hit(p.name, p.desc)), p => p.name)
      .map(p => ({ icon: 'projects', title: p.name, sub: `Project · ${p.status}${p.lead ? ' · led by ' + name(p.lead) : ''}`, go: () => goto('project-' + p.id) }))],
    ['Tasks', by(S.projects.flatMap(p => p.tasks.filter(t => hit(t.title, t.details)).map(t => ({ t, p }))), x => x.t.title)
      .map(({ t, p }) => ({ icon: 'check', title: t.title, sub: `${t.done ? 'Done · ' : ''}Task in ${p.name}${t.due ? ' · due ' + fmt(t.due) : ''}`, go: () => { S.ui.flash = t.id; goto('project-' + p.id); } }))],
    ['Wins', S.projects.flatMap(p => (p.wins || []).filter(w => hit(w.title, w.details, ...w.figures.map(f => f.label))).map(w => ({ w, p })))
      .map(({ w, p }) => ({ icon: 'star', title: w.title, sub: `Win in ${p.name} · ${fmt(w.date)}`, go: () => { S.ui.flash = w.id; goto('project-' + p.id); } }))],
    ['Finances', (S.money || []).filter(e => hit(e.desc, e.party, e.category, e.ref, e.notes))
      .map(e => ({ icon: 'money', title: e.desc, sub: `${KIND[e.kind]} · ${cash(e.kind === 'in' ? e.amount : -e.amount)} · ${e.category} · ${fmt(e.date)}`, go: () => { S.ui.mperiod = 'all'; S.ui.mkind = 'all'; S.ui.mcat = ''; S.ui.mq = ''; S.ui.flash = e.id; goto('money'); } }))],
    ['Events', sorted().filter(e => hit(e.title, e.type, e.location, e.notes)).reverse()
      .map(e => ({ icon: 'calendar', title: e.title, sub: `${fmt(e.date)}${e.start ? ' · ' + e.start : ''} · ${e.type}`, go: () => viewEvent(e.id) }))],
    ['Files', S.folders.flatMap(f => f.files.filter(x => hit(x.name, f.name)).map(x => ({ x, f })))
      .map(({ x, f }) => ({ icon: 'documents', title: x.name, sub: `File in ${f.name} · ${size(x.size)}`, go: () => { S.ui.folder = f.id; S.ui.flash = x.id; goto('documents'); } }))],
    ['Messages', S.convs.flatMap(c => (c.msgs || []).filter(m => hit(m.text)).map(m => ({ c, m }))).reverse()
      .map(({ c, m }) => ({ icon: 'messages', title: m.text.length > 90 ? m.text.slice(0, 90) + '…' : m.text, sub: `${c.name} · ${m.from === '__me__' ? 'you' : m.from} · ${fmt(m.at.slice(0, 10))}`, go: () => { S.ui.conv = c.id; goto('messages'); } }))]
  ];
  return groups.filter(([, l]) => l.length).map(([g, l]) => [g, l.slice(0, g === 'Messages' || g === 'Events' ? 4 : 5), l.length]);
}
function goto(hash) { if (location.hash.slice(1) === hash) render(); else location.hash = hash; }
function searchResults() {
  const q = $('#gq').value.trim(), box = $('#gres');
  if (!q) { box.hidden = true; $('#gq').setAttribute('aria-expanded', 'false'); return; }
  const groups = searchItems(q); gList = groups.flatMap(([, l]) => l);
  if (gActive >= gList.length) gActive = gList.length - 1;
  let i = 0;
  box.innerHTML = groups.length ? groups.map(([g, l, n]) => `<div class="gsgroup"><b>${g}${n > l.length ? ` <small class="mute">${l.length} of ${n}</small>` : ''}</b>${l.map(x => { const k = i++;
      return `<button type="button" role="option" id="gres-${k}" class="gsitem${k === gActive ? ' on' : ''}" aria-selected="${k === gActive}" data-act="searchPick" data-i="${k}" tabindex="-1">
        ${x.av ? `<span class="av">${esc(ini(x.av))}</span>` : `<span class="gsicon">${svg(x.icon)}</span>`}<span class="grow"><span class="gst">${esc(x.title)}</span><small class="mute">${esc(x.sub)}</small></span></button>`; }).join('')}</div>`).join('')
    + (groups.some(([, l, n]) => n > l.length) ? '<p class="note gsmore">Type more to narrow it down.</p>' : '')
    : `<p class="gsnone">Nothing matches “${esc(q)}”.</p>`;
  box.hidden = false; $('#gq').setAttribute('aria-expanded', 'true'); keepNames(box);
  if (gList.length) $('#gq').setAttribute('aria-activedescendant', 'gres-' + gActive); else $('#gq').removeAttribute('aria-activedescendant');
  $('#gres-' + gActive)?.scrollIntoView({ block: 'nearest' });
}
function pickResult(i) {
  const x = gList[i]; if (!x) return;
  const q = $('#gq'); q.value = ''; q.blur(); closeSearch(); $('#top').classList.remove('searching'); document.body.classList.remove('menu');
  x.go();
}
function searchKeys(e) {
  const n = gList.length;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (n) { gActive = (gActive + (e.key === 'ArrowDown' ? 1 : n - 1)) % n; searchResults(); } }
  else if (e.key === 'Enter') { e.preventDefault(); if (!$('#gres').hidden) pickResult(gActive); }
  else if (e.key === 'Escape') { e.preventDefault(); const q = $('#gq'); if (q.value) { q.value = ''; searchResults(); } else { q.blur(); closeSearch(); $('#top').classList.remove('searching'); } }
}

/* ---------- Picking hubs to invite (type to search, or open the list) ---------- */
const plain = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(); // "Kraków" matches "krakow"
const hubCountText = n => n ? `${n} invited` : 'None invited';
const hubPlace = h => [h.city, h.country].filter(Boolean).join(', ');
const hubChip = id => { const h = S.hubDirectory.find(x => x.id === id) || { id, name: hubName(id) };
  return `<span class="chipm hubchip"><input type="hidden" name="hubs" value="${esc(id)}"><span class="av">${esc(ini(h.name))}</span><span>${esc(h.name)}${h.city ? ` <small class="mute">${esc(hubPlace(h))}</small>` : ''} <small class="tztag hubtz" data-tz="${esc(h.timezone || '')}" data-place="${esc(h.city || '')}" hidden></small></span>
    <button type="button" class="chipx" data-act="hubPick" data-id="${esc(id)}" aria-label="Remove ${esc(h.name)}">×</button></span>`; };
const pickedHubs = () => [...dform.querySelectorAll('input[name=hubs]')].map(x => x.value);
let hubActive = -1;
function hubOptions(open = true) {
  const box = $('#hubopts'), q = $('#ef-hubsearch'); if (!box) return;
  if (!open) { box.hidden = true; q.setAttribute('aria-expanded', 'false'); hubActive = -1; return; }
  const want = plain(q.value.trim()), picked = pickedHubs();
  const list = S.hubDirectory.filter(h => !want || plain(`${h.name} ${h.city} ${h.country}`).includes(want));
  if (hubActive >= list.length) hubActive = list.length - 1;
  box.innerHTML = list.map((h, i) => `<li role="option" id="hubopt-${i}" aria-selected="${picked.includes(h.id)}" class="${i === hubActive ? 'on' : ''}" data-act="hubPick" data-id="${esc(h.id)}" data-keep="1">
    <span class="av">${esc(ini(h.name))}</span><span class="grow"><b>${esc(h.name)}</b><small class="mute">${esc(hubPlace(h) || h.email || '')}</small></span>${picked.includes(h.id) ? `<span class="pill ok">Invited</span>` : ''}</li>`).join('')
    || `<li class="none">No signed-up hub matches “${esc(q.value.trim())}”.</li>`;
  box.hidden = false; q.setAttribute('aria-expanded', 'true');
  if (hubActive >= 0) { q.setAttribute('aria-activedescendant', 'hubopt-' + hubActive); box.children[hubActive]?.scrollIntoView({ block: 'nearest' }); } else q.removeAttribute('aria-activedescendant');
}
function toggleHub(id) {
  const chips = $('#hubchips'), had = pickedHubs().includes(id);
  if (had) chips.querySelector(`input[name=hubs][value="${CSS.escape(id)}"]`).closest('.hubchip').remove();
  else chips.insertAdjacentHTML('beforeend', hubChip(id));
  $('#hubcount').textContent = hubCountText(pickedHubs().length);
  hubTimes();
  return !had;
}

const guestEmails = e => [...new Set(String(e.extra || '').split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(x => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x)))];
const isMeet = u => /(^|\/\/)meet\.google\.com\//i.test(u || '');
// After an event is saved: put it in the hub's Google Calendar (which emails the invites). Returns what to tell the person.
async function calSync(ev, meet, said) {
  if (!S.hub.google || ev.date < today()) return said;
  try {
    const r = await db.google('event', { eventId: ev.id, meet });
    ev.gid = r.googleEventId; if (r.meet) ev.meet = r.meet; render();
    return `${said}. ${r.invited ? 'Google Calendar sent the invites' : 'Added to Google Calendar'}${r.meet && meet ? ', with a Meet link' : ''}.`;
  } catch (err) { return `${said} in Hubkeeper, but not in Google Calendar: ${err.message}`; }
}
// Copy guests' replies from Google Calendar, at most every 2 minutes
let lastSync = 0;
function syncReplies(force) {
  if (!S.hub.google || !H() || (!force && Date.now() - lastSync < 120000)) return;
  lastSync = Date.now();
  db.google('replies').then(async r => {
    if (!r.updated) return;
    const { people, hubs, events } = await db.loadReplies(H());
    for (const e of S.events) {
      e.xresp = events.find(x => x.id === e.id)?.extra_responses || {};
      people.filter(p => p.event_id === e.id).forEach(p => { e.resp[p.member_id] = p.response; });
      hubs.filter(h => h.event_id === e.id).forEach(h => { (e.hresp ??= {})[h.guest_hub_id] = h.response; });
    }
    if (!dlg.open) render();
  }).catch(err => { console.warn('Reply sync:', err.message); if (/Reconnect/.test(err.message)) { S.hub.google = ''; toast(err.message); } });
}
// Where the members who are going (or might) are based, to help pick a place for in-person events
function goingFrom(e) {
  const count = {};
  e.guests.filter(g => ['yes', 'maybe'].includes(e.resp[g])).forEach(g => { const l = mem(g)?.location?.trim(); if (l) count[l] = (count[l] || 0) + 1; });
  const list = Object.entries(count).sort((a, b) => b[1] - a[1]);
  return list.length ? `<p class="note" style="margin:0 0 8px">Going or maybe, by location: ${list.map(([l, n]) => `<b>${esc(l)}</b>${n > 1 ? ` ×${n}` : ''}`).join(' · ')}</p>` : '';
}
function viewEvent(id) {
  const e = evt(id); if (!e) return;
  const t = tally(e), isPast = e.date < today();
  const groups = ['yes', 'maybe', 'no', 'none'];
  const p = e.project && proj(e.project);
  open(esc(e.title), `<dl>
    <dt>When</dt><dd>${fmt(e.date, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ${time12(e.start)}–${time12(e.end)}</dd>
    <dt>Type</dt><dd>${esc(e.type)}</dd>
    ${e.meet ? `<dt>Video call</dt><dd><a href="${esc(meetHref(e.meet))}" target="_blank" rel="noopener noreferrer">${esc(e.meet)}</a></dd>` : ''}
    ${e.location ? `<dt>Where</dt><dd>${esc(e.location)}</dd>` : ''}
    ${p ? `<dt>Project</dt><dd><a href="#project-${p.id}" data-close>${esc(p.name)}</a></dd>` : ''}
    ${e.extra && isPast ? `<dt>Other guests</dt><dd>${esc(e.extra)}</dd>` : ''}
    ${e.notes ? `<dt>Notes</dt><dd>${esc(e.notes)}</dd>` : ''}
    ${e.series ? `<dt>Repeats</dt><dd>${seriesNote(e)}</dd>` : ''}
    ${e.files?.length ? `<dt>Files</dt><dd><ul class="evfiles">${e.files.map(fileById).map(f => f ? `<li><a href="${f.token ? esc(shareUrl(f.token)) : '#documents'}" target="_blank" rel="noopener">${esc(f.name)}</a>${f.token ? ` <button type="button" class="linkbtn" data-act="copyLink" data-t="${f.token}">Copy link</button>` : ''}</li>` : '<li class="mute">A file in a folder you can’t open</li>').join('')}</ul></dd>` : ''}</dl>
    ${isPast && e.att ? `<div><b>Attendance</b> <span class="mute">· ${eventRate(e)}% attended</span>
      <ul class="guests">${[...new Set([...e.guests, ...Object.keys(e.att)])].filter(g => e.att[g]).map(g => `<li>${av(g)}<span>${esc(name(g))}${e.guests.includes(g) ? '' : ` <small class="mute">(${e.att[g] === 'present' ? 'walk-in' : 'not invited'})</small>`}</span><button type="button" class="att ${e.att[g]}" data-act="att" data-e="${e.id}" data-m="${g}" data-reopen="1"${myEvent(e) ? '' : ' disabled'} aria-label="${esc(name(g))}: ${ATT[e.att[g]]?.[1]}">${ATT[e.att[g]]?.[0]}</button></li>`).join('')}</ul>
      ${S.lead ? '' : '<p class="note">To add a walk-in, click their · box on the Attendance page.</p>'}</div>`
    : `<div><b>Replies</b> <span class="mute">· ${S.hub.google ? (e.gid ? 'from Google Calendar' : 'not in Google Calendar') : 'shown once Google is connected'}</span>
      <div class="tally" style="margin:8px 0">${groups.map(g => pill(`${t[g]} ${RESP[g][0].toLowerCase()}`, RESP[g][1])).join('')}</div>
      ${goingFrom(e)}
      <ul class="guests">${e.guests.map(g => `<li>${av(g)}<span>${esc(name(g))}${mem(g)?.location ? `<br><small class="mute">${esc(mem(g).location)}</small>` : ''}</span>${pill(RESP[e.resp[g] || 'none'][0], RESP[e.resp[g] || 'none'][1])}</li>`).join('')}</ul></div>`}
    ${!isPast && guestEmails(e).length ? `<div><b>Other guests</b><ul class="guests">${guestEmails(e).map(x => { const r = RESP[e.xresp?.[x] || 'none']; return `<li><span class="av">${esc(x[0].toUpperCase())}</span><span>${esc(x)}</span>${pill(r[0], r[1])}</li>`; }).join('')}</ul></div>` : ''}
    ${e.hubs?.length ? `<div><b>Hubs invited</b><ul class="guests">${e.hubs.map(h => { const r = RESP[e.hresp?.[h] || 'none']; return `<li><span class="av">${esc(ini(hubName(h)))}</span><span>${esc(hubName(h))}${(() => { const t = theirTime(e.date, e.start, e.end, hubTz(h), S.hubDirectory.find(x => x.id === h)?.city); return t ? ` <small class="tztag">${esc(t)}</small>` : ''; })()}</span>${isPast ? '' : pill(r[0], r[1])}</li>`; }).join('')}</ul></div>` : ''}`,
    { ok: '', left: myEvent(e) ? `<button type="button" class="btn ghost" data-act="editEvent" data-id="${id}">Edit</button><button type="button" class="btn ghost danger" data-act="delEvent" data-id="${id}">${svg('trash')}Delete</button>` : '' });
}

/* ---------- Import from a spreadsheet (members or projects) ---------- */
// Each field: key, label, required, exact header names, words that also count if a header contains them
const F = (k, label, req, alias, has = []) => ({ k, label, req, alias, has });
const yesNo = v => { if (v === true || v === false) return v; const x = String(v).trim().toLowerCase();
  if (/^(y|yes|true|1|x|✓|✔|☑|si|sí|oui|ja|has access|access|granted|enabled|active)$/.test(x)) return true;
  if (/^(n|no|false|0|none|-|–|no access|not granted|disabled|inactive|non|nein)$/.test(x)) return false; return null; };
const statusOf = v => { const x = String(v).trim().toLowerCase(); const k = Object.keys(STATUS).find(k => k.toLowerCase() === x); if (k) return k;
  if (/(not|in|non)[\s-]?active|dormant/.test(x)) return 'Inactive'; if (/leave|break|pause|away/.test(x)) return 'On leave'; if (/alum|former/.test(x)) return 'Alumni'; if (/^active|current/.test(x)) return 'Active'; return ''; };
const IMPORTERS = {
  members: {
    title: 'Import members', what: 'one member per row',
    fields: [F('name', 'Full name', false, ['name', 'full name', 'member', 'member name']), F('first', 'First name', false, ['first name', 'firstname', 'given name', 'first']),
      F('last', 'Last name', false, ['last name', 'lastname', 'surname', 'family name', 'last']), F('email', 'Email', true, ['email', 'e-mail', 'email address'], ['email', 'mail']),
      F('birthday', 'Birthday', false, ['birthday', 'date of birth', 'dob', 'birth date'], ['birth', 'dob']), F('role', 'Role', false, ['role', 'position', 'title'], ['role', 'position']),
      F('status', 'Activity status', false, ['status', 'activity status', 'activity'], ['status']), F('phone', 'Phone', false, ['phone', 'mobile', 'cell', 'telephone'], ['phone', 'mobile']),
      F('location', 'Location', false, ['location', 'neighbourhood', 'neighborhood', 'area', 'city'], ['neighbo', 'locat']), F('focus', 'Focus area', false, ['focus', 'focus area', 'interests'], ['focus', 'interest']),
      F('joined', 'Joined', false, ['joined', 'join date', 'date joined', 'start date'], ['joined']), F('toplink', 'Toplink access', false, ['toplink', 'toplink access', 'top link'], ['toplink'])],
    check: col => (col('name') || col('first')) && col('email') ? '' : 'Choose which column holds the email, and which holds the name (or first name).',
    sample: [['Hub member list'], [], ['First name', 'Last name', 'Email address', 'Date of Birth', 'Position', 'Mobile', 'Area', 'TopLink'],
      ['Rosa', 'Martínez', 'rosa@example.com', '03/22/2000', 'Member', '206-555-0191', 'Georgetown', 'Yes'],
      ['Kwame', 'Mensah', 'kwame@example.com', '11/05/1998', 'Member', '206-555-0192', 'Greenwood', 'No'],
      ['Hannah', 'Brooks', 'hannah@example.com', '', '', '206-555-0199', 'Queen Anne', 'Yes'],
      ['No', 'Email', '', '07/14/2001', 'Member', '', '', '']],
    apply(rows, get, order) {
      let added = 0, updated = 0, skipped = 0; const changes = [], warn = [];
      const LABEL = { name: 'Name', email: 'Email', phone: 'Phone', location: 'Location', focus: 'Focus area', birthday: 'Birthday', joined: 'Joined', role: 'Role', status: 'Status', toplink: 'Toplink access' };
      const show = (k, v) => k === 'toplink' ? (v ? 'Yes' : 'No') : (k === 'birthday' || k === 'joined') && v ? fmt(v) : (v || '—');
      rows.forEach((r, ri) => {
        const nm = String(get(r, 'name') ?? '').trim() || [get(r, 'first'), get(r, 'last')].map(v => String(v ?? '').trim()).filter(Boolean).join(' ');
        const email = String(get(r, 'email') ?? '').trim().toLowerCase();
        if (!nm || !email) { skipped++; warn.push(`Row ${ri + 1}: skipped, missing ${nm ? 'email' : 'name'}`); return; }
        const d = { name: nm, email };
        ['phone', 'location', 'focus'].forEach(k => { const v = get(r, k); if (v !== undefined && String(v).trim()) d[k] = String(v).trim(); });
        const b = toISO(get(r, 'birthday'), order); if (b) d.birthday = b;
        const j = toISO(get(r, 'joined'), order); if (j) d.joined = j;
        // Values we can't read are left as they are (and listed), never guessed
        const role = String(get(r, 'role') ?? '').trim();
        if (role) { const x = ROLES.find(x => x.toLowerCase() === role.toLowerCase()) || (/vice/i.test(role) ? 'Vice-Curator' : /curator/i.test(role) ? 'Curator' : /impact/i.test(role) ? 'Impact Officer' : /alum/i.test(role) ? 'Alumni' : /member|shaper/i.test(role) ? 'Member' : ''); if (x) d.role = x; else warn.push(`${nm}: role “${role}” not recognised, left unchanged`); }
        const st = String(get(r, 'status') ?? '').trim();
        if (st) { const x = statusOf(st); if (x) d.status = x; else warn.push(`${nm}: status “${st}” not recognised, left unchanged`); }
        const tl = get(r, 'toplink');
        if (tl !== undefined && tl !== null && String(tl).trim() !== '') { const x = yesNo(tl); if (x !== null) d.toplink = x; else warn.push(`${nm}: Toplink value “${tl}” not recognised (use Yes or No), left unchanged`); }
        let ex = S.members.find(m => m.email.toLowerCase() === email);
        if (!ex) { const same = S.members.filter(m => m.name.toLowerCase() === nm.toLowerCase()); if (same.length === 1) { ex = same[0]; warn.push(`${nm}: matched by name (email in the file was different, so it was updated)`); } }
        if (ex) {
          const diff = Object.keys(d).filter(k => (ex[k] ?? '') !== d[k] && !(k === 'email' && (ex.email || '').toLowerCase() === d.email));
          if (diff.length) changes.push(`${ex.name}: ${diff.map(k => `${LABEL[k]} ${show(k, ex[k])} → ${show(k, d[k])}`).join(', ')}`);
          Object.assign(ex, d); updated++;
        } else { S.members.push({ id: uid(), role: 'Member', status: 'Active', phone: '', location: '', focus: '', joined: today(), birthday: '', notes: '', toplink: false, ...d }); added++; changes.push(`${nm}: added as a new member`); }
      });
      const moved = autoAlumni(); moved.forEach(m => changes.push(`${m.name}: moved to Alumni (${AGE_LIMIT} or older)`));
      saveMembers(S.members);
      return { msg: `${added} new, ${updated} updated${skipped ? `, ${skipped} skipped` : ''}`, changes, warn };
    }
  },
  projects: {
    title: 'Import projects', what: 'one project per row',
    fields: [F('name', 'Project name', true, ['project', 'project name', 'name', 'title'], ['project']), F('status', 'Status', false, ['status', 'stage'], ['status', 'stage']),
      F('lead', 'Lead', false, ['lead', 'project lead', 'owner', 'manager'], ['lead']), F('team', 'Team members', false, ['team', 'members', 'team members'], ['team', 'member']),
      F('due', 'Due date', false, ['due', 'due date', 'deadline', 'end date'], ['due', 'deadline']), F('desc', 'Description', false, ['description', 'details', 'summary', 'about'], ['desc', 'detail', 'summary'])],
    check: col => col('name') ? '' : 'Choose which column holds the project name.',
    sample: [['Project name', 'Status', 'Lead', 'Team members', 'Deadline', 'Description'],
      ['Winter coat drive', 'In progress', 'Mei Chen', 'Mei Chen, yusuf@example.com, Hannah Brooks', '02/15/2027', 'Collect and give out 300 winter coats with two shelters.'],
      ['Youth climate summit', 'Active', 'Priya Natarajan', '', '', 'Updated from the spreadsheet: now a two-day summit.'],
      ['Civic hackathon', 'Idea', 'jonas@example.com', 'Jonas Lindqvist, Alex Unknown', '', 'Weekend hackathon with the city’s open data team.']],
    apply(rows, get, order) {
      let added = 0, updated = 0, skipped = 0; const unknown = new Set();
      const who = v => { const x = String(v ?? '').trim().toLowerCase(); if (!x) return null; const m = S.members.find(m => m.email.toLowerCase() === x || m.name.toLowerCase() === x); if (!m) unknown.add(String(v).trim()); return m?.id || null; };
      const statusOf = v => { const x = String(v ?? '').trim().toLowerCase(); if (!x) return '';
        return Object.keys(PSTATUS).find(k => k.toLowerCase() === x) || ({ done: 'Completed', complete: 'Completed', finished: 'Completed', paused: 'On hold', hold: 'On hold', active: 'In progress', ongoing: 'In progress', started: 'In progress', idea: 'Planning', planned: 'Planning', 'not started': 'Planning' })[x] || 'Planning'; };
      rows.forEach(r => {
        const nm = String(get(r, 'name') ?? '').trim(); if (!nm) { skipped++; return; }
        const d = {};
        const st = statusOf(get(r, 'status')); if (st) d.status = st;
        const lead = who(get(r, 'lead')); if (lead) d.lead = lead;
        const teamRaw = String(get(r, 'team') ?? '').trim(); if (teamRaw) d.team = [...new Set(teamRaw.split(/[,;\n]/).map(who).filter(Boolean))];
        const due = toISO(get(r, 'due'), order); if (due) d.due = due;
        const desc = String(get(r, 'desc') ?? '').trim(); if (desc) d.desc = desc;
        const ex = S.projects.find(p => p.name.toLowerCase() === nm.toLowerCase());
        if (ex) {
          if (d.status && d.status !== ex.status) ex.history.push({ date: today(), from: ex.status, to: d.status });
          Object.assign(ex, d); if (ex.lead && !ex.team.includes(ex.lead)) ex.team.unshift(ex.lead); updated++;
        } else {
          const np = { id: uid(), name: nm, status: 'Planning', lead: S.members[0]?.id || '', team: [], due: '', desc: '', tasks: [], ...d };
          if (np.lead && !np.team.includes(np.lead)) np.team.unshift(np.lead);
          np.history = [{ date: today(), to: np.status }]; S.projects.push(np); added++;
        }
      });
      const all = [...S.projects];
      save(async () => { for (const p of all) await db.saveProject(p, H()); });
      return `Imported: ${added} new, ${updated} updated${skipped ? `, ${skipped} skipped (no name)` : ''}${unknown.size ? `. Not found in Members, so left out: ${[...unknown].slice(0, 3).join(', ')}${unknown.size > 3 ? '…' : ''}` : ''}`;
    }
  }
};
// Past events (and their attendance) from a spreadsheet: one event per row
IMPORTERS.events = {
  title: 'Import events', what: 'one event per row. Columns listing who was present, absent or excused (names or emails, separated by commas) fill in attendance',
  fields: [F('title', 'Event title', true, ['title', 'event', 'event name', 'name', 'meeting'], ['title', 'event']), F('date', 'Date', true, ['date', 'event date', 'day'], ['date']),
    F('start', 'Start time', false, ['start', 'start time', 'from', 'time', 'starts'], ['start']), F('end', 'End time', false, ['end', 'end time', 'to', 'until', 'ends', 'finish'], ['end', 'finish']),
    F('type', 'Type', false, ['type', 'event type', 'kind', 'category'], ['type', 'categ']), F('location', 'Location', false, ['location', 'where', 'place', 'venue', 'address'], ['locat', 'venue']),
    F('present', 'Present', false, ['present', 'attended', 'attendees', 'came', 'here', 'yes'], ['present', 'attend']), F('absent', 'Absent', false, ['absent', 'missed', 'no', 'no show', 'no-show'], ['absent', 'miss']),
    F('excused', 'Excused', false, ['excused', 'excused absence', 'apologies', 'regrets'], ['excus', 'apolog'])],
  extra: `<label>Members not listed at a monthly meeting<select id="map-unlisted" name="unlisted">${opts([['absent', 'Mark them absent (when the file lists who was present)'], ['skip', 'Leave them unmarked (not counted)']], 'absent')}</select></label>
    <p class="note">Monthly meetings count for every member. “Mark them absent” applies only to members who had joined by that date and weren’t yet Alumni. Imported events are saved in Hubkeeper only; future ones send invites once you open and save them.</p>`,
  check: col => col('title') && col('date') ? '' : 'Choose which columns hold the event title and the date.',
  sample: [['Event', 'Date', 'Start', 'End', 'Type', 'Location', 'Present', 'Absent', 'Excused'],
    ['September monthly meeting', '09/10/2026', '6:00 PM', '7:30 PM', 'Monthly', 'Library room B', 'Rosa Martínez, kwame@example.com, Hannah Brooks', '', 'Mei Chen'],
    ['Park cleanup', '10/04/2026', '10:00', '13:00', 'Social', 'Gas Works Park', 'Rosa Martínez, Alex Unknown', '', ''],
    ['October monthly meeting', '10/08/2026', '18:00', '19:30', 'Monthly meeting', '', 'Hannah Brooks', 'Rosa Martínez', '']],
  apply(rows, get, order, fd) {
    let added = 0, updated = 0, skipped = 0; const changes = [], warn = [], touched = [], unknown = new Set();
    const who = v => { const x = String(v ?? '').trim(), lx = x.toLowerCase(); if (!x) return null;
      let m = S.members.find(m => m.email.toLowerCase() === lx || m.name.toLowerCase() === lx);
      if (!m) { const firsts = S.members.filter(m => m.name.toLowerCase().split(' ')[0] === lx); if (firsts.length === 1) m = firsts[0]; }
      if (!m) unknown.add(x); return m?.id || null; };
    const list = v => [...new Set(String(v ?? '').split(/[,;\n]/).map(who).filter(Boolean))];
    const typeOf = v => { const x = String(v ?? '').trim().toLowerCase(); if (!x) return '';
      return Object.keys(ETYPES).find(k => k.toLowerCase() === x) || (/month|general|hub meeting/.test(x) ? 'Monthly meeting' : /project/.test(x) ? 'Project meeting' : /social|party|hangout/.test(x) ? 'Social' : /workshop|training/.test(x) ? 'Workshop' : /cross|joint/.test(x) ? 'Cross-hub' : 'Other'); };
    const hasAtt = ['present', 'absent', 'excused'].some(k => rows.some(r => String(get(r, k) ?? '').trim()));
    rows.forEach((r, ri) => {
      const title = String(get(r, 'title') ?? '').trim(), date = toISO(get(r, 'date'), order);
      if (!title || !date) { skipped++; warn.push(`Row ${ri + 1}: skipped, ${title ? 'date not recognised' : 'no title'}`); return; }
      const start = toTime(get(r, 'start')) || '18:00'; let end = toTime(get(r, 'end'));
      if (!end || end <= start) end = addHour(start);
      const type = typeOf(get(r, 'type')) || (/month/i.test(title) ? 'Monthly meeting' : 'Other');
      const marks = {}; ['present', 'absent', 'excused'].forEach(k => list(get(r, k)).forEach(id => marks[id] = k));
      let ev = S.events.find(e => e.date === date && e.title.toLowerCase() === title.toLowerCase());
      const isPast = date < today();
      if (!ev) {
        ev = { id: uid(), title, type, date, start, end, location: String(get(r, 'location') ?? '').trim(), meet: '', project: '', extra: '', notes: '', guests: Object.keys(marks), resp: Object.fromEntries(Object.keys(marks).map(g => [g, 'none'])), att: isPast ? {} : null, hubs: [], hresp: {} };
        S.events.push(ev); added++; changes.push(`${title} (${fmt(date)}): added${isPast ? '' : ', upcoming, not sent to Google yet'}`);
      } else { updated++; changes.push(`${title} (${fmt(date)}): attendance updated`); Object.keys(marks).forEach(g => { if (!ev.guests.includes(g) && !ev.att?.[g]) { ev.guests.push(g); ev.resp[g] = 'none'; } }); }
      if (isPast) {
        ev.att ||= {};
        Object.assign(ev.att, marks);
        if (ev.type === 'Monthly meeting' && fd.get('unlisted') === 'absent' && Object.values(marks).includes('present'))
          S.members.forEach(m => { if (!(m.id in ev.att) && (!m.joined || m.joined <= date) && (!m.birthday || ageOut(m.birthday) > date)) ev.att[m.id] = 'absent'; });
      } else if (Object.keys(marks).length) warn.push(`${title}: attendance ignored, the event hasn’t happened yet`);
      touched.push(ev);
    });
    if (unknown.size) warn.push(`Not found in Members, so left out: ${[...unknown].slice(0, 8).join(', ')}${unknown.size > 8 ? ` and ${unknown.size - 8} more` : ''}`);
    if (!hasAtt) warn.push('No attendance columns were imported. Record attendance on the Attendance page.');
    save(async () => { for (const e of touched) await db.saveEvent(e, H()); }, `Saved ${touched.length} event${touched.length === 1 ? '' : 's'}`);
    return { msg: `${added} new, ${updated} updated${skipped ? `, ${skipped} skipped` : ''}`, changes, warn };
  }
};
// Income and expenses from a spreadsheet the hub already keeps: one entry per row
const money$ = v => { // "$1,234.56", "(45.00)", "1.234,56 €", "-12", or a number
  if (typeof v === 'number') return v;
  let s = String(v ?? '').trim(); if (!s) return NaN;
  const bare = s.replace(/[^\d()\-−.,]/g, ''), neg = /^\(.*\)$/.test(bare) || /^[-−]|[-−]$/.test(bare);
  s = s.replace(/[^\d.,]/g, '');
  const lastDot = s.lastIndexOf('.'), lastComma = s.lastIndexOf(',');
  if (lastDot >= 0 && lastComma >= 0) s = lastComma > lastDot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (lastComma >= 0) s = /,\d{1,2}$/.test(s) && (s.match(/,/g) || []).length === 1 ? s.replace(',', '.') : s.replace(/,/g, '');
  else if ((s.match(/\./g) || []).length > 1 || /^\d{1,3}\.\d{3}$/.test(s)) s = s.replace(/\./g, ''); // 1.234.567 or 1.500: thousands
  const n = parseFloat(s); return isNaN(n) ? NaN : neg ? -n : n;
};
IMPORTERS.money = {
  title: 'Import income and expenses', what: 'one income or expense per row: a date and an amount, plus a description, category and anything else you track',
  fields: [F('date', 'Date', true, ['date', 'transaction date', 'posted', 'posting date', 'day'], ['date']),
    F('in', 'Money in', false, ['income', 'money in', 'in', 'credit', 'credits', 'deposit', 'deposits', 'paid in', 'received', 'revenue', 'receipts'], ['income', 'moneyin', 'credit', 'deposit', 'paidin', 'received', 'revenue']),
    F('out', 'Money out', false, ['expense', 'expenses', 'money out', 'out', 'debit', 'debits', 'withdrawal', 'withdrawals', 'paid out', 'spent', 'payment', 'payments'], ['expens', 'moneyout', 'debit', 'withdraw', 'paidout', 'spent']),
    F('amount', 'Amount (all in one column)', false, ['amount', 'value', 'total', 'sum', 'cost'], ['amount', 'value']),
    F('category', 'Category', false, ['category', 'account', 'class', 'budget line', 'line item', 'fund'], ['categ', 'account', 'class']),
    F('party', 'Vendor or donor', false, ['payee', 'payer', 'vendor', 'supplier', 'donor', 'from', 'to', 'paid to', 'received from', 'who', 'name', 'company'], ['payee', 'payer', 'vendor', 'supplier', 'donor', 'paidto', 'receivedfrom', 'tofrom', 'fromto']),
    F('desc', 'Description or note', false, ['description', 'details', 'item', 'memo', 'narrative', 'particulars', 'what', 'purpose'], ['descr', 'detail', 'memo', 'item', 'purpose']),
    { ...F('type', 'Income or expense (for the Amount column)', false, ['type', 'income/expense', 'in/out', 'kind', 'direction', 'transaction type'], ['type', 'inout', 'direction']), more: true },
    { ...F('ref', 'Reference', false, ['reference', 'ref', 'invoice', 'invoice number', 'cheque', 'check', 'check number', 'transaction id', 'receipt number'], ['ref', 'invoice', 'cheque', 'checkn']), more: true },
    { ...F('project', 'Project', false, ['project', 'event', 'program', 'programme'], ['project']), more: true },
    { ...F('notes', 'Notes', false, ['notes', 'note', 'comments', 'comment'], ['note', 'comment']), more: true }],
  get extra() { return `<div id="mdefwrap"><label>In the Amount column<select id="map-mdefault" name="mdefault">${opts([['sign', 'Amounts below zero are money out, the rest money in'], ['out', 'Everything is money out'], ['in', 'Everything is money in']], 'sign')}</select></label></div>
    <p class="note">Use Money in and Money out if your file keeps them in separate columns, or Amount if it has one column with minus signs for money out.
    Amounts are recorded in ${esc(moneySet().currency)}. Rows already in Finances are skipped, so importing the same file twice doesn’t double up.</p>`; },
  // A file with only a Notes column: that's the description
  adjust: picks => { const d = picks.find(([f]) => f.k === 'desc'), n = picks.find(([f]) => f.k === 'notes'); if (d[1] === '-1' && n[1] !== '-1') { d[1] = n[1]; n[1] = '-1'; } },
  check: col => !col('date') ? 'Choose which column holds the date.' : col('amount') || col('in') || col('out') ? '' : 'Choose the column with the amount, or the money in and money out columns.',
  sample: [['Hub accounts 2026'], [], ['Date', 'Description', 'Category', 'Paid to / from', 'Money in', 'Money out', 'Ref'],
    ['01/15/2026', 'Annual grant', 'Grants', 'Community Foundation', '$2,500.00', '', 'GR-2026'],
    ['02/03/2026', 'Website hosting', 'Website and software', 'Squarespace', '', '$23.00', ''],
    ['02/12/2026', 'Pizza for February monthly meeting', 'Food', 'Tony’s Pizza', '', '(64.50)', 'INV 1182'],
    ['03/20/2026', 'Spring fundraiser ticket sales', 'Fundraising events', '', '1,120.00', '', ''],
    ['03/31/2026', 'Fiscal sponsor quarterly fee', 'Fiscal sponsor fees', 'Seattle Foundation', '', '56.00', ''],
    ['', 'Total', '', '', '3,620.00', '143.50', '']],
  apply(rows, get, order, fd) {
    const def = fd.get('mdefault'), changes = [], warn = [], add = [];
    let skipped = 0, dup = 0;
    const key = e => `${e.date}|${e.kind}|${cents(e.amount)}|${plain(e.desc)}`;
    const have = new Set(S.money.map(key));
    const kindOf = v => { const x = String(v ?? '').trim().toLowerCase(); if (!x) return '';
      if (/^(in|\+|cr|credit|income|revenue|receipt|deposit|donation|grant|sponsor|money in|paid in)/.test(x)) return 'in';
      if (/^(out|-|dr|debit|expense|expenditure|cost|payment|withdraw|purchase|spend|money out|paid out|fee)/.test(x)) return 'out'; return ''; };
    const catFor = (kind, v) => { const x = String(v ?? '').trim().slice(0, 80); if (!x) return kind === 'in' ? 'Other income' : 'Other expenses';
      return moneyCats(kind).find(c => c.toLowerCase() === x.toLowerCase()) || moneyCats(kind === 'in' ? 'out' : 'in').find(c => c.toLowerCase() === x.toLowerCase()) || x; };
    const unknownProj = new Set();
    rows.forEach((r, ri) => {
      const n = ri + 1, date = toISO(get(r, 'date'), order), desc0 = String(get(r, 'desc') ?? '').trim();
      if (!date) { if (/total|balance|sum/i.test(desc0 + String(get(r, 'date') ?? ''))) return; // a totals row, not an entry
        skipped++; warn.push(`Row ${n}: skipped, ${String(get(r, 'date') ?? '').trim() ? 'date not recognised' : 'no date'}`); return; }
      if (/^(total|subtotal|opening balance|closing balance|balance)/i.test(desc0)) return;
      const lines = []; // a row with both money in and money out becomes two entries
      const ai = money$(get(r, 'in')), ao = money$(get(r, 'out')), a = money$(get(r, 'amount'));
      // In separate columns, the column decides: brackets or a minus sign there are just how some sheets show amounts
      if (!isNaN(ai) && ai) lines.push(['in', Math.abs(ai)]);
      if (!isNaN(ao) && ao) lines.push(['out', Math.abs(ao)]);
      if (!lines.length && !isNaN(a) && a) {
        const t = kindOf(get(r, 'type'));
        lines.push([t || (def === 'sign' ? (a < 0 ? 'out' : 'in') : def), Math.abs(a)]);
      }
      if (!lines.length) { const raw = [get(r, 'amount'), get(r, 'in'), get(r, 'out')].map(v => String(v ?? '').trim()).filter(Boolean);
        skipped++; warn.push(`Row ${n}: skipped, ${raw.length ? `amount “${raw[0]}” not recognised` : 'no amount'}`); return; }
      const pn = String(get(r, 'project') ?? '').trim(), p = pn ? S.projects.find(x => x.name.toLowerCase() === pn.toLowerCase()) : null;
      if (pn && !p) unknownProj.add(pn);
      for (const [kind, amt] of lines) {
        const amount = Math.round(amt * 100) / 100;
        if (amount >= 1e12) { skipped++; warn.push(`Row ${n}: skipped, the amount is too large`); continue; }
        const category = catFor(kind, get(r, 'category'));
        const e = { id: uid(), kind, date, amount, category, desc: (desc0 || String(get(r, 'party') ?? '').trim() || category).slice(0, 300),
          party: String(get(r, 'party') ?? '').trim().slice(0, 200), ref: String(get(r, 'ref') ?? '').trim().slice(0, 100), project: p?.id || '', notes: String(get(r, 'notes') ?? '').trim().slice(0, 3000) };
        if (have.has(key(e))) { dup++; continue; }
        have.add(key(e)); add.push(e);
      }
    });
    if (unknownProj.size) warn.push(`Not found in Projects, so left unlinked: ${[...unknownProj].slice(0, 6).join(', ')}${unknownProj.size > 6 ? '…' : ''}`);
    const newCats = ['in', 'out'].flatMap(k => [...new Set(add.filter(e => e.kind === k).map(e => e.category))].filter(c => !moneyCats(k).includes(c)));
    if (newCats.length) warn.push(`New categories: ${newCats.slice(0, 8).join(', ')}${newCats.length > 8 ? '…' : ''}. Rename or tidy them up in Finance settings if you like.`);
    if (dup) warn.push(`${dup} row${dup === 1 ? ' was' : 's were'} already in Finances, so ${dup === 1 ? 'it was' : 'they were'} skipped.`);
    const inc = add.filter(e => e.kind === 'in'), exp = add.filter(e => e.kind === 'out');
    add.slice(0, 40).forEach(e => changes.push(`${fmt(e.date)} · ${e.desc} · ${KIND[e.kind]} ${cash(e.amount)} · ${e.category}`));
    if (add.length > 40) changes.push(`…and ${add.length - 40} more`);
    if (add.length) {
      S.money = [...add, ...S.money].sort((a, b) => b.date.localeCompare(a.date));
      S.ui.mperiod = 'all'; S.ui.mkind = 'all'; S.ui.mcat = ''; S.ui.mq = '';
      save(() => db.saveMoneyMany(add, H()), `Imported ${add.length} entr${add.length === 1 ? 'y' : 'ies'}`);
    }
    return { msg: `${inc.length} income and ${exp.length} expense${exp.length === 1 ? '' : 's'} added${skipped ? `, ${skipped} skipped` : ''}`, changes, warn };
  }
};
// Times as people type them in spreadsheets: 18:00, 6pm, 6:30 PM, or Excel's fraction of a day
function toTime(v) {
  if (v === '' || v == null) return '';
  if (v instanceof Date) return isNaN(v) ? '' : `${pad(v.getHours())}:${pad(v.getMinutes())}`;
  if (typeof v === 'number') { const m = Math.round((v % 1) * 1440); return `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`; }
  const x = String(v).trim().toLowerCase().replace(/\./g, ':').match(/^(\d{1,2})(?::(\d{2}))?(?::\d{2})?\s*(am|pm|a|p)?$/);
  if (!x) return '';
  let h = +x[1]; const mi = +(x[2] || 0), ap = x[3];
  if (ap?.startsWith('p') && h < 12) h += 12; if (ap?.startsWith('a') && h === 12) h = 0;
  return h < 24 && mi < 60 ? `${pad(h)}:${pad(mi)}` : '';
}
const addHour = t => `${pad(Math.min(23, +t.slice(0, 2) + 1))}:${t.slice(3)}`;
let IMP = null;
function importStart(kind) {
  const I = IMPORTERS[kind]; IMP = { kind };
  open(I.title, `<p>Upload a spreadsheet with ${I.what}. Excel (.xlsx) and CSV files work, and so does a Google Sheet downloaded as either. Column headings can be anywhere in the first few rows.</p>
    <p><label class="btn ghost" for="impfile" style="font-size:16px">${svg('upload')}Choose a file</label><input type="file" id="impfile" accept=".csv,.xlsx,.xls" hidden></p>
    <button type="button" class="linkbtn" data-act="impSample">Or try it with a sample spreadsheet</button>
    <p class="note">Next you’ll match your columns to the app’s fields and see a preview. Nothing changes until you confirm. ${kind === 'members' ? 'Members already in the app (matched by email) are updated, not duplicated.' : kind === 'events' ? 'Events already in the app (same title and date) get their attendance updated, not duplicated. People are matched to members by name or email.' : kind === 'money' ? 'Rows already in Finances (same date, amount and description) are skipped, so nothing is entered twice.' : 'Projects already in the app (matched by name) are updated, not duplicated. Lead and team are matched to members by name or email.'}</p>`, { ok: '' });
}
// The spreadsheet reader is loaded only when someone imports an Excel file
/* ---------- Download the hub's data as a spreadsheet ---------- */
const XLSX_URL = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
const YESNO = b => b ? 'Yes' : 'No';
const RESP_WORD = { yes: 'Going', no: 'Not going', maybe: 'Maybe', none: 'No reply' };
function hubSheets() {
  const projName = id => proj(id)?.name || '';
  const attended = past().filter(e => e.att);
  const people = [...S.members].sort((a, b) => a.name.localeCompare(b.name));
  const members = people.map(m => ({
    Name: m.name, Role: m.role, Status: m.status, Email: m.email, Phone: m.phone, Location: m.location, 'Focus area': m.focus,
    Birthday: m.birthday || '', Age: ageOf(m.birthday) ?? '', Joined: m.joined || '', 'Toplink access': YESNO(m.toplink),
    'Attendance %': attStats(m.id).pct ?? '', 'Active projects': activeProjects(m.id), Notes: m.notes
  }));
  const attendance = people.filter(m => m.status !== 'Alumni' || attended.some(e => e.att[m.id])).map(m => {
    const row = { Member: m.name, Status: m.status };
    attended.forEach(e => { const v = e.att[m.id]; row[`${e.date} ${e.title}`] = v ? ATT[v][1] + (e.guests.includes(m.id) ? '' : ' (not invited)') : ''; });
    row['Attendance %'] = attStats(m.id, attended).pct ?? '';
    return row;
  });
  const events = sorted().map(e => {
    const att = Object.values(e.att || {});
    return { Date: e.date, Start: e.start || '', End: e.end || '', Title: e.title, Type: e.type, Project: projName(e.project), Location: e.location || '', 'Meet link': e.meet || '',
      Invited: e.guests.length, Going: e.guests.filter(id => e.resp[id] === 'yes').length,
      Present: e.att ? att.filter(v => v === 'present').length : '', Absent: e.att ? att.filter(v => v === 'absent').length : '', Excused: e.att ? att.filter(v => v === 'excused').length : '',
      'Hubs invited': e.hubs.map(hubName).join(', '), 'Other guests': e.extra || '', Notes: e.notes || '' };
  });
  const projects = S.projects.map(p => ({ Project: p.name, Status: p.status, Lead: p.lead ? name(p.lead) : '', Due: p.due || '',
    Team: p.team.map(name).join(', '), 'Open tasks': p.tasks.filter(t => !t.done).length, 'Done tasks': p.tasks.filter(t => t.done).length, Description: p.desc || '' }));
  const tasks = S.projects.flatMap(p => p.tasks.map(t => ({ Project: p.name, Task: t.title, 'Assigned to': t.owners.map(name).join(', ') || 'Everyone (general task)',
    Due: t.due || '', Done: YESNO(t.done), Details: t.details || '' })));
  const wins = S.projects.flatMap(p => (p.wins || []).map(w => ({ Date: w.date, Project: p.name, Win: w.title, Figures: w.figures.map(figText).join('; '), Details: w.details || '' }))).sort((a, b) => b.Date.localeCompare(a.Date));
  const finances = S.money ? moneySheets(moneyRange('all')).Transactions : null;
  return { Members: members, Attendance: attendance, Events: events, Projects: projects, Tasks: tasks, ...(S.impactReady ? { Wins: wins } : {}), ...(finances ? { Finances: finances } : {}) };
}
async function exportHub(first) {
  try { await loadScript(XLSX_URL); } catch { return toast('The spreadsheet tool couldn’t load. Check your connection and try again.'); }
  const X = window.XLSX, wb = X.utils.book_new(), sheets = hubSheets();
  for (const n of [first, ...Object.keys(sheets)].filter((n, i, a) => n && sheets[n] && a.indexOf(n) === i)) {
    const rows = sheets[n], ws = X.utils.json_to_sheet(rows.length ? rows : [{ [n]: 'Nothing yet' }]);
    const keys = Object.keys(rows[0] || { [n]: '' });
    ws['!cols'] = keys.map(k => ({ wch: Math.min(48, Math.max(k.length, ...rows.map(r => String(r[k] ?? '').length)) + 2) }));
    if (rows.length) ws['!autofilter'] = { ref: ws['!ref'] };
    X.utils.book_append_sheet(wb, ws, n);
  }
  X.writeFile(wb, `${S.hub.name.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Hub'} - Hubkeeper - ${today()}.xlsx`);
  toast('Spreadsheet downloaded');
}

const loadScript = src => new Promise((ok, no) => { if (window.XLSX) return ok(); const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = no; document.head.append(s); });
function parseCSV(text) {
  // Semicolons (common where a comma is the decimal mark) when the first line has more of them than commas
  const first = text.split(/\r?\n/).find(l => l.trim()) || '', count = (t, c) => t.split(c).length - 1;
  const semi = count(first, ';') > count(first, ',');
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') q = false; else cell += c; }
    else if (c === '"') q = true;
    else if (c === (semi ? ';' : ',')) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
async function readSheet(file) {
  try {
    if (/\.csv$/i.test(file.name)) return importMap(parseCSV((await file.text()).replace(/^\uFEFF/, '')), file.name);
    await loadScript(XLSX_URL);
    const wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
    const sheets = wb.SheetNames.map(n => ({ n, rows: XLSX.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' }) })).filter(x => x.rows.length);
    if (!sheets.length) return toast('That file has no rows.');
    IMP.sheets = sheets; IMP.file = file.name;
    const best = sheets.reduce((a, b) => b.rows.length > a.rows.length ? b : a); // start with the fullest sheet
    importMap(best.rows, file.name, best.n);
  } catch (err) { toast('That file couldn’t be read. Try saving it as .xlsx or .csv.'); }
}
function toISO(v, order) {
  if (v === '' || v == null) return '';
  if (v instanceof Date) return isNaN(v) ? '' : iso(v);
  if (typeof v === 'number') { const x = new Date(Math.round((v - 25569) * 864e5)); return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`; }
  const s = String(v).trim(); let m;
  if ((m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/))) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  if ((m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2}|\d{4})$/))) {
    let [a, b, y] = [+m[1], +m[2], +m[3]]; if (y < 100) y += y > new Date().getFullYear() % 100 ? 1900 : 2000;
    const [mo, d] = order === 'dmy' ? [b, a] : [a, b]; if (mo > 12 || d > 31) return '';
    return `${y}-${pad(mo)}-${pad(d)}`;
  }
  const x = new Date(s); return isNaN(x) ? '' : iso(x);
}
const norm = s => String(s ?? '').toLowerCase().replace(/[^a-z]/g, '');
const exactField = (f, h) => f.alias.some(a => norm(a) === norm(h));
const looseField = (f, h) => f.has.some(k => norm(h).includes(k));
/* A profit and loss summary instead of a list: section headings (Revenue, Expenses), one line per
   category with its total, maybe group headings and Total rows, and usually no dates. Each line becomes
   one entry on a date the hub picks; the file's own totals are used to check it adds up. */
const PL_IN = /^(revenue|revenues|income|incomes|receipts|money in|funding|sources of funds)\b/i;
const PL_OUT = /^(expense|expenses|expenditure|expenditures|costs|spending|money out|uses of funds|outgoings)\b/i;
const PL_TOTAL = /^(total|net|gross|subtotal|sub-total|profit|loss|surplus|deficit|balance|closing|opening)\b/i;
function plRead(rows) {
  const width = Math.max(0, ...rows.slice(0, 300).map(r => r.length));
  const text = c => rows.filter(r => typeof r[c] === 'string' && /[a-z]/i.test(r[c]) && isNaN(money$(r[c]))).length;
  const nums = c => rows.filter(r => r[c] !== '' && r[c] != null && !(r[c] instanceof Date) && !isNaN(money$(r[c]))).length;
  const cols = [...Array(width).keys()];
  const labelCol = cols.reduce((a, c) => text(c) > text(a) ? c : a, 0);
  const amountCols = cols.filter(c => c !== labelCol && nums(c) >= 2);
  return { labelCol, amountCols };
}
function looksLikePL(rows) {
  if (rows.slice(0, 10).some(r => r.some(h => exactField(IMPORTERS.money.fields[0], h) || looseField(IMPORTERS.money.fields[0], h)))) return false; // it has a date column
  const { labelCol, amountCols } = plRead(rows);
  const labels = rows.map(r => String(r[labelCol] ?? '').trim());
  return amountCols.length > 0 && labels.some(l => PL_IN.test(l) || PL_OUT.test(l));
}
// The heading above an amount column ("2026", "Amount", "Actual")
// The heading above an amount column ("2026", "Amount", "Actual"): the nearest cell above the first Revenue or Expense heading
const plColName = (rows, c) => {
  const { labelCol } = plRead(rows), first = rows.findIndex(r => PL_IN.test(String(r[labelCol] ?? '').trim()) || PL_OUT.test(String(r[labelCol] ?? '').trim()));
  for (let i = (first < 0 ? rows.length : first) - 1; i >= 0; i--) { const v = rows[i][c]; if (v instanceof Date) return fmt(iso(v)); if (v !== '' && v != null) return String(v).trim(); }
  return `Column ${String.fromCharCode(65 + c)}`;
};
function plLines(rows, labelCol, amountCol) {
  let kind = '', group = ''; const lines = [], totals = [], unplaced = [];
  rows.forEach((r, ri) => {
    const label = String(r[labelCol] ?? '').replace(/\s+/g, ' ').trim(), a = money$(r[amountCol]);
    if (!label) return;
    if (PL_TOTAL.test(label)) { if (!isNaN(a)) totals.push({ label, amount: a, kind: /revenue|income|receipt|funding/i.test(label) ? 'in' : /expens|cost|spend|expendit/i.test(label) ? 'out' : '' }); return; }
    if (isNaN(a) || !String(r[amountCol] ?? '').toString().trim()) {
      if (PL_IN.test(label)) { kind = 'in'; group = ''; } else if (PL_OUT.test(label)) { kind = 'out'; group = ''; } else if (kind) group = label;
      return;
    }
    if (!a) return;
    if (!kind) { unplaced.push(ri + 1); return; }
    lines.push({ row: ri + 1, label, group, section: kind, signed: a, kind: a < 0 ? (kind === 'in' ? 'out' : 'in') : kind, amount: Math.round(Math.abs(a) * 100) / 100 });
  });
  return { lines, totals, unplaced };
}
function plImport(rows, label, sheet, amountCol) {
  const { labelCol, amountCols } = plRead(rows);
  const col = amountCol ?? amountCols[amountCols.length - 1];
  const { lines, totals, unplaced } = plLines(rows, labelCol, col);
  Object.assign(IMP, { pl: { rows, lines, label } });
  // A section's total, counting a negative line in it (a refund under Income, say) as taking away from it
  const sum = k => (lines.filter(l => l.section === k).reduce((a, l) => a + cents(l.signed), 0)) / 100;
  // Compare with the file's own totals
  const checks = totals.filter(t => t.kind).map(t => { const mine = sum(t.kind), same = cents(mine) === cents(Math.abs(t.amount));
    return `<li class="${same ? 'okline' : 'warnline'}">${same ? '✓' : '⚠'} ${esc(t.label)}: ${cash(Math.abs(t.amount))} in your file${same ? ', and the lines add up to the same.' : `, but the lines under it add up to ${cash(mine)}. Check the lines below before importing.`}</li>`; });
  const lastFY = moneyRange('lastfy').to;
  open('Import a profit and loss summary', `<p class="note">From <b>${esc(label)}</b>. This file has totals for each category rather than a list of income and expenses with dates,
    so each line becomes one entry with its total. Rows with “Total”, “Net” or “Profit” are used to check the sums and aren’t imported.</p>
    ${IMP.sheets?.length > 1 ? `<label>Sheet<select id="map-sheet" data-change="impSheet">${opts(IMP.sheets.map(x => x.n), sheet)}</select></label>` : ''}
    <div class="fields">
      <label>Record the totals on<input type="date" id="pl-date" name="date" value="${esc(lastFY)}" required></label>
      ${amountCols.length > 1 ? `<label>Amounts from the column<select id="pl-col" data-change="plCol">${opts(amountCols.map(c => [String(c), plColName(rows, c)]), String(col))}</select></label>` : ''}
      <p class="note full">Use the last day of the period the file covers. The totals then show up in that year’s profit and loss in Hubkeeper.</p></div>
    ${checks.length ? `<ul class="plchecks">${checks.join('')}</ul>` : ''}
    ${unplaced.length ? `<p class="note">Rows ${unplaced.slice(0, 6).join(', ')} come before any Revenue or Expense heading, so they’re left out.</p>` : ''}
    <div class="tablewrap"><table class="mini plprev"><thead><tr><th>Line</th><th>Type</th><th class="num">Amount</th></tr></thead><tbody>
      ${lines.map((l, i) => `<tr><td>${esc(l.label)}${l.group ? `<small class="mute">${esc(l.group)}</small>` : ''}</td>
        <td><select name="k-${i}" id="pl-k-${i}" aria-label="Type of ${esc(l.label)}">${opts([['in', 'Income'], ['out', 'Expense'], ['skip', 'Leave out']], l.kind)}</select></td>
        <td class="num">${cash(l.amount)}</td></tr>`).join('') || '<tr><td colspan="3" class="mute">No lines with amounts found.</td></tr>'}</tbody></table></div>
    <p class="note">Each line goes into the category of the same name (a new category if you don’t have it yet), with the group heading in its notes.
      <button type="button" class="linkbtn" data-act="impAsList">Import it as a list instead</button></p>`,
  { ok: `Import ${lines.length} line${lines.length === 1 ? '' : 's'}`, cb: fd => {
    const date = fd.get('date'); if (!date) { toast('Choose the date to record the totals on.'); return false; }
    const have = new Set(S.money.map(e => `${e.date}|${e.kind}|${cents(e.amount)}|${plain(e.desc)}`));
    const add = [], warn = [], changes = []; let dup = 0;
    lines.forEach((l, i) => {
      const kind = fd.get('k-' + i); if (kind === 'skip') return;
      const category = moneyCats(kind).find(c => c.toLowerCase() === l.label.toLowerCase()) || l.label.slice(0, 80);
      const e = { id: uid(), kind, date, amount: l.amount, category, desc: `${l.label} (total from ${label})`.slice(0, 300), party: '', ref: '', project: '',
        notes: [l.group && `Under “${l.group}”`, `Imported from ${label}, row ${l.row}`].filter(Boolean).join('. ') };
      const k = `${e.date}|${e.kind}|${cents(e.amount)}|${plain(e.desc)}`;
      if (have.has(k)) { dup++; return; } have.add(k); add.push(e);
      changes.push(`${KIND[kind]} ${cash(l.amount)} · ${category}`);
    });
    if (dup) warn.push(`${dup} line${dup === 1 ? ' was' : 's were'} already imported on that date, so ${dup === 1 ? 'it was' : 'they were'} skipped.`);
    const newCats = [...new Set(add.map(e => e.category))].filter(c => !moneyCats('in').includes(c) && !moneyCats('out').includes(c));
    if (newCats.length) warn.push(`New categories: ${newCats.slice(0, 10).join(', ')}${newCats.length > 10 ? '…' : ''}. Rename or tidy them up in Finance settings if you like.`);
    IMP = null;
    if (add.length) {
      S.money = [...add, ...S.money].sort((a, b) => b.date.localeCompare(a.date));
      S.ui.mperiod = 'all'; S.ui.mkind = 'all'; S.ui.mcat = ''; S.ui.mq = '';
      save(() => db.saveMoneyMany(add, H()), `Imported ${add.length} line${add.length === 1 ? '' : 's'}`);
    }
    const inc = add.filter(e => e.kind === 'in'), exp = add.filter(e => e.kind === 'out');
    setTimeout(() => { render(); open('Import finished', `<p class="big" style="font-size:28px">${inc.length} income and ${exp.length} expense line${exp.length === 1 ? '' : 's'} added</p>
      ${add.length ? `<p class="note">Income ${cash(total(inc))}, expenses ${cash(total(exp))}, on ${fmt(date)}.</p>` : ''}
      ${warn.length ? `<div><b style="color:var(--warn)">Check these (${warn.length})</b><ul class="reslist">${warn.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
      <div><b>What was added (${changes.length})</b><ul class="reslist">${changes.map(c => `<li>${esc(c)}</li>`).join('') || '<li class="mute">Nothing new.</li>'}</ul></div>`, { ok: '' }); }, 50);
  } });
}
function importMap(rows, label, sheet) {
  if (IMP.kind === 'money' && !IMP.asList && looksLikePL(rows)) return plImport(rows, label, sheet);
  const I = IMPORTERS[IMP.kind];
  // Find the heading row: the row in the first 10 that matches the most field names
  let hi = 0, best = -1;
  rows.slice(0, 10).forEach((r, i) => { const sc = I.fields.filter(f => r.some(h => exactField(f, h) || looseField(f, h))).length * 10 + r.filter(v => String(v ?? '').trim()).length / 100; if (sc > best) { best = sc; hi = i; } });
  const head = (rows[hi] || []).map(h => h instanceof Date ? iso(h) : String(h ?? '').trim());
  const data = rows.slice(hi + 1).filter(r => r.some(v => String(v ?? '').trim()));
  if (!head.some(Boolean) || !data.length) { toast('No rows found under the column headings.'); return; }
  Object.assign(IMP, { head, data, label });
  const used = new Set();
  const guess = f => { let i = head.findIndex((h, j) => !used.has(j) && exactField(f, h)); if (i < 0) i = head.findIndex((h, j) => !used.has(j) && looseField(f, h)); if (i >= 0) used.add(i); return String(i); };
  const picks = I.fields.map(f => [f, guess(f)]); I.adjust?.(picks);
  const pick = ([f, g]) => `<label>${f.label}${f.req ? ' *' : ''}<select id="map-${f.k}" name="map-${f.k}"${f.k === 'amount' && I.extra ? ' data-change="mapAmount"' : ''}>${opts([['', '— Don’t import —'], ...head.map((h, i) => [String(i), h || `Column ${i + 1}`])], g)}</select></label>`;
  const main = picks.filter(([f]) => !f.more), more = picks.filter(([f]) => f.more);
  open('Match your columns', `<p class="note">From <b>${esc(label)}</b>: ${data.length} rows${hi ? ` (headings found on row ${hi + 1})` : ''}. We matched the columns we recognised. Check them, then import.</p>
    ${IMP.sheets?.length > 1 ? `<label>Sheet<select id="map-sheet" data-change="impSheet">${opts(IMP.sheets.map(x => x.n), sheet)}</select></label>` : ''}
    <div class="maprows">${main.map(pick).join('')}</div>
    ${more.length ? `<details class="moremap"${more.some(([, g]) => g !== '-1') ? ' open' : ''}><summary>More columns (optional)</summary><div class="maprows">${more.map(pick).join('')}</div></details>` : ''}
    ${I.extra || ''}
    <label>Dates in your file look like<select id="map-dates" name="dates">${opts([['mdy', 'Month/Day/Year (03/22/2000)'], ['dmy', 'Day/Month/Year (22/03/2000)']], 'mdy')}</select></label>
    <div><b style="font-size:14px">Preview of your file</b><div class="tablewrap" style="margin-top:6px"><table class="mini"><thead><tr>${head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${data.slice(0, 3).map(r => `<tr>${head.map((_, i) => `<td>${esc(r[i] instanceof Date ? iso(r[i]) : r[i])}</td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
    <p class="err" id="imperr" role="alert"></p>`,
    { ok: `Import ${data.length} rows`, cb: fd => {
      const col = k => fd.get('map-' + k);
      const problem = I.check(col);
      if (problem) { $('#imperr').textContent = problem; $('#imperr').scrollIntoView({ block: 'nearest' }); return false; }
      const res = I.apply(IMP.data, (r, k) => col(k) ? r[+col(k)] : undefined, fd.get('dates'), fd);
      IMP = null;
      if (typeof res === 'string') setTimeout(() => toast(res), 50);
      else setTimeout(() => { render(); open('Import finished', `<p class="big" style="font-size:28px">${esc(res.msg)}</p>
        ${res.warn.length ? `<div><b style="color:var(--warn)">Check these (${res.warn.length})</b><ul class="reslist">${res.warn.map(w => `<li>${esc(w)}</li>`).join('')}</ul></div>` : ''}
        <div><b>What changed (${res.changes.length})</b><ul class="reslist">${res.changes.map(c => `<li>${esc(c)}</li>`).join('') || '<li class="mute">Nothing needed changing: the file matched what’s already in the app.</li>'}</ul></div>`, { ok: '' }); }, 50);
    } });
  if ($('#map-amount') && $('#mdefwrap')) CHANGES.mapAmount($('#map-amount'));
}

/* ---------- Actions ---------- */
/* ---------- Google sign-in ---------- */
// Google's own "Sign in with Google" button, so Google's window names hubkeeper.org rather than the
// database's address. Google hands back a signed token and Supabase checks it. If Google's script
// can't load (or no client ID is set), the plain button stays and uses the redirect sign-in instead.
const GOOGLE_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID;
let gsiScript = null, nonce = '';
const loadGsi = () => gsiScript ??= new Promise((ok, no) => {
  const el = document.createElement('script');
  el.src = 'https://accounts.google.com/gsi/client'; el.async = true;
  el.onload = () => (window.google?.accounts?.id ? ok() : no()); el.onerror = () => { gsiScript = null; no(); };
  document.head.append(el);
});
const sha256 = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(b => b.toString(16).padStart(2, '0')).join('');
async function mountGoogle() {
  if (!GOOGLE_ID) return;
  try { await loadGsi(); } catch { return; }
  // A fresh one-time code each time: Google puts its hash in the token, Supabase checks it against this
  const raw = crypto.randomUUID(), hashed = await sha256(raw);
  const slots = document.querySelectorAll('[data-gsi]'); // look again: the page may have changed while loading
  if (!slots.length) return;
  nonce = raw;
  const hint = S.ui.route.startsWith('lead') ? leadFlow()?.email : ''; // suggest the invited Google account first
  window.google.accounts.id.initialize({ client_id: GOOGLE_ID, nonce: hashed, callback: googleDone, context: 'signin', ...(hint ? { login_hint: hint } : {}) });
  slots.forEach(el => { const w = Math.min(400, Math.max(200, el.clientWidth || 320)); el.innerHTML = ''; window.google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'rectangular', logo_alignment: 'center', width: w }); });
}
async function googleDone({ credential }) {
  noteTermsAgreed();
  // On the register page, keep the hub details so the request is sent once signed in
  const f = $('form[data-form=register]');
  if (f) {
    const fd = new FormData(f), hub = { name: String(fd.get('name') || '').trim(), city: String(fd.get('city') || '').trim(), country: fd.get('country') || '' };
    if (hub.name) localStorage.setItem('hk.pendingHub', JSON.stringify(hub));
  }
  const { error } = await db.sb.auth.signInWithIdToken({ provider: 'google', token: credential, nonce });
  if (error) return authError(f ? '#regerr' : $('#leaderr') ? '#leaderr' : '#loginerr', error);
  location.hash = 'home'; boot();
}

// Supabase answers 504 when the email (confirmation or reset link) couldn't be handed to the mail service in time
function authError(id, err) {
  let m = err?.message ?? String(err ?? '');
  if (err && (err.status === 504 || /\b50[234]\b|timed? ?out/i.test(m))) m = 'The confirmation email couldn’t be sent just now, so please wait a few minutes and try again. If an email does arrive, use its link instead.';
  else if (/failed to fetch|network/i.test(m)) m = 'Couldn’t reach Hubkeeper. Check your connection and try again.';
  const el = $(id); if (el) el.textContent = m; else if (m) toast(m);
}
const here = () => location.origin + location.pathname;
async function google() {
  // With Google's own button set up, the redirect to Supabase's address isn't registered with Google
  // (Google's verification only allows domains the hub owns), so ask for a reload instead
  if (GOOGLE_ID) return toast('Google’s sign-in button didn’t load. Check your connection, turn off any blocker for this site, and reload the page.');
  noteTermsAgreed();
  const { error } = await db.sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: here() } });
  if (error) toast(error.message);
}
const A = {
  menu: () => document.body.classList.toggle('menu'),
  back: () => {
    const r = S.ui.route, parent = r.startsWith('member-') ? 'members' : r.startsWith('project-') ? 'projects' : 'home';
    let to = HIST.pop(); while (to === r) to = HIST.pop();
    goingBack = true; location.hash = to || parent;
  },
  colsForm: () => open('Customise columns', `<p class="note">Choose which columns show on the Members page. Name is always shown.</p>
    <div class="checks">${Object.entries(MCOLS).map(([k, c]) => `<label><input type="checkbox" name="cols" value="${k}"${S.hub.memberCols.includes(k) ? ' checked' : ''}>${c.label}</label>`).join('')}</div>`,
    { ok: 'Save columns', cb: fd => { const keep = fd.getAll('cols'); S.hub.memberCols = [...S.hub.memberCols.filter(k => keep.includes(k)), ...keep.filter(k => !S.hub.memberCols.includes(k))]; saveHub({ memberCols: S.hub.memberCols }); } }),
  importStart: d => importStart(d.kind || 'members'),
  impAsList: () => { IMP.asList = true; importMap(IMP.pl.rows, IMP.pl.label, $('#map-sheet')?.value); },
  impSample: () => importMap(IMPORTERS[IMP.kind].sample, 'sample spreadsheet'),
  taskForm: d => taskForm(d.p, d.t),
  signout: () => { db.sb.auth.signOut().finally(() => { location.hash = 'welcome'; boot(); }); },
  google: () => google(),
  forgot: () => open('Reset your password', `<label>Hub email<input id="fp-email" name="email" type="email" value="${esc($('#lemail')?.value || '')}" required></label><p class="note">We’ll email a link to choose a new password.</p>`,
    { ok: 'Send link', cb: fd => { db.sb.auth.resetPasswordForEmail(fd.get('email'), { redirectTo: here() }).then(({ error }) => toast(error ? error.message : 'Check the hub inbox for the reset link.')); } }),
  recheck: () => boot(),
  leadRetry: () => { const e = leadFlow()?.email; S.phase = 'out'; // so the sign-out listener doesn't send them to the welcome page
    db.sb.auth.signOut().finally(() => { location.hash = e ? 'lead-' + encodeURIComponent(e) : 'lead'; boot(); }); },
  notLead: () => { localStorage.removeItem(LEADFLOW); boot(); },
  memberForm: d => memberForm(d.id),
  delMember: d => confirmBox('Remove member?', `${esc(name(d.id))} will be removed from the hub, its projects and attendance records. You can bring them back from Recently deleted on the Account page for 30 days.`, 'Remove', () => {
    save(() => db.deleteMember(d.id), 'Member removed');
    S.members = S.members.filter(m => m.id !== d.id);
    S.projects.forEach(p => { p.team = p.team.filter(x => x !== d.id); });
    S.events.forEach(e => { e.guests = e.guests.filter(x => x !== d.id); delete e.resp[d.id]; if (e.att) delete e.att[d.id]; });
    location.hash = 'members';
  }),
  att: d => {
    const e = evt(d.e); const order = ['present', 'absent', 'excused'];
    // Not invited: present, absent, excused, then back to unmarked (for past events added without invites)
    if (!e.guests.includes(d.m)) { const i = order.indexOf(e.att[d.m]); if (i === 2) delete e.att[d.m]; else e.att[d.m] = order[i + 1]; }
    else e.att[d.m] = order[(order.indexOf(e.att[d.m]) + 1) % 3];
    save(() => db.saveEvent(e, H()));
    if (d.reopen) { render(); viewEvent(d.e); } else render();
  },
  projectForm: d => projectForm(d.id),
  delProject: d => confirmBox('Delete project?', `“${esc(proj(d.id).name)}” and its tasks will be deleted. Meetings stay on the calendar. You can bring it back from Recently deleted on the Account page for 30 days.`, 'Delete', () => {
    save(() => db.deleteProject(d.id), 'Project deleted');
    S.projects = S.projects.filter(p => p.id !== d.id); S.events.forEach(e => { if (e.project === d.id) e.project = ''; });
    location.hash = 'projects';
  }),
  winForm: d => winForm(d.p, d.w),
  budgetForm: d => budgetForm(d.id),
  projMoney: d => { Object.assign(S.ui, { mperiod: 'all', mkind: 'all', mcat: '', mq: proj(d.id)?.name || '' }); goto('money'); },
  winIncome: d => { const x = winsToRecord().find(x => x.w.id === d.w); if (!x) return;
    moneyForm({ kind: 'in', prefill: { ...winEntry(x.w, x.p, x.amount || ''), ...(x.other.length ? { notes: `Money raised: ${x.other.map(f => money(f.n, f.cur)).join(', ')}, from the project win “${x.w.title}” in ${x.p.name}.` } : {}) } }); },
  winNotIncome: d => { const st = moneySet(); S.moneySet = { ...st, dismissed: [...st.dismissed, d.w] }; render();
    save(() => db.saveMoneySettings(S.moneySet, H()), 'Marked as not hub income'); },
  winUndismiss: () => { S.moneySet = { ...moneySet(), dismissed: [] }; $('dialog[open]')?.close(); render(); save(() => db.saveMoneySettings(S.moneySet, H()), 'Project wins will be suggested again'); },
  winFinAll: () => { S.ui.wfinAll = !S.ui.wfinAll; render(); },
  rwinsAll: () => { S.ui.rwinsAll = !S.ui.rwinsAll; render(); },
  winsMore: d => { S.ui.wall[d.p] = !S.ui.wall[d.p]; render(); },
  delWin: d => { const p = proj(d.p); p.wins = p.wins.filter(w => w.id !== d.w); render(); save(() => db.deleteWin(d.w), 'Win deleted'); },
  figAdd: () => { $('#figs').insertAdjacentHTML('beforeend', figRow({ k: 'people', n: '' })); $('#figs .figrow:last-child select').focus(); },
  figRemove: (d, e) => e.target.closest('.figrow').remove(),
  delTask: d => { const p = proj(d.p); p.tasks = p.tasks.filter(t => t.id !== d.t); render(); save(() => db.deleteTask(d.t), 'Task deleted'); },
  eventForm: d => {
    if (!S.auth) return;
    // On a phone the month view shows events as thin bars, so tapping a day with events lists them first
    const evs = d.date && !d.project && matchMedia('(max-width:700px)').matches ? sorted().filter(e => e.date === d.date) : [];
    if (!evs.length) return eventForm(null, { date: d.date, project: d.project });
    const canAdd = !(S.lead && !S.lead.projects.length);
    open(fmt(d.date, { weekday: 'long', day: 'numeric', month: 'long' }), `<div class="daylist">${evs.map(e => `<button type="button" class="li" data-act="viewEvent" data-id="${e.id}" style="--c:${ETYPES[e.type] || ETYPES.Other}">
      <span class="daybar"></span><span class="t"><b>${esc(e.title)}</b><small>${esc(e.type)} · ${time12(e.start)}–${time12(e.end)}${where(e) ? ` · ${esc(where(e))}` : ''}</small></span></button>`).join('')}</div>`,
      { ok: '', left: canAdd ? `<button type="button" class="btn ghost" data-act="dayNew" data-date="${d.date}">${svg('plus')}New event on this day</button>` : '' });
  },
  dayNew: d => { dlg.close(); eventForm(null, { date: d.date }); },
  viewEvent: d => viewEvent(d.id),
  editEvent: d => { dlg.close(); eventForm(d.id); },
  undo: d => restoreItem(d.id),
  toastGo: d => { $('#toast').classList.remove('show'); if (d.a === 'conv') S.ui.conv = d.id; if (location.hash === '#' + d.go) render(); else location.hash = d.go; },
  guideGo: d => { const g = GUIDE.find(x => x.k === d.k); S.ui.pulse = { sel: g.pulse, start: Date.now(), until: Date.now() + 4200 }; if (location.hash === '#' + g.go) render(); else location.hash = g.go; },
  hideGuide: () => { guideHide(true); render(); toast('Hidden. Bring it back any time from Customise on the Home page.'); },
  showGuide: () => { guideHide(false); S.ui.edit = false; render(); },
  leadWelcomeOk: () => { S.leadWelcome = false; db.sb.auth.updateUser({ data: { lead_welcomed: true } }).catch(() => {}); render(); },
  agreeTerms: async () => {
    const { error } = await db.sb.auth.updateUser({ data: termsAgreed() });
    if (error) return toast(`Couldn’t save that: ${error.message}`);
    S.needTerms = false; render(); toast('Thanks!');
  },
  deleteHub: () => open('Delete this hub?', `<p>This deletes <b>${esc(S.hub.name)}</b> and everything in it: members, attendance, projects, tasks, events, documents and stored files, and your conversations with other hubs. The Google connection is removed too. Project leads lose access.</p>
    <p>It happens <b>7 days</b> from now. Until then everything works as normal, every page shows a “Keep the hub” button, and we email ${esc(S.email)} to confirm. After that it can’t be undone.</p>
    <p class="note">Want a copy? <button type="button" class="linkbtn" data-act="exportHub">Download a spreadsheet</button> first.</p>
    <label>Type the hub’s name, <b>${esc(S.hub.name)}</b>, to confirm<input id="del-name" name="name" autocomplete="off" required></label>`,
    { ok: 'Delete in 7 days', danger: true, cb: fd => {
      const typed = String(fd.get('name') || '').trim();
      if (typed.toLowerCase() !== S.hub.name.trim().toLowerCase()) { toast(`Type ${S.hub.name} exactly to confirm`); return false; }
      db.files('scheduleDeletion', { name: typed }).then(r => {
        S.hub.deleteAfter = r.delete_after; render();
        toast(`${S.hub.name} will be deleted on ${fmt(r.delete_after.slice(0, 10))}${r.emailed ? '. We’ve emailed you to confirm.' : ''}`);
      }, err => toast(err.message));
    } }),
  keepHub: () => db.files('cancelDeletion').then(() => { S.hub.deleteAfter = null; render(); toast('Good news: the hub won’t be deleted'); }, err => toast(err.message)),
  deleteMine: () => open('Delete your account?', `<p>This deletes your Hubkeeper sign-in (${esc(S.email)}) straight away. ${S.declined ? 'Nothing else is affected.' : 'Your request to register the hub is withdrawn.'}</p>
    <p>You can create a new account later if you need one.</p>`, { ok: 'Delete my account', danger: true, cb: () => {
      db.files('deleteAccount').then(() => db.sb.auth.signOut().catch(() => {})).then(() => { localStorage.removeItem(LEADFLOW); location.hash = 'welcome'; boot(); setTimeout(() => toast('Your account was deleted'), 300); }, err => toast(err.message));
    } }),
  copyProblem: d => {
    const p = S.problems.find(x => x.id === d.id);
    const text = [`Hubkeeper problem: ${p.message}`, `Where: ${PROBLEM_SOURCE[p.source] || p.source}${p.page ? `, ${p.source === 'app' ? 'page' : 'action'} "${p.page}"` : ''}${p.hubs?.name ? `, ${p.hubs.name}` : ''}`,
      `How often: ${p.count} time${p.count === 1 ? '' : 's'}, first ${new Date(p.first_seen).toISOString()}, last ${new Date(p.last_seen).toISOString()}`,
      p.version ? `App version: ${p.version}` : '', p.browser ? `Browser: ${p.browser}` : '', p.detail ? `Details:\n${p.detail}` : ''].filter(Boolean).join('\n');
    navigator.clipboard.writeText(text).then(() => toast('Details copied'), () => { open('Problem details', `<textarea readonly rows="14" style="width:100%;font:13px ui-monospace,monospace">${esc(text)}</textarea>`, { ok: 'Done' }); });
  },
  fixProblem: d => { S.problems = S.problems.filter(x => x.id !== d.id); render(); save(() => db.fixProblem(d.id), 'Marked fixed'); },
  searchPick: d => pickResult(+d.i),
  searchOpen: () => openSearch(),
  reloadApp: () => location.reload(),
  laterUpdate: () => $('#update')?.remove(), // asked again at the next check
  exportHub: d => exportHub(d.first),
  backupNow: async () => {
    toast('Backing up…');
    try { const r = await db.files('backupNow'); Object.assign(S, await db.loadAdmin()); render(); toast(`Backup made (${size(r.size)})`); }
    catch (err) { toast(err.message); }
  },
  restoreHubForm: async () => {
    const hubs = await db.sb.rpc('hub_directory').then(r => r.data || []);
    open('Restore a hub from a backup', `<p>This adds back whatever the hub had in that backup and is missing now, such as members, events and attendance deleted by mistake. Nothing the hub has now is changed or removed. You’ll only see how many records came back.</p>
      <label>Hub<select name="hub" required>${opts([['', 'Choose a hub'], ...hubs.map(h => [h.id, h.name])], '')}</select></label>
      <label>Backup<select name="key">${opts(S.backups.map(b => [b.key, when(b.made_at)]), S.backups[0].key)}</select></label>
      <p class="note">Events come back without their Google Calendar invitations. Files come back only if they’re still in storage (deleted files are kept 30 days).</p>`,
      { ok: 'Restore', cb: fd => {
        const hubId = fd.get('hub'); if (!hubId) return false;
        toast('Restoring…');
        db.files('restoreHub', { hubId, key: fd.get('key') }).then(r => {
          const parts = Object.entries(r.added || {}).map(([t, n]) => tableCount(t, n));
          toast(parts.length ? `Brought back ${parts.join(', ')}.${r.skipped ? ` ${r.skipped} couldn’t be.` : ''}` : 'Nothing was missing, so nothing changed.');
        }).catch(err => toast(err.message));
      } });
  },
  restoreTrash: d => restoreItem(d.id),
  forgetTrash: d => { const x = (S.trash || []).find(t => t.id === d.id);
    confirmBox('Delete for good?', `“${esc(x.label)}” will be deleted for good. This can’t be undone.`, 'Delete for good', () => { S.trash = S.trash.filter(t => t !== x); render(); save(() => db.forgetTrash(d.id), 'Deleted for good'); }); },
  delEvent: d => { const ev = evt(d.id), g = ev.gid && S.hub.google; dlg.close();
    if (ev.series) {
      const later = S.events.filter(x => x.series === ev.series && x.date >= ev.date), lg = S.hub.google && later.some(x => x.gid);
      return open('Delete event?', `<p>“${esc(ev.title)}” on ${fmt(ev.date)} repeats.</p>
        <label class="check"><input type="radio" name="which" value="one" checked><span>Only this date</span></label>
        ${later.length > 1 ? `<label class="check"><input type="radio" name="which" value="later"><span>This date and the ${later.length - 1} later ${later.length === 2 ? 'one' : 'ones'} in the series</span></label>` : ''}
        <p class="note">Earlier dates and their attendance stay.${g || lg ? ' Google Calendar tells guests about the cancellation.' : ''}</p>`, { ok: 'Delete', danger: true, cb: fd => {
          const ids = fd.get('which') === 'later' ? later.map(x => x.id) : [ev.id];
          save(async () => {
            if (ids.length > 1) { if (lg) await db.google('deleteSeries', { eventId: ev.id }); return db.deleteEvents(ids); }
            else { if (g) await db.google('deleteEvent', { eventId: ev.id }); return db.deleteEvent(ev.id); }
          }, ids.length > 1 ? `${ids.length} dates deleted` : 'Event deleted');
          S.events = S.events.filter(x => !ids.includes(x.id));
        } });
    }
    confirmBox('Delete event?', `“${esc(ev.title)}” will be deleted${g ? ', removed from Google Calendar, and guests will be told it’s cancelled' : ''}.`, 'Delete event', () => { save(async () => { if (g) await db.google('deleteEvent', { eventId: d.id }); return db.deleteEvent(d.id); }, 'Event deleted'); S.events = S.events.filter(e => e.id !== d.id); render(); }); },
  gConnect: async () => {
    try { await loadGsi(); } catch { return toast('Couldn’t load Google’s sign-in. Check your connection and try again.'); }
    window.google.accounts.oauth2.initCodeClient({
      client_id: GOOGLE_ID, ux_mode: 'popup', select_account: true,
      scope: 'openid email https://www.googleapis.com/auth/calendar.events.owned https://www.googleapis.com/auth/gmail.send',
      callback: async r => {
        if (r.error) return toast(r.error === 'access_denied' ? 'Google wasn’t connected.' : `Google said: ${r.error_description || r.error}`);
        try {
          const { email } = await db.google('connect', { code: r.code, timezone: myTz() });
          S.hub.google = email; render(); toast(`Connected to ${email}`);
        } catch (err) { toast(err.message); }
      },
      error_callback: e => { if (e?.type !== 'popup_closed') toast('Google’s window didn’t open. Allow pop-ups for this site and try again.'); }
    }).requestCode();
  },
  gDisconnect: () => confirmBox('Disconnect Google?', `Hubkeeper will stop adding events to ${esc(S.hub.google)}’s calendar and stop sending emails from it. Events already in Google Calendar stay there.`, 'Disconnect', () => {
    db.google('disconnect').then(() => { S.hub.google = ''; render(); toast('Google disconnected'); }).catch(err => toast(err.message));
  }),
  checkAll: d => { dform.querySelectorAll(`input[name=${d.name || 'guests'}]`).forEach(c => { c.checked = d.v === 'all' || (d.v === 'active' && c.dataset.status === 'Active'); }); if ($('#tk-prev')) taskPreview(); },
  editHome: () => { S.ui.edit = !S.ui.edit; render(); },
  boxMove: d => { const o = S.hub.home, i = o.indexOf(d.k), j = i + +d.d; if (j < 0 || j >= o.length) return; [o[i], o[j]] = [o[j], o[i]]; saveHub({ home: o }); render(); document.querySelector(`[data-box="${d.k}"] [data-d="${d.d}"]:not([disabled])`)?.focus(); },
  boxRemove: d => { S.hub.home = S.hub.home.filter(k => k !== d.k); saveHub({ home: S.hub.home }); render(); toast(`${BOXES[d.k].title} removed. You can add it back any time.`); },
  boxAdd: d => { S.hub.home.push(d.k); saveHub({ home: S.hub.home }); render(); },
  boxReset: () => { S.hub.home = [...DEFAULT_HOME]; saveHub({ home: S.hub.home }); render(); },
  calMove: d => { const n = +d.d; if (!n) S.ui.cal = ''; else { const [y, m] = (S.ui.cal || today().slice(0, 7)).split('-').map(Number); const x = new Date(y, m - 1 + n, 1); S.ui.cal = iso(x).slice(0, 7); } render(); },
  folder: d => { S.ui.folder = d.id; render(); },
  attPage: d => { S.ui.aupto = d.d || ''; render(); },
  hubPick: (d, ev) => {
    const added = toggleHub(d.id), q = $('#ef-hubsearch');
    if (ev?.target.closest('#hubopts')) { if (added) q.value = ''; hubOptions(); q.focus(); } // picked from the list: keep it open for more
    else if ($('#hubopts') && !$('#hubopts').hidden) hubOptions();
  },
  hubToggle: () => { const box = $('#hubopts'); if (box.hidden) { hubOptions(); $('#ef-hubsearch').focus(); } else hubOptions(false); },
  efUnstage: d => { EFUP.splice(+d.i, 1); showUploads(); },
  copyLink: d => navigator.clipboard.writeText(shareUrl(d.t)).then(() => toast('Link copied. Anyone with it can open the file while it’s attached to the event.'), () => toast(shareUrl(d.t))),
  msort: d => {
    const first = sortCol(d.k).first || 'asc';
    if (MSORT.k !== d.k) setSort(d.k, first); else if (MSORT.dir === first) setSort(d.k, first === 'asc' ? 'desc' : 'asc'); else setSort('');
  },
  mclear: () => { Object.assign(S.ui, { q: '', status: 'All', toplink: 'All' }); render(); },
  folderOpen: d => {
    const fo = S.folders.find(x => x.id === d.id); fo.open = !fo.open; render();
    save(() => db.setFolderOpen(fo.id, fo.open), fo.open ? `Project leads can now open “${fo.name}”` : `“${fo.name}” is closed to project leads`);
  },
  leadInvite: d => {
    const p = proj(d.id), m = mem(p.lead);
    if (!m) return;
    if (!m.email) return toast(`Add an email address to ${m.name}’s profile first: they sign in with it.`);
    const text = leadInviteText(p, m);
    open(`Invite ${esc(m.name)} to Hubkeeper`, `<p>As the lead of <b>${esc(p.name)}</b>, ${esc(m.name)} can sign in with <b>${esc(m.email)}</b>. They’ll see all of the hub’s projects and the calendar, and can update ${esc(p.name)}, schedule its meetings and add files to its folder (plus open any folders you open to project leads).</p>
      <p>They won’t see members’ details (other than names and emails), attendance, messages or the Account page. Their access ends when they stop leading an active project.</p>
      ${S.hub.google ? `<p class="note">The invite is emailed from ${esc(S.hub.google)}:</p>` : '<p class="note">Copy this and send it to them. (With Google connected on the Account page, Hubkeeper emails it for you.)</p>'}
      <textarea readonly rows="9" style="width:100%">${esc(text)}</textarea>`,
      { ok: S.hub.google ? 'Send invite' : 'Done', cb: () => {
        if (S.hub.google) db.google('email', { to: [m.id], subject: `You’re invited to Hubkeeper as lead of ${p.name}`, text })
          .then(r => toast(r.sent ? `Invite sent to ${m.email}` : 'The invite couldn’t be sent.')).catch(err => toast(err.message));
      } });
  },
  folderRename: d => {
    const fo = S.folders.find(x => x.id === d.id);
    open('Rename folder', `<label>Folder name<input id="fo-rename" name="name" value="${esc(fo.name)}" maxlength="100" required></label>`,
      { ok: 'Save', cb: fd => { const n = fd.get('name').trim(); if (!n) return false; fo.name = n; save(() => db.renameFolder(fo.id, n), 'Folder renamed'); render(); } });
  },
  folderDelete: d => {
    const fo = S.folders.find(x => x.id === d.id), n = fo.files.length;
    confirmBox('Delete folder?', n ? `“${esc(fo.name)}” and the ${n === 1 ? 'file' : `${n} files`} in it will be deleted for everyone in the hub. You can bring it back from Recently deleted on the Account page for 30 days.` : `“${esc(fo.name)}” will be deleted.`, 'Delete', () => {
      db.files('deleteFolder', { folderId: fo.id })
        .then(r => { S.folders = S.folders.filter(x => x !== fo); S.ui.folder = 'all'; S.trash = undefined; render(); toast('Folder deleted', r?.trash); })
        .catch(err => toast(err.message));
    });
  },
  folderForm: () => open('New folder', `<label>Folder name<input id="fo-name" name="name" required></label>`, { ok: 'Create', cb: fd => { const f = { id: uid(), name: fd.get('name').trim(), files: [] }; S.folders.push(f); S.ui.folder = f.id; save(() => db.createFolder(f, H(), S.folders.length)); } }),
  delFile: d => { const f = S.folders.find(x => x.id === d.f); const file = f.files.find(x => x.id === d.id); confirmBox('Delete file?', `“${esc(file.name)}” will be deleted for everyone in the hub.`, 'Delete', () => { save(() => db.files('delete', { fileId: d.id }), 'File deleted'); f.files = f.files.filter(x => x.id !== d.id); render(); }); },
  uploadForm: () => {
    const can = S.folders.filter(myFolder), cur = can.some(x => x.id === S.ui.folder) ? S.ui.folder : can[0]?.id;
    if (!can.length) return toast(S.lead ? 'You can add files to your project’s folder.' : 'Create a folder first.');
    open('Upload files', `<label>Folder<select name="folder" id="up-folder">${opts(can.map(x => [x.id, x.name]), cur)}</select></label>
      <label class="drop" for="up-files">${svg('upload')}<span><b>Choose files</b> or drop them here</span><small class="mute" id="up-chosen">Up to 50 MB each</small></label>
      <input type="file" id="up-files" name="files" multiple hidden data-change="upChosen">`,
      { ok: 'Upload', cb: fd => { const list = fd.getAll('files').filter(f => f.size || f.name); if (!list.length) { toast('Choose at least one file.'); return false; } uploadFiles(list, fd.get('folder')); } });
  },
  openFile: d => {
    // Open the tab now (a browser only allows it straight after a click), then send it to the file
    const tab = d.dl ? null : window.open('', '_blank');
    db.files('open', { fileId: d.id, download: Boolean(d.dl) })
      .then(r => { if (tab) tab.location.href = r.url; else location.href = r.url; })
      .catch(err => { tab?.close(); toast(err.message); });
  },
  fileForm: d => {
    const file = S.folders.flatMap(f => f.files).find(x => x.id === d.id), from = S.folders.find(f => f.files.includes(file));
    open('Rename or move', `<label>Name<input name="name" id="ff-name" value="${esc(file.name)}" maxlength="255" required></label>
      <label>Folder<select name="folder" id="ff-folder">${opts(S.folders.filter(myFolder).map(x => [x.id, x.name]), from.id)}</select></label>`,
      { ok: 'Save', cb: fd => {
        const name = fd.get('name').trim(), to = S.folders.find(f => f.id === fd.get('folder'));
        if (!name) return false;
        file.name = name; if (to !== from) { from.files = from.files.filter(x => x !== file); to.files.unshift(file); }
        save(() => db.updateFile(file.id, name, to.id), 'File saved'); render();
      } });
  },
  conv: d => { S.ui.conv = d.id; render(); },
  // Announcements are signed by the admin's own hub, so a reply goes to a private conversation with it
  replyPriv: d => save(async () => {
    const ch = S.convs.find(x => x.kind === 'channel'), m = ch.msgs[+d.i];
    const id = await db.startConversation(m.hub);
    await refreshConvs();
    S.ui.conv = id; S.ui.draft = `Re: “${m.text.slice(0, 60)}${m.text.length > 60 ? '…' : ''}” `; render(); $('#msgtext')?.focus();
  }),
  convForm: () => {
    const have = S.convs.map(c => c.other); const list = S.hubDirectory.filter(h => !have.includes(h.id)).map(h => [h.id, `${h.name} (${[h.city, h.country].filter(Boolean).join(', ')})`]);
    open('New conversation', list.length ? `<label>Hub<select id="cv-hub" name="hub">${opts(list)}</select></label><p class="note">Every approved hub is listed.</p>` : `<p>${S.hubDirectory.length ? 'You already have a conversation with every hub.' : 'No other hubs are on Hubkeeper yet.'}</p>`,
      { ok: list.length ? 'Start' : '', cb: fd => {
        // Keep the dialog open until the conversation exists, so nothing gets typed into the wrong one
        const btn = dform.querySelector('button[value=ok]'); btn.disabled = true;
        db.startConversation(fd.get('hub')).then(async id => { await refreshConvs(); S.ui.conv = id; dlg.close(); render(); $('#msgtext')?.focus(); })
          .catch(err => { btn.disabled = false; toast(err.message); });
        return false;
      } });
  },
  coverRemove: () => { S.hub.cover = ''; render(); saveHub({ cover: '' }).then(() => toast('Cover photo removed')); },
  printReport: () => window.print(),
  exportWorld: () => exportWorld(),
  moneyForm: d => moneyForm(d),
  moneySettings: () => moneySettings(),
  exportMoney: () => exportMoney(),
  pickReceipt: d => pickReceipt(d.id),
  openReceipt: d => {
    const tab = window.open('', '_blank');
    db.files('receiptOpen', { entryId: d.id }).then(r => { if (tab) tab.location.href = r.url; else location.href = r.url; }).catch(err => { tab?.close(); toast(err.message); });
  },
  removeReceipt: d => {
    const e = S.money.find(x => x.id === d.id);
    if (!confirm(`Remove the receipt “${e.receipt.name}” from this entry? The file is deleted.`)) return;
    db.files('receiptRemove', { entryId: d.id }).then(() => { e.receipt = null; dlg.close(); render(); toast('Receipt removed'); }).catch(err => toast(err.message));
  },
  delMoney: d => {
    const e = S.money.find(x => x.id === d.id); dlg.close();
    S.money = S.money.filter(x => x !== e); render();
    save(() => db.deleteMoney(e.id), `Deleted “${e.desc}”`);
  },
  hideTrTip: () => { localStorage.setItem('hk.trtip', '1'); $('#trtip')?.remove(); },
  openWin: d => { S.ui.flash = d.w; goto('project-' + d.p); },
  exportReport: () => exportReport(),
  mode: () => { localStorage.setItem('hk.mode', isDark() ? 'light' : 'dark'); applyMode(); render(); },
  preset: d => { S.hub.theme = { ...THEMES[+d.i] }; saveHub({ theme: S.hub.theme }); applyTheme(); render(); toast(`${THEMES[+d.i].name} theme applied`); },
  logoRemove: () => { S.hub.logo = ''; saveHub({ logo: '' }); render(); },
  signoutAll: () => confirmBox('Sign out of all devices?', 'Everyone signed in to this hub account, including you, will be signed out. Do this after the hub email password has been changed at leadership handover.', 'Sign out everywhere', () => { db.sb.auth.signOut({ scope: 'global' }).finally(() => { location.hash = 'login'; boot().then(() => toast('All devices signed out')); }); }),
  approve: d => { const p = S.pending.find(x => x.id === d.id); save(async () => { await db.reviewHub(d.id, true); Object.assign(S, await db.loadAdmin()); render(); }, `${p.name} approved. Their hub opens the next time they sign in.`); },
  decline: d => { const p = S.pending.find(x => x.id === d.id); confirmBox('Decline this hub?', `${esc(p.name)} will see that their request wasn’t approved, and can send a new one.`, 'Decline', () => { save(async () => { await db.reviewHub(d.id, false); Object.assign(S, await db.loadAdmin()); render(); }, 'Request declined'); }); }
};

const FORMS = {
  login: async fd => {
    const { error } = await db.sb.auth.signInWithPassword({ email: fd.get('email'), password: fd.get('password') });
    if (error) return authError('#loginerr', error.message === 'Invalid login credentials' ? 'That email and password don’t match an account.' : error);
    location.hash = 'home'; boot();
  },
  // Hub details are kept in the browser while the person signs in (Google sends them away and back)
  register: async (fd, f, via) => {
    const hub = { name: fd.get('name').trim(), city: fd.get('city').trim(), country: fd.get('country') };
    localStorage.setItem('hk.pendingHub', JSON.stringify(hub));
    if (S.phase === 'nohub') return boot();
    if (via === 'google') return google();
    const email = fd.get('email'), password = fd.get('password');
    if (!email || !password) return authError('#regerr', 'Enter the hub email and a password, or use Continue with Google.');
    // The hub details are stored on the account too, so the request still goes through if the
    // confirmation link is opened on another device or browser
    const { data, error } = await db.sb.auth.signUp({ email, password, options: { emailRedirectTo: here(), data: { pending_hub: hub, ...termsAgreed() } } });
    if (error) return authError('#regerr', error);
    if (data.session) return boot();
    open('Confirm the hub email', `<p>We sent a link to <b>${esc(email)}</b>. Open it to confirm the address, then sign in. Your request is sent when you first sign in.</p>`, { ok: '' });
  },
  // Checked here (not by the browser) so the reason is always shown in red under the button
  leadSignup: async (fd, f) => {
    localStorage.removeItem('hk.pendingHub'); // not registering a hub
    const email = fd.get('email').trim(), password = fd.get('password'), btn = f.querySelector('button.btn.full:not(.gbtn)');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return authError('#leaderr', 'Enter your email address (the one your hub has for you).');
    if (password.length < 10) return authError('#leaderr', `Choose a password of at least 10 characters (that one has ${password.length}).`);
    authError('#leaderr', ''); btn.disabled = true; btn.textContent = 'Creating your account…';
    const { data, error } = await db.sb.auth.signUp({ email, password, options: { emailRedirectTo: here(), data: termsAgreed() } }).catch(err => ({ error: err }));
    btn.disabled = false; btn.textContent = 'Create account';
    if (error) return authError('#leaderr', /already registered/i.test(error.message) ? 'There’s already an account with that email. Sign in instead (or use “Forgot your password?”).' : error);
    if (data.session) return boot();
    open('Confirm your email', `<p>We sent a link to <b>${esc(email)}</b>. Open it to confirm the address, and your hub’s projects will open.</p>`, { ok: '' });
  },
  newpass: async fd => {
    const { error } = await db.sb.auth.updateUser({ password: fd.get('password') });
    if (error) return toast(error.message);
    toast('Password saved'); location.hash = 'home'; boot();
  },
  msg: (fd, f) => { const c = S.convs.find(x => x.id === f.dataset.id), text = fd.get('text').trim(); if (!text) return; const asAdmin = c.kind === 'channel'; c.msgs.push({ from: asAdmin ? 'Global admin' : S.hub.name, hub: H(), text, at: db.localStamp(Date.now()) }); save(() => db.sendMessage(c.id, text, H(), asAdmin)); render(); $('#msgtext')?.focus(); },
  hub: fd => {
    const d = Object.fromEntries(fd);
    if (d.city !== S.hub.city || d.country !== S.hub.country) { d.lat = null; d.lon = null; S.wx = null; } // looked up again for the new place
    Object.assign(S.hub, d); render(); saveHub(d).then(() => { toast('Hub details saved'); placeHub(); });
  }
};

const CHANGES = {
  mrange: () => { S.ui.mfrom = $('#mfrom').value; S.ui.mto = $('#mto').value; render(); },
  moneyKind: el => {
    const k = el.value, cur = $('#mf-cat').value;
    dform.querySelectorAll('.kchip').forEach(c => c.classList.toggle('on', c.contains(el)));
    $('#mf-cat').innerHTML = opts([...moneyCats(k).map(c => [c, c]), ['__new', 'New category…']], moneyCats(k).includes(cur) ? cur : moneyCats(k)[0]);
    $('#mf-newcat').hidden = true;
    $('#mf-partyl').textContent = k === 'in' ? 'Received from' : 'Paid to';
    const h = dform.querySelector('h2'); if (h) h.textContent = h.textContent.replace(/income|expense/i, k === 'in' ? 'income' : 'expense');
    const ok = dform.querySelector('.dlgacts button[value=ok], .dlgacts .btn:not(.ghost)'); if (ok && /^Add /.test(ok.textContent)) ok.textContent = k === 'in' ? 'Add income' : 'Add expense';
  },
  moneyCat: el => { const n = $('#mf-newcat'); n.hidden = el.value !== '__new'; if (!n.hidden) n.querySelector('input').focus(); },
  attUpto: t => { S.ui.aupto = t.value; render(); },
  efRepeat: () => repeatPreview(),
  efUpload: t => {
    const big = [...t.files].filter(f => f.size > MAX_UPLOAD || !f.size);
    EFUP.push(...[...t.files].filter(f => !big.includes(f))); t.value = ''; showUploads();
    if (big.length) toast(`Not added: ${big.map(f => f.name).join(', ')} (empty or over 50 MB)`);
  },
  msortSel: t => { const [k, dir] = t.value.split(':'); setSort(k, dir); },
  upChosen: el => { const n = el.files.length; $('#up-chosen').textContent = n ? (n === 1 ? el.files[0].name : `${n} files chosen`) + ` · ${size([...el.files].reduce((a, f) => a + f.size, 0))}` : 'Up to 50 MB each'; },
  plCol: el => plImport(IMP.pl.rows, IMP.pl.label, $('#map-sheet')?.value, +el.value),
  winPer: el => { S.ui.wper[el.dataset.p] = el.value; S.ui.wall[el.dataset.p] = false; render(); },
  mapAmount: el => { const w = $('#mdefwrap'); if (w) w.hidden = !el.value; },
  impSheet: el => { const x = IMP.sheets.find(s => s.n === el.value); importMap(x.rows, IMP.file, x.n); },
  notif: el => { S.notif[el.dataset.k] = el.checked; saveHub({ notif: S.notif }).then(() => toast('Notification setting saved')); },
  asHub: el => { S.ui.asHub = el.checked; render(); },
  memberStatus: el => { const m = mem(el.dataset.id); m.status = el.value; saveMembers([m]); render(); toast(`Status changed to ${el.value}`); },
  projStatus: el => { const p = proj(el.dataset.id); if (p.status !== el.value) { p.history.push({ date: today(), from: p.status, to: el.value }); p.status = el.value; save(() => db.setProjectStatus(p.id, p.status)); render(); toast(`Status changed to ${el.value}`); } },
  figKind: el => { const r = el.closest('.figrow'); r.querySelector('[name=flabel]').hidden = el.value !== 'custom'; r.querySelector('[name=fcur]').hidden = el.value !== 'money'; if (el.value === 'custom') r.querySelector('[name=flabel]').focus(); },
  task: el => { const t = proj(el.dataset.p).tasks.find(x => x.id === el.dataset.t); t.done = el.checked; save(() => db.saveTask(t, el.dataset.p, H())); render(); }
};

/* ---------- Events ---------- */
document.addEventListener('click', e => {
  if ($('#hubopts') && !$('#hubopts').hidden && !e.target.closest('.combo')) hubOptions(false); // clicked away from the hub list
  if (!e.target.closest('.gsearch')) closeSearch(); // clicked away from search
  const a = e.target.closest('[data-act]');
  if (a) { e.preventDefault(); A[a.dataset.act]?.(a.dataset, e); return; }
  const g = e.target.closest('[data-go]');
  if (g) location.hash = g.dataset.go;
  if (e.target.closest('#side a')) document.body.classList.remove('menu');
});
document.addEventListener('keydown', e => {
  if (e.target.id === 'gq') return searchKeys(e);
  // "/" or Ctrl+K (⌘K on a Mac) jumps to search, unless someone is typing
  if (S.auth && $('#gq') && !dlg.open && ((e.key === '/' && !e.target.closest('input, textarea, select, [contenteditable]')) || (e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey)))) {
    e.preventDefault(); openSearch(); return;
  }
  if (e.target.id === 'ef-hubsearch') { // the hub picker: arrows move through the list, Enter picks, Escape closes it
    const box = $('#hubopts'), n = box.querySelectorAll('[data-act=hubPick]').length;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (box.hidden) hubActive = -1; hubActive = n ? (hubActive + (e.key === 'ArrowDown' ? 1 : n - 1) + (hubActive < 0 && e.key === 'ArrowUp' ? 1 : 0)) % n : -1; hubOptions(); }
    else if (e.key === 'Enter') { e.preventDefault(); const li = box.hidden ? null : box.querySelectorAll('[data-act=hubPick]')[hubActive < 0 && n === 1 ? 0 : hubActive]; if (li) li.click(); } // never submits the event form
    else if (e.key === 'Escape' && !box.hidden) { e.preventDefault(); e.stopPropagation(); hubOptions(false); }
    return;
  }
  if (e.key === 'Enter' && e.target.matches('[data-go]')) location.hash = e.target.dataset.go;
  if (e.key === 'Escape') document.body.classList.remove('menu');
});
document.addEventListener('focusin', e => { if (e.target.id === 'ef-hubsearch') hubOptions(); if (e.target.id === 'gq' && e.target.value.trim()) searchResults(); });
document.addEventListener('input', e => {
  const t = e.target;
  if (t.dataset.input) { S.ui[t.dataset.input] = t.value; render(); }
  if (t.form === dform && $('#tk-prev')) taskPreview();
  if (t.form === dform && $('.hubtz')) hubTimes();
  if (t.id === 'ef-hubsearch') { hubActive = t.value.trim() ? 0 : -1; hubOptions(); }
  if (t.id === 'gq') { gActive = 0; searchResults(); }
  if (t.dataset.filter) { const q = t.value.toLowerCase(); document.querySelectorAll(t.dataset.filter + ' label').forEach(l => { l.hidden = !l.dataset.name.includes(q); }); }
  if (t.dataset.live) { S.hub.theme = { ...S.hub.theme, name: 'Custom', [t.dataset.live]: t.value }; applyTheme(); }
});
document.addEventListener('change', e => {
  const t = e.target;
  if (t.dataset.change) CHANGES[t.dataset.change]?.(t);
  if (t.dataset.live) { saveHub({ theme: S.hub.theme }); render(); }
  if (t.form === dform && $('#tk-prev')) taskPreview();
  if (t.id === 'impfile' && t.files[0]) readSheet(t.files[0]);
  if (t.id === 'coverUp' && t.files[0]) {
    toast('Preparing photo…');
    shrinkPhoto(t.files[0]).then(url => { S.hub.cover = url; render(); saveHub({ cover: url }).then(() => toast('Cover photo updated')); })
      .catch(() => toast('That photo couldn’t be opened. Try a JPG or PNG.'));
  }
  if (t.id === 'logoUp' && t.files[0]) {
    const f = t.files[0];
    if (f.size > 1e6) { toast('That image is over 1 MB. Try a smaller one.'); return; }
    const r = new FileReader(); r.onload = () => { S.hub.logo = String(r.result); render(); saveHub({ logo: S.hub.logo }).then(() => toast('Logo updated')); }; r.readAsDataURL(f);
  }
});
document.addEventListener('submit', e => {
  const f = e.target; if (f === dform || !f.dataset.form) return;
  e.preventDefault(); FORMS[f.dataset.form]?.(new FormData(f), f, e.submitter?.value);
});
document.addEventListener('dragstart', e => { const c = e.target.closest?.('[data-box]'); if (!c) return; S.ui.drag = c.dataset.box; c.classList.add('dragging'); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.dataset.box); });
document.addEventListener('dragend', () => { S.ui.drag = ''; document.querySelectorAll('.dragging,.over').forEach(x => x.classList.remove('dragging', 'over')); });
document.addEventListener('dragover', e => { const c = e.target.closest?.('[data-box]'); if (!c || !S.ui.drag) return; e.preventDefault(); document.querySelectorAll('.over').forEach(x => x !== c && x.classList.remove('over')); if (c.dataset.box !== S.ui.drag) c.classList.add('over'); });
document.addEventListener('drop', e => {
  const c = e.target.closest?.('[data-box]'); if (!c || !S.ui.drag) return; e.preventDefault();
  const o = S.hub.home, from = o.indexOf(S.ui.drag), to = o.indexOf(c.dataset.box);
  if (from < 0 || to < 0 || from === to) return;
  o.splice(to, 0, o.splice(from, 1)[0]); S.ui.drag = ''; saveHub({ home: o }); render();
});
addEventListener('hashchange', route);

/* ---------- Start ---------- */
async function refreshConvs() {
  S.convs = await db.loadConversations(H(), S.hubDirectory);
}
let live = null;
// Work out who is signed in and load what they can see. Called at start and after any sign-in change.
async function boot() {
  const ui = S?.ui || fresh().ui, phase = S?.phase;
  S = fresh(); S.ui = ui;
  if (phase === 'recovery') S.phase = 'recovery';
  try {
    const me = await db.whoAmI();
    if (me) Object.assign(S, { admin: me.admin, email: me.user.email, provider: me.user.app_metadata?.provider || 'email' });
    if (me) S.needTerms = await checkTerms(me.user).catch(() => false);
    if (me) { S.guideHidden = !!me.user.user_metadata?.guide_hidden; S.leadWelcome = !me.user.user_metadata?.lead_welcomed; }
    if (S.phase === 'recovery') { /* stay on the new-password page */ }
    else if (!me) S.phase = 'out';
    else if (!me.hub || me.hub.status === 'declined') {
      const saved = me.user.user_metadata?.pending_hub, p = pendingHub().name ? pendingHub() : saved || {};
      if (p.name) {
        localStorage.removeItem('hk.pendingHub');
        try {
          await db.registerHub(p.name, p.city, p.country);
          if (saved) await db.sb.auth.updateUser({ data: { pending_hub: null } }); // sent: don't send it again after a decline
          return boot();
        }
        catch (err) { localStorage.setItem('hk.pendingHub', JSON.stringify(p)); setTimeout(() => authError('#regerr', err.message.includes('hubs_name_unique') ? 'A hub with that name is already registered.' : err), 50); }
      }
      // Not a hub account: maybe a project lead (decided by the database from their email)
      const lead = me.hub ? null : await db.leadInfo().catch(() => null);
      if (lead?.hub_id) {
        Object.assign(S, await db.loadHub(await db.leadHub(lead.hub_id), { lead: true }));
        S.lead = { memberId: lead.member_id, projects: lead.projects.map(String), winProjects: (lead.win_projects || lead.projects).map(String) };
        S.events.forEach(e => { if (!e.att && e.date < today()) e.att = Object.fromEntries(e.guests.map(g => [g, 'absent'])); });
        S.phase = 'in';
      } else if (lead?.inactive) S.phase = 'leadoff';
      else if (!me.hub && leadFlow()) S.phase = 'notlead';
      else {
        S.declined = me.hub?.status === 'declined';
        S.phase = 'nohub';
      }
    } else if (me.hub.status === 'pending') { S.phase = 'pending'; S.hub.name = me.hub.name; }
    else {
      const moved = await db.ageOutMine();
      Object.assign(S, await db.loadHub(me.hub));
      // Past events without a register yet start with every guest marked absent (saved once someone changes a mark)
      S.events.forEach(e => { if (!e.att && e.date < today()) e.att = Object.fromEntries(e.guests.map(g => [g, 'absent'])); });
      S.phase = 'in';
      // Quietly, so a database without the time zone column yet doesn't stop the app
      placeHub();
      if (!S.hub.timezone && BROWSER_TZ) { S.hub.timezone = BROWSER_TZ; db.saveHub(H(), { timezone: BROWSER_TZ }).catch(() => {}); }
      if (moved.length) setTimeout(() => toast(`${moved.join(', ')} turned ${AGE_LIMIT} and moved to Alumni automatically`), 300);
    }
    // Global admins can always reach the admin page, even before their own hub is set up or approved
    if (S.admin && (S.phase === 'nohub' || S.phase === 'pending')) { S.phase = 'in'; S.hub = blankHub(); }
    if (S.phase === 'in' || S.phase === 'pending') localStorage.removeItem(LEADFLOW); // in: the lead page's job is done
    if (S.phase === 'in') {
      if (!H()) { S.hubDirectory = await db.sb.rpc('hub_directory').then(r => r.data || []); await refreshConvs(); }
      if (S.admin) Object.assign(S, await db.loadAdmin());
      if (!S.convs.some(c => c.id === S.ui.conv)) S.ui.conv = S.convs[0]?.id || '';
      syncReplies(true);
      if (!S.lead) live ??= db.onNewMessage(p => newMessage(p?.new).catch(console.error));
    }
  } catch (err) {
    console.error(err);
    S.phase = 'out';
    setTimeout(() => toast('Hubkeeper couldn’t reach the database. Check your connection and reload.'), 50);
  }
  S.auth = S.phase === 'in';
  applyTheme(); route();
}

// Links in Hubkeeper's emails carry a one-time token (see the README's email templates), so they work in
// any browser, not only the one that asked for them. Whoever was signed in here is replaced by the
// account the link belongs to.
async function emailLink() {
  const q = new URLSearchParams(location.search), token_hash = q.get('token_hash'), type = q.get('type');
  if (!token_hash || !type) return;
  history.replaceState(null, '', location.pathname + (type === 'recovery' ? '#reset' : '#home'));
  await db.sb.auth.signOut({ scope: 'local' }).catch(() => {});
  const { error } = await db.sb.auth.verifyOtp({ token_hash, type });
  if (error) { location.hash = 'login'; return setTimeout(() => toast('That link has expired or was already used. Sign in, or ask for a new link.'), 300); }
  if (type === 'recovery') S.phase = 'recovery';
  else setTimeout(() => toast('Email confirmed'), 300);
}

/* ---------- A newer version of Hubkeeper is live ----------
   The app runs in the open tab, so after an update a tab can keep running the old version. Every 10
   minutes, and when someone comes back to the tab, check which version the site serves now; if it's
   newer, offer a Reload (never automatic, so nothing being typed is lost). */
const BUILD = [...document.querySelectorAll('script[type=module][src]')].map(x => new URL(x.src).pathname).find(p => p.startsWith('/assets/'));
async function checkVersion() {
  if (!BUILD || $('#update')) return;
  try {
    const html = await (await fetch('/?v=' + Date.now(), { cache: 'no-store' })).text();
    const live = (html.match(/\/assets\/[^"']+\.js/) || [])[0];
    if (!live || live === BUILD) return;
    document.body.insertAdjacentHTML('beforeend', `<div id="update" role="status"><span>A new version of Hubkeeper is available.</span>
      <button type="button" class="btn sm" data-act="reloadApp">Reload</button><button type="button" class="icon" data-act="laterUpdate" aria-label="Not now">×</button></div>`);
  } catch { /* offline: try again later */ }
}
/* ---------- Error alerts ----------
   When something breaks for someone, tell the global admins (Global admin page, and an email). Only
   what went wrong, the page, the app version and the browser are sent: never what anyone typed.
   Being offline isn't a bug, and neither are browser extensions. */
const reportedNow = new Set();
// Database errors can quote the row they refused ("Failing row contains (…)"): leave what people typed out of reports
const noValues = t => t.replace(/Failing row contains .*$/gm, 'Failing row contains (values left out).').replace(/Key \(([^)]*)\)=\([^)]*\)/g, 'Key ($1)=(…)');
function reportProblem(message, detail = '') {
  message = noValues(String(message || '').replace(/^Uncaught (\w*Error: )?/, '').trim()); detail = noValues(String(detail || ''));
  if (!db.configured || !message || reportedNow.has(message) || reportedNow.size >= 20) return;
  if (/^Script error\.?$|ResizeObserver loop|Failed to fetch|NetworkError|Load failed|network connection|connection problem|AbortError/i.test(message) || !navigator.onLine) return;
  if (/(chrome|moz|safari(-web)?)-extension:/.test(detail)) return;
  reportedNow.add(message);
  const ua = navigator.userAgent, browser = `${/Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'Other'}${/Mobile|Android|iPhone|iPad/.test(ua) ? ' (phone or tablet)' : ''} · ${ua.slice(0, 160)}`;
  db.reportError({ message, detail: detail.slice(0, 4000), page: (S?.ui?.route || location.hash.slice(1) || 'start').split('-')[0], version: BUILD ? BUILD.split('/').pop().replace(/\.js$/, '') : 'dev', browser });
}
window.addEventListener('error', e => reportProblem(e.message, e.error?.stack || `${e.filename}:${e.lineno}:${e.colno}`));
window.addEventListener('unhandledrejection', e => reportProblem(e.reason?.message || String(e.reason), e.reason?.stack || JSON.stringify(e.reason)));

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || !S?.auth || S.lead) return;
  refreshConvs().then(() => { if (!dlg.open) render(); else tabBadge(); }).catch(() => {});
});

if (BUILD) {
  setInterval(checkVersion, 10 * 60000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkVersion(); });
}

S = fresh();
if (!db.configured) {
  $('#main').innerHTML = `<div class="auth"><div class="authcard"><h1>Almost there</h1><p>Hubkeeper isn’t connected to a database yet. Copy <code>.env.example</code> to <code>.env.local</code> and fill in your Supabase project’s URL and publishable key (see the README).</p></div></div>`;
} else {
  route();
  let linking = true; // while an email link is being opened, its sign-out and sign-in are handled there
  db.sb.auth.onAuthStateChange(event => {
    // Supabase asks that no other calls happen inside this callback, so act on the next tick
    if (event === 'PASSWORD_RECOVERY' && !linking) setTimeout(() => { S.phase = 'recovery'; boot(); });
    else if (event === 'SIGNED_OUT' && S.phase !== 'out' && !linking) setTimeout(() => { location.hash = 'welcome'; boot(); });
  });
  emailLink().finally(() => { linking = false; boot(); });
}
}
