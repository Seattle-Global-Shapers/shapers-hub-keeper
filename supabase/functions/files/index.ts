// Hubkeeper's file storage for the Documents page, in Cloudflare R2.
//
// The browser never gets the storage keys. It asks this function, with the hub's sign-in token,
// for a short-lived link to upload or open one file; the function checks the file belongs to the
// asking hub first. Files are stored under the hub's id, so hubs can't reach each other's files.
//
// Settings (Supabase > Edge Functions > Secrets): R2_ACCOUNT_ID, R2_ACCESS_KEY_ID,
// R2_SECRET_ACCESS_KEY, R2_BUCKET. Optional: HUB_QUOTA_MB (space per hub, default 1000).
// It also makes the nightly backup and sends error alerts: CRON_SECRET (same as the google function's),
// and BREVO_API_KEY for the alert emails. Optional: ALERT_EMAIL, ALERT_FROM.
// Deploy with "Verify JWT" off, like the google function: it checks sign-in itself.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { AwsClient } from 'npm:aws4fetch@1.0.20';

const env = (k: string) => Deno.env.get(k) ?? '';
const MAX_FILE = 50 * 1024 * 1024; // 50 MB per file
const QUOTA = (Number(env('HUB_QUOTA_MB')) || 1000) * 1024 * 1024;
const ENDPOINT = env('R2_ENDPOINT') || `https://${env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com`; // overridable for local tests
const BUCKET = env('R2_BUCKET');
const r2 = new AwsClient({ accessKeyId: env('R2_ACCESS_KEY_ID'), secretAccessKey: env('R2_SECRET_ACCESS_KEY'), service: 's3', region: 'auto' });
const objectUrl = (key: string) => `${ENDPOINT}/${BUCKET}/${key.split('/').map(encodeURIComponent).join('/')}`;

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
const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;

// A hub account, or a project lead (who can open some folders and add files only to their projects' folders)
type Hub = { id: string; user: string; lead?: { read: string[]; write: string[] } };
type FileRow = { id: string; hub_id: string; folder_id: string; name: string; size: number; storage_key: string; content_type: string; uploaded: boolean; created_at: string; share_token?: string };

// A link that works for a few minutes, signed with the storage keys
async function signed(method: string, key: string, seconds: number, query: Record<string, string> = {}) {
  const u = new URL(objectUrl(key));
  u.searchParams.set('X-Amz-Expires', String(seconds));
  for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
  return (await r2.sign(u.toString(), { method, aws: { signQuery: true } })).url;
}
const removeObject = (key: string) => r2.fetch(objectUrl(key), { method: 'DELETE' });

async function ownFile(hub: Hub, id: string, write = true): Promise<FileRow> {
  const f = must(await db.from('files').select('*').eq('id', id).eq('hub_id', hub.id).maybeSingle()) as FileRow | null;
  if (!f || !f.storage_key?.startsWith(hub.id + '/')) throw new Problem('That file wasn’t found.', 404);
  if (hub.lead && !(write ? hub.lead.write : hub.lead.read).includes(f.folder_id)) throw new Problem(write ? 'Project leads can only change files in their project’s folder.' : 'That file wasn’t found.', write ? 403 : 404);
  return f;
}

// Uploads that were started more than a day ago but never finished
async function clearUnfinished(hub: Hub) {
  const old = must(await db.from('files').select('id, storage_key').eq('hub_id', hub.id).eq('uploaded', false)
    .lt('created_at', new Date(Date.now() - 86400000).toISOString())) as FileRow[];
  for (const f of old) { await removeObject(f.storage_key).catch(() => {}); await db.from('files').delete().eq('id', f.id); }
}

async function startUpload(hub: Hub, folderId: string, name: string, size: number, type: string) {
  name = String(name).replace(/[\u0000-\u001f\/\\]+/g, ' ').trim().slice(0, 255);
  if (!name) throw new Problem('That file has no name.');
  if (!(size > 0)) throw new Problem(`“${name}” is empty.`);
  if (size > MAX_FILE) throw new Problem(`“${name}” is ${mb(size)}. Files can be up to ${mb(MAX_FILE)}.`);
  const folder = must(await db.from('folders').select('id').eq('id', folderId).eq('hub_id', hub.id).maybeSingle());
  if (!folder) throw new Problem('That folder wasn’t found.', 404);
  if (hub.lead && !hub.lead.write.includes(folderId)) throw new Problem('Project leads can only add files to their project’s folder.', 403);
  await clearUnfinished(hub);
  const used = await spaceUsed(hub);
  if (used + size > QUOTA) throw new Problem(`Your hub has used ${mb(used)} of its ${mb(QUOTA)}. Delete some files to make room.`, 413);

  const id = crypto.randomUUID(), key = `${hub.id}/${id}`;
  const contentType = /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type.slice(0, 200) : 'application/octet-stream';
  must(await db.from('files').insert({ id, hub_id: hub.id, folder_id: folderId, name, size, storage_key: key, content_type: contentType, uploaded: false }));
  return { id, url: await signed('PUT', key, 900) };
}

