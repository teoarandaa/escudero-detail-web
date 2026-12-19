import Link from 'next/link';
import { Marca } from '@/components/Cabecera';

export default function NoEncontrada() {
  return (
    <>
      <header className="header is-solid">
        <div className="container header__inner">
          <Marca />
          <Link className="btn btn--linea nav__cta" href="/">
            Volver a la web
          </Link>
        </div>
      </header>
      <main id="contenido" className="seccion" style={{ paddingTop: 'calc(var(--header-h) + 4rem)', minHeight: '70vh' }}>
        <div className="container">
          <span className="eyebrow">Error 404</span>
          <h1 className="titulo">
            Esta página <em>no existe</em>
          </h1>
          <p className="lead">Puede que el enlace esté mal escrito o que la página ya no esté.</p>
          <Link className="btn btn--oro" href="/">
            Ir al inicio
          </Link>
        </div>
      </main>
    </>
  );
}
