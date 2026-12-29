// Hubkeeper's link to each hub's Google account: Google Calendar (events with Meet links, invites,
// guests' replies) and Gmail (notification emails sent from the hub's own address).
//
// The browser never sees the hub's Google keys. It calls this function with the hub's sign-in token;
// the function checks which approved hub is asking and works only on that hub's data and account.
// Once a day the database also calls it (with a shared password) to send task reminders.
//
// Settings (Supabase > Edge Functions > Secrets): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, CRON_SECRET.
// SUPABASE_URL and the server key are provided by Supabase. Deploy with "Verify JWT" off: the
// function checks sign-in itself, so the daily reminder call can reach it.

import { createClient } from 'npm:@supabase/supabase-js@2';

const env = (k: string) => Deno.env.get(k) ?? '';
const OAUTH = env('GOOGLE_OAUTH_URL') || 'https://oauth2.googleapis.com'; // overridable for local tests
const API = env('GOOGLE_API_URL') || 'https://www.googleapis.com';
const SITE = env('SITE_URL') || 'https://hubkeeper.org';
const CAL = `${API}/calendar/v3/calendars/primary/events`;
// Events on calendars the hub owns, and sending email. (Hubs that connected before the narrower
// calendar permission existed in Hubkeeper granted calendar.events, which also works.)
const CALENDAR = ['https://www.googleapis.com/auth/calendar.events.owned', 'https://www.googleapis.com/auth/calendar.events'];
const GMAIL = 'https://www.googleapis.com/auth/gmail.send';

function serverKey() {
  const k = env('SUPABASE_SERVICE_ROLE_KEY');
  if (k) return k;
  try { return Object.values(JSON.parse(env('SUPABASE_SECRET_KEYS')) as Record<string, string>)[0] ?? ''; } catch { return ''; }
}
const db = createClient(env('SUPABASE_URL'), serverKey(), { auth: { persistSession: false } });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
class Problem extends Error { constructor(msg: string, public status = 400) { super(msg); } }
const must = <T>({ data, error }: { data: T; error: unknown }) => { if (error) throw error; return data; };

// A hub account, or a project lead acting for their hub (only for their own projects)
type Hub = { id: string; name: string; email: string; notify: Record<string, boolean>; lead?: { memberId: string; projects: string[] } };
type Link = { hub_id: string; google_email: string; refresh_token: string; timezone: string };

/* ---------- Google sign-in keys ---------- */

async function token(params: Record<string, string>) {
  const r = await fetch(`${OAUTH}/token`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: env('GOOGLE_CLIENT_ID'), client_secret: env('GOOGLE_CLIENT_SECRET'), ...params })
  });
  return { ok: r.ok, body: await r.json().catch(() => ({})) };
}

// A short-lived key for one hub. If the hub has withdrawn access in Google, forget the connection.
async function accessToken(link: Link): Promise<string> {
  const { ok, body } = await token({ grant_type: 'refresh_token', refresh_token: link.refresh_token });
  if (ok) return body.access_token;
  if (body.error === 'invalid_grant') {
    await forget(link.hub_id);
    throw new Problem('The Google connection has expired or was removed. Reconnect Google on the Account page.', 409);
  }
  throw new Problem('Google didn’t respond. Try again in a minute.', 502);
}

async function forget(hubId: string) {
  must(await db.from('google_links').delete().eq('hub_id', hubId));
  must(await db.from('hubs').update({ google_email: null }).eq('id', hubId));
}

async function google(key: string, url: string, init: RequestInit = {}) {
  const r = await fetch(url, { ...init, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers || {}) } });
  const body = r.status === 204 ? {} : await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, body };
}

async function getLink(hubId: string): Promise<Link> {
  const link = must(await db.from('google_links').select('*').eq('hub_id', hubId).maybeSingle()) as Link | null;
  if (!link) throw new Problem('Connect your hub’s Google account on the Account page first.', 409);
  return link;
}

/* ---------- Connecting ---------- */