// Documents and receipts together
async function spaceUsed(hub: Hub) {
  const files = must(await db.from('files').select('size').eq('hub_id', hub.id)) as { size: number }[];
  const receipts = await db.from('money_entries').select('receipt_size').eq('hub_id', hub.id).not('receipt_key', 'is', null);
  return files.reduce((a, f) => a + Number(f.size), 0) + (receipts.error ? 0 : (receipts.data as { receipt_size: number }[]).reduce((a, r) => a + Number(r.receipt_size || 0), 0));
}

/* ---------- Receipts on Finances entries ----------
   Only the hub's own account: project leads never reach finances. Stored under the hub's id, like files. */
type Entry = { id: string; hub_id: string; receipt_key: string | null; receipt_name: string | null; receipt_type: string | null; receipt_ok: boolean };
async function ownEntry(hub: Hub, id: string): Promise<Entry> {
  if (hub.lead) throw new Problem('Only the hub’s leadership can see finances.', 403);
  const e = must(await db.from('money_entries').select('id, hub_id, receipt_key, receipt_name, receipt_type, receipt_ok').eq('id', id).eq('hub_id', hub.id).maybeSingle()) as Entry | null;
  if (!e) throw new Problem('That entry wasn’t found.', 404);
  return e;
}
async function startReceipt(hub: Hub, entryId: string, name: string, size: number, type: string) {
  const e = await ownEntry(hub, entryId);
  name = String(name).replace(/[\u0000-\u001f\/\\]+/g, ' ').trim().slice(0, 255);
  if (!name) throw new Problem('That file has no name.');
  if (!(size > 0)) throw new Problem(`“${name}” is empty.`);
  if (size > MAX_FILE) throw new Problem(`“${name}” is ${mb(size)}. Receipts can be up to ${mb(MAX_FILE)}.`);
  const used = await spaceUsed(hub);
  if (used + size > QUOTA) throw new Problem(`Your hub has used ${mb(used)} of its ${mb(QUOTA)}. Delete some files to make room.`, 413);
  // Replacing a receipt: the old one goes
  if (e.receipt_key?.startsWith(hub.id + '/')) await removeObject(e.receipt_key).catch(() => {});
  const key = `${hub.id}/receipts/${crypto.randomUUID()}`;
  const contentType = /^[\w.+-]+\/[\w.+-]+$/.test(type) ? type.slice(0, 200) : 'application/octet-stream';
  must(await db.from('money_entries').update({ receipt_key: key, receipt_name: name, receipt_size: size, receipt_type: contentType, receipt_ok: false }).eq('id', e.id).eq('hub_id', hub.id));
  return { url: await signed('PUT', key, 900) };
}
async function finishReceipt(hub: Hub, entryId: string) {
  const e = await ownEntry(hub, entryId);
  if (!e.receipt_key?.startsWith(hub.id + '/')) throw new Problem('That receipt wasn’t found.', 404);
  const head = await r2.fetch(objectUrl(e.receipt_key), { method: 'HEAD' });
  if (!head.ok) throw new Problem(`“${e.receipt_name}” didn’t finish uploading. Please try again.`, 409);
  const size = Number(head.headers.get('content-length')) || 0;
  if (size > MAX_FILE) { await removeObject(e.receipt_key); await clearReceipt(hub, e.id); throw new Problem(`“${e.receipt_name}” is too large.`, 413); }
  must(await db.from('money_entries').update({ receipt_ok: true, ...(size ? { receipt_size: size } : {}) }).eq('id', e.id).eq('hub_id', hub.id));
  return { receipt: { name: e.receipt_name, size } };
}
async function openReceipt(hub: Hub, entryId: string, download: boolean) {
  const e = await ownEntry(hub, entryId);
  if (!e.receipt_key?.startsWith(hub.id + '/') || !e.receipt_name) throw new Problem('That receipt wasn’t found.', 404);
  if (!e.receipt_ok) throw new Problem('That receipt didn’t finish uploading. Attach it again.', 409);
  return { url: await fileLink({ name: e.receipt_name, storage_key: e.receipt_key, content_type: e.receipt_type }, download) };
}
const clearReceipt = (hub: Hub, id: string) => db.from('money_entries').update({ receipt_key: null, receipt_name: null, receipt_size: null, receipt_type: null, receipt_ok: false }).eq('id', id).eq('hub_id', hub.id).then(must);
async function removeReceipt(hub: Hub, entryId: string) {
  const e = await ownEntry(hub, entryId);
  if (e.receipt_key?.startsWith(hub.id + '/')) {
    const r = await removeObject(e.receipt_key);
    if (!r.ok && r.status !== 404) throw new Problem('The receipt couldn’t be removed. Try again.', 502);
  }
  await clearReceipt(hub, e.id);
  return {};
}

