# mycast

Personal iPhone PWA: tick news articles, press play, hear them one after the other.
Svelte 5 (runes) + Vite, plain JavaScript, no backend. Hosted on GitHub Pages.
The owner works only from an iPhone, so keep explanations short and never require a computer.

## How it works

1. `.github/workflows/deploy.yml` runs on every push to `main` (keeps the current article list) and by
   hand (collects new articles). Do not add a schedule: the owner does not want n-tv crawled.
2. `scripts/fetch-articles.mjs` reads the feeds in `scripts/sources.mjs`, looks for each article's
   recording (`findAudio` in `scripts/lib/parse.mjs`) and writes `public/articles.json` (not committed).
   The previously deployed copy is its memory between runs.
3. The app loads that file and streams the audio from the publisher.

| Change | File |
| --- | --- |
| Server: feed, audio lookup | `server/news.mjs` |
| Server: web and API | `server/app.mjs`, `Dockerfile`, `compose.yml` |
| News sources | `scripts/sources.mjs` |
| Finding audio in pages | `scripts/lib/parse.mjs` |
| Queue and playback | `src/lib/player.svelte.js` |
| Colours, sizes | `src/app.css` |
| Screens | `src/App.svelte`, `src/components/` |
| Manifest, base path, caching | `vite.config.js` |

The planned move to the owner's server and the AI briefing are described in `docs/plan.md`.

## Two ways it is hosted

- **Docker** (`.github/workflows/image.yml` builds `ghcr.io/alarie/mycast`): built with
  `APP_TARGET=server`, shows the whole feed and looks audio up when an article is ticked.
- **GitHub Pages**: described above. To be removed once the server runs.
`__SERVER__` tells them apart in the app.

## Waiting list

A ticked article without audio moves to `player.waiting`. The app asks the server again every 5
minutes while it is open and on return to it, appends the article to the queue once it has audio, and
gives up after an hour. Its row shows a note for a few seconds, then leaves the list until the wait
is over. `src/lib/scroll.js` keeps the scroll position when rows above come or go.

## Commands

- `npm run build:server && npm start`: the server version on port 8080.

- `npm run check`: tests and build. Must pass before pushing.
- `npm run articles`: collect articles; needs access to the news sites, which cloud sessions may
  not have. Then read the "Collect articles" step in the Actions log instead.

## Rules

- Only `main` is deployed. Work on another branch goes live when it is merged.
- Use one `<audio>` element and start the next article synchronously in its `ended` event.
  Otherwise iOS stops between articles on a locked phone.
- Nothing in the build may vary between runs of the same commit (no timestamps), or every
  rebuild would look like an app update.
- The site is public: no secrets, and no article text or audio files, only titles and links.
- Design for a 390px wide screen, light and dark, touch targets of at least 44px, safe areas.
- If the icon changes, regenerate the PNGs in `public/` from `favicon.svg`.
