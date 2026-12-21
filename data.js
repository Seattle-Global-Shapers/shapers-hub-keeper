// Sample data for the clickable prototype. Every name, email and number here is made up.
// Dates are worked out relative to today so the demo always looks current.
window.SAMPLE = (() => {
  const now = new Date();
  const pad = n => String(n).padStart(2, '0');
  const iso = x => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  const d = o => iso(new Date(now.getFullYear(), now.getMonth(), now.getDate() + o));
  const mo = (k, day) => iso(new Date(now.getFullYear(), now.getMonth() + k, day));
  const today = iso(now);
  // Birthday for someone who is `age` now and had their birthday `ago` days ago
  const bd = (age, ago) => iso(new Date(now.getFullYear() - age, now.getMonth(), now.getDate() - ago));

  const members = [
    ['m1', 'Amara Okafor', 'Curator', 'Active', '2023-09-12', 'Capitol Hill', 'Education access', bd(29, 200)],
    ['m2', 'Daniel Reyes', 'Vice-Curator', 'Active', '2023-09-12', 'Beacon Hill', 'Housing', bd(28, 40)],
    ['m3', 'Priya Natarajan', 'Impact Officer', 'Active', '2024-02-03', 'Fremont', 'Climate', bd(27, 120)],
    ['m4', 'Jonas Lindqvist', 'Member', 'Active', '2024-02-03', 'Ballard', 'Civic tech', bd(25, 300)],
    ['m5', 'Mei Chen', 'Member', 'Active', '2024-06-18', 'International District', 'Climate', bd(24, 15)],
    ['m6', 'Tomás Herrera', 'Member', 'On leave', '2024-06-18', 'Columbia City', 'Food security', bd(26, 180)],
    ['m7', 'Hannah Brooks', 'Member', 'Active', '2025-01-21', 'Queen Anne', 'Mental health', bd(23, 90)],
    ['m8', 'Yusuf Abdi', 'Member', 'Active', '2025-01-21', 'Rainier Valley', 'Entrepreneurship', bd(29, 310)],
    ['m9', 'Leila Haddad', 'Member', 'Inactive', '2025-05-09', 'University District', 'Health equity', bd(22, 250)],
    ['m10', 'Sam Whitfield', 'Alumni', 'Alumni', '2021-03-15', 'West Seattle', 'Mentorship', bd(31, 60)],
    ['m11', 'Grace Kim', 'Member', 'Active', '2022-08-30', 'Wallingford', 'Arts and culture', bd(30, 2)]
  ].map(([id, name, role, status, joined, location, focus, birthday], i) => ({
    id, name, role, status, joined, location, focus, birthday,
    toplink: ['m1', 'm2', 'm3', 'm5', 'm7', 'm10', 'm11'].includes(id),
    email: name.split(' ')[0].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '') + '@example.com',
    phone: `206-555-01${pad(10 + i * 7)}`,
    notes: ''
  }));

  const invited = members.filter(m => m.status !== 'Alumni').map(m => m.id);
  const mark = (mi, ei, status) => {
    if (status === 'Inactive') return (mi + ei) % 4 === 0 ? 'present' : 'absent';
    if (status === 'On leave') return 'excused';
    const v = (mi * 7 + ei * 3) % 10;
    return v < 7 ? 'present' : v < 9 ? 'absent' : 'excused';
  };
  const respond = (mi, ei) => ['yes', 'yes', 'maybe', 'no', 'yes', 'none', 'yes'][(mi * 3 + ei) % 7];

  const raw = [];
  for (let k = -4; k <= 1; k++) {
    raw.push({ title: 'Monthly hub meeting', type: 'Monthly meeting', date: mo(k, 8), start: '18:30', end: '20:00', location: 'Community room, Central Library', guests: invited });
  }
  raw.push(
    { title: 'Climate summit planning', type: 'Project meeting', date: d(-30), start: '17:30', end: '18:30', location: 'Video call', guests: ['m3', 'm5', 'm7', 'm1'], project: 'p1' },
    { title: 'Fundraiser kickoff', type: 'Project meeting', date: d(-16), start: '12:00', end: '13:00', location: 'Video call', guests: ['m2', 'm4', 'm8'], project: 'p5' },
    { title: 'Volunteer appreciation dinner', type: 'Social', date: d(-12), start: '19:00', end: '21:00', location: 'Pike Place', guests: invited },
    { title: 'Climate summit speaker review', type: 'Project meeting', date: d(-9), start: '17:30', end: '18:30', location: 'Video call', guests: ['m3', 'm5', 'm7'], project: 'p1' },
    { title: 'Mentorship program scoping', type: 'Project meeting', date: d(-3), start: '18:00', end: '19:00', location: 'Video call', guests: ['m1', 'm9', 'm7'], project: 'p3' },
    { title: 'Fundraiser sponsor outreach', type: 'Project meeting', date: d(4), start: '12:00', end: '13:00', location: 'Video call', guests: ['m2', 'm4', 'm8'], project: 'p5' },
    { title: 'Climate summit venue walkthrough', type: 'Project meeting', date: d(11), start: '16:00', end: '17:00', location: 'Seattle Center', guests: ['m3', 'm5', 'm7', 'm1'], project: 'p1' },
    { title: 'Grant writing workshop', type: 'Workshop', date: d(18), start: '10:00', end: '12:30', location: 'Video call', guests: invited },
    { title: 'Pacific Northwest hubs call', type: 'Cross-hub', date: d(25), start: '17:00', end: '18:00', location: 'Video call', guests: ['m1', 'm2', 'm3'], hubs: ['Vancouver Hub', 'Portland Hub'] }
  );
  raw.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));

  const events = raw.map((e, ei) => {
    const past = e.date < today;
    const ev = { id: 'e' + (ei + 1), project: '', hubs: [], extra: '', notes: '', ...e, guests: [...e.guests], att: null, resp: {}, hresp: {} };
    // Video calls get a Google Meet link (made up here; the live app asks Google to create one)
    ev.meet = '';
    if (ev.location === 'Video call') {
      const l = 'abcdefghijkmnopqrstuvwxyz', c = n => Array.from({ length: n }, (_, k) => l[(ei * 7 + k * 11 + n) % l.length]).join('');
      ev.location = ''; ev.meet = `meet.google.com/${c(3)}-${c(4)}-${c(3)}`;
    }
    ev.hubs.forEach((h, hi) => { ev.hresp[h] = past ? 'yes' : ['yes', 'none', 'maybe'][hi % 3]; });
    e.guests.forEach(id => {
      const mi = members.findIndex(m => m.id === id);
      ev.resp[id] = past ? 'yes' : respond(mi, ei);
    });
    if (past) {
      ev.att = {};
      e.guests.forEach(id => {
        const mi = members.findIndex(m => m.id === id);
        ev.att[id] = mark(mi, ei, members[mi].status);
      });
    }
    return ev;
  });

  const t = (title, done, owner, due, details = '') => ({ id: Math.random().toString(36).slice(2, 9), title, done, owner, due, details });
  const projects = [
    {
      id: 'p1', name: 'Youth climate summit', status: 'In progress', lead: 'm3', team: ['m3', 'm5', 'm7', 'm1'], due: d(75),
      desc: 'A one-day summit where high school students pitch local climate projects to city partners.',
      tasks: [t('Confirm venue', true, 'm5', d(-20)), t('Shortlist speakers', true, 'm3', d(-10)), t('Open student applications', true, 'm7', d(-2)), t('Venue walkthrough', false, 'm5', d(11), 'Meet the events manager at the main entrance. Check the stage size, wheelchair access and where sponsors can set up tables. Take photos for the team.'), t('Finalise run of show', false, 'm3', d(45))],
      history: [{ date: d(-70), to: 'Planning' }, { date: d(-40), from: 'Planning', to: 'In progress' }]
    },
    {
      id: 'p2', name: 'Food bank volunteer drive', status: 'Completed', lead: 'm6', team: ['m6', 'm8', 'm2'], due: d(-45),
      desc: 'Recruited volunteers for three neighbourhood food banks over the autumn.',
      tasks: [t('Partner with food banks', true, 'm6', d(-100)), t('Volunteer sign-up form', true, 'm8', d(-90)), t('Run three volunteer days', true, 'm2', d(-50))],
      history: [{ date: d(-120), to: 'Planning' }, { date: d(-95), from: 'Planning', to: 'In progress' }, { date: d(-44), from: 'In progress', to: 'Completed' }]
    },
    {
      id: 'p3', name: 'Mentorship pairing program', status: 'Planning', lead: 'm1', team: ['m1', 'm9', 'm7'], due: d(120),
      desc: 'Pair first-generation college students with young professionals for a semester.',
      tasks: [t('Draft program outline', true, 'm1', d(-5)), t('Find two university partners', false, 'm9', d(30)), t('Mentor application form', false, 'm7', d(40))],
      history: [{ date: d(-15), to: 'Planning' }]
    },
    {
      id: 'p4', name: 'Housing advocacy toolkit', status: 'On hold', lead: 'm2', team: ['m2', 'm4'], due: d(150),
      desc: 'A plain-language guide to renters’ rights, translated into five languages.',
      tasks: [t('Research existing guides', true, 'm4', d(-60)), t('Find translation volunteers', false, 'm2', d(20))],
      history: [{ date: d(-90), to: 'Planning' }, { date: d(-70), from: 'Planning', to: 'In progress' }, { date: d(-25), from: 'In progress', to: 'On hold' }]
    },
    {
      id: 'p5', name: 'Spring fundraiser', status: 'In progress', lead: 'm2', team: ['m2', 'm4', 'm8'], due: d(100),
      desc: 'An evening event to fund next year’s projects, with a goal of $8,000.',
      tasks: [t('Set budget', true, 'm2', d(-14)), t('Sponsor outreach list', false, 'm4', d(4), 'List 20 local businesses that sponsored similar events. Include a contact name and email for each, and note any past connection to the hub.'), t('Book venue', false, 'm8', d(30)), t('Ticketing page', false, 'm4', d(60))],
      history: [{ date: d(-30), to: 'Planning' }, { date: d(-16), from: 'Planning', to: 'In progress' }]
    }
  ];

  const f = (name, size, date) => ({ id: Math.random().toString(36).slice(2, 9), name, size, date });
  const folders = [
    { id: 'f1', name: 'Onboarding', files: [f('New member welcome guide.pdf', 640000, d(-60)), f('Leadership handover checklist.pdf', 210000, d(-200))] },
    { id: 'f2', name: 'Charter', files: [f('Hub charter.pdf', 380000, d(-300)), f('Code of conduct.pdf', 150000, d(-300))] },
    { id: 'f3', name: 'Monthly Meetings', files: [f('Monthly meeting minutes - last month.docx', 48000, d(-13)), f('Monthly meeting minutes - two months ago.docx', 52000, d(-43)), f('Monthly meeting slides - last month.pptx', 2100000, d(-13))] },
    { id: 'f4', name: 'Notes', files: [f('Annual planning retreat notes.docx', 95000, d(-80)), f('Brainstorm - partnership ideas.docx', 31000, d(-22))] },
    { id: 'f5', name: 'Projects', files: [f('Climate summit sponsorship deck.pptx', 4200000, d(-25)), f('Mentorship program outline.docx', 64000, d(-5)), f('Food bank drive report.pdf', 900000, d(-40))] },
    { id: 'f6', name: 'Finance', files: [f('Hub budget.xlsx', 86000, d(-14)), f('Reimbursement form.pdf', 120000, d(-150))] },
    { id: 'f7', name: 'Photos', files: [f('Volunteer appreciation dinner - group photo.jpg', 3400000, d(-12)), f('Food bank drive - day 2.jpg', 2900000, d(-50)), f('Planning retreat.png', 1800000, d(-80))] }
  ];

  const at = (o, h) => `${d(o)}T${h}`;
  const convs = [
    {
      id: 'c0', name: 'All hubs', kind: 'channel', unread: 1, msgs: [
        { from: 'Global admin', text: 'Welcome to the hub tracker! This channel is for announcements to every hub. To reply or ask a question, use Reply privately.', at: at(-14, '09:00') },
        { from: 'Global admin', text: 'Eleven hubs are now on the platform. If your hub has a grant writing session coming up, invite other hubs from the Calendar page.', at: at(-6, '10:30') },
        { from: 'Global admin', text: 'Reminder: regional reports are due at the end of the month. Templates are in the Onboarding folder.', at: at(-1, '08:02') }
      ]
    },
    {
      id: 'c1', name: 'Vancouver Hub', kind: 'direct', unread: 2, msgs: [
        { from: 'Seattle Hub', text: 'Want to co-host a Pacific Northwest call next month?', at: at(-4, '11:20') },
        { from: 'Vancouver Hub', text: 'Definitely. Portland is keen too.', at: at(-1, '18:31') },
        { from: 'Vancouver Hub', text: 'Could you send the invite from your calendar?', at: at(-1, '18:32') }
      ]
    },
    {
      id: 'c2', name: 'Portland Hub', kind: 'direct', unread: 0, msgs: [
        { from: 'Portland Hub', text: 'Thanks for the fundraiser tips last week!', at: at(-9, '10:05') },
        { from: 'Seattle Hub', text: 'Any time. Good luck with it.', at: at(-9, '10:40') }
      ]
    },
    {
      id: 'c3', name: 'Nairobi Hub', kind: 'direct', unread: 0, msgs: [
        { from: 'Nairobi Hub', text: 'Would your climate team be up for a knowledge-sharing call?', at: at(-20, '07:45') },
        { from: 'Seattle Hub', text: 'Priya would love to. Early evening our time works best.', at: at(-19, '19:10') }
      ]
    }
  ];

  return {
    hub: {
      name: 'Seattle Hub', city: 'Seattle', country: 'United States', region: 'North America',
      email: 'seattle.hub@example.com', website: '', about: 'A community of young people working on local projects across the city.',
      logo: '', theme: { name: 'Default', side: '#0f1b4d', accent: '#1240e0' },
      home: ['upcoming', 'members', 'attendance', 'projects', 'tasks', 'docs', 'messages'],
      memberCols: ['status', 'age', 'attendance', 'projects', 'toplink']
    },
    gcal: true,
    members, events, projects, folders, convs,
    // Approved hubs on the platform, with the email each one signed up with
    hubDirectory: ['Vancouver', 'Portland', 'Nairobi', 'Lagos', 'Mexico City', 'Berlin', 'Singapore', 'São Paulo', 'Mumbai', 'Sydney', 'Toronto'].map(c => ({
      name: c + ' Hub', email: c.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s/g, '') + '.hub@example.com'
    })),
    pending: [
      { id: 'h1', name: 'Bogotá Hub', city: 'Bogotá', country: 'Colombia', email: 'bogota.hub@example.com', date: d(-2) },
      { id: 'h2', name: 'Kraków Hub', city: 'Kraków', country: 'Poland', email: 'krakow.hub@example.com', date: d(-1) }
    ],
    approvedCount: 11
  };
})();