// The browser says it's done: check the file really arrived, and record its real size
async function finishUpload(hub: Hub, id: string) {
  const f = await ownFile(hub, id);
  const head = await r2.fetch(objectUrl(f.storage_key), { method: 'HEAD' });
  if (!head.ok) throw new Problem(`“${f.name}” didn’t finish uploading. Please try again.`, 409);
  const size = Number(head.headers.get('content-length')) || f.size;
  if (size > MAX_FILE) { await removeObject(f.storage_key); await db.from('files').delete().eq('id', id); throw new Problem(`“${f.name}” is too large.`, 413); }
  const row = must(await db.from('files').update({ uploaded: true, size }).eq('id', id).select().single()) as FileRow;
  return { file: { id: row.id, folder: row.folder_id, name: row.name, size: Number(row.size), type: row.content_type, date: row.created_at.slice(0, 10), token: row.share_token || '' } };
}

async function openFile(hub: Hub, id: string, download: boolean) {
  const f = await ownFile(hub, id, false);
  if (!f.uploaded) throw new Problem('That file is still uploading.', 409);
  // A plain-letters copy of the name for old browsers, and the exact name encoded as the standard asks (RFC 5987)
  return { url: await fileLink(f, download) };
}
// A short-lived link to the file itself, named as the hub named it
async function fileLink(f: { name: string; storage_key: string; content_type: string | null }, download: boolean) {
  const ascii = f.name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2010-\u2015]/g, '-').replace(/[^\x20-\x7e]|["\\%]/g, '_');
  const exact = encodeURIComponent(f.name).replace(/['()*!]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
  return await signed('GET', f.storage_key, 300, {
    'response-content-disposition': `${download ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${exact}`,
    'response-content-type': f.content_type || 'application/octet-stream'
  });
}

// A file attached to an event, opened from the link in the invite (no sign-in needed).
// The link works only while the file is attached to at least one event.
async function sharedFile(token: string, download: boolean) {
  const gone = new Problem('This file isn’t shared any more. Ask the hub for a new link.', 404);
  if (!/^[0-9a-f]{64}$/.test(token)) throw gone;
  const f = must(await db.from('files').select('id, name, storage_key, content_type, uploaded').eq('share_token', token).maybeSingle()) as any;
  if (!f || !f.uploaded) throw gone;
  const used = must(await db.from('event_files').select('event_id').eq('file_id', f.id).limit(1)) as any[];
  if (!used.length) throw gone;
  return { name: f.name, url: await fileLink(f, download) };
}

// Deleting goes to Recently deleted: the stored file stays for 30 days, so it can be brought back.
// The nightly run removes it from storage after that.
async function toTrash(hub: Hub, kind: string, id: string): Promise<string | null> {
  const { data, error } = await db.rpc('trash_delete', { p_kind: kind, p_ids: [id], p_hub: hub.id, p_by: hub.user });
  if (!error) return data as string | null;
  if (error.code !== 'PGRST202') throw error;
  return 'unavailable'; // the database update for Recently deleted hasn't been run yet
}

async function deleteFile(hub: Hub, id: string) {
  const f = await ownFile(hub, id);
  const trash = await toTrash(hub, 'file', id);
  if (trash !== 'unavailable') return { trash };
  const r = await removeObject(f.storage_key);
  if (!r.ok && r.status !== 404) throw new Problem('The file couldn’t be deleted. Try again.', 502);
  must(await db.from('files').delete().eq('id', id));
  return {};
}

// A folder and everything in it
async function deleteFolder(hub: Hub, folderId: string) {
  if (hub.lead) throw new Problem('Only the hub’s leadership can delete folders.', 403);
  const folder = must(await db.from('folders').select('id, project_id').eq('id', folderId).eq('hub_id', hub.id).maybeSingle()) as { id: string; project_id: string | null } | null;
  if (!folder) throw new Problem('That folder wasn’t found.', 404);
  if (folder.project_id) throw new Problem('This is a project’s own folder, so it stays while the project exists. Delete the project first, or keep the folder.', 409);
  const files = must(await db.from('files').select('id, storage_key').eq('folder_id', folderId).eq('hub_id', hub.id)) as FileRow[];
  const trash = await toTrash(hub, 'folder', folderId);
  if (trash !== 'unavailable') return { deleted: files.length, trash };
  for (const f of files) {
    if (!f.storage_key?.startsWith(hub.id + '/')) continue;
    const r = await removeObject(f.storage_key);
    if (!r.ok && r.status !== 404) throw new Problem('Some files couldn’t be deleted. Try again.', 502);
    must(await db.from('files').delete().eq('id', f.id));
  }
  must(await db.from('folders').delete().eq('id', folderId).eq('hub_id', hub.id));
  return { deleted: files.length };
}

async function callerHub(req: Request): Promise<Hub> {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data, error } = jwt ? await db.auth.getUser(jwt) : { data: null, error: true };
  if (error || !data?.user) throw new Problem('Please sign in again.', 401);
  const hub = must(await db.from('hubs').select('id').eq('user_id', data.user.id).eq('status', 'approved').maybeSingle()) as Hub | null;
  if (hub) return { ...hub, user: data.user.id };
  // Not a hub account: maybe a project lead. Ask the database as them, so its own rules decide.
  const asUser = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY') || serverKey(), { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const info = must(await asUser.rpc('lead_info')) as { hub_id?: string } | null;
  if (!info?.hub_id) throw new Problem('Only approved hubs and project leads can store files.', 403);
  const [write, read] = await Promise.all([true, false].map(w => asUser.rpc('lead_folder_ids', { p_write: w }).then(must))) as string[][];
  return { id: info.hub_id, user: data.user.id, lead: { write: write.map(String), read: read.map(String) } };
}

/* ---------- Nightly: clear old deleted files, and back up the database ---------- */
const KEEP_DAILY = 14, KEEP_MONTHLY = 12;

// Stored files whose 30 days in Recently deleted are up
async function purgeStorage() {
  const keys = must(await db.from('storage_purge').select('storage_key').limit(1000)) as { storage_key: string }[];
  let removed = 0;
  for (const { storage_key } of keys) {
    const r = await removeObject(storage_key);
    if (r.ok || r.status === 404) { must(await db.from('storage_purge').delete().eq('storage_key', storage_key)); removed++; }
  }
  return removed;
}

// The whole database, compressed, into the private bucket under backups/. Keeps the last 14 days,
// and the first backup of each month for a year.
async function backup() {
  const dump = must(await db.rpc('backup_dump')) as Record<string, unknown>;
  const gz = new Uint8Array(await new Response(new Blob([JSON.stringify(dump)]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
  const now = new Date(), key = `backups/${now.toISOString().replace(/:/g, '-')}.json.gz`; // e.g. backups/2027-01-05T02-40-00.123Z.json.gz
  const r = await r2.fetch(objectUrl(key), { method: 'PUT', body: gz, headers: { 'content-type': 'application/gzip' } });
  if (!r.ok) throw new Problem(`The backup couldn’t be stored (${r.status}).`, 502);
  const counts = Object.fromEntries(Object.entries(dump).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, (v as unknown[]).length]));
  must(await db.from('backups').insert({ key, made_at: now.toISOString(), size: gz.length, counts }));

  const all = must(await db.from('backups').select('key, made_at').order('made_at', { ascending: false })) as { key: string; made_at: string }[];
  const keep = new Set<string>(), firstOfMonth = new Map<string, string>();
  for (const b of all) {
    if (Date.now() - Date.parse(b.made_at) < KEEP_DAILY * 86400000) keep.add(b.key);
    firstOfMonth.set(b.made_at.slice(0, 7), b.key); // newest first, so the last one set is the month's earliest
  }
  [...firstOfMonth.entries()].sort().reverse().slice(0, KEEP_MONTHLY).forEach(([, k]) => keep.add(k));
  for (const b of all.filter(b => !keep.has(b.key))) {
    const d = await removeObject(b.key);
    if (d.ok || d.status === 404) must(await db.from('backups').delete().eq('key', b.key));
  }
  return { key, size: gz.length, counts };
}

/* ---------- Error alerts: email the global admins about new problems ----------
   Sent through Brevo's email API (BREVO_API_KEY, a Brevo API key), from no-reply@hubkeeper.org
   (ALERT_FROM to change it), to every global admin (ALERT_EMAIL to send somewhere else instead).
   Each problem is emailed once; repeats only add to its count on the Global admin page. */
async function sendEmail(to: string[], subject: string, text: string) {
  const r = await fetch(env('BREVO_API_URL') || 'https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': env('BREVO_API_KEY'), 'content-type': 'application/json', accept: 'application/json' },
    body: JSON.stringify({ sender: { name: 'Hubkeeper', email: env('ALERT_FROM') || 'no-reply@hubkeeper.org' }, to: to.map(email => ({ email })), subject, textContent: text })
  });
  if (!r.ok) throw new Problem(`Brevo didn’t send the email (${r.status} ${(await r.text()).slice(0, 200)})`, 502);
}
/* At the start of each quarter of a hub's financial year (its first day, UTC): a short email to the hub's
   login address with last quarter's totals and expenses missing a receipt. Only hubs that use Finances,
   and not if they turned it off in Finance settings. quarter_sent stops a second copy the same quarter. */
async function quarterEmails(now = new Date()) {
  if (now.getUTCDate() !== 1 || !env('BREVO_API_KEY')) return { sent: 0 };
  const settings = await db.from('finance_settings').select('hub_id, currency, year_start, quarter_email, quarter_sent');
  if (settings.error) return { sent: 0, skipped: 'the database doesn’t have quarterly emails yet' };
  const using = must(await db.from('money_entries').select('hub_id')) as any[];
  const hubIds = [...new Set(using.map(e => e.hub_id))];
  if (!hubIds.length) return { sent: 0 };
  const hubs = must(await db.from('hubs').select('id, name, email, status').in('id', hubIds)) as any[];
  const y = now.getUTCFullYear(), m = now.getUTCMonth(); // 0-11
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  let sent = 0, failed = 0;
  for (const hub of hubs) {
    const st = (settings.data as any[]).find(x => x.hub_id === hub.id);
    if (hub.status !== 'approved' || st?.quarter_email === false || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(hub.email || ''))) continue;
    if (((m - ((st?.year_start || 1) - 1)) % 3 + 3) % 3 !== 0) continue; // not the start of one of this hub's quarters
    const from = iso(new Date(Date.UTC(y, m - 3, 1))), to = iso(new Date(Date.UTC(y, m, 0)));
    const label = `${from}..${to}`;
    if (st?.quarter_sent === label) continue;
    const es = must(await db.from('money_entries').select('kind, amount, receipt_key, receipt_ok').eq('hub_id', hub.id).gte('date', from).lte('date', to)) as any[];
    const sum = (k: string) => es.filter(e => e.kind === k).reduce((a, e) => a + Math.round(Number(e.amount) * 100), 0) / 100;
    const cur = st?.currency, cash = (n: number) => { try { if (cur) return n.toLocaleString('en-US', { style: 'currency', currency: cur }); } catch { /* unknown currency */ }
      return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
    const inc = es.filter(e => e.kind === 'in'), out = es.filter(e => e.kind === 'out'), noRec = out.filter(e => !(e.receipt_key && e.receipt_ok)).length;
    const month = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
    const period = `${month(from)}${from.slice(0, 4) === to.slice(0, 4) ? '' : ' ' + from.slice(0, 4)} to ${month(to)} ${to.slice(0, 4)}`, net = sum('in') - sum('out');
    const site = (env('SITE_URL') || 'https://hubkeeper.org').replace(/\/$/, '');
    const text = `Hello ${hub.name} team,\n\nA new quarter has started. Here’s how ${period} looks in Hubkeeper’s Finances:\n\n` +
      `  Income: ${cash(sum('in'))} (${inc.length} entr${inc.length === 1 ? 'y' : 'ies'})\n  Expenses: ${cash(sum('out'))} (${out.length} entr${out.length === 1 ? 'y' : 'ies'})\n  ${net < 0 ? 'Deficit' : 'Surplus'}: ${cash(net)}\n` +
      (noRec ? `\n${noRec} expense${noRec === 1 ? ' doesn’t' : 's don’t'} have a receipt attached yet.\n` : '') +
      `\nNow is a good time to add anything that’s missing (donations, fees, receipts) while it’s fresh: ${site}/#money\n\n` +
      `You can turn this email off in Finances > Settings.\nHubkeeper`;
    try {
      await sendEmail([hub.email], `${hub.name}: your finances for ${period}`, text); sent++;
      if (st) must(await db.from('finance_settings').update({ quarter_sent: label }).eq('hub_id', hub.id));
    } catch (err) { console.error('quarter email', hub.id, err); failed++; }
  }
  return { sent, failed };
}
const SOURCE_NAME: Record<string, string> = { app: 'In the app', google: 'Google Calendar and Gmail', files: 'File storage and backups' };
async function alerts() {
  const fresh = must(await db.from('error_reports').select('id, source, message, page, version, browser, count, first_seen, hubs(name)')
    .eq('emailed', false).order('first_seen')) as any[];
  if (!fresh.length) return { sent: 0 };
  if (!env('BREVO_API_KEY')) return { sent: 0, skipped: 'BREVO_API_KEY isn’t set' };
  const to = env('ALERT_EMAIL') ? env('ALERT_EMAIL').split(',').map(x => x.trim()).filter(Boolean)
    : (must(await db.rpc('admin_emails')) as string[]);
  if (!to.length) return { sent: 0, skipped: 'no global admins' };
  const n = fresh.length, list = fresh.slice(0, 20).map((p, i) => [
    `${i + 1}. ${p.message}`,
    `   ${SOURCE_NAME[p.source] || p.source}${p.page ? ` · ${p.source === 'app' ? 'page' : 'action'}: ${p.page}` : ''}${p.hubs?.name ? ` · ${p.hubs.name}` : ''}`,
    `   ${p.count} time${p.count === 1 ? '' : 's'} since ${new Date(p.first_seen).toUTCString()}${p.browser ? ` · ${p.browser.slice(0, 80)}` : ''}`
  ].join('\n')).join('\n\n');
  const text = `Hubkeeper ran into ${n === 1 ? 'a new problem' : `${n} new problems`}:\n\n${list}${n > 20 ? `\n\n…and ${n - 20} more.` : ''}\n\n` +
    `See them all, copy the details or mark them fixed on the Global admin page: https://hubkeeper.org/#admin\n\n` +
    `You get one email per new problem. Repeats are counted on the Global admin page, not emailed again.`;
  await sendEmail(to, `Hubkeeper: ${n === 1 ? 'a new problem' : `${n} new problems`}`, text);
  must(await db.from('error_reports').update({ emailed: true }).in('id', fresh.map(p => p.id)));
  return { sent: n, to: to.length };
}

// Brevo keys expire after 90 days without use, and alerts only go out when something breaks. So each
// night, look at yesterday's email numbers (harmless), which keeps the key in use and checks it still works.
async function brevoCheck() {
  if (!env('BREVO_API_KEY')) return 'no key';
  const base = (env('BREVO_API_URL') || 'https://api.brevo.com/v3/smtp/email').replace(/\/smtp\/email$/, '');
  const r = await fetch(`${base}/smtp/statistics/aggregatedReport?days=1`, { headers: { 'api-key': env('BREVO_API_KEY'), accept: 'application/json' } });
  if (r.ok) return 'ok';
  if (r.status === 401 || r.status === 403) await reportError(new Error(`Brevo rejected the BREVO_API_KEY (${r.status}), so error alerts can’t be emailed. Make a new key in Brevo (Transactional email: All) and replace the secret in Supabase.`), 'nightly');
  return `Brevo answered ${r.status}`;
}

/* ---------- Deleting accounts ----------
   A hub is deleted 7 days after it asks, so a mistake (or someone misusing the shared login) can be undone:
   the hub sees a banner with "Keep the hub", and gets an email. Only hub accounts (the hub's shared email)
   can delete anything: project leads can't delete their accounts themselves. */
const DELETE_DAYS = 7;
async function signedInUser(req: Request) {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data, error } = jwt ? await db.auth.getUser(jwt) : { data: null, error: true };
  if (error || !data?.user) throw new Problem('Please sign in again.', 401);
  return data.user;
}
async function onlyAdmin(userId: string) {
  const admins = must(await db.from('admins').select('user_id')) as { user_id: string }[];
  return admins.length === 1 && admins[0].user_id === userId;
}
const longDate = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

