'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

type Pagina = 'inicio' | 'nosotros';

interface Enlace {
  texto: string;
  href: string;
  /** Sección de la página de inicio que marca el enlace como activo. */
  seccion?: string;
  actual?: boolean;
}

const ENLACES: Record<Pagina, Enlace[]> = {
  inicio: [
    { texto: 'Servicios', href: '#servicios', seccion: 'servicios' },
    { texto: 'Calculadora', href: '#calculadora', seccion: 'calculadora' },
    { texto: 'Reservas', href: '#reservas', seccion: 'reservas' },
    { texto: 'Nosotros', href: '/nosotros' },
    { texto: 'Portafolio', href: '/nosotros#portafolio' },
  ],
  nosotros: [
    { texto: 'Servicios', href: '/#servicios' },
    { texto: 'Calculadora', href: '/#calculadora' },
    { texto: 'Reservas', href: '/#reservas' },
    { texto: 'Nosotros', href: '#quienes-somos', actual: true },
    { texto: 'Portafolio', href: '#portafolio' },
  ],
};

/** Enlace interno: <a> para anclas de la misma página, <Link> para otras páginas. */
function Ir({ href, ...props }: React.ComponentProps<'a'> & { href: string }) {
  return href.startsWith('#') ? <a href={href} {...props} /> : <Link href={href} {...props} />;
}

export function Marca() {
  return (
    <Link className="marca" href="/" aria-label="Escudero Detail, inicio">
      <img className="marca__mono" src="/assets/img/monograma.svg" alt="" width={46} height={33} />
      <img className="marca__wordmark" src="/assets/img/wordmark.svg" alt="" width={112} height={33} />
    </Link>
  );
}

export default function Cabecera({ pagina }: { pagina: Pagina }) {
  const [solida, setSolida] = useState(false);
  const [abierto, setAbierto] = useState(false);
  const [activa, setActiva] = useState<string | null>(null);
  const boton = useRef<HTMLButtonElement>(null);
  const enlaces = ENLACES[pagina];

  // Cabecera sólida al hacer scroll
  useEffect(() => {
    const actualizar = () => setSolida(window.scrollY > 40);
    actualizar();
    window.addEventListener('scroll', actualizar, { passive: true });
    return () => window.removeEventListener('scroll', actualizar);
  }, []);

  // Menú móvil: bloquea el scroll del fondo y se cierra con Esc
  useEffect(() => {
    document.body.classList.toggle('menu-abierto', abierto);
    if (!abierto) return;
    const alPulsar = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAbierto(false);
        boton.current?.focus();
      }
    };
    document.addEventListener('keydown', alPulsar);
    return () => {
      document.removeEventListener('keydown', alPulsar);
      document.body.classList.remove('menu-abierto');
    };
  }, [abierto]);

  // Enlace activo según la sección visible
  useEffect(() => {
    const ids = enlaces.map((e) => e.seccion).filter((s): s is string => Boolean(s));
    if (!ids.length || !('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) if (e.isIntersecting) setActiva(e.target.id);
      },
      { rootMargin: '-45% 0px -50% 0px' },
    );
    ids.forEach((id) => {
      const s = document.getElementById(id);
      if (s) io.observe(s);
    });
    return () => io.disconnect();
  }, [enlaces]);

  const cta = pagina === 'inicio' ? '#reservas' : '/#reservas';
  const clases = ['header', pagina === 'inicio' && 'header--inicio', solida && 'is-solid'].filter(Boolean).join(' ');

  return (
    <header className={clases}>
      <div className="container header__inner">
        <Marca />
        <button
          ref={boton}
          className="menu-btn"
          type="button"
          aria-label={abierto ? 'Cerrar menú' : 'Abrir menú'}
          aria-expanded={abierto}
          aria-controls="nav"
          onClick={() => setAbierto((a) => !a)}
        >
          <span></span>
          <span></span>
          <span></span>
        </button>
        <nav
          className={`nav${abierto ? ' is-abierto' : ''}`}
          id="nav"
          aria-label="Principal"
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('a')) setAbierto(false);
          }}
        >
          <ul className="nav__links">
            {enlaces.map((e) => (
              <li key={e.texto}>
                <Ir
                  className={`nav__link${e.seccion && e.seccion === activa ? ' is-activo' : ''}`}
                  href={e.href}
                  aria-current={e.actual ? 'page' : undefined}
                >
                  {e.texto}
                </Ir>
              </li>
            ))}
          </ul>
          <Ir className="btn btn--linea nav__cta" href={cta}>
            Reservar
          </Ir>
        </nav>
      </div>
    </header>
  );
}
