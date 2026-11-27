import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import busArrivalHandler from './api/busarrival.ts';
import healthHandler from './api/health.ts';
import oneMapHandler from './api/onemap.ts';
import rainHandler from './api/rain.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

function mountApiHandler<Req, Res>(
  handler: (req: Req, res: Res) => Promise<void>
): express.RequestHandler {
  return (req, res, next) => {
    Promise.resolve(handler(req as unknown as Req, res as unknown as Res)).catch(next);
  };
}

async function startServer(): Promise<void> {
  const app = express();

  app.all('/api/health', mountApiHandler(healthHandler));
  app.all('/api/rain', mountApiHandler(rainHandler));
  app.all('/api/busarrival', mountApiHandler(busArrivalHandler));
  app.all('/api/onemap', mountApiHandler(oneMapHandler));

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`ShelteredSG server running on http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