async function scheduleDeletion(req: Request, typedName: string) {
  const user = await signedInUser(req);
  const hub = must(await db.from('hubs').select('id, name').eq('user_id', user.id).eq('status', 'approved').maybeSingle()) as { id: string; name: string } | null;
  if (!hub) throw new Problem('Only the hub’s own account can delete the hub.', 403);
  if (String(typedName || '').trim().toLowerCase() !== hub.name.trim().toLowerCase()) throw new Problem(`Type the hub’s name exactly (${hub.name}) to confirm.`);
  if (await onlyAdmin(user.id)) throw new Problem('This account is Hubkeeper’s only global admin, so it can’t be deleted. Make someone else a global admin first.', 409);
  const when = new Date(Date.now() + DELETE_DAYS * 86400000);
  must(await db.from('hubs').update({ delete_after: when.toISOString() }).eq('id', hub.id));
  let emailed = false;
  if (env('BREVO_API_KEY') && user.email) {
    await sendEmail([user.email], `${hub.name} will be deleted on Hubkeeper on ${longDate(when)}`,
      `Someone signed in to ${hub.name}’s Hubkeeper account asked to delete the hub.\n\n` +
      `On ${longDate(when)}, the hub and everything in it will be deleted for good: members, attendance, projects, tasks, events, documents and stored files, messages, and the Google connection. This can’t be undone after that date.\n\n` +
      `Changed your mind, or didn’t ask for this? Sign in at https://hubkeeper.org/#account and choose “Keep the hub”. If you didn’t ask for it, change the hub’s password too.\n\n` +
      `Before then, you can download the hub’s information as a spreadsheet from the Account page.`).then(() => emailed = true, e => reportError(e, 'scheduleDeletion'));
  }
  return { delete_after: when.toISOString(), emailed };
}
async function cancelDeletion(req: Request) {
  const user = await signedInUser(req);
  must(await db.from('hubs').update({ delete_after: null }).eq('user_id', user.id));
  return { ok: true };
}
// A hub email whose request to register is waiting or was declined (the request goes with it)
async function deleteAccount(req: Request) {
  const user = await signedInUser(req);
  const hub = must(await db.from('hubs').select('id, status').eq('user_id', user.id).maybeSingle()) as { status: string } | null;
  if (hub?.status === 'approved') throw new Problem('This is a hub’s account. Use “Delete this hub” on the Account page instead.', 409);
  if (!hub) throw new Problem('Only a hub’s own account can be deleted here. Project leads: ask your hub, or email seattleshapers@gmail.com.', 403);
  if (must(await db.from('admins').select('user_id').eq('user_id', user.id).maybeSingle())) throw new Problem('Global admins’ accounts can’t be deleted here. Ask another global admin to remove you first.', 409);
  must(await db.auth.admin.deleteUser(user.id));
  return { ok: true };
}