async function connect(hub: Hub, code: string, timezone: string) {
  const { ok, body } = await token({ grant_type: 'authorization_code', code, redirect_uri: 'postmessage' });
  if (!ok) throw new Problem('Google didn’t accept the connection. Please try again.');
  const granted = String(body.scope || '').split(' ');
  if (!CALENDAR.some(s => granted.includes(s)) || !granted.includes(GMAIL)) throw new Problem('Hubkeeper needs both the Calendar and Gmail boxes ticked on Google’s screen. Please connect again and tick both.');
  if (!body.refresh_token) throw new Problem('Google didn’t give Hubkeeper lasting access. Please connect again.');
  // The id_token comes straight from Google over a secure connection, so its contents can be read as is
  const email = JSON.parse(atob(body.id_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).email;
  const tz = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/.test(timezone) ? timezone : 'UTC';
  must(await db.from('google_links').upsert({ hub_id: hub.id, google_email: email, refresh_token: body.refresh_token, timezone: tz, connected_at: new Date().toISOString() }));
  must(await db.from('hubs').update({ google_email: email }).eq('id', hub.id));
  return { email };
}

async function disconnect(hub: Hub) {
  const link = must(await db.from('google_links').select('refresh_token').eq('hub_id', hub.id).maybeSingle()) as { refresh_token: string } | null;
  if (link) await fetch(`${OAUTH}/revoke?token=${encodeURIComponent(link.refresh_token)}`, { method: 'POST' }).catch(() => {});
  await forget(hub.id);
  return {};
}

/* ---------- Calendar ---------- */

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const FROM_GOOGLE: Record<string, string> = { accepted: 'yes', tentative: 'maybe', declined: 'no', needsAction: 'none' };

// Put a Hubkeeper event into the hub's Google Calendar (or update it). Google emails the invites.
// Everyone an event invites, by email (members, other hubs and extra guests; never the hub itself)
async function inviteEmails(e: any, link: Link) {
  const [people, hubs] = await Promise.all([
    db.from('event_people').select('members(email)').eq('event_id', e.id).eq('invited', true).then(must),
    db.from('event_hubs').select('hubs!event_hubs_guest_hub_id_fkey(email)').eq('event_id', e.id).then(must)
  ]) as [any[], any[]];
  const emails = new Set<string>([
    ...people.map(p => p.members?.email), ...hubs.map(h => h.hubs?.email),
    ...String(e.extra_guests).split(/[,;\s]+/)
  ].map(x => String(x || '').trim().toLowerCase()).filter(x => EMAIL.test(x) && x !== link.google_email.toLowerCase()));
  return emails;
}

// The event as Google Calendar wants it. `before` holds Google's own guest entries, so replies are kept.
async function eventBody(hub: Hub, e: any, link: Link, emails: Set<string>, before: Map<string, any>) {
  const files = must(await db.from('event_files').select('files(name, share_token, uploaded)').eq('event_id', e.id).order('created_at')) as any[];
  const shared = files.map(x => x.files).filter((f: any) => f?.uploaded);
  const t = (x: string) => x.slice(0, 5) + ':00';
  return {
    summary: e.title,
    description: [e.notes, e.meet_url && !/meet\.google\.com\//.test(e.meet_url) ? `Video call: ${e.meet_url}` : '',
      shared.length ? `Files:\n${shared.map((f: any) => `${f.name}: ${SITE.replace(/\/$/, '')}/#file-${f.share_token}`).join('\n')}` : '', 'To reply, please use the Yes, No or Maybe links in this email, so your answer reaches the organiser (some email apps’ own Accept buttons don’t).', `Sent from ${hub.name} on Hubkeeper · ${SITE}`].filter(Boolean).join('\n\n'),
    location: e.location || undefined,
    start: { dateTime: `${e.date}T${t(e.start_time)}`, timeZone: link.timezone },
    end: { dateTime: `${e.date}T${t(e.end_time)}`, timeZone: link.timezone },
    attendees: [...emails].map(x => before.get(x) || { email: x }),
    extendedProperties: { private: { hubkeeper: e.id } },
    guestsCanSeeOtherGuests: true
  } as any;
}

async function saveEvent(hub: Hub, eventId: string, wantMeet: boolean) {
  const link = await getLink(hub.id);
  const e = must(await db.from('events').select('*').eq('id', eventId).eq('hub_id', hub.id).maybeSingle()) as any;
  if (!e) throw new Problem('That event wasn’t found.', 404);
  const emails = await inviteEmails(e, link);
  const key = await accessToken(link);
  const existing = e.google_event_id ? await google(key, `${CAL}/${encodeURIComponent(e.google_event_id)}`) : null;
  const live = existing?.ok && existing.body.status !== 'cancelled' ? existing.body : null;
  const before = new Map<string, any>((live?.attendees || []).map((a: any) => [String(a.email).toLowerCase(), a]));
  const body = await eventBody(hub, e, link, emails, before);
  const hasMeet = Boolean(live?.hangoutLink);
  if (wantMeet && !hasMeet) body.conferenceData = { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } };
  if (!wantMeet && hasMeet) body.conferenceData = null; // Meet switched off for this event

  const q = '?conferenceDataVersion=1&sendUpdates=all';
  const r = live
    ? await google(key, `${CAL}/${encodeURIComponent(live.id)}${q}`, { method: 'PATCH', body: JSON.stringify(body) })
    : await google(key, `${CAL}${q}`, { method: 'POST', body: JSON.stringify(body) });
  if (!r.ok) throw new Problem(`Google Calendar didn’t accept the event (${r.body?.error?.message || r.status}).`, 502);

  const patch: any = { google_event_id: r.body.id };
  if (wantMeet && r.body.hangoutLink) patch.meet_url = r.body.hangoutLink;
  must(await db.from('events').update(patch).eq('id', e.id));
  return { googleEventId: r.body.id, meet: patch.meet_url ?? e.meet_url, invited: emails.size };
}

/* ---------- Recurring events ---------- */
// The repeat rule as Google writes it (RFC 5545). Hubkeeper makes the same dates itself, one event each.
const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
function rrule(rule: any, count: number) {
  const interval = Math.trunc(Number(rule?.interval) || 1);
  if (interval < 1 || interval > 4) throw new Problem('That repeat rule isn’t supported.');
  if (rule?.freq === 'weekly') return `RRULE:FREQ=WEEKLY${interval > 1 ? `;INTERVAL=${interval}` : ''};COUNT=${count}`;
  if (rule?.freq === 'monthly' && Number.isInteger(rule.monthday) && rule.monthday >= 1 && rule.monthday <= 31) return `RRULE:FREQ=MONTHLY;BYMONTHDAY=${rule.monthday};COUNT=${count}`;
  if (rule?.freq === 'monthly' && [-1, 1, 2, 3, 4].includes(rule.nth) && DAYS[rule.weekday]) return `RRULE:FREQ=MONTHLY;BYDAY=${rule.nth}${DAYS[rule.weekday]};COUNT=${count}`;
  throw new Problem('That repeat rule isn’t supported.');
}
const todayIn = (tz: string) => new Date().toLocaleDateString('en-CA', { timeZone: tz || 'UTC' });

// A new series: one recurring event in Google Calendar (so guests get one invite), then each upcoming
// date in Hubkeeper is linked to its occurrence. Any date Google doesn't produce is sent on its own.
async function saveSeries(hub: Hub, seriesId: string, wantMeet: boolean, rule: any) {
  const link = await getLink(hub.id);
  const rows = must(await db.from('events').select('*').eq('series_id', seriesId).eq('hub_id', hub.id)
    .gte('date', todayIn(link.timezone)).order('date')) as any[];
  if (hub.lead && rows.some(e => !hub.lead!.projects.includes(String(e.project_id)))) throw new Problem('Project leads can only change their own project’s meetings.', 403);
  if (!rows.length) return { googleEventId: null, invited: 0, dates: 0, linked: {} };
  if (rows.some(e => e.google_event_id)) throw new Problem('That series is already in Google Calendar.', 409);
  if (rows.length === 1) { const one = await saveEvent(hub, rows[0].id, wantMeet); return { ...one, dates: 1, linked: { [rows[0].id]: one.googleEventId } }; }
  const first = rows[0], emails = await inviteEmails(first, link), key = await accessToken(link);
  const body = await eventBody(hub, first, link, emails, new Map());
  body.recurrence = [rrule(rule, rows.length)];
  if (wantMeet) body.conferenceData = { createRequest: { requestId: crypto.randomUUID(), conferenceSolutionKey: { type: 'hangoutsMeet' } } };
  const r = await google(key, `${CAL}?conferenceDataVersion=1&sendUpdates=all`, { method: 'POST', body: JSON.stringify(body) });
  if (!r.ok) throw new Problem(`Google Calendar didn’t accept the event (${r.body?.error?.message || r.status}).`, 502);
  const master = r.body, meet = wantMeet && master.hangoutLink ? master.hangoutLink : first.meet_url;
  const inst = await google(key, `${CAL}/${encodeURIComponent(master.id)}/instances?maxResults=250`);
  const byDate = new Map<string, any>((inst.ok ? inst.body.items || [] : []).filter((i: any) => i.status !== 'cancelled')
    .map((i: any) => [String(i.originalStartTime?.dateTime || i.originalStartTime?.date || '').slice(0, 10), i]));
  let separate = 0; const linked: Record<string, string> = {};
  for (const e of rows) {
    const i = byDate.get(e.date);
    if (i) { byDate.delete(e.date); linked[e.id] = i.id; must(await db.from('events').update({ google_event_id: i.id, meet_url: meet || e.meet_url }).eq('id', e.id)); }
    else { separate++; linked[e.id] = (await saveEvent(hub, e.id, wantMeet)).googleEventId; }
  }
  // Occurrences with no Hubkeeper date (shouldn't happen): cancel them quietly
  for (const i of byDate.values()) await google(key, `${CAL}/${encodeURIComponent(i.id)}?sendUpdates=none`, { method: 'DELETE' });
  return { googleEventId: master.id, meet, invited: emails.size, dates: rows.length - separate, separate, linked };
}

// "This and later dates": one change in Google Calendar (the series now ends before this date), so guests
// get a single update; dates sent on their own are removed one by one.
async function deleteSeriesFrom(hub: Hub, eventId: string) {
  const e = must(await db.from('events').select('id, date, series_id, project_id').eq('id', eventId).eq('hub_id', hub.id).maybeSingle()) as any;
  if (!e?.series_id) throw new Problem('That event isn’t part of a series.', 404);
  const rows = must(await db.from('events').select('id, google_event_id, project_id').eq('series_id', e.series_id).eq('hub_id', hub.id).gte('date', e.date)) as any[];
  if (hub.lead && rows.some(x => !hub.lead!.projects.includes(String(x.project_id)))) throw new Problem('Project leads can only change their own project’s meetings.', 403);
  const linked = rows.filter(x => x.google_event_id);
  if (!linked.length) return { ids: rows.map(x => x.id) };
  const link = await getLink(hub.id), key = await accessToken(link);
  const masterOf = (g: string) => g.includes('_') ? g.slice(0, g.lastIndexOf('_')) : '';
  const masters = new Set(linked.map(x => masterOf(x.google_event_id)).filter(Boolean));
  for (const m of masters) {
    const mine = linked.filter(x => masterOf(x.google_event_id) === m);
    const inst = await google(key, `${CAL}/${encodeURIComponent(m)}/instances?maxResults=250`);
    const items = (inst.ok ? inst.body.items || [] : []).filter((i: any) => i.status !== 'cancelled');
    const ids = new Set(mine.map(x => x.google_event_id)), keep = items.filter((i: any) => !ids.has(i.id));
    if (!keep.length) {
      const r = await google(key, `${CAL}/${encodeURIComponent(m)}?sendUpdates=all`, { method: 'DELETE' });
      if (!r.ok && r.status !== 404 && r.status !== 410) throw new Problem('Google Calendar couldn’t remove the events. Try again.', 502);
      continue;
    }
    // End the series one second before the first removed date
    const cut = items.find((i: any) => ids.has(i.id));
    const at = new Date(new Date(cut.originalStartTime.dateTime).getTime() - 1000).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const master = await google(key, `${CAL}/${encodeURIComponent(m)}`);
    if (!master.ok) throw new Problem('Google Calendar couldn’t update the series. Try again.', 502);
    const recurrence = (master.body.recurrence || []).map((x: string) => x.startsWith('RRULE:') ? x.replace(/;(COUNT|UNTIL)=[^;]*/g, '') + `;UNTIL=${at}` : x);
    const r = await google(key, `${CAL}/${encodeURIComponent(m)}?sendUpdates=all`, { method: 'PATCH', body: JSON.stringify({ recurrence }) });
    if (!r.ok) throw new Problem(`Google Calendar didn’t accept the change (${r.body?.error?.message || r.status}).`, 502);
  }
  for (const x of linked.filter(x => !masterOf(x.google_event_id))) await deleteEvent(hub, x.id);
  return { ids: rows.map(x => x.id) };
}

// Remove from Google Calendar; Google tells the guests it's cancelled
async function deleteEvent(hub: Hub, eventId: string) {
  const e = must(await db.from('events').select('google_event_id').eq('id', eventId).eq('hub_id', hub.id).maybeSingle()) as any;
  if (!e?.google_event_id) return {};
  const link = await getLink(hub.id), key = await accessToken(link);
  const r = await google(key, `${CAL}/${encodeURIComponent(e.google_event_id)}?sendUpdates=all`, { method: 'DELETE' });
  if (!r.ok && r.status !== 404 && r.status !== 410) throw new Problem('Google Calendar couldn’t remove the event. Try again.', 502);
  return {};
}

// Copy guests' replies from Google Calendar into Hubkeeper, for events from yesterday onwards.
// Each event is fetched by the id saved when it was created, so other events in the calendar
// (such as long-running repeating ones) don't matter.
async function syncReplies(hub: Hub) {
  const since = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const events = must(await db.from('events').select('id, google_event_id, extra_guests, extra_responses').eq('hub_id', hub.id)
    .not('google_event_id', 'is', null).gte('date', since).order('date').limit(100)) as any[];
  if (!events.length) return { updated: 0 };
  const link = await getLink(hub.id), key = await accessToken(link);
  const ours: any[] = [];
  for (const e of events) {
    const r = await google(key, `${CAL}/${encodeURIComponent(e.google_event_id)}`);
    if (r.ok) ours.push({ ...r.body, extendedProperties: { private: { hubkeeper: e.id } }, _row: e });
    else if (r.status !== 404 && r.status !== 410) throw new Problem('Google Calendar didn’t respond. Try again in a minute.', 502);
  }
  if (!ours.length) return { updated: 0 };

  const ids = ours.map((g: any) => g.extendedProperties.private.hubkeeper);
  const [people, hubs] = await Promise.all([
    db.from('event_people').select('event_id, member_id, response, members(email)').eq('hub_id', hub.id).in('event_id', ids).then(must),
    db.from('event_hubs').select('event_id, guest_hub_id, response, hubs!event_hubs_guest_hub_id_fkey(email)').eq('hub_id', hub.id).in('event_id', ids).then(must)
  ]) as [any[], any[]];
  let updated = 0;
  for (const g of ours) {
    const id = g.extendedProperties.private.hubkeeper;
    const said = new Map<string, string>((g.attendees || []).map((a: any) => [String(a.email).toLowerCase(), FROM_GOOGLE[a.responseStatus] || 'none']));
    for (const p of people.filter(p => p.event_id === id)) {
      const r = said.get(String(p.members?.email || '').toLowerCase());
      if (r && r !== p.response) { must(await db.from('event_people').update({ response: r }).eq('event_id', id).eq('member_id', p.member_id)); updated++; }
    }
    for (const h of hubs.filter(h => h.event_id === id)) {
      const r = said.get(String(h.hubs?.email || '').toLowerCase());
      if (r && r !== h.response) { must(await db.from('event_hubs').update({ response: r }).eq('event_id', id).eq('guest_hub_id', h.guest_hub_id)); updated++; }
    }
    // Other guests, by email
    const row = g._row, old = row.extra_responses || {}, next: Record<string, string> = {};
    for (const x of String(row.extra_guests).split(/[,;\s]+/).map(x => x.trim().toLowerCase()).filter(x => EMAIL.test(x))) next[x] = said.get(x) || old[x] || 'none';
    if (JSON.stringify(next) !== JSON.stringify(old)) { must(await db.from('events').update({ extra_responses: next }).eq('id', id)); updated++; }
  }
  return { updated };
}

/* ---------- Gmail ---------- */

const b64 = (s: string) => { const bytes = new TextEncoder().encode(s); let bin = ''; bytes.forEach(b => bin += String.fromCharCode(b)); return btoa(bin); };
const b64url = (s: string) => b64(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const header = (s: string) => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`;
const clean = (s: string) => String(s).replace(/[\r\n]+/g, ' ').trim();

async function gmail(key: string, link: Link, hubName: string, to: string, subject: string, text: string) {
  const raw = [
    `From: ${header(clean(hubName))} <${link.google_email}>`,
    `To: ${clean(to)}`,
    `Subject: ${header(clean(subject))}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(text).replace(/.{76}/g, '$&\r\n')
  ].join('\r\n');
  const r = await google(key, `${API}/gmail/v1/users/me/messages/send`, { method: 'POST', body: JSON.stringify({ raw: b64url(raw) }) });
  if (!r.ok) throw new Problem(`Gmail didn’t send the email (${r.body?.error?.message || r.status}).`, 502);
}

