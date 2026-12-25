# Plan: own server, audio on demand, morning briefing

Status: agreed direction for part 1, proposal for part 2. Nothing here is built yet.

## 1. Own server

The server hosts the app and a small API. n-tv is contacted only when someone uses the app.

| Request | What the server does |
| --- | --- |
| `GET /api/articles` | Reads the RSS feed (kept for 10 minutes) and returns all articles, without audio |
| `GET /api/audio?id=…` | Opens that one article page, runs `findAudio()`, remembers the result |

- The app asks for the audio when an article is ticked, not when it plays. The address must be known
  before the previous article ends, or iOS will not continue on a locked phone.
- Until an article is ticked the app cannot know whether it has a recording. If not, untick it and say so.
- `id` must be an article from the current feed, so the server cannot be used to open arbitrary pages.
- `scripts/lib/parse.mjs` can be reused unchanged. The server needs HTTPS for the app to be installable.
- The address changes, so the app must be added to the Home Screen again; the heard list starts empty.

## 2. Morning briefing

A nightly job on the server, for example at 5:00:

1. Ask an AI model with web search for the top stories and what is scheduled today, in German.
2. Save it as articles (format below), each with its sources.
3. Turn each text into an MP3 with a text-to-speech service.
4. The briefing appears at the top of the list and plays through the existing player.

If the job is run elsewhere, it sends the same JSON to `POST /api/briefing` with a secret token.

```json
{
  "date": "2026-12-26",
  "articles": [
    {
      "kind": "news | today",
      "title": "…",
      "text": "Written to be heard: full sentences, no lists or links",
      "sources": [{ "title": "…", "url": "https://…" }]
    }
  ]
}
```

- Reject a briefing with an empty text or without sources, and keep the previous one.
- Show the sources and that the text is AI-generated.
- Why not Apple's voices: a web app cannot start Safari's "Listen to Page", and the browser's own
  speech function is not dependable on a locked phone. MP3 files use the player that already works.

## Open

- What the server runs (system, Node or Docker, domain with HTTPS).
- Which AI and text-to-speech providers. API use is billed separately from a chat subscription.
