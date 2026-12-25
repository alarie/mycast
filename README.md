# mycast

Tick news articles, press play, and listen to them one after the other. An installable iPhone web app.

## Setup (once)

1. The repository must be public, unless your GitHub plan includes Pages for private repositories.
2. In the repository: **Settings → Pages → Source → GitHub Actions**.
3. **Actions → Deploy → Run workflow**, and wait for the green tick.
4. Open `https://<your-user>.github.io/mycast/` in Safari, then **Share → Add to Home Screen**.

Every push to `main` is deployed automatically. That keeps the current article list.
To collect new articles: **Actions → Deploy → Run workflow**. Nothing runs on a schedule.

## Own server (Docker)

Every push to `main` also builds `ghcr.io/alarie/mycast:latest` (amd64 and arm64). On the server:

1. Copy `compose.yml` into a folder, for example `/opt/mycast`, and run `docker compose up -d` there.
2. Forward your HTTPS domain to `127.0.0.1:8080`. If the proxy runs in Docker itself, remove `ports`,
   put both containers in one network, and forward to `mycast:8080`.
3. For automatic updates, add this to `crontab -e`:
   `*/5 * * * * cd /opt/mycast && docker compose pull -q && docker compose up -d`

Here all articles are listed, and n-tv is contacted only when the app is used.

## Limits

- Offline, the app and the last article list open, but audio needs a connection.
- On GitHub Pages, articles are only listed when a recording was found for them.
