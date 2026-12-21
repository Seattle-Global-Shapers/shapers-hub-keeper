// Checks the database rules against a local Supabase (run `npm run db:start` first, then `npm run test:db`).
// Each run signs up fresh accounts, so it can be repeated without resetting the database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';
import { createClient } from '@supabase/supabase-js';

// Ask the local Supabase for its address and keys, so no key is ever written into this file
const local = JSON.parse(execSync('npx supabase status -o json', { stdio: ['ignore', 'pipe', 'ignore'] }).toString());
const URL = local.API_URL;
const ANON = local.PUBLISHABLE_KEY;
const SERVICE = local.SECRET_KEY;
const run = Date.now().toString(36);
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const service = createClient(URL, SERVICE, opts);

async function account(label) {
  const c = createClient(URL, ANON, opts);
  const { data, error } = await c.auth.signUp({ email: `${label}-${run}@example.com`, password: 'test-password-123' });
  assert.ifError(error);
  return { c, id: data.user.id };
}
const ok = ({ data, error }) => { assert.ifError(error); return data; };
const fails = ({ error }, msg) => assert.ok(error, msg);

let admin, a, b, c, hubA, hubB, hubC;

test('setup: three hubs and a global admin', async () => {
  [admin, a, b, c] = await Promise.all(['admin', 'hub-a', 'hub-b', 'hub-c'].map(account));
  ok(await service.from('admins').insert({ user_id: admin.id }));
  hubA = ok(await a.c.rpc('register_hub', { p_name: `A Hub ${run}`, p_city: 'Seattle', p_country: 'United States' }));
  hubB = ok(await b.c.rpc('register_hub', { p_name: `B Hub ${run}`, p_city: 'Portland', p_country: 'United States' }));
  hubC = ok(await c.c.rpc('register_hub', { p_name: `C Hub ${run}`, p_city: 'Nairobi', p_country: 'Kenya' }));
});

test('a pending hub cannot store anything', async () => {
  fails(await a.c.from('members').insert({ name: 'Too early' }), 'insert before approval should fail');
  const [hub] = ok(await a.c.from('hubs').select('status,email'));
  assert.equal(hub.status, 'pending');
  assert.equal(hub.email, `hub-a-${run}@example.com`, 'hub email comes from the sign-in account');
});

test('a hub name cannot be registered twice', async () => {
  const d = await account('dup');
  fails(await d.c.rpc('register_hub', { p_name: `a hub ${run}`, p_city: 'X', p_country: 'Y' }));
});

test('only global admins can approve hubs', async () => {
  fails(await a.c.rpc('review_hub', { p_hub: hubA, p_approve: true }), 'hub approving itself should fail');
  const pending = ok(await admin.c.from('hubs').select('id').eq('status', 'pending'));
  assert.ok([hubA, hubB, hubC].every(id => pending.some(p => p.id === id)), 'admin sees pending hubs');
  for (const h of [hubA, hubB, hubC]) ok(await admin.c.rpc('review_hub', { p_hub: h, p_approve: true }));
});

test('approved hubs get the standard folders', async () => {
  const f = ok(await a.c.from('folders').select('name').order('position'));
  assert.deepEqual(f.map(x => x.name), ['Onboarding', 'Charter', 'Monthly Meetings', 'Notes', 'Projects', 'Finance', 'Photos']);
});

test('a hub cannot approve or rename itself out of its status', async () => {
  fails(await a.c.from('hubs').update({ status: 'declined' }).eq('id', hubA), 'status is not writable');
  ok(await a.c.from('hubs').update({ about: 'Updated' }).eq('id', hubA));
  ok(await b.c.from('hubs').update({ about: 'Hacked' }).eq('id', hubA));
  const [hub] = ok(await service.from('hubs').select('about').eq('id', hubA));
  assert.equal(hub.about, 'Updated', "hub B's update of hub A changed nothing");
});

let memberA, projectA;
test('hub data is private to each hub', async () => {
  [memberA] = ok(await a.c.from('members').insert({ name: 'Amara', email: 'amara@example.com', birthday: '1999-05-01' }).select());
  [projectA] = ok(await a.c.from('projects').insert({ name: 'Summit', lead_id: memberA.id }).select());
  ok(await a.c.from('project_team').insert({ project_id: projectA.id, member_id: memberA.id }));
  ok(await a.c.from('tasks').insert({ project_id: projectA.id, title: 'Book venue', owner_id: memberA.id }));

  assert.equal(ok(await b.c.from('members').select()).length, 0, 'B sees none of A’s members');
  assert.equal(ok(await b.c.from('projects').select()).length, 0);
  assert.equal(ok(await b.c.from('tasks').select()).length, 0);
  assert.equal(ok(await admin.c.from('members').select()).length, 0, 'admins cannot see inside hubs');

  ok(await b.c.from('members').update({ name: 'Changed' }).eq('id', memberA.id));
  ok(await b.c.from('members').delete().eq('id', memberA.id));
  const [still] = ok(await service.from('members').select('name').eq('id', memberA.id));
  assert.equal(still.name, 'Amara', 'B could not change or delete A’s member');

  fails(await b.c.from('members').insert({ hub_id: hubA, name: 'Planted' }), 'B cannot write into A');
  fails(await b.c.from('tasks').insert({ project_id: projectA.id, title: 'Sneaky' }), 'B cannot attach to A’s project');
  const [memberB] = ok(await b.c.from('members').insert({ name: 'Ben' }).select());
  fails(await a.c.from('project_team').insert({ project_id: projectA.id, member_id: memberB.id }), 'A cannot add B’s member');
});