// Emails go only to the hub's own members, so the connection can't be used to email anyone else
async function sendEmail(hub: Hub, memberIds: string[], subject: string, text: string) {
  if (!Array.isArray(memberIds) || !memberIds.length) return { sent: 0, skipped: 0 };
  if (memberIds.length > 100 || !subject || subject.length > 200 || !text || text.length > 10000) throw new Problem('That email is too long or has too many recipients.');
  const members = must(await db.from('members').select('id, name, email').eq('hub_id', hub.id).in('id', memberIds)) as any[];
  const to = members.filter(m => EMAIL.test(String(m.email).trim()));
  if (!to.length) return { sent: 0, skipped: memberIds.length };
  const link = await getLink(hub.id), key = await accessToken(link);
  for (const m of to) await gmail(key, link, hub.name, m.email.trim(), subject, text);
  return { sent: to.length, skipped: memberIds.length - to.length };
}

// Daily: a reminder to each person assigned an unfinished task due in 2 days (general tasks have no one to remind)
async function reminders() {
  const due = new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10);
  const pick = 'id, title, details, due, reminder_sent_for, hub_id, project:projects!tasks_project_id_hub_id_fkey(name)';
  let tasks = (await db.from('tasks').select(pick + ', people:task_assignees(member:members!task_assignees_member_fkey(name, email))').eq('due', due).eq('done', false)).data as any[] | null;
  if (tasks) tasks.forEach(t => t.people = (t.people || []).map((p: any) => p.member).filter(Boolean));
  else { // the database doesn't have several assignees yet: the single owner
    tasks = must(await db.from('tasks').select(pick + ', owner:members!tasks_owner_id_hub_id_fkey(name, email)').eq('due', due).eq('done', false)) as any[];
    tasks.forEach(t => t.people = t.owner ? [t.owner] : []);
  }
  const hubIds = [...new Set(tasks.map(t => t.hub_id))];
  const hubRows = hubIds.length ? must(await db.from('hubs').select('id, name, notify, status').in('id', hubIds)) as any[] : [];
  tasks.forEach(t => t.hub = hubRows.find(h => h.id === t.hub_id));
  let sent = 0, failed = 0;
  const keys = new Map<string, { link: Link; key: string } | null>();
  for (const t of tasks) {
    if (!t.hub || t.reminder_sent_for === t.due || t.hub.status !== 'approved' || t.hub.notify?.reminder === false) continue;
    const people = (t.people as any[]).filter(p => EMAIL.test(String(p.email || '').trim()));
    if (!people.length) continue;
    if (!keys.has(t.hub_id)) {
      const link = must(await db.from('google_links').select('*').eq('hub_id', t.hub_id).maybeSingle()) as Link | null;
      keys.set(t.hub_id, link ? await accessToken(link).then(key => ({ link, key })).catch(() => null) : null);
    }
    const k = keys.get(t.hub_id);
    if (!k) continue;
    const when = new Date(t.due + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
    let ok = 0;
    for (const p of people) {
    const first = String(p.name || 'there').split(' ')[0];
    const text = `Hi ${first},\n\nA reminder that your task on the project “${t.project?.name}” is due on ${when}:\n\n${t.title}${t.details ? `\n\nDetails:\n${t.details}` : ''}\n\nIf it’s done, or you need more time or help, just reply to this email.\n${t.hub.name}`;
    try { await gmail(k.key, k.link, t.hub.name, String(p.email).trim(), `Reminder: ${t.title} is due ${when.split(' ')[0]}`, text); ok++; sent++; }
    catch (err) { console.error('reminder', t.id, err); failed++; }
    }
    // Marked once anyone got it, so a partial failure isn't resent to everyone tomorrow
    if (ok) must(await db.from('tasks').update({ reminder_sent_for: t.due }).eq('id', t.id));
  }
  return { sent, failed };
}

