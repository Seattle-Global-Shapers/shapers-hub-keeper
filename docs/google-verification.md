# Google verification for Calendar and Gmail

**Done:** Google verified both permissions and the branding (with the logo) in January 2027. Keep this page
for reference: changing the scopes, app name or logo, or the privacy policy's Google section, may need a new review.

Until Google verifies Hubkeeper's two sensitive permissions, a hub connecting Google sees
"Google hasn't verified this app", and at most 100 accounts can connect. Sign-in with Google
isn't affected. This page has everything to submit, in the order to do it.

Use the Google account that owns the Google Cloud project (seattleshapers@gmail.com) throughout.

## 1. Before submitting

1. **Privacy policy**: check that https://hubkeeper.org/privacy has the section
   "Google Calendar and Gmail".
2. **Domain ownership**: in [Google Search Console](https://search.google.com/search-console),
   add a **Domain** property for `hubkeeper.org` and verify it with the DNS (TXT) record Google
   shows, added in Cloudflare (hubkeeper.org > DNS > Records). Search Console may offer to add it
   to Cloudflare for you.
3. **Google Cloud > Clients > the web client**:
   - Authorized JavaScript origins: `https://hubkeeper.org` and `https://www.hubkeeper.org`.
   - Authorized redirect URIs: remove the `...supabase.co/auth/v1/callback` entry, so the list is
     empty. Google only verifies domains the applicant owns. Sign-in uses Google's own button, which
     doesn't need it.
4. **Google Auth Platform > Branding**:
   - App name `Hubkeeper`, user support email, developer contact email.
   - App home page `https://hubkeeper.org`, privacy policy `https://hubkeeper.org/privacy`.
   - Authorized domains: only `hubkeeper.org` (remove `supabase.co` if it's listed).
5. **Google Auth Platform > Data Access**: the sensitive scopes should be exactly
   `.../auth/calendar.events.owned` and `.../auth/gmail.send`. Remove `.../auth/calendar.events`
   if it's still there. (`openid`, `email` and `profile` are fine and need no review.)
6. **Reconnect the Seattle hub** so it uses the narrower calendar permission: Hubkeeper >
   Account > Disconnect, then Connect Google. This is also the start of the video below.

## 2. What to write

Google asks for an app description and a reason for each scope. Copy these.

**App description / how the app uses Google data**

(Hubkeeper is not an integration or automation service: each hub connects its own Google account,
and both permissions are used only for the features below.)

> Hubkeeper (hubkeeper.org) is a free, volunteer-run organising tool for local hubs of the
> Global Shapers Community, a network of young people started by the World Economic Forum. Each
> hub's leadership team uses one shared hub account to keep its member list, projects, tasks and
> events. A hub can choose to connect its own Google account on Hubkeeper's Account page, so that
> Hubkeeper puts the hub's events in its Google Calendar (with Google Meet links and invitations)
> and sends notification emails from the hub's Gmail. Google data is used only for these features,
> never shared, sold or used for advertising, and the hub can disconnect at any time.

**`https://www.googleapis.com/auth/calendar.events.owned`**

> When a hub organiser creates, edits or deletes an event in Hubkeeper, Hubkeeper creates, updates
> or deletes the same event in the hub's primary Google Calendar, adds a Google Meet link when the
> organiser asks for one, and adds the invited members as attendees so that Google Calendar emails
> the invitations and updates. Hubkeeper then reads back only the events it created (by the event
> IDs it stored) to show the organiser which guests replied yes, maybe or no. It never lists, reads,
> changes or deletes any other event. This is the narrowest scope that allows creating, updating,
> deleting and reading events on the user's own calendar: read-only scopes can't create events, and
> calendar.app.created only works on separate secondary calendars, so invitations wouldn't come from
> the hub's own calendar that its members know. The broader calendar and calendar.events scopes
> aren't requested.

**`https://www.googleapis.com/auth/gmail.send`**

> Hubkeeper sends short notification emails that the hub has switched on: when a member is added to
> a project team, when a task is assigned to them, a reminder two days before a task is due, and on
> Mondays a summary to each project lead of their project's tasks due that week.
> Emails are sent from the hub's own Gmail address so members can reply directly to their hub, and
> only to the email addresses of the hub's own members. Hubkeeper never reads, searches, changes or
> deletes any email; gmail.send is the narrowest Gmail scope that allows sending, and no other Gmail
> scope is requested. Sending from a
> separate email service would not let members reply to their hub's own inbox.

**If asked how the data is protected**

> The hub's Google refresh token is stored in a database table that no user account can read,
> protected by row-level security, and is used only by Hubkeeper's server-side function over
> encrypted connections (HTTPS/TLS). The database is encrypted at rest (AES-256) by Supabase, its
> host, and Google data isn't shared with any other company or AI provider. Hubkeeper keeps no
> copies of calendar or email content, only each Hubkeeper event's Google id, Meet link and guests'
> replies. Disconnecting revokes the token with Google and deletes it; the token is never in backups.
> The privacy policy's "Google Calendar and Gmail" and "How information is protected" sections
> cover this in full.

## 3. The video

Google wants a short screen recording (2 to 4 minutes is plenty) showing the permission screen and
each permission being used. Record on a computer, in English, and upload it to YouTube as
**Unlisted**.

1. **Start on https://hubkeeper.org**, signed in as the Seattle hub. Say or caption: "Hubkeeper is
   an organising tool for Global Shapers hubs."
2. **Account page > Connect Google.** When Google's window opens, click in its address bar so the
   full address is visible, including `client_id=...`, and pause for a few seconds. Google checks
   that this matches the project being reviewed.
3. **Google's permission screen**: show the app name Hubkeeper and the two permissions, tick both,
   and continue. Show "Connected to seattleshapers@gmail.com" in Hubkeeper.
4. **Calendar**: Calendar > New event. Add a title, a date, tick a member and "Add a Google Meet
   video call", and save. Then open Google Calendar (seattleshapers@gmail.com) and show the event
   with its Meet link and guest.
5. **Invitation and reply**: show the invitation in the guest's inbox, click **Yes**, then reload
   Hubkeeper and open the event to show the guest as **Going**.
6. **Gmail**: Projects > open a project > Add task, assign it to the member with "Notify by email"
   ticked, and save. Show the email arriving in the member's inbox, sent from
   seattleshapers@gmail.com. (Or show it in the hub's Gmail **Sent** folder.)
7. **Edit and delete**: edit the event's time and show Google Calendar update; delete it and show it
   disappear from Google Calendar.
8. **Disconnect**: Account > Disconnect, to show the hub can remove access.

Use a member email address you can open in the video, and test data only (no real members).

## 4. Submitting

1. Google Auth Platform > **Verification Center** (or Data Access) > **Prepare for verification** /
   **Submit for verification**.
2. Paste the texts from section 2 and the YouTube link, and confirm the contact email.
3. Google replies by email to the contact address, usually within a few days to a few weeks. They
   often ask follow-up questions or for a change to the video or privacy policy: reply to the same
   email thread. Nothing changes for hubs while it's under review.

Once approved, the "unverified app" screen goes away and the 100-account limit is lifted.
