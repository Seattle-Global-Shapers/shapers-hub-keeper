# shapers-hub-tracker

Website for the Global Shapers hub tracker and manager.

> **Status: first draft (clickable prototype).** Everything runs in the browser with made-up sample data.
> Nothing is connected yet: sign-in, Google Calendar, email and file storage are simulated, and
> changes reset when the page is reloaded. This version is for reviewing the layout and features.

## What it does

Each hub's leadership team signs in with the hub's shared account and can:

- **Home**: a dashboard of boxes the hub can reorder, remove and add.
- **Members**: profiles with age, age-out date (members move to Alumni automatically at 30),
  Toplink access, attendance rate and projects. Columns can be customised.
- **Attendance**: a grid of members against past events. Monthly meetings count for everyone,
  project meetings count for that project's team, and coming to any event earns credit.
  Excused absences never count. Walk-ins can be marked present.
- **Projects**: a board by status, with tasks (title, details, assignee, due date),
  status history and linked meetings. "Notify by email" on projects and tasks.
- **Calendar**: month view and upcoming list. Events are created in the hub's Google Calendar
  with a Google Meet link, and guests' replies show in the app. Other hubs can be invited.
- **Documents**: a file cabinet with folders (Onboarding, Charter, Monthly Meetings, Notes,
  Projects, Finance, Photos).
- **Messages**: private conversations between hubs, plus an "All hubs" announcements channel
  that only global admins can post in.
- **Account**: hub details, logo, colour themes, Google Calendar connection, email notification
  settings, and "Sign out of all devices" for leadership handover.
- **Import**: members and projects from Excel (.xlsx) or CSV files, with column matching,
  a preview and a list of what changed.
- **Global admin**: approve or decline new hubs.

## Files

| File | What it is |
|---|---|
| `index.html` | The page itself |
| `app.css` | All styling, including the colour themes |
| `app.js` | How every page works |
| `data.js` | The sample data used by the prototype |
| `countries.js` | The country list used in dropdowns |

## Trying it

Open `index.html` in a web browser, click **Sign in**, then **Continue with Google**.
Any button signs you in to the sample hub.

## Planned setup (not built yet)

All free tiers:

- **Hosting**: Cloudflare Pages
- **Sign-in, database and messaging**: Supabase
- **Calendar invites, Meet links and notification emails**: the hub's own Google account
  (Google Calendar and Gmail permissions, which need Google's approval before wide release)
- **File storage**: Cloudflare R2
- **Hubs without Google email**: email and password sign-in; an email service such as Brevo
  can be added later for their invites and notifications
