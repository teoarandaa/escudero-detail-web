'use client';

import { useEffect, useState } from 'react';

/** Fondo de la portada: la imagen (opcional) aparece con un fundido al cargar. */
export default function FondoPortada({ imagen }: { imagen: string }) {
  const [cargada, setCargada] = useState(false);
  useEffect(() => {
    if (!imagen) return;
    const img = new Image();
    img.onload = () => setCargada(true);
    img.src = imagen;
  }, [imagen]);
  return (
    <div
      className={`hero__fondo${cargada ? ' is-cargado' : ''}`}
      style={cargada ? { backgroundImage: `url("${imagen}")` } : undefined}
    />
  );
}
