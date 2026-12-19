import Link from 'next/link';
import Cabecera from '@/components/Cabecera';
import Flecha from '@/components/Flecha';
import Pie from '@/components/Pie';
import Calculadora from '@/components/inicio/Calculadora';
import Portada from '@/components/inicio/Portada';
import { ProveedorPresupuesto } from '@/components/inicio/Presupuesto';
import Reservas from '@/components/inicio/Reservas';
import Servicios from '@/components/inicio/Servicios';
import { CONFIG } from '@/lib/config';
import { precioDesde } from '@/lib/pricing';
import { PRECIOS, type Zona } from '@/lib/datos/precios';
import { urlAbsoluta } from '@/lib/urlWeb';

/** Datos para buscadores (schema.org). */
function DatosEstructurados() {
  const zonas = Object.keys(PRECIOS) as Zona[];
  const minimo = Math.min(...zonas.map((z) => precioDesde([z])));
  const maximo = zonas.reduce((s, z) => s + Math.max(...Object.values(PRECIOS[z]).flat()), 0);
  const datos = {
    '@context': 'https://schema.org',
    '@type': 'AutoWash',
    name: CONFIG.negocio.nombre,
    description: 'Detailing y limpieza profesional de coches: integral, interior, exterior y tapicería.',
    url: urlAbsoluta('/'),
    email: CONFIG.negocio.email,
    ...(CONFIG.negocio.telefono ? { telephone: CONFIG.negocio.telefono } : {}),
    ...(CONFIG.negocio.zona ? { areaServed: CONFIG.negocio.zona } : {}),
    ...(CONFIG.negocio.instagram ? { sameAs: [CONFIG.negocio.instagram] } : {}),
    logo: urlAbsoluta('/assets/img/favicon-512.png'),
    image: urlAbsoluta('/assets/img/og-image.png'),
    priceRange: `${minimo} € – ${maximo} €`,
  };
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(datos) }} />;
}

export default function Inicio() {
  return (
    <>
      <DatosEstructurados />
      <Cabecera pagina="inicio" />
      <main id="contenido">
        <Portada />
        <ProveedorPresupuesto>
          <Servicios />
          <Calculadora />
          <Reservas />
        </ProveedorPresupuesto>

        {/* CTA a Nosotros / Portafolio */}
        <section className="cta-banda" aria-labelledby="cta-titulo">
          <div className="container revelar">
            <span className="eyebrow eyebrow--centro">Portafolio</span>
            <h2 className="titulo" id="cta-titulo">
              Conoce quiénes somos y <em>nuestro trabajo</em>
            </h2>
            <p className="lead">Detrás de cada coche hay horas de cuidado. Mira los resultados.</p>
            <Link className="btn btn--linea" href="/nosotros">
              Ver nosotros y portafolio
              <Flecha />
            </Link>
          </div>
        </section>
      </main>
      <Pie pagina="inicio" />
    </>
  );
}
