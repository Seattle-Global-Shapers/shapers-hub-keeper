// Hubkeeper data layer: reads a hub's data from Supabase into the shape the pages use,
// and writes each change back. The database's row-level security decides what an account can see.
import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(url && key);
export const sb = configured ? createClient(url, key, { auth: { flowType: 'pkce' } }) : null;

export const CHANNEL_ID = '00000000-0000-0000-0000-000000000001';
const nul = v => (v === '' || v === undefined ? null : v);
const str = v => v ?? '';
const hm = t => (t ? t.slice(0, 5) : '');
const pad = n => String(n).padStart(2, '0');
// Timestamps as local "YYYY-MM-DDTHH:MM", the format the pages display
export const localStamp = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };

function must({ data, error }) { if (error) throw error; return data; }

/* ---------- Session and hub ---------- */

export async function whoAmI() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return null;
  const [hubs, admin] = await Promise.all([
    sb.from('hubs').select('*').eq('user_id', session.user.id),
    sb.rpc('is_admin')
  ]);
  return { user: session.user, hub: must(hubs)[0] || null, admin: must(admin) === true };
}

export const registerHub = (name, city, country) => sb.rpc('register_hub', { p_name: name, p_city: city, p_country: country }).then(must);

const hubOut = h => ({
  id: h.id, name: h.name, city: h.city, country: h.country, region: h.region, email: h.email,
  website: h.website, about: h.about, logo: h.logo, theme: h.theme, home: h.home_layout, memberCols: h.member_cols, status: h.status,
  deleteAfter: h.delete_after || null, google: h.google_email || '', timezone: h.timezone || '', cover: h.cover || '', lat: h.lat ?? null, lon: h.lon ?? null
});
export const saveHub = (id, patch) => {
  const map = { name: 'name', city: 'city', country: 'country', region: 'region', website: 'website', about: 'about', logo: 'logo', theme: 'theme', home: 'home_layout', memberCols: 'member_cols', notif: 'notify', timezone: 'timezone', cover: 'cover', lat: 'lat', lon: 'lon' };
  const row = {}; for (const [k, v] of Object.entries(patch)) if (map[k]) row[map[k]] = v;
  return sb.from('hubs').update(row).eq('id', id).then(must);
};

/* ---------- Loading everything for a hub ---------- */

const memberOut = m => ({
  id: m.id, name: m.name, role: m.role, status: m.status, email: m.email, phone: m.phone, location: m.location,
  focus: m.focus, notes: m.notes, birthday: str(m.birthday), joined: str(m.joined), toplink: m.toplink,
  alumniSince: str(m.alumni_since), autoAlumni: m.auto_alumni
});
const memberIn = (m, hubId) => ({
  id: m.id, hub_id: hubId, name: m.name, role: m.role, status: m.status, email: str(m.email), phone: str(m.phone),
  location: str(m.location), focus: str(m.focus), notes: str(m.notes), birthday: nul(m.birthday), joined: nul(m.joined),
  toplink: !!m.toplink, alumni_since: nul(m.alumniSince), auto_alumni: !!m.autoAlumni
});

