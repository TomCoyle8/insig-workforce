# .INSIG Workforce

Store operations for one or more locations: Floor Load, orders, the floor board, shifts, time off, stock, equipment checks, checklists, incidents and team chat.

**Live app:** https://tomcoyle8.github.io/insig-workforce/

## How sign-in works

- **Owners** create an account with email and password (Cloudflare Turnstile security check), then set up their business.
- **Managers** get a login from the owner: an email login or an 8-digit code, with a temporary password.
- **Employees** get an 8-digit code and a temporary password from a manager. Everyone picks their own password the first time they log in.

Accounts and data live in Supabase. Row Level Security limits each person to the businesses they belong to, and employees can only change their own time clock, their requests and the work they are doing.

## Files

- `index.html`, `app.js`, `app.css` – the app, precompiled so it opens fast on phones
- `sw.js` – keeps the app's files on the device so it opens quickly next time (logins and business data are never cached)
- `dev/` – the source and the build scripts (see `dev/README.md`)
- `supabase/schema.sql` – tables, access rules and helper functions
- `supabase/staff-admin.ts` – Edge Function that creates, resets and removes team logins

## On phones

The app has a phone layout with a bottom tab bar. To add it to the home screen:

- **iPhone (Safari):** Share → *Add to Home Screen*
- **Android (Chrome):** menu → *Add to Home screen* or *Install app*

## Install as a desktop app

Open the live app in Edge or Chrome, then use **Install .INSIG Workforce** in the address bar (Edge: *Apps → Install this site as an app*).
