import type { NextConfig } from 'next';

const config: NextConfig = {
  poweredByHeader: false,
  // Que `next dev` no cree un AGENTS.md en el proyecto.
  agentRules: false,
  experimental: { agentUpgrade: false },
  // Las direcciones de la web anterior (HTML) siguen funcionando.
  async redirects() {
    return [
      { source: '/index.html', destination: '/', permanent: true },
      { source: '/nosotros.html', destination: '/nosotros', permanent: true },
      { source: '/privacidad.html', destination: '/privacidad', permanent: true },
    ];
  },
  async headers() {
    return [
      {
        source: '/:ruta*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
        ],
      },
      {
        source: '/assets/img/:archivo*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=604800' }],
      },
    ];
  },
};

export default config;
