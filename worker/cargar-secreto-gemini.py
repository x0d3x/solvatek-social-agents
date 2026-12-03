#!/usr/bin/env python3
"""Carga GEMINI_API_KEY como secreto del Worker solvatek-social-agents.
La clave llega por stdin (nunca por argv ni por archivo) y se pasa por
stdin a `wrangler secret put`. No imprime la clave ni el token."""
import sys, os, subprocess
sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
import dynamic_credentials as dc

clave = sys.stdin.read().strip()
if not clave:
    print("ERROR: stdin vacío")
    sys.exit(1)

entry = dc.dynamic_credential_entry("custom.cloudflare", "access_token")
env = dict(os.environ)
env["CLOUDFLARE_API_TOKEN"] = entry["surrogate"]
env["WRANGLER_SEND_METRICS"] = "false"
worker_dir = os.path.dirname(os.path.abspath(__file__))
p = subprocess.run(
    ["npx", "-y", "wrangler@4", "secret", "put", "GEMINI_API_KEY"],
    cwd=worker_dir, env=env, input=clave,
    capture_output=True, text=True, timeout=300,
)
out = (p.stdout + "\n" + p.stderr).replace(entry["surrogate"], "[TOKEN]")
if clave in out:
    out = out.replace(clave, "[CLAVE]")
print(out[-1500:])
print("EXIT:", p.returncode)
sys.exit(p.returncode)
