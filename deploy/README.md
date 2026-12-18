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

```sh
git clone https://github.com/ndavid42/faromi.git ~/faromi
cd ~/faromi
npm ci
npm run release          # builds release/server.mjs and release/index.html
```

(If the repository is private, the Pi needs a GitHub login first: `sudo apt-get install -y gh`,
`gh auth login`, then `gh repo clone ndavid42/faromi ~/faromi`.)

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

## 5. Sign-in for accounts and ranked matches

Players can always play as guests. To let them sign in (needed for ranked matches, ratings
and match history), turn on one or both methods. The secrets go in `/etc/faromi.env`, which only
root can read:

```sh
sudo install -m 600 /dev/null /etc/faromi.env
sudo nano /etc/faromi.env      # add the lines below
sudo systemctl daemon-reload && sudo systemctl restart faromi
```

**Email codes** (the player types their address and gets a 6-digit code). Any SMTP account
works; with Gmail, turn on 2-step verification and create an *app password*
(Google Account → Security → App passwords), then:

```
SMTP_URL=smtps://yourname%40gmail.com:the16letterapppassword@smtp.gmail.com:465
MAIL_FROM=Farömi <yourname@gmail.com>
```

(`%40` stands for the `@` in the user name; leave the spaces out of the app password.)

**Sign in with Google.** In the [Google Cloud console](https://console.cloud.google.com/apis/credentials),
create a project, set up the OAuth consent screen (External, app name "Farömi"), then
*Create credentials → OAuth client ID → Web application* with **Authorized JavaScript origins**
`https://faromi.ndavid.eu`. No redirect URI is needed. Put the client ID in the file:

```
GOOGLE_CLIENT_ID=1234567890-abc.apps.googleusercontent.com
```

Accounts, ratings and match history are stored in `~/faromi-data/faromi.db` (SQLite).

### Nightly backup

`deploy/backup.sh` takes a consistent copy of the database (safe while the server runs) plus the
saved tables, keeps the last 7 in `~/faromi-data/backups`, and copies each one over SSH to another
machine, which keeps 60 days. To set it up for a second Pi (here `pi@raspi3`, change it to yours):

```sh
# 1. Let this Pi log in to the other one without a password (once):
[ -f ~/.ssh/id_ed25519 ] || ssh-keygen -t ed25519 -N "" -f ~/.ssh/id_ed25519
ssh-copy-id pi@raspi3

# 2. Install the timer (it runs at 3:30 every night):
cd ~/faromi && git pull
sed -e "s/YOURUSER/$USER/g" -e "s#BACKUPTARGET#pi@raspi3:faromi-backups#" deploy/faromi-backup.service | sudo tee /etc/systemd/system/faromi-backup.service >/dev/null
sudo cp deploy/faromi-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now faromi-backup.timer

# 3. Run it once now and check it worked:
sudo systemctl start faromi-backup && journalctl -u faromi-backup -n 5
```

Leave out step 1 and use `-e "s#BACKUPTARGET##"` in step 2 if you only want R2 (below).

#### Off-site copy in Cloudflare R2

1. In the Cloudflare dashboard, R2: create a bucket (e.g. `faromi-backups`). Under its Settings,
   add an Object lifecycle rule: delete objects 60 days after upload.
2. R2, Manage API tokens: create a token with **Object Read & Write** on that bucket only.
   Note the Access Key ID, the Secret Access Key and your Account ID.
3. On the Pi, put them in a file only root can read:

```sh
sudo install -m 600 /dev/null /etc/faromi-backup.env
sudo nano /etc/faromi-backup.env
#   R2_ACCOUNT_ID=...
#   R2_ACCESS_KEY_ID=...
#   R2_SECRET_ACCESS_KEY=...
#   R2_BUCKET=faromi-backups
#   R2_JURISDICTION=eu     (only if the bucket was created with the EU location restriction)
sudo systemctl daemon-reload && sudo systemctl start faromi-backup && journalctl -u faromi-backup -n 5
```

To restore a backup: `sudo systemctl stop faromi`, unpack it
(`tar -xzf faromi-<date>.tar.gz -C ~/faromi-data`, which puts back `faromi.db` and `tables.json`),
then `sudo systemctl start faromi`.

## Updating

```sh
cd ~/faromi && ./deploy/update.sh
```

It pulls the newest code, rebuilds, restarts the service and checks `/health`. Tables in
progress are saved on shutdown and come back after the restart; players reconnect by themselves.

### Automatic updates

Once set up, the Pi checks GitHub every five minutes and deploys a new version by itself
(the repository must be public, or the Pi needs a GitHub login). While anyone is connected to a
table it waits, for at most three hours. Open pages then show a "new version" notice with a
reload button. Set it up once:

```sh
cd ~/faromi && git pull
sed "s/YOURUSER/$USER/g" deploy/faromi-autodeploy.service | sudo tee /etc/systemd/system/faromi-autodeploy.service >/dev/null
sudo cp deploy/faromi-autodeploy.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now faromi-autodeploy.timer
```

See what it did: `journalctl -u faromi-autodeploy -n 30`. Turn it off:
`sudo systemctl disable --now faromi-autodeploy.timer`.

## Error reports

When something breaks in a player's browser, the page sends the error (message, where, build,
browser, screen size; nothing about the player) to the server. The server prints it to the service
log and keeps it in `errors.jsonl` next to the saved tables (`~/faromi-data/errors.jsonl` on the Pi,
rotated at 2 MB). To read the latest ones:

```bash
~/faromi/deploy/errors.sh        # the last 20
~/faromi/deploy/errors.sh 50     # the last 50
```

## Settings

Set these in the service file (`Environment=` lines), then `sudo systemctl daemon-reload && sudo systemctl restart faromi`:

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | 2567 | Port the server listens on |
| `DATA_FILE` | `release/data/tables.json` | Where tables are saved |
| `PAGE` | `release/index.html` | The game page it serves |
| `DB_FILE` | `faromi.db` next to `DATA_FILE` | Accounts, ratings, match history |
| `SMTP_URL`, `MAIL_FROM` | none | Email sign-in codes |
| `GOOGLE_CLIENT_ID` | none | Sign in with Google |
| `RANKED_TURN_SECONDS` | 120 | Turn timer at ranked tables |
