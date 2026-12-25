import path from 'node:path';
import { get } from '../scripts/lib/http.mjs';
import { sources } from '../scripts/sources.mjs';
import { createApp } from './app.mjs';
import { News } from './news.mjs';

const news = new News({ sources, load: async (url) => (await get(url)).text() });
const root = path.resolve(import.meta.dirname, '../dist');
const port = Number(process.env.PORT ?? 8080);

const server = createApp({ news, root }).listen(port, () => console.log(`mycast on port ${port}`));

// Node is process 1 in the container and must react to "docker stop" itself.
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
    server.closeAllConnections();
  });
}
