import { defineConfig } from 'vite';
export default defineConfig({
  server: { proxy: { '/api': 'http://127.0.0.1:8000' } },
  build: { rollupOptions: { input: { main: 'index.html', privacy: 'privacy.html', terms: 'terms.html' } } },
  plugins: [{ name: 'legal-pages', configureServer(server) {
    server.middlewares.use((req, _res, next) => {
      if (req.url === '/privacy' || req.url === '/terms') req.url += '.html';
      next();
    });
  } }]
});