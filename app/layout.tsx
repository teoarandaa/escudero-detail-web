import type { Metadata, Viewport } from 'next';
import { Cormorant_Garamond, Jost } from 'next/font/google';
import AnimacionesEntrada from '@/components/AnimacionesEntrada';
import { URL_WEB } from '@/lib/urlWeb';
import './globals.css';

const serif = Cormorant_Garamond({
  subsets: ['latin'],
  weight: ['300', '400', '500'],
  style: ['normal', 'italic'],
  display: 'swap',
  variable: '--fuente-serif',
});

const sans = Jost({
  subsets: ['latin'],
  weight: ['300', '400', '500'],
  display: 'swap',
  variable: '--fuente-sans',
});

export const metadata: Metadata = {
  metadataBase: new URL(URL_WEB),
  title: {
    default: 'Escudero Detail · Detailing y limpieza profesional de coches',
    template: '%s · Escudero Detail',
  },
  description:
    'Limpieza integral, interior, exterior y tapicería para tu coche. Calcula al momento tu precio orientativo según el modelo y el estado del coche, y reserva online.',
  icons: {
    icon: [
      { url: '/assets/img/favicon.svg', type: 'image/svg+xml' },
      { url: '/assets/img/favicon-32.png', sizes: '32x32', type: 'image/png' },
    ],
    apple: '/assets/img/favicon-180.png',
  },
  openGraph: {
    type: 'website',
    locale: 'es_ES',
    siteName: 'Escudero Detail',
    title: 'Escudero Detail · Detailing profesional',
    description: 'Calcula el precio de la limpieza de tu coche y reserva online.',
    images: ['/assets/img/og-image.png'],
  },
};

export const viewport: Viewport = {
  themeColor: '#0a0a0a',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // "no-js" se cambia por "js" antes de pintar: sin JavaScript se muestra todo sin animaciones.
    <html lang="es" className={`no-js ${serif.variable} ${sans.variable}`} suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{ __html: "document.documentElement.classList.replace('no-js','js')" }}
        />
      </head>
      <body>
        <a className="saltar" href="#contenido">
          Saltar al contenido
        </a>
        {children}
        <AnimacionesEntrada />
      </body>
    </html>
  );
}