// For a project lead (opts.lead), members come with names and emails only
export async function loadHub(hub, opts = {}) {
  const id = hub.id;
  const q = t => sb.from(t).select('*').eq('hub_id', id);
  const [members, projects, team, history, tasks, events, people, evHubs, folders, files, directory, evFiles, assignees, wins] = await Promise.all([
    opts.lead ? sb.rpc('lead_people').then(r => ({ ...r, data: (r.data || []).map(m => ({ role: 'Member', phone: '', location: '', focus: '', notes: '', birthday: null, joined: null, toplink: false, alumni_since: null, auto_alumni: false, ...m })) })) : q('members').order('name'), q('projects').order('created_at'), q('project_team'), q('project_history').order('id'),
    q('tasks').order('created_at'), q('events'), q('event_people'), q('event_hubs'),
    q('folders').order('position').order('created_at'), q('files').order('created_at', { ascending: false }),
    sb.rpc('hub_directory'),
    q('event_files').then(r => r.error ? { data: [], error: null } : r), // until the database has event files
    q('task_assignees').order('created_at').then(r => r.error ? { data: null, error: null } : r), // null until the database has it
    q('project_wins').order('date', { ascending: false }).order('created_at', { ascending: false }).then(r => r.error ? { data: null, error: null } : r) // null until the database has impact
  ].map(p => p.then(must)));
  // Who a task is assigned to: none (a general task), one or several
  const owners = t => assignees ? assignees.filter(a => a.task_id === t.id).map(a => a.member_id) : (t.owner_id ? [t.owner_id] : []);

  const dir = directory.filter(h => h.id !== id);
  return {
    hub: hubOut(hub),
    notif: hub.notify,
    members: members.map(memberOut),
    projects: projects.map(p => ({
      id: p.id, name: p.name, status: p.status, lead: str(p.lead_id), due: str(p.due), desc: p.description,
      team: team.filter(t => t.project_id === p.id).map(t => t.member_id),
      tasks: tasks.filter(t => t.project_id === p.id).map(t => ({ id: t.id, title: t.title, details: t.details, owners: owners(t), due: str(t.due), done: t.done })),
      wins: (wins || []).filter(w => w.project_id === p.id).map(w => ({ id: w.id, date: w.date, title: w.title, details: w.details, figures: w.figures || [] })),
      history: history.filter(h => h.project_id === p.id).map(h => ({ date: h.changed_on, ...(h.from_status ? { from: h.from_status } : {}), to: h.to_status }))
    })),
    events: events.map(e => {
      const ps = people.filter(x => x.event_id === e.id), hs = evHubs.filter(x => x.event_id === e.id);
      return {
        id: e.id, title: e.title, type: e.type, date: e.date, start: hm(e.start_time), end: hm(e.end_time),
        location: e.location, meet: e.meet_url, project: str(e.project_id), series: str(e.series_id),
        files: evFiles.filter(x => x.event_id === e.id).sort((a, b) => a.created_at.localeCompare(b.created_at)).map(x => x.file_id), extra: e.extra_guests, notes: e.notes, gid: str(e.google_event_id), xresp: e.extra_responses || {},
        guests: ps.filter(x => x.invited).map(x => x.member_id),
        resp: Object.fromEntries(ps.filter(x => x.invited).map(x => [x.member_id, x.response])),
        att: e.attendance_taken ? Object.fromEntries(ps.filter(x => x.attendance).map(x => [x.member_id, x.attendance])) : null,
        hubs: hs.map(x => x.guest_hub_id),
        hresp: Object.fromEntries(hs.map(x => [x.guest_hub_id, x.response]))
      };
    }),
    impactReady: wins !== null,
    folders: folderList(folders, files),
    hubDirectory: dir,
    convs: await loadConversations(id, dir),
    ...(opts.lead ? { money: null } : await loadMoney(id))
  };
}

/* ---------- Finances (only the hub's own account can read these; leads and admins can't) ---------- */
const moneyOut = e => ({ id: e.id, kind: e.kind, date: e.date, amount: Number(e.amount), category: e.category, desc: e.description,
  party: e.party, ref: e.reference, project: str(e.project_id), notes: e.notes, win: str(e.win_id),
  receipt: e.receipt_key ? { name: e.receipt_name, size: Number(e.receipt_size || 0), ok: e.receipt_ok } : null });
export async function loadMoney(hubId) {
  const [entries, settings, wins, budgets] = await Promise.all([
    sb.from('money_entries').select('*').eq('hub_id', hubId).order('date', { ascending: false }).order('created_at', { ascending: false }),
    sb.from('finance_settings').select('*').eq('hub_id', hubId).maybeSingle(),
    sb.from('money_entries').select('win_id').limit(0), // fails until the database links wins to income
    sb.from('finance_settings').select('budgets').limit(0) // fails until the database has budgets
  ]);
  if (entries.error) return { money: null }; // until the database has finances
  const st = settings.data;
  return { money: entries.data.map(moneyOut), moneyWins: !wins.error, moneyBudgets: !budgets.error,
    moneySet: st ? { currency: st.currency, yearStart: st.year_start, opening: st.opening_balance === null ? null : Number(st.opening_balance), openingDate: str(st.opening_date), categories: st.categories, dismissed: st.dismissed_wins || [], budgets: st.budgets || {}, quarterEmail: st.quarter_email ?? true } : null };
}
export const saveMoney = (e, hubId) => sb.from('money_entries').upsert({
  id: e.id, hub_id: hubId, kind: e.kind, date: e.date, amount: e.amount, category: e.category, description: e.desc,
  party: e.party || '', reference: e.ref || '', project_id: e.project || null, notes: e.notes || '', ...(e.win ? { win_id: e.win } : {})
}).select().single().then(must).then(moneyOut);
export async function saveMoneyMany(list, hubId) {
  for (let i = 0; i < list.length; i += 500) must(await sb.from('money_entries').insert(list.slice(i, i + 500).map(e => ({
    id: e.id, hub_id: hubId, kind: e.kind, date: e.date, amount: e.amount, category: e.category, description: e.desc,
    party: e.party || '', reference: e.ref || '', project_id: e.project || null, notes: e.notes || '' }))));
}
export const deleteMoney = id => trashDelete('money', [id], 'money_entries');
export const saveMoneySettings = (st, hubId) => sb.from('finance_settings').upsert({
  hub_id: hubId, currency: st.currency, year_start: st.yearStart, opening_balance: st.opening ?? null, opening_date: st.openingDate || null,
  categories: st.categories || null, updated_at: new Date().toISOString(), ...(st.dismissed ? { dismissed_wins: st.dismissed } : {}),
  ...(st.budgets ? { budgets: st.budgets, quarter_email: st.quarterEmail !== false } : {})
}).then(must);

