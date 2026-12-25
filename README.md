# mycast

Tick news articles, press play, and listen to them one after the other. An installable iPhone web app.

## Setup (once)

1. The repository must be public, unless your GitHub plan includes Pages for private repositories.
2. In the repository: **Settings → Pages → Source → GitHub Actions**.
3. **Actions → Deploy → Run workflow**, and wait for the green tick.
4. Open `https://<your-user>.github.io/mycast/` in Safari, then **Share → Add to Home Screen**.

Every push to `main` is deployed automatically. That keeps the current article list.
To collect new articles: **Actions → Deploy → Run workflow**. Nothing runs on a schedule.

## Limits

- Offline, the app and the last article list open, but audio needs a connection.
- Articles are only listed when a recording was found for them.
