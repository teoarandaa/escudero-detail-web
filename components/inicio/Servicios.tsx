'use client';

import Flecha from '@/components/Flecha';
import { EXTRAS, NIVEL_DESDE, SERVICIOS } from '@/lib/datos/precios';
import { formatoEuros, getNivel, precioDesde, precioExtra } from '@/lib/pricing';
import { usePresupuesto } from './Presupuesto';

const ICONOS: Record<string, React.ReactNode> = {
  integral: (
    <>
      <path d="M20 4l3.2 9.8L33 17l-9.8 3.2L20 30l-3.2-9.8L7 17l9.8-3.2z" />
      <path d="M32 27l1.2 3.6L37 32l-3.8 1.4L32 37l-1.2-3.6L27 32l3.8-1.4z" />
    </>
  ),
  interior: (
    <>
      <path d="M13 6c3 0 5 2 5.5 5l2.5 14H10.5L9 10c-.4-2.4 1.4-4 4-4z" />
      <path d="M8 25h17c2 0 3.5 1.5 3.5 3.5V31H8z" />
      <path d="M12 31v4M25 31v4" />
    </>
  ),
  exterior: (
    <>
      <path d="M5 25v-4l3-1 4-6c.8-1.2 2-2 3.5-2h9c1.4 0 2.6.6 3.4 1.7L32 19l3 1c1 .4 1.5 1.2 1.5 2.2V25c0 .8-.6 1.4-1.4 1.4H33" />
      <path d="M5 25c0 .8.6 1.4 1.4 1.4H8M14 26.4h12" />
      <circle cx="11" cy="26.5" r="3" />
      <circle cx="30" cy="26.5" r="3" />
      <path d="M13 19h18" />
    </>
  ),
  tapiceria: (
    <>
      <path d="M20 5c5 7 9 11.5 9 17a9 9 0 0 1-18 0c0-5.5 4-10 9-17z" />
      <path d="M16 23.5a4.5 4.5 0 0 0 4 4" />
    </>
  ),
};

function Tarjetas() {
  const { pedirZonas } = usePresupuesto();
  return (
    <div className="servicios-grid revelar">
      {SERVICIOS.map((s) => (
        <article key={s.id} className={`servicio${s.destacado ? ' servicio--destacado' : ''}`}>
          {s.destacado && <span className="servicio__etiqueta">Más completo</span>}
          <div className="servicio__icono" aria-hidden="true">
            <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth={1.1}>
              {ICONOS[s.id] ?? ICONOS.integral}
            </svg>
          </div>
          <h3 className="servicio__nombre">{s.nombre}</h3>
          <p className="servicio__desc">{s.descripcion}</p>
          <ul className="servicio__incluye">
            {s.incluye.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
          <div className="servicio__precio">
            <span className="servicio__desde">Desde</span>
            <span className="servicio__importe">{formatoEuros(precioDesde(s.zonas))}</span>
          </div>
          {/* Preselecciona las zonas de este servicio en la calculadora */}
          <a className="enlace" href="#calculadora" onClick={() => pedirZonas(s.zonas)}>
            Calcular para mi coche <Flecha />
          </a>
        </article>
      ))}
    </div>
  );
}

export default function Servicios() {
  return (
    <section className="seccion" id="servicios" aria-labelledby="servicios-titulo">
      <div className="container">
        <header className="cabecera-seccion revelar">
          <span className="eyebrow">Servicios</span>
          <h2 className="titulo" id="servicios-titulo">
            Servicios y <em>precios</em>
          </h2>
          <p className="lead">
            Cada coche es distinto. Por eso el precio depende del tamaño del vehículo y de su estado. Calcula el precio
            del tuyo en la calculadora.
          </p>
        </header>

        <Tarjetas />
        <p className="servicios__nota revelar">
          Precios «desde» para un coche urbano con suciedad de {getNivel(NIVEL_DESDE)?.nombre.toLowerCase()}.
        </p>

        <div className="extras-banda revelar">
          <span className="extras-banda__titulo">Extras</span>
          <ul className="extras-banda__lista">
            {EXTRAS.map((x) => (
              <li key={x.id}>
                {x.nombre}
                <span>{x.precio == null ? 'Precio a consultar' : `desde ${formatoEuros(precioExtra(x, 'S') ?? 0)}`}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
