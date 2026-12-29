# Hubkeeper

Members, attendance, projects, calendar, documents and messages for Global Shapers hubs.
Lives at **hubkeeper.org**.

Each hub's leadership team signs in with the hub's shared account and can:

- **Home**: a dashboard of boxes the hub can reorder, remove and add.
- **Members**: profiles with age, age-out date (members move to Alumni automatically at 30),
  location, Toplink access, attendance rate and projects. Columns can be customised.
  Events show where the members who are going are based, to help pick a place.
- **Attendance**: a grid of members against past events. Monthly meetings count for everyone,
  project meetings count for that project's team, and coming to any event earns credit.
  Excused absences never count. It shows 8 events at a time: Earlier, Later and a date picker
  reach older ones to correct them. Anyone not invited can be marked present, absent or excused
  (useful for past events added later). Past events, with attendance, can be imported from a
  spreadsheet (one event per row; Present, Absent and Excused columns list names or emails).
- **Projects**: a board by status, with tasks (title, details, due date, and any number of assignees, or none for a general task;
  "Notify by email" sends each assignee their own email, and due-date reminders go to each),
  status history and linked meetings.
- **Calendar**: month view and upcoming list, with other hubs invited to events. With the hub's
  Google account connected, events go into its Google Calendar with a Meet link, Google emails
  the invites and updates, and guests' replies show in Hubkeeper. Each hub has a time zone
  (set from its browser, changeable on Account), and invited hubs show with the event's time in
  their own local time. Events can repeat (weekly, monthly on the same date, every 2 weeks, or the first or last
  given weekday of the month; up to 52 dates): each date is its own event with its own
  attendance, and Google Calendar gets one recurring event, so guests get one invite. Deleting
  offers "only this date" or "this and later dates". Files can be attached to an event (uploaded
  from the event form or picked from Documents); the invite links to them through
  hubkeeper.org/#file-…, which works without signing in while the file stays attached.
- **Documents**: folders (Onboarding, Charter, Monthly Meetings, Notes, Projects, Finance, Photos)
  with file uploads (up to 50 MB each, dragged in or chosen), opening, downloading, renaming and
  moving. Folders can be added, renamed and deleted (with their files). Only the hub can open its files.
