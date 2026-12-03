#!/usr/bin/env python3
"""Deploy de solvatek-social-agents con wrangler usando el token de
Cloudflare (cuenta personal) vía surrogante de credenciales.
No imprime el token. Uso: python3 deploy.py"""
import sys, os, subprocess
sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
import dynamic_credentials as dc

entry = dc.dynamic_credential_entry("custom.cloudflare", "access_token")
env = dict(os.environ)
env["CLOUDFLARE_API_TOKEN"] = entry["surrogate"]
env["WRANGLER_SEND_METRICS"] = "false"
p = subprocess.run(["npx", "-y", "wrangler@4", "deploy"],
                   cwd=os.path.dirname(os.path.abspath(__file__)),
                   env=env, capture_output=True, text=True, timeout=900)
out = (p.stdout + "\n" + p.stderr).replace(entry["surrogate"], "[TOKEN]")
print(out[-4000:])
print("EXIT:", p.returncode)
sys.exit(p.returncode)
