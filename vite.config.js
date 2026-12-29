import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function localApi() {
  const routes = new Map([
    ['/models', 'models'], ['/chat', 'chat'], ['/conversations', 'conversations'], ['/document-edit', 'document-edit'],
  ]);
  return {
    name: 'yokai-local-api',
    configureServer(server) {
      server.middlewares.use('/api', (req, res, next) => {
        const pathname = new URL(req.url || '/', 'http://localhost').pathname;
        const moduleName = routes.get(pathname);
        if (!moduleName) return next();
        const send = (status, body) => {
          res.statusCode = status;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(body));
        };
        const run = async () => {
          if (req.method === 'POST') {
            let raw = '';
            for await (const chunk of req) {
              raw += chunk;
              if (raw.length > 65536) return send(413, { error: 'Request is too large.' });
            }
            try { req.body = raw ? JSON.parse(raw) : {}; }
            catch { return send(400, { error: 'Request body must be valid JSON.' }); }
          }
          const { default: handler } = await server.ssrLoadModule(`/api/${moduleName}.js`);
          res.status = status => { res.statusCode = status; return res; };
          res.json = body => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(body)); return res; };
          await handler(req, res);
        };
        run().catch(error => {
          if (!res.writableEnded) send(error.status || 500, { error: error.message || 'API request failed.' });
        });
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  for (const [key, value] of Object.entries(env)) {
    if (process.env[key] === undefined) process.env[key] = value;
  }
  return { plugins: [react(), localApi()], server: { port: 5173 } };
});