/* Mondays: one email to each project lead listing their projects' unfinished tasks that are overdue or due
   in the next 7 days. Goes out from the hub's own Gmail, like the task reminders; nothing is sent when
   nothing is due, or when the hub turned "Weekly summary to project leads" off. */
async function leadDigests() {
  const day = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  const today = day(0), end = day(6);
  const projects = must(await db.from('projects').select('id, name, hub_id, lead_id').neq('status', 'Completed').not('lead_id', 'is', null)) as any[];
  if (!projects.length) return { sent: 0, failed: 0 };
  const tasks = must(await db.from('tasks').select('id, title, due, project_id, owner_id').in('project_id', projects.map(p => p.id))
    .eq('done', false).not('due', 'is', null).lte('due', end).order('due')) as any[];
  if (!tasks.length) return { sent: 0, failed: 0 };
  const links = await db.from('task_assignees').select('task_id, member_id').in('task_id', tasks.map(t => t.id));
  const hubIds = [...new Set(projects.map(p => p.hub_id))];
  const [hubRows, members] = await Promise.all([
    db.from('hubs').select('id, name, notify, status').in('id', hubIds).then(must),
    db.from('members').select('id, name, email, hub_id').in('hub_id', hubIds).then(must)
  ]) as [any[], any[]];
  const who = (t: any, lead: string) => {
    const ids = links.error ? (t.owner_id ? [t.owner_id] : []) : (links.data as any[]).filter(l => l.task_id === t.id).map(l => l.member_id);
    return ids.map(id => id === lead ? 'you' : members.find(m => m.id === id)?.name).filter(Boolean).join(', ');
  };
  const when = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  // One email per lead per hub, covering all the projects they lead there
  const byLead = new Map<string, any[]>();
  for (const p of projects) { const k = `${p.hub_id}|${p.lead_id}`; byLead.set(k, [...(byLead.get(k) || []), p]); }
  let sent = 0, failed = 0;
  const keys = new Map<string, { link: Link; key: string } | null>();
  for (const [k, ps] of byLead) {
    const [hubId, leadId] = k.split('|'), hub = hubRows.find(h => h.id === hubId), lead = members.find(m => m.id === leadId);
    if (!hub || hub.status !== 'approved' || hub.notify?.leadweek === false || !lead || !EMAIL.test(String(lead.email || '').trim())) continue;
    const sections = ps.map(p => ({ p, ts: tasks.filter(t => t.project_id === p.id) })).filter(x => x.ts.length);
    if (!sections.length) continue;
    if (!keys.has(hubId)) {
      const link = must(await db.from('google_links').select('*').eq('hub_id', hubId).maybeSingle()) as Link | null;
      keys.set(hubId, link ? await accessToken(link).then(key => ({ link, key })).catch(() => null) : null);
    }
    const g = keys.get(hubId); if (!g) continue;
    const n = sections.reduce((a, x) => a + x.ts.length, 0), late = sections.reduce((a, x) => a + x.ts.filter((t: any) => t.due < today).length, 0);
    const body = sections.map(({ p, ts }) => `${p.name}\n${ts.map((t: any) => `  • ${t.title} — ${t.due < today ? `overdue since ${when(t.due)}` : `due ${when(t.due)}`}${who(t, leadId) ? ` (${who(t, leadId)})` : ' (not assigned)'}`).join('\n')}`).join('\n\n');
    const first = String(lead.name || 'there').split(' ')[0];
    const text = `Hi ${first},\n\nHere’s what’s coming up on the project${ps.length === 1 ? '' : 's'} you lead this week (${when(today)} to ${when(end)}):\n\n${body}\n\n` +
      `Tick off what’s done or change due dates in Hubkeeper: ${SITE.replace(/\/$/, '')}/#projects\n\nIf you need help with any of these, just reply to this email.\n${hub.name}`;
    try { await gmail(g.key, g.link, hub.name, String(lead.email).trim(), `This week: ${n} task${n === 1 ? '' : 's'} due${late ? `, ${late} overdue` : ''}`, text); sent++; }
    catch (err) { console.error('lead digest', k, err); failed++; }
  }
  return { sent, failed };
}

