import Flecha from '@/components/Flecha';
import { CONFIG } from '@/lib/config';
import FondoPortada from './FondoPortada';

const retraso = (s: number) => ({ '--delay': `${s}s` }) as React.CSSProperties;

export default function Portada() {
  return (
    <>
      <section className="hero" id="inicio" aria-labelledby="hero-titulo">
        <FondoPortada imagen={CONFIG.imagenPortada} />
        <img className="hero__mono" src="/assets/img/monograma.svg" alt="" aria-hidden="true" />
        <div className="hero__lineas" aria-hidden="true"></div>
        <div className="hero__contenido">
          <img className="hero__logo anim" src="/assets/img/logo.svg" alt="Escudero Detail" width={210} height={154} />
          <h1 className="hero__titulo anim" id="hero-titulo" style={retraso(0.15)}>
            El arte de cuidar
            <br />
            <em>cada detalle</em>
          </h1>
          <p className="hero__texto anim" style={retraso(0.3)}>
            Limpieza integral, interior, exterior y tapicería. Calcula al momento el precio orientativo para tu coche y
            reserva en dos minutos.
          </p>
          <div className="hero__acciones anim" style={retraso(0.45)}>
            <a className="btn btn--oro" href="#calculadora">
              Calcular mi precio
              <Flecha />
            </a>
            <a className="btn btn--linea" href="#servicios">
              Ver servicios
            </a>
          </div>
        </div>
        <a className="hero__scroll" href="#servicios" aria-label="Ir a servicios">
          Descubrir
        </a>
      </section>

      {/* Franja de ventajas */}
      <div className="ventajas">
        <ul className="container ventajas__lista">
          <li className="ventaja revelar">
            <span className="ventaja__num">01</span>
            <span className="ventaja__texto">
              Presupuesto al instante<small>Según el modelo y el estado de tu coche</small>
            </span>
          </li>
          <li className="ventaja revelar" style={retraso(0.1)}>
            <span className="ventaja__num">02</span>
            <span className="ventaja__texto">
              Reserva online<small>Envía tu solicitud en dos minutos</small>
            </span>
          </li>
          <li className="ventaja revelar" style={retraso(0.2)}>
            <span className="ventaja__num">03</span>
            <span className="ventaja__texto">
              Precio confirmado en persona<small>El precio final se cierra al ver tu coche</small>
            </span>
          </li>
        </ul>
      </div>
    </>
  );
}