// Every stored object under the hub's folder in storage
async function hubObjects(hubId: string) {
  const keys: string[] = []; let token = '';
  do {
    const u = new URL(`${ENDPOINT}/${BUCKET}`);
    u.searchParams.set('list-type', '2'); u.searchParams.set('prefix', `${hubId}/`);
    if (token) u.searchParams.set('continuation-token', token);
    const r = await r2.fetch(u.toString());
    if (!r.ok) throw new Error(`Storage didn’t list the hub’s files (${r.status})`);
    const xml = await r.text();
    for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) keys.push(m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'"));
    token = /<IsTruncated>true<\/IsTruncated>/.test(xml) ? (xml.match(/<NextContinuationToken>([^<]+)</) || [])[1] || '' : '';
  } while (token);
  return keys;
}
// Hubs whose 7 days are up: stored files first (so nothing is left behind if a later step fails and
// it's tried again the next night), then the Google connection, then the sign-in, which takes the hub
// and every record of it with it. Backups age out over the following months and are never restored for it.
async function deleteDueHubs() {
  const due = must(await db.from('hubs').select('id, name, user_id').lt('delete_after', new Date().toISOString())) as { id: string; name: string; user_id: string }[];
  const done: string[] = [];
  for (const h of due) {
    try {
      for (const key of await hubObjects(h.id)) {
        const r = await removeObject(key);
        if (!r.ok && r.status !== 404) throw new Error(`Storage didn’t delete a file (${r.status})`);
      }
      must(await db.from('storage_purge').delete().like('storage_key', `${h.id}/%`));
      const link = must(await db.from('google_links').select('refresh_token').eq('hub_id', h.id).maybeSingle()) as { refresh_token?: string } | null;
      if (link?.refresh_token) await fetch(`${env('GOOGLE_OAUTH_URL') || 'https://oauth2.googleapis.com'}/revoke?token=${encodeURIComponent(link.refresh_token)}`, { method: 'POST' }).catch(() => {});
      must(await db.auth.admin.deleteUser(h.user_id));
      done.push(h.id);
    } catch (e) { await reportError(e, 'deleteHub'); }
  }
  return done.length;
}

