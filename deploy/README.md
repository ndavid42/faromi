# Running Farömi on the Raspberry Pi 400

The server is one Node.js program (`release/server.mjs`) that also serves the game page
(`release/index.html`). Players open `https://faromi.ndavid.eu`, and the Cloudflare Tunnel
forwards it to the Pi on port 2567. Tables are saved to a file, so a restart or power cut
doesn't lose a match in progress.

## 1. Install Node.js 22 (once)

```sh
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt-get install -y nodejs git
node -v    # v22.x
```

## 2. Get the code and build it (once)

The repository is private, so the Pi needs access to GitHub. The easiest way is the GitHub CLI:

```sh
sudo apt-get install -y gh
gh auth login            # choose GitHub.com, HTTPS, log in with a browser code
gh repo clone ndavid42/faromi ~/faromi
cd ~/faromi
npm ci
npm run release          # builds release/server.mjs and release/index.html
```

Try it: `npm run serve`, then open `http://<pi-address>:2567` from another computer on your
network. Stop it with Ctrl+C.

## 3. Run it as a service (once)

```sh
mkdir -p ~/faromi-data
sed "s/YOURUSER/$USER/g" deploy/faromi.service | sudo tee /etc/systemd/system/faromi.service
sudo systemctl daemon-reload
sudo systemctl enable --now faromi
systemctl status faromi        # should say "active (running)"
curl http://localhost:2567/health
```

Logs: `journalctl -u faromi -f`.

## 4. Add the hostname to your Cloudflare Tunnel (once)

The tunnel you already use for ndavid.eu can carry the game too: add one more route for it.
WebSockets work through Cloudflare without any extra setting.

- **If the tunnel is managed in the Cloudflare dashboard:** open Zero Trust → Networks →
  Tunnels, pick your tunnel, choose *Configure*, and add a route (published application /
  public hostname): subdomain `faromi`, domain `ndavid.eu`, service type `HTTP`, URL
  `localhost:2567`. Save. Cloudflare creates the DNS record by itself.
- **If the tunnel uses a `config.yml` on the Pi:** add this rule above the final catch-all
  rule in the `ingress:` list, then run `cloudflared tunnel route dns <tunnel-name> faromi.ndavid.eu`
  and `sudo systemctl restart cloudflared`:

  ```yaml
    - hostname: faromi.ndavid.eu
      service: http://localhost:2567
  ```

Then open `https://faromi.ndavid.eu`: the setup screen has an *Online* tab.

## Updating

```sh
cd ~/faromi && ./deploy/update.sh
```

It pulls the newest code, rebuilds, restarts the service and checks `/health`. Tables in
progress are saved on shutdown and come back after the restart; players reconnect by themselves.

## Settings

Set these in the service file (`Environment=` lines), then `sudo systemctl daemon-reload && sudo systemctl restart faromi`:

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | 2567 | Port the server listens on |
| `DATA_FILE` | `release/data/tables.json` | Where tables are saved |
| `PAGE` | `release/index.html` | The game page it serves |
