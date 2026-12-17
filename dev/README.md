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
2. `python mobile_patch.py site/index.html`, then `python push_patch.py site/index.html` (notifications), then `python training_patch.py site/index.html` (Training, opening animation, logo mark, phone tab bar), then `python extras_patch.py site/index.html` (reports, payroll, payslips, compliance, swaps, availability, shout-outs, announcements), then `python unslop_patch.py site/index.html` (messages-style chat, pages split into buttons, quieter type)
3. Precompile: start `python save_server.py . 5179` and open `http://localhost:5179/` in a browser. In the browser console:
   - Load Babel 7.23.5 into the page.
   - Compile the `text/babel` script from `site/index.html` with `{ presets: ['react'], comments: false, compact: true, minified: true }`.
   - Send the result with `PUT /__save/app.js`.
   - For the styles: load a test page that still uses the Tailwind CDN, add every class name from the source to a hidden element, then `PUT` the generated Tailwind `<style>` to `/__save/app.css`.
4. Copy `icon-*.png` and `apple-touch-icon.png` into `build/`. The ones already at the top of this repo are fine.
5. `python finalize.py`, then copy `dist/*` to the top of the repo.

To change only the home page, edit `home/index.html` and copy it to the top of the repo as `index.html`.

## Admin page

`hq-guazmayv2k/index.html` at the top of the repo is plain HTML with no build step. To change the admin password, run `python make_admin_hash.py <username>`, then run the SQL it prints in the Supabase SQL editor. Don't commit that SQL.
