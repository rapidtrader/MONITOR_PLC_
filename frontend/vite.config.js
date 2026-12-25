import http from 'node:http';
import https from 'node:https';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { resolveDevProxyTarget } from './devProxyTarget.js';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const proxyTarget = resolveDevProxyTarget(env);
  const proxyAgent = proxyTarget.startsWith('https')
    ? new https.Agent({ keepAlive: true, maxSockets: 32 })
    : new http.Agent({ keepAlive: true, maxSockets: 32 });
  if (mode === 'development') {
    console.log(`[vite] API proxy target → ${proxyTarget}`);
  }

  return {
    server: {
      port: 5173,
      proxy: {
        '/api/camera-videos': {
          target: proxyTarget,
          changeOrigin: true,
          secure: proxyTarget.startsWith('https'),
          agent: proxyAgent,
          timeout: 0,
          proxyTimeout: 0,
        },
        '/api/saved-videos': {
          target: proxyTarget,
          changeOrigin: true,
          secure: proxyTarget.startsWith('https'),
          agent: proxyAgent,
          timeout: 0,
          proxyTimeout: 0,
        },
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
          secure: proxyTarget.startsWith('https'),
          agent: proxyAgent,
          configure: (proxy) => {
            proxy.on('error', (err, _req, res) => {
              console.warn('[vite] /api proxy:', err.message, `(target ${proxyTarget})`);
              if (res && !res.headersSent) {
                res.writeHead(503, { 'Content-Type': 'application/json' });
                res.end(
                  JSON.stringify({
                    success: false,
                    message: `Backend unreachable at ${proxyTarget}. Run backend npm run dev (port 4002).`,
                  })
                );
              }
            });
          },
        },
        '/socket.io': {
          target: proxyTarget,
          changeOrigin: true,
          ws: true,
          secure: proxyTarget.startsWith('https'),
          timeout: 0,
          proxyTimeout: 0,
        },
      },
    },
    plugins: [tailwindcss(), react()],
  };
});