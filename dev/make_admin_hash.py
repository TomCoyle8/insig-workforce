"""Make the SQL that sets (or changes) the admin login for the hidden admin page.
Usage: python make_admin_hash.py <username>
It asks for the password without showing it, then prints one SQL statement.
Run that statement in the Supabase SQL editor. Don't save it in the repo."""
import sys, os, base64, hashlib, getpass

ITERATIONS = 210_000
user = (sys.argv[1] if len(sys.argv) > 1 else input('Username: ')).strip().lower()
pw = os.environ.pop('INSIG_ADMIN_PW', None) or getpass.getpass('Password: ')
salt = os.urandom(16)
digest = hashlib.pbkdf2_hmac('sha256', pw.encode(), salt, ITERATIONS)
h = f"pbkdf2_sha256${ITERATIONS}${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"
print(f"insert into public.platform_admin (username, pass_hash) values ('{user}', '{h}') "
      f"on conflict (username) do update set pass_hash = excluded.pass_hash, updated_at = now();")
