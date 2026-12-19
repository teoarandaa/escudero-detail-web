'use client';

import { useEffect, useState } from 'react';

/** Foto de "Quiénes somos" (opcional): hasta que carga se ve el logo de marca de agua. */
export default function FotoNosotros({ imagen, alt }: { imagen: string; alt: string }) {
  const [cargada, setCargada] = useState(false);
  useEffect(() => {
    if (!imagen) return;
    const img = new Image();
    img.onload = () => setCargada(true);
    img.src = imagen;
  }, [imagen]);
  if (cargada) return <img src={imagen} alt={alt} loading="lazy" />;
  return <img className="marca-agua" src="/assets/img/logo.svg" alt="" aria-hidden="true" />;
}
