# Building the app

The files at the top of the repo are the built site: the home page, and the app in `app/`. This folder has what they are built from.

- `index-source.html` – the app source (React with JSX, Tailwind classes)
- `build_site.py` – switches the source to Supabase logins and data: `python build_site.py index-source.html site/index.html`
- `mobile_patch.py` – phone layout (bottom tab bar, day-by-day schedule, stock cards, safe areas): `python mobile_patch.py site/index.html`
- `home/index.html` – the home page (plain HTML and CSS, no build step)
- `finalize.py` – makes `dist/` (the home page at the top, the app in `dist/app/`) from `home/index.html`, `site/index.html` and the precompiled `build/app.js` and `build/app.css`
- `save_server.py` – local helper used for precompiling: `python save_server.py <folder> 5179`
- `mock-sb.js`, `make_test.py` – an offline stand-in for Supabase, for testing on localhost without the captcha

## Steps

Run these from a working folder that holds `index-source.html` and the scripts.

1. `python build_site.py index-source.html site/index.html`
2. `python mobile_patch.py site/index.html`, then `python push_patch.py site/index.html` (notifications), then `python training_patch.py site/index.html` (Training, opening animation, logo mark, phone tab bar), then `python extras_patch.py site/index.html` (reports, payroll, payslips, compliance, swaps, availability, shout-outs, announcements), then `python unslop_patch.py site/index.html` (messages-style chat, pages split into buttons, quieter type), then `python security_patch.py site/index.html` (private staff details, two-step login, background bot check, change history)
3. Precompile: `node compile.mjs` (needs `@babel/standalone@7.23.5` and `tailwindcss@3.4.17`). It writes `build/app.js` and `build/app.css`.
4. Copy `icon-*.png` and `apple-touch-icon.png` into `build/`. The ones already at the top of this repo are fine.
5. `python finalize.py`, then copy `dist/*` to the top of the repo.

`vendor/` holds React, Lucide and supabase-js, copied from npm, so the app loads no code from other sites except Cloudflare's bot check. `finalize.py` also writes the content security policy. Inline scripts are allowed by their hash, so run it again after any change to one.

## Database

Run the files in `supabase/` in this order: `schema.sql`, `training.sql`, `extras.sql`, `push.sql`, `platform-admin.sql`, and always `security.sql` last. Running an older file again brings back its looser rules until `security.sql` runs again.

Release order: `security.sql`, then the three functions (`staff-admin`, `push`, `platform-admin`), then the site.

To change only the home page, edit `home/index.html` and copy it to the top of the repo as `index.html`.

## Admin page

`hq-guazmayv2k/index.html` at the top of the repo is plain HTML with no build step. To change the admin password, run `python make_admin_hash.py <username>`, then run the SQL it prints in the Supabase SQL editor. Don't commit that SQL. The page has a content security policy that allows its script by hash, so update the hash in the `Content-Security-Policy` tag after changing the script. The first login asks you to set up two-step login.
