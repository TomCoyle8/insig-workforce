# .INSIG Workforce

Store operations for one or more locations: Floor Load, orders, the floor board, shifts, time off, stock, equipment checks, checklists, incidents and team chat.

**Website:** https://tomcoyle8.github.io/insig-workforce/  
**App (log in):** https://tomcoyle8.github.io/insig-workforce/app/

## How sign-in works

- **Owners** create an account with email and password (Cloudflare Turnstile security check), then set up their business.
- **Managers** get a login from the owner: an email login or an 8-digit code, with a temporary password.
- **Employees** get an 8-digit code and a temporary password from a manager. Everyone picks their own password the first time they log in.

Accounts and data live in Supabase. Row Level Security limits each person to the businesses they belong to, and employees can only change their own time clock, their requests and the work they are doing.

## Files

- `index.html` – the home page about .INSIG Workforce, with Log in, Create account and Employee login buttons
- `app/` – the app itself, precompiled so it opens fast on phones. `app/?start=signup` and `app/?start=staff` open those login tabs.
- `app/sw.js` – keeps the app's files on the device so it opens quickly next time (logins and business data are never cached)
- `sw.js` – removes the old service worker from when the app lived at the main address. Old links such as `…/#team` are forwarded to `app/`.
- `dev/` – the source and the build scripts (see `dev/README.md`)
- `supabase/schema.sql` – tables, access rules and helper functions
- `supabase/staff-admin.ts` – Edge Function that creates, resets and removes team logins
- `supabase/push.sql`, `supabase/push.ts` – phone and computer notifications: devices that turned them on, a trigger that sends each new alert or chat message, and the Edge Function that encrypts and sends them (deployed with Verify JWT off)
- `supabase/training.sql` – Training: lets employees save their own progress (only managers can sign off practical checks) and adds the `training` storage bucket for pictures in programs. Run once after `schema.sql`.
- `supabase/extras.sql` – lets employees save their own timesheets, availability, shout-outs, "I've read this" receipts and check logs (and nothing of anyone else's). Run once after `training.sql`.
- `supabase/platform-admin.sql`, `supabase/platform-admin.ts` – the site owner's admin: its tables, overview query and Edge Function (deployed with Verify JWT off; it checks its own login and limits wrong tries)
- `hq-guazmayv2k/` – the site owner's admin page. Nothing links to it and search engines are told not to list it. The login is checked by the platform-admin function; only a password hash is stored, in Supabase, never in this repo.

## Training

Managers build training programs in the app (Training tab): pages made of headings, text, pictures, videos, tips, numbered steps, links, and checks such as multiple choice, true or false, written answers, "I've read this" with a typed name, and practical sign-offs. Start from a template or blank, choose who it's for (everyone, by role, or picked people, per location), set a due date and pass mark, then publish. Staff get an alert, work through it on their phone, and managers see who has finished, scores, written answers and sign-offs waiting.

## Reports, payroll and the rest

- **Reports** tab (managers): sales and staffing (type in or paste daily sales, labour cost as a share of sales, and a staffing guide for the next 7 days from your labour target), payroll (hours from clock-ins with breaks, overtime after a set number of hours a week, CSV export, missed clock-out warnings, and branded payslips), compliance (equipment and checklist logs, incidents, certificates with expiry alerts 30 days ahead, CSV) and every location side by side.
- **Payslips**: from the payroll table. They carry the .INSIG Workforce branding and watermark with your company logo; you type in PAYE, USC, PRSI and any other deduction from your payroll software (the app doesn't work out tax), then print or save as PDF.
- **Shift swaps**: staff ask for cover, teammates who are free offer, a manager approves and the shift moves.
- **Availability**: staff set the days and hours they can work; scheduling warns when a shift clashes.
- **Shout-outs**: anyone can thank a teammate; a monthly leaderboard counts shout-outs and on-time shifts.
- **Announcements** in Team Chat with "I've read this" receipts and reminders to those who haven't.
- **Order texts**: text, WhatsApp or ring the customer from an order (uses your phone's own apps).
- **Onboarding**: a "New starter paperwork" Training template.

## On phones

The app has a phone layout with a bottom tab bar. To add it to the home screen:

- **iPhone (Safari):** Share → *Add to Home Screen*
- **Android (Chrome):** menu → *Add to Home screen* or *Install app*

## Notifications

Everyone can turn on notifications from the bell menu (**Phone notifications**). They get the same alerts as the bell: requests and answers, shifts they are given or that change, open shifts, call-outs, new orders and equipment problems, and optionally team chat. Each device is set up on its own, and signing out turns it off on that device.

- **Android and computers:** works in Chrome, Edge and Firefox, and Safari on a Mac.
- **iPhone and iPad:** add the app to the Home Screen first (iOS 16.4 or newer), open it from there, then turn notifications on.

## Install as a desktop app

Open the app (`/app/`) in Edge or Chrome, then use **Install .INSIG Workforce** in the address bar (Edge: *Apps → Install this site as an app*).
