"""Private single-user LAN preview. Do not expose directly to the internet."""
import argparse
import ipaddress
import os
from pathlib import Path
import secrets
import sys

p = argparse.ArgumentParser(description=__doc__)
p.add_argument("--host", required=True, help="Computer's private IPv4 LAN address")
p.add_argument("--network", required=True, help="Trusted LAN subnet, e.g. 192.168.1.0/24")
p.add_argument("--port", type=int, default=7283)
a = p.parse_args()
host = ipaddress.IPv4Address(a.host)
network = ipaddress.IPv4Network(a.network, strict=False)
private = [ipaddress.IPv4Network(n) for n in ("10.0.0.0/8","172.16.0.0/12","192.168.0.0/16")]
if not any(network.subnet_of(n) for n in private) or host not in network:
    p.error("Use a private LAN address and subnet.")
token = secrets.token_urlsafe(32)
root = Path(__file__).resolve().parent.parent
os.environ.update(SAVEGARAGE_HOST=str(host), SAVEGARAGE_ALLOW=str(network),
                  SAVEGARAGE_PORT=str(a.port), SAVEGARAGE_TOKEN=token,
                  SAVEGARAGE_NO_BROWSER="1", SAVEGARAGE_DATA=str(root / "data-web"))
print(f"Open on your trusted Wi-Fi: http://{host}:{a.port}/?sg_token={token}", flush=True)
print("Private LAN only. Do not forward this port or share the session URL.", flush=True)
sys.path.insert(0, str(root / "engine"))
import app
app.main()
