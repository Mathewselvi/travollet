import process from 'node:process';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const PUBLIC_PAGES = ['/', '/packages', '/customize', '/destinations', '/stays', '/vehicles', '/experiences', '/gallery', '/about', '/contact', '/faq', '/privacy', '/terms', '/cancellation-policy'];

// robots.txt and a fallback sitemap are written at build time. The canonical link, og:url and
// og:image live in index.html only: adding a second copy here made every page point its
// canonical at the home page, because usePageMeta updates only the first tag it finds.
const seo = (siteUrl) => ({
  name: 'travollet-seo',
  generateBundle() {
    const privatePaths = ['/admin', '/dashboard', '/profile', '/package/', '/booking-success/', '/owner', '/review/'];
    // AI search crawlers are named so it is clear they are welcome (ChatGPT, Claude, Perplexity, Gemini, Bing/Copilot).
    const aiBots = ['GPTBot', 'OAI-SearchBot', 'ChatGPT-User', 'ClaudeBot', 'Claude-SearchBot', 'PerplexityBot', 'Google-Extended', 'Bingbot'];
    const robots = [
      ...aiBots.flatMap((bot) => [`User-agent: ${bot}`, 'Allow: /', ...privatePaths.map((path) => `Disallow: ${path}`), '']),
      'User-agent: *', 'Allow: /', ...privatePaths.map((path) => `Disallow: ${path}`)
    ];
    if (siteUrl) {
      // The live sitemap is built by the API from the database; /sitemap.xml redirects to it.
      // Listing the API address here lets Google read it even though it is on another host.
      robots.push('', 'Sitemap: https://api.travollet.in/api/sitemap', `Sitemap: ${siteUrl}/sitemap.xml`);
      const today = new Date().toISOString().slice(0, 10);
      const urls = PUBLIC_PAGES.map((page) => `  <url><loc>${siteUrl}${page}</loc><lastmod>${today}</lastmod></url>`).join('\n');
      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`
      });
    }
    this.emitFile({ type: 'asset', fileName: 'robots.txt', source: `${robots.join('\n')}\n` });
  }
});

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const siteUrl = (env.VITE_SITE_URL || '').trim().replace(/\/+$/, '');

  return {
    plugins: [react(), tailwindcss(), seo(siteUrl)],
    server: {
      proxy: {
        '/api': {
          // The local API (server/ on port 5001). The end-to-end tests point this elsewhere.
          target: env.API_PROXY_TARGET || 'http://localhost:5001',
          changeOrigin: true,
        },
      },
    },
  };
});