export async function loadConversations(hubId, dir) {
  const [convs, msgs, reads] = await Promise.all([
    sb.from('conversations').select('*'),
    sb.from('messages').select('*').order('created_at'),
    hubId ? sb.from('conversation_reads').select('*').eq('hub_id', hubId) : Promise.resolve({ data: [] })
  ].map(p => p.then(must)));
  const hubName = id => dir.find(h => h.id === id)?.name || 'A hub that left';
  return convs
    .map(c => {
      const other = c.kind === 'direct' ? (c.hub_a === hubId ? c.hub_b : c.hub_a) : null;
      const read = reads.find(r => r.conversation_id === c.id)?.last_read_at;
      const list = msgs.filter(m => m.conversation_id === c.id);
      return {
        id: c.id, kind: c.kind, other, name: c.kind === 'channel' ? 'All hubs' : hubName(other),
        unread: list.filter(m => m.sender_hub_id !== hubId && (!read || m.created_at > read)).length,
        msgs: list.map(m => ({ from: m.from_admin ? 'Global admin' : m.sender_hub_id === hubId ? '__me__' : hubName(m.sender_hub_id), hub: m.sender_hub_id, text: m.body, at: localStamp(m.created_at) }))
      };
    })
    .sort((a, b) => (a.kind === 'channel' ? -1 : b.kind === 'channel' ? 1 : a.name.localeCompare(b.name)));
}

/* ---------- Writes ---------- */

export const upsertMembers = (list, hubId) => sb.from('members').upsert(list.map(m => memberIn(m, hubId))).then(must);
// Deleting keeps a copy in Recently deleted for 30 days, and returns its id (for Undo).
// Until the database has Recently deleted, it deletes outright and returns null.
async function trashDelete(kind, ids, table) {
  const { data, error } = await sb.rpc('trash_delete', { p_kind: kind, p_ids: ids });
  if (!error) return data;
  if (error.code !== 'PGRST202') throw error;
  console.warn('Recently deleted isn’t available, so this was deleted outright:', error.message);
  must(await sb.from(table).delete().in('id', ids));
  return null;
}
export const deleteMember = id => trashDelete('member', [id], 'members');
export async function loadTrash() {
  const { data, error } = await sb.from('trash').select('id, kind, label, deleted_at, deleted_by').order('deleted_at', { ascending: false }).limit(200);
  if (error) { console.warn('Recently deleted:', error); return { error: `${error.message}${error.code ? ` (${error.code})` : ''}` }; }
  return data;
}
export const restoreTrash = id => sb.rpc('trash_restore', { p_id: id }).then(must);
export const forgetTrash = id => sb.rpc('trash_forget', { p_id: id }).then(must);
export const ageOutMine = () => sb.rpc('age_out_my_members').then(must);

export async function saveProject(p, hubId) {
  must(await sb.from('projects').upsert({ id: p.id, hub_id: hubId, name: p.name, status: p.status, lead_id: nul(p.lead), due: nul(p.due), description: str(p.desc) }));
  const team = p.team.filter(Boolean);
  must(await sb.from('project_team').delete().eq('project_id', p.id).not('member_id', 'in', `(${team.join(',') || '00000000-0000-0000-0000-000000000000'})`));
  if (team.length) must(await sb.from('project_team').upsert(team.map(m => ({ project_id: p.id, member_id: m, hub_id: hubId })), { ignoreDuplicates: true }));
}
export const setProjectStatus = (id, status) => sb.from('projects').update({ status }).eq('id', id).then(must);
export const deleteProject = id => trashDelete('project', [id], 'projects');

