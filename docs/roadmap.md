# Roadmap

Improvements agreed on 24 December 2026, most important first. Tick them off as they ship.

## Protecting hubs' data
- [x] **1. Backups.** Supabase's free plan has no backups we can restore from, so Hubkeeper makes its own.
- [x] **2. Export.** A "Download as spreadsheet" button for members, attendance, projects and events.
- [x] **3. Undo and a recycle bin.** Deleted things can be brought back for 30 days, instead of being gone after one confirmation.

## Usability
- [x] **4. Search across the app.** One box that finds members, projects, events and files.
- [ ] **5. Languages.** Offer a few languages besides English (for example Spanish, French, Portuguese, Arabic).
  - [x] Step 1: browser translation works well (names, emails and file names are never translated; a tip shows how), and the global admin page counts hubs by country and language.
  - [ ] Step 2: proper, reviewed translations into the languages that would help the most hubs, chosen from that count.
- [x] **6. Hub reports.** Attendance trends, most and least active members, projects completed this year.
- [x] **7. First-time guidance.** A short checklist for a new hub: add members, connect Google, create the first event.

## Trust and accounts
- [x] **8. Terms of use.** A terms page next to the privacy policy.
- [x] **9. Account deletion.** A hub can delete its own account and data.
- [x] **10. Error alerts.** Get an email when the app breaks for someone, with the details needed to fix it.

## Smaller touches
- [x] Unread badges on Messages in the sidebar.
- [x] A pass over the busiest pages (attendance, calendar) on a phone screen.

## Added since
- [x] Project impact ("wins") and an Impact section on Reports.
- [x] **Finances.** Income and expenses, receipts, a profit and loss statement for any period and a download for fiscal sponsors and tax returns; only the main hub login sees it.
- [x] Finances import (lists and profit and loss summaries), money raised in project wins suggested as income.
- [x] Project budgets, a Monday summary to project leads, and a quarterly Finances email.
- [x] Uptime alerts and privacy-friendly usage stats (set up in UptimeRobot and Cloudflare).

## Ideas for later
- [ ] Two-step sign-in (authenticator app) for the shared hub login.
- [ ] A guided leadership handover: new email and password, sign out every device, review project leads.
- [ ] An activity log of who changed or deleted what.
- [ ] Security headers (Content-Security-Policy, Strict-Transport-Security).
