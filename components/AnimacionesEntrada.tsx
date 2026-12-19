'use client';

import { usePathname } from 'next/navigation';
import { useEffect } from 'react';

/**
 * Animación de entrada: los elementos con la clase "revelar" aparecen al
 * llegar a la pantalla. Se vuelve a ejecutar al cambiar de página.
 */
export default function AnimacionesEntrada() {
  const ruta = usePathname();

  useEffect(() => {
    const revelables = document.querySelectorAll('.revelar:not(.is-visible)');
    if (!('IntersectionObserver' in window)) {
      revelables.forEach((el) => el.classList.add('is-visible'));
      return;
    }
    const io = new IntersectionObserver(
      (entradas) => {
        for (const e of entradas) {
          if (e.isIntersecting) {
            e.target.classList.add('is-visible');
            io.unobserve(e.target);
          }
        }
      },
      { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
    );
    revelables.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [ruta]);

  return null;
}