export async function saveTask(t, projectId, hubId) {
  // owner_id keeps the first assignee, for older versions of the app
  must(await sb.from('tasks').upsert({
    id: t.id, hub_id: hubId, project_id: projectId, title: t.title, details: str(t.details), owner_id: nul(t.owners[0]), due: nul(t.due), done: !!t.done
  }));
  const gone = await sb.from('task_assignees').delete().eq('task_id', t.id).not('member_id', 'in', `(${t.owners.join(',') || '00000000-0000-0000-0000-000000000000'})`);
  if (gone.error && /task_assignees/.test(gone.error.message)) return; // the database doesn't have several assignees yet
  must(gone);
  if (t.owners.length) must(await sb.from('task_assignees').upsert(t.owners.map(m => ({ task_id: t.id, member_id: m, hub_id: hubId })), { onConflict: 'task_id,member_id', ignoreDuplicates: true }));
}
export const deleteTask = id => trashDelete('task', [id], 'tasks');
// Project impact: a win, with optional figures (people reached, money raised…)
export const saveWin = (w, projectId, hubId) => sb.from('project_wins').upsert({
  id: w.id, hub_id: hubId, project_id: projectId, date: w.date, title: w.title, details: str(w.details), figures: w.figures
}).then(must);
export const deleteWin = id => trashDelete('win', [id], 'project_wins');

export async function saveEvent(e, hubId) {
  must(await sb.from('events').upsert({
    id: e.id, hub_id: hubId, title: e.title, type: e.type, date: e.date, start_time: e.start, end_time: e.end,
    location: str(e.location), meet_url: str(e.meet), project_id: nul(e.project), extra_guests: str(e.extra), notes: str(e.notes),
    attendance_taken: e.att !== null,
    ...(e.series ? { series_id: e.series } : {})
  }));
  await saveEventPeople(e, hubId);
  const hubs = e.hubs || [];
  must(await sb.from('event_hubs').delete().eq('event_id', e.id).not('guest_hub_id', 'in', `(${hubs.join(',') || '00000000-0000-0000-0000-000000000000'})`));
  if (hubs.length) must(await sb.from('event_hubs').upsert(hubs.map(h => ({ event_id: e.id, hub_id: hubId, guest_hub_id: h, response: e.hresp?.[h] || 'none' }))));
}
// Everyone invited, plus walk-ins who have an attendance mark
export async function saveEventPeople(e, hubId) {
  const ids = [...new Set([...e.guests, ...Object.keys(e.att || {})])];
  must(await sb.from('event_people').delete().eq('event_id', e.id).not('member_id', 'in', `(${ids.join(',') || '00000000-0000-0000-0000-000000000000'})`));
  if (ids.length) must(await sb.from('event_people').upsert(ids.map(m => ({
    event_id: e.id, member_id: m, hub_id: hubId, invited: e.guests.includes(m), response: e.resp?.[m] || 'none', attendance: e.att?.[m] || null
  }))));
}
// Google Calendar and Gmail go through the server-side `google` function (supabase/functions/google)
export const google = (action, args) => callFunction('google', action, args, 'couldn’t reach Google');
// Folders with their finished files. A project's own folder has `project`; `open` means project leads can open it.
const folderList = (folders, files) => folders.map(f => ({
  id: f.id, name: f.name, project: f.project_id || '', open: !!f.leads_open,
  files: files.filter(x => x.folder_id === f.id && x.uploaded !== false).map(x => ({ id: x.id, name: x.name, size: Number(x.size), type: x.content_type || '', date: x.created_at.slice(0, 10), token: x.share_token || '' }))
}));
export async function loadFolders(hubId) {
  const [folders, files] = await Promise.all([
    sb.from('folders').select('*').eq('hub_id', hubId).order('position').order('created_at'),
    sb.from('files').select('*').eq('hub_id', hubId).order('created_at', { ascending: false })
  ].map(p => p.then(must)));
  return folderList(folders, files);
}
export const setFolderOpen = (id, open) => sb.from('folders').update({ leads_open: open }).eq('id', id).then(must);
/* ---------- Project leads ---------- */
export const leadInfo = () => sb.rpc('lead_info').then(must);
export const leadHub = id => sb.from('hubs').select('*').eq('id', id).single().then(must);
// File storage goes through the server-side `files` function (supabase/functions/files)
export const files = (action, args) => callFunction('files', action, args, 'couldn’t reach file storage');
async function callFunction(name, action, args = {}, fallback) {
  const { data, error } = await sb.functions.invoke(name, { body: { action, ...args } });
  if (error) {
    let msg = fallback;
    try { msg = (await error.context.json()).error || msg; } catch { /* not a JSON reply */ }
    throw new Error(msg);
  }
  return data;
}
// Guests' replies only, after they've been copied from Google Calendar
export async function loadReplies(hubId) {
  const [people, hubs, events] = await Promise.all([
    sb.from('event_people').select('event_id, member_id, response').eq('hub_id', hubId).eq('invited', true),
    sb.from('event_hubs').select('event_id, guest_hub_id, response').eq('hub_id', hubId),
    sb.from('events').select('id, extra_responses').eq('hub_id', hubId)
  ].map(p => p.then(must)));
  return { people, hubs, events };
}
// Which files are attached to an event (guests open them from the link in the invite)
export async function setEventFiles(eventId, fileIds, hubId) {
  must(await sb.from('event_files').delete().eq('event_id', eventId).not('file_id', 'in', `(${fileIds.join(',') || '00000000-0000-0000-0000-000000000000'})`));
  if (fileIds.length) must(await sb.from('event_files').upsert(fileIds.map(f => ({ event_id: eventId, file_id: f, hub_id: hubId })), { onConflict: 'event_id,file_id', ignoreDuplicates: true }));
}
export const deleteEvents = ids => trashDelete('event', ids, 'events');
export const deleteEvent = id => trashDelete('event', [id], 'events');

