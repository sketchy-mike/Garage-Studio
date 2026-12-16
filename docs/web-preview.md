# Garage Studio browser preview

Single-user, trusted private Wi-Fi only. This is not an internet deployment.
Install Python 3.12 and run `python -m pip install -r requirements.txt`.
Find the host computer's IPv4 address and subnet, then run:

```
python scripts/run_web.py --host 192.168.1.20 --network 192.168.1.0/24
```

Replace the example addresses with your own. Open the printed session URL in Chrome on your phone.
Keep the host running. Do not port-forward the service. The session URL is secret and HTTP is not encrypted.
Web data is stored separately in data-web. Use copies of saves until tested.
A hosted version needs HTTPS, private access control, persistent storage, and a review of console transfer and external service behavior.
