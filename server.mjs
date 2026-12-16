import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.resolve(__dirname, 'dist');
const indexHtmlPath = path.join(distDir, 'index.html');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

app.get('/healthz', (_req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.use(
  express.static(distDir, {
    index: false,
    dotfiles: 'deny',
    maxAge: '1y',
    immutable: true,
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html') || path.basename(filePath) === '_redirects') {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      } else if (!filePath.includes(`${path.sep}assets${path.sep}`)) {
        res.setHeader('Cache-Control', 'public, max-age=3600');
      }
    },
  })
);

const STATIC_EXT_RE = /\.(?:js|mjs|css|map|png|jpe?g|gif|svg|ico|webp|woff2?|ttf|json|txt)$/i;

app.get('*', (req, res) => {
  if (req.path.startsWith('/assets/') || STATIC_EXT_RE.test(req.path)) {
    res.status(404).type('text/plain').send('Not found');
    return;
  }

  if (!fs.existsSync(indexHtmlPath)) {
    res
      .status(503)
      .type('text/plain')
      .send('Application build output not found. Run "npm run build" before starting the server.');
    return;
  }

  res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
  res.sendFile(indexHtmlPath);
});

const port = Number.parseInt(process.env.PORT ?? '3000', 10) || 3000;

app.listen(port, '0.0.0.0', () => {
  console.log(`NexaBank server listening on port ${port}`);
});
