import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { serverConfig } from './config';
import { analyzeRouter } from './routes/analyze';
import { calculateRouter } from './routes/calculate';
import { healthRouter } from './routes/health';
import { liveFallbackRouter } from './routes/liveFallback';
import { receiptRouter } from './routes/receipt';
import { sessionRouter } from './routes/session';
import { speakRouter } from './routes/speak';
import { verifyDisbursalRouter } from './routes/verifyDisbursal';
import { createSecurityHeadersMiddleware } from './security/headers';
import { safeLog } from './security/piiScrubber';
import { handleLiveWebSocketUpgrade } from './ws/liveBridge';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  for (const mw of createSecurityHeadersMiddleware()) {
    app.use(mw);
  }

  app.use(express.json({ limit: '8mb' }));

  app.use((req, res, next) => {
    const started = Date.now();
    res.on('finish', () => {
      if (req.path.startsWith('/api/')) {
        safeLog.info('api_request', {
          method: req.method,
          path: req.path,
          status: res.statusCode,
          durationMs: Date.now() - started,
        });
      }
    });
    next();
  });

  app.use('/api', healthRouter);
  app.use('/api', sessionRouter);
  app.use('/api', analyzeRouter);
  app.use('/api', calculateRouter);
  app.use('/api', speakRouter);
  app.use('/api', verifyDisbursalRouter);
  app.use('/api', liveFallbackRouter);
  app.use('/api', receiptRouter);

  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found' });
  });

  const distPath = path.resolve(__dirname, '../../dist');
  if (fs.existsSync(distPath)) {
    app.use(
      express.static(distPath, {
        maxAge: '1h',
        setHeaders(res, filePath) {
          const baseName = path.basename(filePath);
          if (
            filePath.endsWith('.html') ||
            baseName === 'sw.js' ||
            baseName === 'registerSW.js' ||
            baseName === 'manifest.webmanifest'
          ) {
            res.setHeader(
              'Cache-Control',
              'no-cache, no-store, must-revalidate'
            );
          } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader(
              'Cache-Control',
              'public, max-age=31536000, immutable'
            );
          }
        },
      })
    );

    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return app;
}

export function startServer(port = serverConfig.port): http.Server {
  const app = createApp();
  const server = http.createServer(app);

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname !== '/api/live') {
      socket.write('HTTP/1.1 404 Not Found\r\n\r\n');
      socket.destroy();
      return;
    }
    handleLiveWebSocketUpgrade(req, socket, head);
  });

  server.listen(port, '0.0.0.0', () => {
    safeLog.info('server_started', {
      port,
      nodeEnv: serverConfig.nodeEnv,
      hasGeminiKey: serverConfig.hasGeminiKey,
      demoModeDefault: serverConfig.defaultDemoMode,
      region: serverConfig.region,
    });
  });

  const shutdown = (signal: string) => {
    safeLog.info('server_shutting_down', { signal });
    server.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  return server;
}

const isMainEntry =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(__filename);

if (isMainEntry) {
  startServer();
}
