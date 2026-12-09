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
- `supabase/platform-admin.sql`, `supabase/platform-admin.ts` – the site owner's admin: its tables, overview query and Edge Function (deployed with Verify JWT off; it checks its own login and limits wrong tries)
- `hq-guazmayv2k/` – the site owner's admin page. Nothing links to it and search engines are told not to list it. The login is checked by the platform-admin function; only a password hash is stored, in Supabase, never in this repo.

## On phones

The app has a phone layout with a bottom tab bar. To add it to the home screen:

- **iPhone (Safari):** Share → *Add to Home Screen*
- **Android (Chrome):** menu → *Add to Home screen* or *Install app*

## Install as a desktop app

Open the app (`/app/`) in Edge or Chrome, then use **Install .INSIG Workforce** in the address bar (Edge: *Apps → Install this site as an app*).