/* ---------- Who is asking ---------- */

async function callerHub(req: Request): Promise<Hub> {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data, error } = jwt ? await db.auth.getUser(jwt) : { data: null, error: true };
  if (error || !data?.user) throw new Problem('Please sign in again.', 401);
  const hub = must(await db.from('hubs').select('id, name, email, notify').eq('user_id', data.user.id).eq('status', 'approved').maybeSingle()) as Hub | null;
  if (hub) return hub;
  // Not a hub account: maybe a project lead. Ask the database as them, so its own rules decide.
  const asUser = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY') || serverKey(), { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const info = must(await asUser.rpc('lead_info')) as { hub_id?: string; member_id: string; projects: string[] } | null;
  if (!info?.hub_id) throw new Problem('Only approved hubs and project leads can use Google.', 403);
  const leadHub = must(await db.from('hubs').select('id, name, email, notify').eq('id', info.hub_id).single()) as Hub;
  return { ...leadHub, lead: { memberId: info.member_id, projects: info.projects.map(String) } };
}

// Leads only act on their own projects' meetings
async function leadMayChange(hub: Hub, eventId: string) {
  if (!hub.lead) return;
  const e = must(await db.from('events').select('project_id').eq('id', eventId).eq('hub_id', hub.id).maybeSingle()) as { project_id: string | null } | null;
  if (!e || !hub.lead.projects.includes(String(e.project_id))) throw new Problem('Project leads can only change their own project’s meetings.', 403);
}
// Leads email only their own projects' teams (and themselves)
async function leadRecipients(hub: Hub, ids: string[]) {
  if (!hub.lead || !Array.isArray(ids)) return ids;
  const team = must(await db.from('project_team').select('member_id').eq('hub_id', hub.id).in('project_id', hub.lead.projects)) as { member_id: string }[];
  const ok = new Set([hub.lead.memberId, ...team.map(t => t.member_id)]);
  return ids.filter(id => ok.has(String(id)));
}

