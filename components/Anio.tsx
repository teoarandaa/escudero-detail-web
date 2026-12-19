'use client';

import { useEffect, useState } from 'react';

/** Año actual (la página puede estar generada de antes; se corrige al cargar). */
export default function Anio() {
  const [anio, setAnio] = useState(() => new Date().getFullYear());
  useEffect(() => setAnio(new Date().getFullYear()), []);
  return <span suppressHydrationWarning>{anio}</span>;
}
