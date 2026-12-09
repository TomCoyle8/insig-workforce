import sys,re
s=open(sys.argv[1],encoding='utf-8').read()
s=s.replace('<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.js"></script>','<script src="mock-sb.js"></script>')
s=re.sub(r"const TURNSTILE_SITEKEY = '[^']*';","const TURNSTILE_SITEKEY = '';",s)
s=s.replace('<script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" async defer></script>','')
open(sys.argv[2],'w',encoding='utf-8').write(s)
print('mock' in s, "TURNSTILE_SITEKEY = ''" in s)
