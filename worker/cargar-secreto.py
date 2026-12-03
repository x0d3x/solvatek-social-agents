#!/usr/bin/env python3
"""Carga un secreto del Worker solvatek-social-agents por nombre.
Uso: python3 cargar-secreto.py NOMBRE_SECRETO   (el valor llega por stdin)
El valor nunca va por argv ni por archivo, y no se imprime."""
import sys, os, subprocess
sys.path.insert(0, "/opt/muse/skills/custom-connector-setup/bin")
import dynamic_credentials as dc

if len(sys.argv) != 2:
    print("uso: cargar-secreto.py NOMBRE_SECRETO")
    sys.exit(2)
nombre = sys.argv[1]
valor = sys.stdin.read().strip()
if not valor:
    print("ERROR: stdin vacío")
    sys.exit(1)

entry = dc.dynamic_credential_entry("custom.cloudflare", "access_token")
env = dict(os.environ)
env["CLOUDFLARE_API_TOKEN"] = entry["surrogate"]
env["WRANGLER_SEND_METRICS"] = "false"
p = subprocess.run(
    ["npx", "-y", "wrangler@4", "secret", "put", nombre],
    cwd=os.path.dirname(os.path.abspath(__file__)), env=env, input=valor,
    capture_output=True, text=True, timeout=300,
)
out = (p.stdout + "\n" + p.stderr).replace(entry["surrogate"], "[TOKEN]")
if valor in out:
    out = out.replace(valor, "[VALOR]")
print(out[-1200:])
print("EXIT:", p.returncode)
sys.exit(p.returncode)