test('project status history is recorded by the database', async () => {
  ok(await a.c.from('projects').update({ status: 'In progress' }).eq('id', projectA.id));
  const h = ok(await a.c.from('project_history').select('from_status,to_status').eq('project_id', projectA.id).order('id'));
  assert.deepEqual(h, [{ from_status: null, to_status: 'Planning' }, { from_status: 'Planning', to_status: 'In progress' }]);
  fails(await a.c.from('project_history').insert({ project_id: projectA.id, hub_id: hubA, to_status: 'Completed' }), 'history cannot be written directly');
});

test('attendance rows stay within the hub', async () => {
  const [ev] = ok(await a.c.from('events').insert({ title: 'Monthly', date: '2026-12-01', start_time: '18:30', end_time: '20:00', attendance_taken: true }).select());
  ok(await a.c.from('event_people').insert({ event_id: ev.id, member_id: memberA.id, attendance: 'present' }));
  fails(await a.c.from('events').insert({ title: 'Bad', date: '2026-12-01', start_time: '20:00', end_time: '19:00' }), 'end must be after start');
  assert.equal(ok(await b.c.from('event_people').select()).length, 0);
});

test('members age out at 30', async () => {
  const [old] = ok(await a.c.from('members').insert({ name: 'Grace', birthday: '1990-01-01' }).select());
  const moved = ok(await a.c.rpc('age_out_my_members'));
  assert.deepEqual(moved, ['Grace']);
  const [g] = ok(await a.c.from('members').select('status,role,auto_alumni,alumni_since').eq('id', old.id));
  assert.deepEqual(g, { status: 'Alumni', role: 'Alumni', auto_alumni: true, alumni_since: '2020-01-01' });
  assert.deepEqual(ok(await b.c.rpc('age_out_my_members')), [], 'one hub’s call never touches another hub');
  fails(await b.c.rpc('age_out', { p_hub: null }), 'the all-hubs version is internal only');
});

test('messages: private between two hubs; announcements only from admins', async () => {
  const conv = ok(await a.c.rpc('start_conversation', { p_other: hubB }));
  assert.equal(ok(await b.c.rpc('start_conversation', { p_other: hubA })), conv, 'same conversation from either side');
  ok(await a.c.from('messages').insert({ conversation_id: conv, sender_hub_id: hubA, body: 'Hello B' }));
  assert.equal(ok(await b.c.from('messages').select('body').eq('conversation_id', conv)).length, 1);
  assert.equal(ok(await c.c.from('messages').select().eq('conversation_id', conv)).length, 0, 'C cannot read A–B');
  fails(await c.c.from('messages').insert({ conversation_id: conv, sender_hub_id: hubC, body: 'Butting in' }));
  fails(await b.c.from('messages').insert({ conversation_id: conv, sender_hub_id: hubA, body: 'Pretending to be A' }));

  const channel = '00000000-0000-0000-0000-000000000001';
  fails(await a.c.from('messages').insert({ conversation_id: channel, sender_hub_id: hubA, body: 'Not allowed' }));
  fails(await a.c.from('messages').insert({ conversation_id: channel, sender_hub_id: null, from_admin: true, body: 'Not allowed' }));
  ok(await admin.c.from('messages').insert({ conversation_id: channel, sender_hub_id: null, from_admin: true, body: `Welcome ${run}` }));
  fails(await admin.c.from('messages').insert({ conversation_id: channel, sender_hub_id: hubB, from_admin: true, body: 'As B' }), 'admins cannot post as another hub');
  const seen = ok(await c.c.from('messages').select('body').eq('conversation_id', channel));
  assert.ok(seen.some(m => m.body === `Welcome ${run}`), 'every approved hub reads announcements');
});

test('signed-out visitors see nothing', async () => {
  const anon = createClient(URL, ANON, opts);
  fails(await anon.from('hubs').select());
  fails(await anon.from('members').select());
  fails(await anon.rpc('hub_directory'));
  for (const fn of ['register_hub', 'review_hub', 'start_conversation', 'age_out_my_members', 'age_out']) {
    fails(await anon.rpc(fn, {}), `${fn} is not callable signed out`);
  }
});

test('directory lists approved hubs only', async () => {
  const d = await account('pending-only');
  ok(await d.c.rpc('register_hub', { p_name: `Pending ${run}`, p_city: 'X', p_country: 'Y' }));
  const list = ok(await a.c.rpc('hub_directory'));
  assert.ok(list.some(h => h.id === hubB));
  assert.ok(!list.some(h => h.name === `Pending ${run}`));
  assert.equal(ok(await d.c.rpc('hub_directory')).length, 0, 'pending hubs cannot browse the directory');
});
