import type { Metadata } from 'next';
import Link from 'next/link';
import Cabecera from '@/components/Cabecera';
import Flecha from '@/components/Flecha';
import Pie from '@/components/Pie';
import FotoNosotros from '@/components/nosotros/FotoNosotros';
import Portafolio from '@/components/nosotros/Portafolio';
import { CONFIG } from '@/lib/config';
import { cargarGaleria } from '@/lib/server/drive';

export const metadata: Metadata = {
  title: 'Quiénes somos y portafolio',
  description: 'Conoce Escudero Detail y mira nuestro portafolio de trabajos de limpieza y detailing de coches.',
  openGraph: {
    title: 'Quiénes somos · Escudero Detail',
    description: 'Nuestro trabajo: limpieza y detailing profesional de coches.',
  },
};

// Las fotos nuevas de Google Drive aparecen solas: la página se regenera cada 10 minutos.
export const revalidate = 600;

const retraso = (s: number) => ({ '--delay': `${s}s` }) as React.CSSProperties;

const VALORES = [
  ['Transparencia', 'Precios publicados y una calculadora para que sepas cuánto cuesta antes de reservar.'],
  ['Método', 'Interior, exterior y tapicería: cada zona con su proceso y el tiempo que necesita.'],
  ['Cuidado', 'Tratamos cada coche como si fuera nuestro, del salpicadero a las llantas.'],
];

export default async function Nosotros() {
  const galeria = await cargarGaleria();

  return (
    <>
      <Cabecera pagina="nosotros" />
      <main id="contenido">
        <section className="page-hero" aria-labelledby="nosotros-titulo">
          <img className="page-hero__mono" src="/assets/img/monograma.svg" alt="" aria-hidden="true" />
          <div className="container">
            <span className="eyebrow revelar">Quiénes somos</span>
            <h1 className="titulo revelar" id="nosotros-titulo" style={retraso(0.1)}>
              Pasión por el <em>detalle</em>
            </h1>
            <p className="lead revelar" style={retraso(0.2)}>
              Cuidamos cada coche como si fuera nuestro: con método, con tiempo y sin dejar nada a medias.
            </p>
          </div>
        </section>

        {/* Texto provisional: sustituidlo por vuestra historia (nombre, desde cuándo, zona, etc.) */}
        <section className="seccion" id="quienes-somos" aria-label="Nuestra historia">
          <div className="container">
            <div className="nosotros">
              <div className="nosotros__texto revelar">
                <span className="eyebrow">Escudero Detail</span>
                <p>
                  En Escudero Detail entendemos el coche como algo más que un medio de transporte: es parte de tu día a
                  día y merece un cuidado a la altura.
                </p>
                <p>
                  Nos dedicamos a la limpieza y el detallado de vehículos con un método claro: revisar cada zona,
                  adaptar el trabajo al estado real del coche y no dar nada por terminado hasta que esté perfecto. Por
                  eso nuestros precios dependen del tamaño del vehículo y de su estado, y siempre los confirmamos al
                  verlo.
                </p>
                <p>
                  Trabajamos con calma y con mimo, porque la diferencia está en los detalles que no se ven a simple
                  vista.
                </p>
                <p className="nosotros__firma">— El equipo de Escudero Detail</p>
              </div>
              <div className="nosotros__visual revelar" style={retraso(0.15)}>
                <FotoNosotros imagen={CONFIG.imagenNosotros} alt={`Equipo de ${CONFIG.negocio.nombre}`} />
              </div>
            </div>

            <div className="valores">
              {VALORES.map(([titulo, texto], i) => (
                <article key={titulo} className="valor revelar" style={i ? retraso(i * 0.1) : undefined}>
                  <span className="valor__num">{String(i + 1).padStart(2, '0')}</span>
                  <h3>{titulo}</h3>
                  <p>{texto}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="seccion seccion--alt seccion--borde" id="portafolio" aria-labelledby="portafolio-titulo">
          <div className="container">
            <header className="cabecera-seccion cabecera-seccion--centro revelar">
              <span className="eyebrow eyebrow--centro">Portafolio</span>
              <h2 className="titulo" id="portafolio-titulo">
                Nuestro <em>trabajo</em>
              </h2>
              <p className="lead">Una selección de coches que han pasado por nuestras manos.</p>
            </header>
            <Portafolio fotos={galeria.fotos} error={galeria.error} />
          </div>
        </section>

        <section className="cta-banda" aria-labelledby="cta-titulo">
          <div className="container revelar">
            <span className="eyebrow eyebrow--centro">Reserva</span>
            <h2 className="titulo" id="cta-titulo">
              ¿Quieres que tu coche <em>luzca así</em>?
            </h2>
            <p className="lead">Calcula el precio orientativo en un minuto y envíanos tu solicitud.</p>
            <div className="hero__acciones">
              <Link className="btn btn--oro" href="/#calculadora">
                Calcular mi precio
                <Flecha />
              </Link>
              <Link className="btn btn--linea" href="/#reservas">
                Reservar
              </Link>
            </div>
          </div>
        </section>
      </main>
      <Pie pagina="nosotros" />
    </>
  );
}
