import { XMLParser } from 'fast-xml-parser';

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@', isArray: (name) => name === 'item' });
const AUDIO_FILE = /\.(mp3|m4a|aac)(\?|#|$)/i;

const text = (node) => String(node?.['#text'] ?? node ?? '');

export function decode(value) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return value.replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (match, code) => {
    if (code[0] !== '#') return named[code.toLowerCase()] ?? match;
    const point = /^#x/i.test(code) ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
    return point <= 0x10ffff ? String.fromCodePoint(point) : match;
  });
}

// "+++ Kicker: Title" style feeds put a short lead-in before the first colon.
function splitTitle(raw) {
  const match = raw.match(/^(.{2,40}?): (.{10,})$/);
  return match ? { kicker: match[1], title: match[2] } : { kicker: '', title: raw };
}

// https://www.n-tv.de/politik/... -> "Politik"
function sectionOf(url) {
  const [first, ...rest] = new URL(url).pathname.split('/').filter(Boolean);
  return first && rest.length ? first[0].toUpperCase() + first.slice(1) : 'Other';
}

export function parseFeed(source, body) {
  const items = xml.parse(body)?.rss?.channel?.item;
  if (!items) throw new Error('not an RSS feed with items');
  return items.flatMap((item) => {
    const url = text(item.link).trim();
    if (!/^https?:\/\//.test(url)) return [];
    const published = new Date(text(item.pubDate));
    const enclosures = [item.enclosure ?? []].flat();
    const ofType = (type) => enclosures.find((e) => e['@type']?.startsWith(type))?.['@url'] ?? null;
    return [
      {
        id: url,
        url,
        source,
        section: sectionOf(url),
        ...splitTitle(decode(text(item.title)).trim()),
        published: (Number.isNaN(published.getTime()) ? new Date() : published).toISOString(),
        image: ofType('image/'),
        audioUrl: ofType('audio/'),
        audioFrom: ofType('audio/') ? 'feed' : null,
        duration: null,
      },
    ];
  });
}

// ISO 8601 ("PT3M20S") or plain seconds -> seconds
export function seconds(value) {
  if (/^\d+(\.\d+)?$/.test(value ?? '')) return Math.round(Number(value)) || null;
  const match = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)(?:\.\d+)?S)?$/.exec(value ?? '');
  if (!match) return null;
  const [, h = 0, m = 0, s = 0] = match;
  return Number(h) * 3600 + Number(m) * 60 + Number(s) || null;
}

function* objects(node) {
  if (!node || typeof node !== 'object') return;
  yield node;
  for (const child of Object.values(node)) yield* objects(child);
}

// Finds the read-aloud recording in an article page. Tried in order of
// reliability: JSON-LD metadata, <audio> tags, any link to an audio file.
// `audioFrom` records which one worked; the app shows it (ArticleRow.svelte).
export function findAudio(html, pageUrl) {
  const result = (audioFrom, url, duration = null) => ({
    audioUrl: new URL(url, pageUrl).href,
    audioFrom,
    duration,
  });

  for (const [, json] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      for (const node of objects(JSON.parse(json))) {
        if ([node['@type']].flat().includes('AudioObject') && node.contentUrl) {
          return result('metadata', node.contentUrl, seconds(node.duration));
        }
      }
    } catch {
      // Broken metadata: try the next way.
    }
  }

  for (const [block] of html.matchAll(/<audio\b[\s\S]*?(?:<\/audio>|$)/gi)) {
    const src = /\ssrc=["']([^"']+)["']/i.exec(block)?.[1];
    if (src) return result('player', decode(src));
  }

  // Embedded player settings may escape slashes as \/ or \u002F.
  const plain = decode(html).replace(/\\u002f/gi, '/').replace(/\\\//g, '/');
  const link = plain.match(/https?:\/\/[^\s"'<>\\]+/g)?.find((url) => AUDIO_FILE.test(url));
  return link ? result('link', link) : null;
}

// Short excerpts for the Actions log, to show how a page embeds its audio when
// findAudio() does not recognise it.
export function audioHints(html) {
  return [...html.matchAll(/anh(?:ö|&ouml;)ren|vorlesen|audio/gi)]
    .slice(0, 6)
    .map(({ index }) => html.slice(Math.max(0, index - 100), index + 160).replace(/\s+/g, ' '));
}