/* ---------- Global admins: back up now, and bring back a hub's missing records ---------- */
async function callerAdmin(req: Request) {
  const jwt = (req.headers.get('Authorization') || '').replace(/^Bearer\s+/i, '');
  const { data, error } = jwt ? await db.auth.getUser(jwt) : { data: null, error: true };
  if (error || !data?.user) throw new Problem('Please sign in again.', 401);
  const a = must(await db.from('admins').select('user_id').eq('user_id', data.user.id).maybeSingle());
  if (!a) throw new Problem('Only global admins can do that.', 403);
}

// Adds back whatever the hub had in that backup and is missing now. Nothing is overwritten, and the
// admin never sees the records: only how many came back. Files come back only if still in storage.
async function restoreHub(hubId: string, key: string) {
  const b = must(await db.from('backups').select('key').eq('key', key).maybeSingle());
  if (!b) throw new Problem('That backup wasn’t found.', 404);
  const r = await r2.fetch(objectUrl(key));
  if (!r.ok) throw new Problem('That backup couldn’t be read from storage.', 502);
  const dump = JSON.parse(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).text());
  const files: FileRow[] = (dump.files || []).filter((f: FileRow) => f.hub_id === hubId);
  const have = new Set((must(await db.from('files').select('id').eq('hub_id', hubId)) as { id: string }[]).map(f => f.id));
  const stored: FileRow[] = [];
  for (const f of files) {
    if (have.has(f.id)) { stored.push(f); continue; }
    const h = await r2.fetch(objectUrl(f.storage_key), { method: 'HEAD' });
    if (h.ok) stored.push(f);
  }
  const res = must(await db.rpc('restore_hub', { p_hub: hubId, p_data: { ...dump, files: stored } })) as { added: Record<string, number>; skipped: number };
  return { ...res, filesGone: files.length - stored.length };
}

