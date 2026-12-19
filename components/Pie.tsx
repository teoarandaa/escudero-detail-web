import Link from 'next/link';
import { CONFIG } from '@/lib/config';
import Anio from './Anio';

type Pagina = 'inicio' | 'nosotros';

const ENLACES: Record<Pagina, [string, string][]> = {
  inicio: [
    ['Servicios', '#servicios'],
    ['Calculadora', '#calculadora'],
    ['Reservas', '#reservas'],
    ['Quiénes somos', '/nosotros'],
    ['Portafolio', '/nosotros#portafolio'],
  ],
  nosotros: [
    ['Servicios', '/#servicios'],
    ['Calculadora', '/#calculadora'],
    ['Reservas', '/#reservas'],
    ['Quiénes somos', '#quienes-somos'],
    ['Portafolio', '#portafolio'],
  ],
};

export default function Pie({ pagina }: { pagina: Pagina }) {
  const { email, telefono, instagram, zona } = CONFIG.negocio;
  return (
    <footer className="footer">
      <div className="container">
        <div className="footer__grid">
          <div>
            <img className="footer__logo" src="/assets/img/logo.svg" alt="Escudero Detail" width={150} height={110} />
            <p className="footer__lema">Detailing y limpieza profesional de coches. Cuidamos cada detalle.</p>
          </div>
          <div>
            <h2 className="footer__titulo">Web</h2>
            <ul className="footer__lista">
              {ENLACES[pagina].map(([texto, href]) => (
                <li key={texto}>{href.startsWith('#') ? <a href={href}>{texto}</a> : <Link href={href}>{texto}</Link>}</li>
              ))}
            </ul>
          </div>
          <div>
            <h2 className="footer__titulo">Contacto</h2>
            <ul className="footer__lista">
              <li>
                <a href={`mailto:${email}`}>{email}</a>
              </li>
              {telefono && (
                <li>
                  <a href={`tel:${telefono.replace(/\s+/g, '')}`}>{telefono}</a>
                </li>
              )}
              {instagram && (
                <li>
                  <a href={instagram} target="_blank" rel="noopener">
                    Instagram
                  </a>
                </li>
              )}
              {zona && <li>{zona}</li>}
            </ul>
          </div>
        </div>
        <div className="footer__base">
          <span>
            © <Anio /> Escudero Detail
          </span>
          <Link href="/privacidad">Aviso legal y privacidad</Link>
        </div>
      </div>
    </footer>
  );
}
