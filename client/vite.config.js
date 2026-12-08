import process from 'node:process';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const PUBLIC_PAGES = ['/', '/packages', '/customize', '/destinations', '/stays', '/vehicles', '/experiences', '/gallery', '/about', '/contact', '/faq', '/privacy', '/terms', '/cancellation-policy'];

// Link previews need full URLs, and search engines like a sitemap. Both are added at build
// time when VITE_SITE_URL is set (e.g. https://travollet.in). robots.txt is always written.
const seo = (siteUrl) => ({
  name: 'travollet-seo',
  transformIndexHtml(html) {
    if (!siteUrl) return html;
    return html.replace('</head>', [
      `  <link rel="canonical" href="${siteUrl}/" />`,
      `  <meta property="og:url" content="${siteUrl}/" />`,
      `  <meta property="og:image" content="${siteUrl}/icon-512.png" />`,
      '</head>'
    ].join('\n'));
  },
  generateBundle() {
    const robots = ['User-agent: *', 'Allow: /', 'Disallow: /admin', 'Disallow: /dashboard', 'Disallow: /profile', 'Disallow: /package/', 'Disallow: /booking-success/'];
    if (siteUrl) {
      robots.push(`Sitemap: ${siteUrl}/sitemap.xml`);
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