// Problems on our side (not the person's: a wrong file, no permission...) go to the Global admin page,
// and the admins get an email about new ones
async function reportError(err: unknown, action: string) {
  const e = err as { message?: string; stack?: string; code?: string; details?: string };
  const noValues = (t: string) => t.replace(/Failing row contains .*$/gm, 'Failing row contains (values left out).').replace(/Key \(([^)]*)\)=\([^)]*\)/g, 'Key ($1)=(…)');
  const message = noValues(e?.message || String(err));
  const detail = noValues(e?.stack || [e?.code, e?.details].filter(Boolean).join(' · ') || JSON.stringify(err));
  try { await db.rpc('report_error', { p_source: 'files', p_message: message, p_detail: detail, p_page: action, p_version: '', p_browser: '' }); } catch { /* never let reporting break the reply */ }
}

Deno.serve(async req => {
  let action = '';
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  // For an uptime monitor: GET …/functions/v1/files?health answers "ok" when this function and the
  // database both respond, and reveals nothing else. No key needed.
  if ((req.method === 'GET' || req.method === 'HEAD') && new URL(req.url).searchParams.has('health')) {
    const r = await db.from('hubs').select('id', { count: 'exact', head: true });
    return new Response(r.error ? 'down' : 'ok', { status: r.error ? 503 : 200, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' } });
  }
  if (req.method !== 'POST') return reply({ error: 'Not found' }, 404);
  try {
    if (!BUCKET || !env('R2_ACCESS_KEY_ID')) throw new Problem('File storage isn’t set up yet.', 503);
    const body = await req.json().catch(() => ({}));
    action = String(body.action || '');
    if (body.action === 'shared') return reply(await sharedFile(String(body.token || ''), Boolean(body.download)));
    if (body.action === 'nightly') {
      const cron = req.headers.get('x-hubkeeper-cron');
      if (!env('CRON_SECRET') || cron !== env('CRON_SECRET')) throw new Problem('Not allowed.', 403);
      const deletedHubs = await deleteDueHubs();
      const purged = await purgeStorage(), brevo = await brevoCheck().catch(e => String(e?.message || e));
      const quarter = await quarterEmails(body.now ? new Date(body.now) : undefined).catch(e => ({ error: String(e?.message || e) }));
      return reply({ deletedHubs, purged, brevo, quarter, backup: await backup() });
    }
    if (body.action === 'scheduleDeletion') return reply(await scheduleDeletion(req, body.name));
    if (body.action === 'cancelDeletion') return reply(await cancelDeletion(req));
    if (body.action === 'deleteAccount') return reply(await deleteAccount(req));
    if (body.action === 'alerts') {
      const cron = req.headers.get('x-hubkeeper-cron');
      if (!env('CRON_SECRET') || cron !== env('CRON_SECRET')) throw new Problem('Not allowed.', 403);
      return reply(await alerts());
    }
    if (body.action === 'backupNow') { await callerAdmin(req); const b = await backup(); return reply({ size: b.size }); }
    if (body.action === 'restoreHub') { await callerAdmin(req); return reply(await restoreHub(String(body.hubId), String(body.key))); }
    const hub = await callerHub(req);
    switch (body.action) {
      case 'upload': return reply(await startUpload(hub, String(body.folderId), String(body.name || ''), Number(body.size), String(body.type || '')));
      case 'done': return reply(await finishUpload(hub, String(body.fileId)));
      case 'open': return reply(await openFile(hub, String(body.fileId), Boolean(body.download)));
      case 'delete': return reply(await deleteFile(hub, String(body.fileId)));
      case 'deleteFolder': return reply(await deleteFolder(hub, String(body.folderId)));
      case 'receiptUpload': return reply(await startReceipt(hub, String(body.entryId), String(body.name || ''), Number(body.size), String(body.type || '')));
      case 'receiptDone': return reply(await finishReceipt(hub, String(body.entryId)));
      case 'receiptOpen': return reply(await openReceipt(hub, String(body.entryId), Boolean(body.download)));
      case 'receiptRemove': return reply(await removeReceipt(hub, String(body.entryId)));
      default: throw new Problem('Unknown request.');
    }
  } catch (err) {
    if (!(err instanceof Problem) || err.status >= 500) await reportError(err, action);
    if (err instanceof Problem) return reply({ error: err.message }, err.status);
    console.error(err);
    return reply({ error: 'Something went wrong with file storage. Try again in a minute.' }, 500);
  }
});