export const renameFolder = (id, name) => sb.from('folders').update({ name }).eq('id', id).then(must);
export const createFolder = (f, hubId, position) => sb.from('folders').insert({ id: f.id, hub_id: hubId, name: f.name, position }).then(must);
export const updateFile = (id, name, folder) => sb.from('files').update({ name, folder_id: folder }).eq('id', id).then(must);

export const startConversation = other => sb.rpc('start_conversation', { p_other: other }).then(must);
export const sendMessage = (conv, body, hubId, asAdmin) => sb.from('messages').insert(
  asAdmin ? { conversation_id: conv, body, from_admin: true, sender_hub_id: hubId || null } : { conversation_id: conv, body, sender_hub_id: hubId }
).then(must);
export const markRead = (conv, hubId) => sb.from('conversation_reads').upsert({ conversation_id: conv, hub_id: hubId, last_read_at: new Date().toISOString() }).then(must);
export const onNewMessage = cb => sb.channel('messages').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, cb).subscribe();

/* ---------- Global admin ---------- */

export async function loadAdmin() {
  const [pending, approved] = await Promise.all([
    sb.from('hubs').select('id,name,city,country,email,created_at').eq('status', 'pending').order('created_at'),
    sb.from('hubs').select('id', { count: 'exact', head: true }).eq('status', 'approved')
  ]);
  const [backups, problems, hubs] = await Promise.all([
    sb.from('backups').select('key, made_at, size').order('made_at', { ascending: false }),
    sb.from('error_reports').select('id, source, message, detail, page, version, browser, count, first_seen, last_seen, emailed, hubs(name)').order('last_seen', { ascending: false }).limit(100),
    sb.rpc('hub_directory') // approved hubs' names and countries, for the country and language counts
  ]);
  return { pending: must(pending).map(h => ({ ...h, date: h.created_at.slice(0, 10) })), approvedCount: approved.count ?? 0,
    backups: backups.error ? null : backups.data, problems: problems.error ? null : problems.data, adminHubs: hubs.error ? null : hubs.data };
}
export const reportError = r => sb.rpc('report_error', { p_source: 'app', p_message: r.message, p_detail: r.detail, p_page: r.page, p_version: r.version, p_browser: r.browser }).then(() => {}, () => {}); // sent now; a failed report is dropped
export const fixProblem = id => sb.from('error_reports').delete().eq('id', id).then(must);
export const reviewHub = (id, approve) => sb.rpc('review_hub', { p_hub: id, p_approve: approve }).then(must);