// Problems on our side (not the person's: a wrong file, no permission...) go to the Global admin page,
// and the admins get an email about new ones
async function reportError(err: unknown, action: string) {
  const e = err as { message?: string; stack?: string; code?: string; details?: string };
  const message = e?.message || String(err);
  const detail = e?.stack || [e?.code, e?.details].filter(Boolean).join(' · ') || JSON.stringify(err);
  try { await db.rpc('report_error', { p_source: 'google', p_message: message, p_detail: detail, p_page: action, p_version: '', p_browser: '' }); } catch { /* never let reporting break the reply */ }
}

Deno.serve(async req => {
  let action = '';
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ error: 'Not found' }, 404);
  try {
    const body = await req.json().catch(() => ({}));
    action = String(body.action || '');
    const cron = req.headers.get('x-hubkeeper-cron');
    if (body.action === 'reminders') {
      if (!env('CRON_SECRET') || cron !== env('CRON_SECRET')) throw new Problem('Not allowed.', 403);
      const r = await reminders();
      // Mondays (or when asked, for testing): the weekly summary to project leads
      const weekly = new Date().getUTCDay() === 1 || body.weekly === true ? await leadDigests().catch(e => ({ error: String(e?.message || e) })) : null;
      return reply({ ...r, weekly });
    }
    const hub = await callerHub(req);
    if (hub.lead && ['connect', 'disconnect'].includes(body.action)) throw new Problem('Only the hub’s leadership can connect or disconnect Google.', 403);
    if (hub.lead && ['event', 'deleteEvent'].includes(body.action)) await leadMayChange(hub, String(body.eventId));
    // A lead emails only their project teams; anyone else asked for is counted as skipped
    let leftOut = 0;
    if (hub.lead && body.action === 'email') { const all = Array.isArray(body.to) ? body.to.length : 0; body.to = await leadRecipients(hub, body.to); leftOut = all - body.to.length; }
    switch (body.action) {
      case 'connect': return reply(await connect(hub, String(body.code || ''), String(body.timezone || '')));
      case 'disconnect': return reply(await disconnect(hub));
      case 'event': return reply(await saveEvent(hub, String(body.eventId), Boolean(body.meet)));
      case 'deleteEvent': return reply(await deleteEvent(hub, String(body.eventId)));
      case 'series': return reply(await saveSeries(hub, String(body.seriesId), Boolean(body.meet), body.rule));
      case 'deleteSeries': return reply(await deleteSeriesFrom(hub, String(body.eventId)));
      case 'replies': return reply(await syncReplies(hub));
      case 'email': { const r = await sendEmail(hub, body.to, String(body.subject || ''), String(body.text || '')); return reply({ ...r, skipped: r.skipped + leftOut }); }
      default: throw new Problem('Unknown request.');
    }
  } catch (err) {
    if (!(err instanceof Problem) || err.status >= 500) await reportError(err, action);
    if (err instanceof Problem) return reply({ error: err.message }, err.status);
    console.error(err);
    return reply({ error: 'Something went wrong talking to Google. Try again in a minute.' }, 500);
  }
});
