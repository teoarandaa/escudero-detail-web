'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { Foto } from '@/lib/tipos';

/**
 * Portafolio: filtros por carpeta y visor de fotos a pantalla completa.
 * Las fotos llegan ya leídas desde Google Drive (en el servidor).
 */

const PROPORCIONES = ['4 / 5', '3 / 2', '1 / 1', '4 / 5', '3 / 4', '3 / 2'];
const proporcion = (ar: string) => ({ '--ar': ar }) as React.CSSProperties;

/** Si la URL principal de Drive falla, se prueba la de respaldo. */
function usarRespaldo(e: React.SyntheticEvent<HTMLImageElement>, respaldo: string) {
  const img = e.currentTarget;
  if (respaldo && img.src !== respaldo) img.src = respaldo;
}

function Vacio({ mensaje }: { mensaje: string }) {
  return (
    <>
      <div className="galeria" aria-live="polite">
        {PROPORCIONES.map((ar, i) => (
          <div key={i} className="galeria__placeholder" style={proporcion(ar)}>
            <img src="/assets/img/monograma.svg" alt="" aria-hidden="true" style={{ width: '30%', opacity: 0.07 }} />
          </div>
        ))}
      </div>
      <p className="galeria-estado">{mensaje}</p>
    </>
  );
}

export default function Portafolio({ fotos, error }: { fotos: Foto[]; error: boolean }) {
  const [filtro, setFiltro] = useState<string | null>(null);
  const [indice, setIndice] = useState(0);
  const visor = useRef<HTMLDialogElement>(null);
  const galeria = useRef<HTMLDivElement>(null);
  const x0 = useRef<number | null>(null);
  const indiceRef = useRef(0);

  const categorias = useMemo(
    () => [...new Set(fotos.map((f) => f.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es')),
    [fotos],
  );
  const visibles = filtro ? fotos.filter((f) => f.categoria === filtro) : fotos;
  const actual = visibles[indice];

  const mostrar = (i: number) => setIndice((i + visibles.length) % visibles.length);

  // Al cerrar el visor, devolver el foco a la foto que se abrió
  useEffect(() => {
    const d = visor.current;
    if (!d) return;
    const alCerrar = () =>
      galeria.current?.querySelector<HTMLElement>(`[data-i="${indiceRef.current}"]`)?.focus({ preventScroll: true });
    d.addEventListener('close', alCerrar);
    return () => d.removeEventListener('close', alCerrar);
  }, []);
  useEffect(() => {
    indiceRef.current = indice;
  }, [indice]);

  // Las fotos vienen en el HTML del servidor: si alguna falló antes de que
  // React tomara el control, su onError no llegó a ejecutarse.
  useEffect(() => {
    galeria.current?.querySelectorAll<HTMLImageElement>('img[data-respaldo]').forEach((img) => {
      const respaldo = img.dataset.respaldo;
      if (img.complete && img.naturalWidth === 0 && respaldo && img.src !== respaldo) img.src = respaldo;
    });
  }, []);

  if (error) return <Vacio mensaje="No hemos podido cargar las fotos ahora mismo. Inténtalo de nuevo más tarde." />;
  if (!fotos.length) return <Vacio mensaje="Muy pronto, fotos de nuestros trabajos." />;

  const abrir = (i: number) => {
    setIndice(i);
    if (typeof visor.current?.showModal === 'function') visor.current.showModal();
  };

  const varias = visibles.length > 1;
  const textoAlt = (f: Foto) => f.titulo || `Trabajo de Escudero Detail${f.categoria ? ` · ${f.categoria}` : ''}`;

  return (
    <>
      {categorias.length >= 2 && (
        <div className="galeria-filtros" role="group" aria-label="Filtrar fotos">
          {['', ...categorias].map((c) => (
            <button
              key={c || 'todos'}
              className="filtro"
              type="button"
              aria-pressed={c === (filtro ?? '')}
              onClick={() => {
                setFiltro(c || null);
                setIndice(0);
              }}
            >
              {c || 'Todos'}
            </button>
          ))}
        </div>
      )}

      <div ref={galeria} className="galeria" aria-live="polite">
        {visibles.map((f, i) => (
          <button
            key={f.grande}
            className="galeria__item"
            type="button"
            data-i={i}
            aria-label={`Ampliar foto: ${textoAlt(f)}`}
            onClick={() => abrir(i)}
          >
            <img
              src={f.miniatura}
              width={f.ancho ?? undefined}
              height={f.alto ?? undefined}
              alt={textoAlt(f)}
              loading="lazy"
              decoding="async"
              data-respaldo={f.respaldo || undefined}
              onError={(e) => usarRespaldo(e, f.respaldo)}
            />
            {f.titulo && <span className="galeria__pie">{f.titulo}</span>}
          </button>
        ))}
      </div>

      {/* Visor de fotos */}
      <dialog
        ref={visor}
        className="lightbox"
        aria-label="Visor de fotos"
        onKeyDown={(e) => {
          if (e.key === 'ArrowLeft') mostrar(indice - 1);
          if (e.key === 'ArrowRight') mostrar(indice + 1);
        }}
        onClick={(e) => {
          const t = e.target as HTMLElement;
          if (t === visor.current || t.classList.contains('lightbox__figura')) visor.current?.close();
        }}
        // Deslizar en el móvil
        onPointerDown={(e) => {
          x0.current = e.clientX;
        }}
        onPointerUp={(e) => {
          if (x0.current == null) return;
          const dx = e.clientX - x0.current;
          if (Math.abs(dx) > 60) mostrar(indice + (dx < 0 ? 1 : -1));
          x0.current = null;
        }}
      >
        <div className="lightbox__barra">
          <span>{actual ? `${indice + 1} / ${visibles.length}` : ''}</span>
          <button className="lightbox__btn" type="button" aria-label="Cerrar" onClick={() => visor.current?.close()}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
              <path d="M5 5l14 14M19 5 5 19" />
            </svg>
          </button>
        </div>
        <figure className="lightbox__figura">
          {actual && (
            <img
              key={actual.grande}
              src={actual.grande}
              alt={actual.titulo || 'Trabajo de Escudero Detail'}
              onError={(e) => usarRespaldo(e, actual.respaldo.replace('sz=w900', 'sz=w2000'))}
            />
          )}
        </figure>
        <div className="lightbox__pie">{actual ? actual.titulo || actual.categoria : ''}</div>
        <button
          className="lightbox__btn lightbox__nav lightbox__nav--prev"
          type="button"
          aria-label="Foto anterior"
          hidden={!varias}
          onClick={() => mostrar(indice - 1)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
            <path d="M15 5l-7 7 7 7" />
          </svg>
        </button>
        <button
          className="lightbox__btn lightbox__nav lightbox__nav--next"
          type="button"
          aria-label="Foto siguiente"
          hidden={!varias}
          onClick={() => mostrar(indice + 1)}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
            <path d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </dialog>
    </>
  );
}
