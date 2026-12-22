# Hubkeeper

Members, attendance, projects, calendar, documents and messages for Global Shapers hubs.
Lives at **hubkeeper.org**.

Each hub's leadership team signs in with the hub's shared account and can:

- **Home**: a dashboard of boxes the hub can reorder, remove and add.
- **Members**: profiles with age, age-out date (members move to Alumni automatically at 30),
  Toplink access, attendance rate and projects. Columns can be customised.
- **Attendance**: a grid of members against past events. Monthly meetings count for everyone,
  project meetings count for that project's team, and coming to any event earns credit.
  Excused absences never count. Walk-ins can be marked present.
- **Projects**: a board by status, with tasks (title, details, assignee, due date),
  status history and linked meetings.
- **Calendar**: month view and upcoming list, with other hubs invited to events.
- **Documents**: folders (Onboarding, Charter, Monthly Meetings, Notes, Projects, Finance, Photos).
- **Messages**: private conversations between hubs, plus an "All hubs" announcements channel
  that only global admins can post in. New messages arrive live.
- **Account**: hub details, logo, colour themes, email notification defaults, and
  "Sign out of all devices" for leadership handover.
- **Import**: members and projects from Excel (.xlsx) or CSV files, with column matching,
  a preview and a list of what changed.
- **Global admin**: approve or decline new hubs.

## Status

| Part | State |
|---|---|
| Sign-in (Google, or email and password), password reset | Working |
| Hub registration and global-admin approval | Working |
| Members, attendance, projects, tasks, events, folders, messages, settings, import | Working, saved in the database |
| Daily move to Alumni at 30 | Working (database job at 03:15 UTC, and at each sign-in) |
| Google Calendar invites, Meet links and guests' replies | Next: needs the hub's Google account connected |
| Notification emails from the hub's Gmail | Next: same Google connection |
| File uploads (Cloudflare R2) | Next |

Until those land, the app says so where it matters (for example, "Email sending isn't switched on
yet"), and events can carry a video call link typed in by hand.

## How it's built

All on free tiers:

- **Website**: plain JavaScript and CSS, built with Vite, hosted on **Cloudflare Pages**.
- **Sign-in, database and live messages**: **Supabase** (Postgres).
- **Security**: one sign-in account per hub. Every table has a `hub_id`, and Postgres row-level
  security means an account can only ever read or change its own hub's rows, even if someone
  bypasses the website. Hubs can't use anything until a global admin approves them. Global
  admins approve hubs and post announcements but can't see inside other hubs.
  `tests/rls.test.js` checks all of this against a real database.

| Path | What it is |
|---|---|
| `index.html` | The page |
| `src/main.js` | Every page and action |
| `src/db.js` | Loading from and saving to Supabase |
| `src/app.css` | All styling, including the colour themes |
| `src/countries.js` | The country list used in dropdowns |
| `supabase/migrations/` | The database: tables, security rules and functions |
| `tests/rls.test.js` | Checks the database security rules |

The clickable prototype with sample data is still on the `first-draft` branch.

## Running it on your computer

Needs [Node.js](https://nodejs.org) 20 or later and Docker.

```bash
npm install
```

```bash
npx supabase start
```

```bash
cp .env.example .env.local
```

```bash
npm run dev
```

Open http://localhost:5173 and register a hub with email and password (local sign-ups don't need
email confirmation). To make an account a global admin, run this against the local database:

```bash
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -c "insert into admins select id from auth.users where email = 'you@example.com'"
```

Then sign in again: the Global admin page lets you approve your own hub.

To check the database security rules:

```bash
npm run test:db
```

## Putting it live on hubkeeper.org

1. **Supabase**: create a project. In the SQL editor, run the files in `supabase/migrations/` in
   order (or `npx supabase link` then `npx supabase db push`).
   - Authentication > URL configuration: Site URL `https://hubkeeper.org`, and add
     `https://hubkeeper.org` to the redirect URLs.
   - Authentication > Sign in / Providers: keep Email on with "Confirm email" on.
   - Authentication > Emails > SMTP Settings: the built-in sender only reaches the Supabase
     team's own addresses, so add a real sender. Hubkeeper uses Brevo's free tier: host
     `smtp-relay.brevo.com`, port `587`, sender `Hubkeeper <no-reply@hubkeeper.org>`, with
     hubkeeper.org authenticated in Brevo.
   - Authentication > Emails > Templates: change the link in two templates so it works in any
     browser, not only the one that asked for it. In **Confirm sign up**, replace
     `{{ .ConfirmationURL }}` with
     `{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=email`.
     In **Reset password**, replace it with
     `{{ .SiteURL }}/?token_hash={{ .TokenHash }}&type=recovery`.
2. **Google sign-in**: in Google Cloud Console, create an OAuth client (Web application) with
   redirect URI `https://<your-project>.supabase.co/auth/v1/callback`. Paste its ID and secret into
   Supabase > Authentication > Providers > Google. Sign-in only asks for name and email, so
   Google doesn't need to review the app for this step. (Calendar and Gmail access, in the
   next update, does.)
3. **Cloudflare Pages**: create a project from this GitHub repository, with build command
   `npm run build` and output folder `dist`. Add the environment variables
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (Supabase > Project Settings > API Keys),
   and `VITE_GOOGLE_CLIENT_ID` (the Google client's ID). All three are safe in the browser.
   With the Google client ID set, the site uses Google's own sign-in button, so Google's window
   names hubkeeper.org rather than the Supabase address. Without it, sign-in still works through
   a redirect. Under Custom domains, add `hubkeeper.org`. It's already on
   Cloudflare, so the DNS record is set up for you.
4. **First global admin**: register the first hub on the live site, then in the Supabase SQL
   editor run `insert into admins select id from auth.users where email = '<that hub email>';`
   and approve it from the Global admin page.

## Leadership handover

Each hub signs in with its own shared account, so a new team takes over by receiving the hub
email login. Change the password, then use Account > "Sign out of all devices" so last year's
team is signed out everywhere.