- **Finances**: the hub's bookkeeping. Income and expenses with categories, who paid or was paid,
  reference numbers, links to projects and a photo or PDF of each receipt; a profit and loss statement and
  month-by-month totals for any period (following the hub's financial year), a bank balance from an opening
  balance, and a download for a fiscal sponsor or tax return. Only the main hub login sees it.
- **Messages**: private conversations between hubs, plus an "All hubs" announcements channel
  that only global admins can post in. New messages arrive live, and a conversation shows the
  other hub's local time.
- **Home**: an optional cover photo (uploaded on Account,
  resized in the browser), the local time and weather (from Open-Meteo, free, no key), and a world
  map of hubs. The sidebar shows the hub's country flag (flag-icons, MIT).
- **Light and dark mode**: the sun/moon button at the top switches between them on that device
  (until it's pressed, Hubkeeper follows the device's own setting).
- **Account**: hub details, logo, colour themes, time zone, the Google connection, email notification
  defaults (sent from the hub's Gmail: added to a project, assigned a task, and a reminder 2 days
  before a task is due), and
  "Sign out of all devices" for leadership handover.
- **Import**: members, projects, past events and finances from Excel (.xlsx) or CSV files, with column matching,
  a preview and a list of what changed.
- **Global admin**: approve or decline new hubs.

## Status

| Part | State |
|---|---|
| Sign-in (Google, or email and password), password reset | Working |
| Hub registration and global-admin approval | Working |
| Members, attendance, projects, tasks, events, folders, messages, settings, import | Working, saved in the database |
| Daily move to Alumni at 30 | Working (database job at 03:15 UTC, and at each sign-in) |
| Google Calendar invites, Meet links and guests' replies | Working once a hub connects Google (Account page) |
| Notification emails from the hub's Gmail, daily task reminders | Working once a hub connects Google |
| File uploads (Cloudflare R2) | Working once R2 is set up (see "File storage" below) |
| Project leads with their own sign-in | Working (see "Project leads" below) |
| Error alerts (Problems on the Global admin page, emails to global admins) | Working once set up (see "Error alerts" below) |
| Terms of use (agreed when signing up; existing accounts asked once) | Working |
| Account deletion (hub accounts only, after 7 days) | Working once set up (see "Deleting accounts" below) |
| Getting started checklist on Home, and a welcome for project leads | Working |
| Unread message counts (menu, phone menu button, browser tab, live notices) | Working |
| Search across the app (header; Ctrl+K, ⌘K or /) | Working |
| Download a hub's data as a spreadsheet (Account, Members and Attendance pages) | Working |
| Recently deleted (Undo, and restore for 30 days) | Working once its database update is run (see "Recently deleted and backups" below) |
| Nightly backups to R2, restore a hub from the Global admin page | Working once set up (see "Recently deleted and backups" below) |

Until Google verifies the Calendar and Gmail permissions, connecting shows an "unverified app"
warning that can be clicked through (see "Google Calendar and Gmail" below).

## How it's built

All on free tiers:

- **Website**: plain JavaScript and CSS, built with Vite, hosted on **Cloudflare Pages**.
- **Sign-in, database and live messages**: **Supabase** (Postgres).
- **Google Calendar and Gmail**: a Supabase Edge Function (`supabase/functions/google`) holds each
  hub's Google connection and does all the talking to Google, so the browser never sees the keys.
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
| `supabase/functions/google/` | Google Calendar and Gmail, on each hub's behalf |
| `supabase/functions/files/` | Uploading and opening Documents files in Cloudflare R2 |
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
   authorized JavaScript origins `https://hubkeeper.org` and `https://www.hubkeeper.org`, and no
   redirect URIs (the site uses Google's own button, and Google's verification only allows domains
   you own, which rules out the Supabase address). Paste its ID and secret into
   Supabase > Authentication > Providers > Google. Sign-in only asks for name and email, so it
   needs no review; Calendar and Gmail access does (see `docs/google-verification.md`).
3. **Cloudflare Pages**: create a project from this GitHub repository, with build command
   `npm run build` and output folder `dist`. Add the environment variables
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (Supabase > Project Settings > API Keys),
   and `VITE_GOOGLE_CLIENT_ID` (the Google client's ID). All three are safe in the browser.
   With the Google client ID set, the site uses Google's own sign-in button, so Google's window
   names hubkeeper.org rather than the Supabase address. Without it, sign-in still works through
   a redirect. Under Custom domains, add `hubkeeper.org`. It's already on
   Cloudflare, so the DNS record is set up for you.
4. **Google Calendar and Gmail** (see the section below).
5. **First global admin**: register the first hub on the live site, then in the Supabase SQL
   editor run `insert into admins select id from auth.users where email = '<that hub email>';`
   and approve it from the Global admin page.

## Google Calendar and Gmail

Each hub connects its own Google account on the Account page. Hubkeeper asks Google for two
permissions only: manage events on calendars the hub owns (`calendar.events.owned`) and send
email as the hub (`gmail.send`). It can't read the hub's inbox.

1. **Google Cloud** (the project used for sign-in):
   - APIs & Services > Library: enable **Google Calendar API** and **Gmail API**.
   - Google Auth Platform > Data Access > Add or remove scopes: add
     `.../auth/calendar.events.owned` and `.../auth/gmail.send`, and save.
   - Until Google has verified these two permissions, connecting shows a "Google hasn't
     verified this app" screen (Advanced > Go to hubkeeper.org continues), and at most 100
     accounts can connect. Sign-in itself isn't affected. Submit for verification from the
     Verification Center: Google asks why each permission is needed and for a short video of
     the app using it. Everything to submit is in `docs/google-verification.md`.
2. **Supabase function**: Edge Functions > Deploy a new function > Via editor. Name it `google`,
   paste in `supabase/functions/google/index.ts`, and deploy. In the function's settings, turn
   **Verify JWT** off (the function checks sign-in itself, so the daily reminder call can reach it).
3. **Function secrets** (Edge Functions > Secrets): `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`
   (the same web client as sign-in), and `CRON_SECRET` (any long random password).
4. **Database**: run `supabase/migrations/20261223000000_google_connection.sql` in the SQL editor,
   then, for the daily reminders, store the function's address and the same `CRON_SECRET`:
   ```sql
   select vault.create_secret('https://<project>.supabase.co/functions/v1/google', 'hubkeeper_function_url');
   select vault.create_secret('<the CRON_SECRET value>', 'hubkeeper_cron_secret');
   ```
   Reminders go out at 15:00 UTC (7am in Seattle) for tasks due two days later. On Mondays the same run
   also sends each project lead one summary of their projects' unfinished tasks that are overdue or due in
   the next 7 days (nothing when nothing is due). Hubs can turn either off on Account > Notifications.

To test locally without a real Google account, the function's Google addresses can be pointed at
a stand-in with `GOOGLE_OAUTH_URL` and `GOOGLE_API_URL`.

## File storage (Cloudflare R2)

Documents files are stored in a private Cloudflare R2 bucket (10 GB free). The browser never gets
the storage keys: the `files` function checks the hub, then hands out a link that works for one
file for a few minutes. Each file's row records where it's stored (`storage`), so files can later
move to each hub's own Google Drive.

1. **Cloudflare > R2 Object Storage**: create a bucket called `hubkeeper-files` (location: Automatic).
2. In the bucket's **Settings > CORS policy**, add:
   ```json
   [{ "AllowedOrigins": ["https://hubkeeper.org", "https://www.hubkeeper.org"],
      "AllowedMethods": ["GET", "PUT"], "AllowedHeaders": ["content-type"], "MaxAgeSeconds": 3600 }]
   ```
3. **R2 > Manage API tokens > Create API token**: permission **Object Read & Write**, applied to
   the `hubkeeper-files` bucket only. Keep the **Access Key ID** and **Secret Access Key** it shows.
4. **Supabase > Edge Functions**: deploy `supabase/functions/files/index.ts` as a function named
   `files`, with **Verify JWT** off. Add the secrets `R2_ACCOUNT_ID` (the Account ID on the R2
   overview page), `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` and `R2_BUCKET` (`hubkeeper-files`).
   Optional: `HUB_QUOTA_MB` for each hub's space (default 1000).
5. Run `supabase/migrations/20261225000000_file_uploads.sql` in the SQL editor.

Whenever `supabase/functions/files/index.ts` changes, paste the new code into the `files` function
in Supabase and deploy it again (the secrets stay).

**Planned, after Google verification passes: Google Drive for hubs with Google connected.**
Hubs that have connected Google store new uploads in a "Hubkeeper" folder in their own Drive (same
folders inside), so the files stay with the hub's Google account through leadership handovers and
cost nothing here. Other hubs keep using R2. Agreed details:
- A "Move my files to Google Drive" button for hubs that connect Google later.
- Use the `drive.file` permission (only files Hubkeeper creates); optionally a "Choose from Google
  Drive" button so a hub can add files already in its Drive.
- If a hub disconnects Google, its files stay in its Drive and the page asks it to reconnect.
- Check whether adding `drive.file` to the verified app needs another Google review.

## Recently deleted and backups

**Recently deleted.** Deleting a member, project, task, event, folder or file keeps a copy for 30 days,
with everything that went with it (attendance, team places, tasks, files in a folder, and links such as
a project's lead). Every delete shows "Undo", and the Account page lists what was deleted with
**Restore** and **Delete for good**. A project lead gets Undo for their own deletes. Restored upcoming
events are sent to Google Calendar again (guests get a new invitation), except repeating ones, which
come back in Hubkeeper only. Stored files stay in R2 until their 30 days are up.

**Backups.** Each night at 02:40 UTC the database job empties Recently deleted of anything over 30
days old and asks the `files` function to remove those stored files and back up the whole database
into the R2 bucket (`backups/…json.gz`). It keeps every backup from the last 14 days and the first
of each month for a year. Backups hold every table and the accounts, but not passwords or Google
connections, so after a full restore people reset their password (or use Google) and hubs reconnect
Google. The Global admin page shows when the last backup ran, has **Back up now**, and
**Restore a hub…**, which adds back whatever a hub had in a chosen backup and is missing now. It never
changes or removes anything, and the admin only sees how many records came back.

Setting it up:
1. Run `supabase/migrations/20261231000000_recently_deleted_backups.sql` in the SQL editor.
2. Paste the new `supabase/functions/files/index.ts` into the `files` function and deploy it.
3. The nightly job uses the same two Vault entries as the task reminders (`hubkeeper_function_url`
   and `hubkeeper_cron_secret`, see "Google Calendar and Gmail"), and the `files` function needs the
   same `CRON_SECRET` secret as `google`. Secrets are shared by all functions, so nothing new to add.
4. Check the Global admin page the next day: it warns if no backup has run for a day and a half.

A full restore of everything (for example into a new Supabase project) is done by hand from a
backup file: download it from the R2 bucket in Cloudflare.

## Hub reports

The Reports page (hub accounts only, not project leads) shows how the hub is doing over this year, the last 12 months, last year or all time:
events held, average monthly meeting attendance, members joined and becoming alumni, and projects started and completed, each compared with the
same stretch a year earlier. Charts show attendance at each monthly meeting and events per month; the most and least active members are
ranked by attendance rate, counted the same way as the Attendance page. Everything is worked out in the browser from the hub's own data, so
nothing new is stored. **Print or save as PDF** gives a clean page for handovers and annual reviews; **Download** gives a spreadsheet.

## Project impact

Each project has an **Impact** section for its wins: what happened, when, and optional figures (people reached, money raised with its
currency, volunteers, volunteer hours, partners or clients, items given out, or anything else with its own name). Hub leadership adds
them on any project; a project lead adds them on the projects they lead (while the project is active). Figures of the same kind add up
(the same currency for money, the same name for "something else", ignoring capitals). The Reports page has an Impact section with the
totals for the period, a monthly chart of any figure, totals by project and the latest wins; both spreadsheet downloads include the wins.
Deleted wins go to Recently deleted like everything else, and come back with their project. Needs the SQL file
`supabase/migrations/20270103000000_project_impact.sql`.

## Finances

The Finances page keeps a hub's income and expenses. Only the hub's own account (the main hub login) can see
or change them: project leads don't get the page, and the database has no rules that let leads, other hubs or
global admins read them (`supabase/migrations/20270105000000_finances.sql`).

- Settings (the gear button): currency, the month the financial year starts, an optional opening bank balance,
  and the hub's own income and expense categories.
- Receipts are stored in R2 under `<hub id>/receipts/` through the files function (`receiptUpload`,
  `receiptDone`, `receiptOpen`, `receiptRemove`), which refuses project leads. Signed-in people can't set
  the receipt columns themselves; a database trigger stops it. Receipts count toward the hub's storage space.
- Deleted entries go to Recently deleted with their receipt; the stored receipt is removed when the copy is
  deleted for good. Finances are in the nightly backups, the hub's full spreadsheet download and search.
- The download has three sheets: Profit and loss, Transactions (amounts as numbers) and By month.
- **Money raised in project wins** is suggested as income, never added unchecked. The Finances page lists wins with
  money raised that aren't in Finances yet; the hub login adds each as income (date, amount, project and a likely
  category filled in) or marks it "Not hub income" (money raised for a partner, say; undo in Finance settings).
  When the hub login adds a win itself, a ticked "also add it to Finances" box does it in one step. Project leads
  can add wins but never see or change Finances. Needs `supabase/migrations/20270106000000_win_income.sql`.
- **Project budgets** (optional): set on a project's page or in its form, compared with the expenses linked
  to the project. Finances lists every project's budget, spending, what's left and income. Budgets are
  stored with the finance settings, so project leads never see them.
- **Quarterly email**: on the first day of each quarter of the hub's financial year, the nightly job emails
  the hub's address (through Brevo) last quarter's totals and how many expenses lack a receipt. Only hubs
  with entries get it; it can be turned off in Finance settings.
  Budgets and the quarterly email need `supabase/migrations/20270107000000_budgets_reminders.sql`.
- **Import** brings in a spreadsheet the hub already keeps (Excel, Google Sheets or CSV), one entry per row.
  Columns are matched automatically and can be changed: the main ones are Date, Money in, Money out (or one Amount
  column), Category, Vendor or donor, and Description or note, with Reference, Project and Notes under "More columns". Either one amount column (with an optional
  income/expense column, or minus signs and brackets for expenses) or separate money in and money out columns.
  Amounts like `$1,234.56`, `(45.00)` and `1.234,56` are understood, totals rows are left out, and rows already in
  Finances (same date, kind, amount and description) are skipped, so importing the same file twice adds nothing.
- A **profit and loss summary** (Revenue and Expense headings, one line per category with its total, Total rows,
  no dates) is recognised too. Each line becomes one entry on a date the hub picks (the end of the period),
  in the category of the same name, with any group heading in its notes. The file's own Total rows are used to
  check the lines add up; with several amount columns (say 2025 and 2026), the hub picks which one.

## Uptime and usage

- **Uptime alerts**: a free UptimeRobot account (or similar) checks two addresses every 5 minutes and emails
  when either stops answering: `https://hubkeeper.org` (the website) and
  `https://<project>.supabase.co/functions/v1/files?health` (the `files` function and the database; answers
  `ok`, or `down` with status 503, and nothing else; no key needed). The database also has
  `rest/v1/rpc/health?apikey=<publishable key>`, which answers `"ok"`. The regular check also counts as activity, so a free Supabase project isn't paused
  for being idle.
- **Usage**: Cloudflare Web Analytics (Workers & Pages > hubkeeper-site > Metrics > Web Analytics) counts
  page visits without cookies. The privacy policy mentions it.

## Other languages

Hubkeeper is written in English. People can read it in their own language with their browser's built-in
translation (Chrome, Edge, Safari, Firefox):

- Names people typed in (members, hubs, files), email addresses and a few product names are marked
  "don't translate", so the browser leaves them as they are. Everything else translates.
- People whose browser is set to another language see a short tip on Home with the steps for their browser,
  until they close it. The same steps are under **Account → Language**.
- What people type is always saved as typed.

To choose which languages to translate Hubkeeper into properly later, the global admin page has
**Hubs by country and language**: approved hubs per country, and the languages that would help the most hubs
(from each country's main languages, in `src/languages.js`). It can be downloaded as a spreadsheet. It shows
only countries and counts, nothing from inside hubs.

## Error alerts

When something breaks for someone, Hubkeeper records it: crashes in the page, changes that couldn't
be saved, and failures in the `google` and `files` functions. Each report has what went wrong, the
page (never which member or project), the app version, the browser and the hub. Email addresses are
blanked out, and nothing anyone typed is sent. Being offline and browser extensions aren't reported.
The same problem is counted rather than recorded again, and at most 300 new problems a day are kept.

The Global admin page lists them under **Problems**, with **Copy details** (everything needed to fix
it) and **Mark fixed** (if it happens again, it comes back). Every hour at :17, if there's a new problem,
the `files` function emails the global admins one list through Brevo's email API, from
`no-reply@hubkeeper.org`. Each problem is emailed once.

Setting it up:
1. Run `supabase/migrations/20270101000000_error_reports.sql` in the SQL editor.
2. Paste the new `supabase/functions/files/index.ts` into the `files` function and deploy it, and the
   new `supabase/functions/google/index.ts` into the `google` function and deploy it.
3. In Brevo: **SMTP & API > API Keys > Generate a new API key** (this is an API key, not the SMTP key
   used for sign-in emails). Choose **Restricted** access with **Transactional email: All** and
   everything else **None**. Add it in Supabase > Edge Functions > Secrets as `BREVO_API_KEY`.
   Brevo keys expire after 90 days unused, so the nightly run looks at Brevo's email numbers to keep
   it in use; if Brevo ever rejects the key, that shows under Problems. Renew it before its expiry date.
   Optional: `ALERT_EMAIL` (comma-separated) to send alerts somewhere other than the global admins'
   sign-in addresses, and `ALERT_FROM` for another sender on an authenticated domain.
4. To try it, run `select public.report_error('app', 'Test alert, please ignore');` in the SQL
   editor. It shows on the Global admin page straight away, and the email arrives at the next :17.

## Deleting accounts

- **A hub** uses "Delete this hub" on its Account page and types its name to confirm. It's deleted
  7 days later. Until then every page shows a banner with "Keep the hub", and the hub is emailed
  (through Brevo, if `BREVO_API_KEY` is set). The nightly run deletes the hub's stored files from R2,
  cancels its Google connection with Google, then deletes its sign-in, which takes every record of the
  hub with it (including its conversations with other hubs). The only global admin can't delete their
  hub account.
- **Only hub accounts** (the hub's shared email) can delete. A hub email whose request is waiting or
  was declined has "Delete my account" on its screen (deleted straight away). Project leads can't
  delete their accounts themselves: they ask their hub or email seattleshapers@gmail.com, and their
  access ends anyway when they stop leading an active project (30 days after it's completed).
- Backups age out on their usual schedule (14 daily, 12 monthly) and are never used to bring a
  deleted hub back.

Setting it up: run `supabase/migrations/20270102000000_account_deletion.sql` in the SQL editor, and
deploy the new `supabase/functions/files/index.ts` to the `files` function.

## Terms of use

`public/terms.html`, linked from the welcome, sign-up, Account and privacy pages. Signing up counts as
agreeing (stated under the sign-up buttons), and is recorded on the account (`terms_version` in its
user details). Accounts that haven't agreed to the current version see a banner with "I agree". When
the terms change in a way that matters, update the page and `TERMS_VERSION` in `src/main.js`, and
everyone is asked again.

## Project leads

A member who leads a project that isn't Completed can sign in with their own email address
(hubkeeper.org/#lead to create the account, or Continue with Google). The database recognises
them by matching that email to the member's email in the hub, so nothing needs switching on.
On the project page, leadership can press "Invite … to Hubkeeper" to send them the link (from the
hub's Gmail when Google is connected; otherwise the text is shown to copy).

A lead sees Projects, Calendar and Documents only:
- All the hub's projects; they change only the ones they lead (tasks, team, description, status),
  and can't create or delete projects or hand the lead role to someone else.
- The whole calendar; they create and change only meetings linked to their project. Invites go out
  from the hub's Google Calendar, and they can email only their project team.
- Members' names and emails only (for teams and tasks). No attendance, messages or Account page.
- Documents: each project gets its own folder automatically (renamed with the project; it can't be
  deleted while the project exists). The lead can add, rename, move and delete files there. Leadership
  can mark other folders "Open to project leads" so leads can open (not change) them.

Access ends when they no longer lead an active project (someone else made lead, or their email changed on the
member record) and comes back if they lead one again. When their project is Completed they keep a sign-in for
30 more days, only to add its wins (Impact); tasks, meetings, team and files close straight away
(`supabase/migrations/20270104000000_lead_win_grace.sql`).
The rules live in `supabase/migrations/20261228000000_project_leads.sql` and in both edge functions.

## Leadership handover

Each hub signs in with its own shared account, so a new team takes over by receiving the hub
email login. Change the password, then use Account > "Sign out of all devices" so last year's
team is signed out everywhere.
Changing a Google account's password cuts Hubkeeper's access to its Gmail, so afterwards press
"Connect Google" on the Account page again.
