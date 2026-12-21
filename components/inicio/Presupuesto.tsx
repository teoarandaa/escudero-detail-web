'use client';

import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import type { Zona } from '@/lib/datos/precios';
import type { LineaPresupuesto } from '@/lib/pricing';

/**
 * Estado compartido de la página de inicio:
 *  - Servicios → Calculadora: "Calcular para mi coche" marca las zonas.
 *  - Calculadora → Reservas: "Reservar con estos datos" adjunta el presupuesto.
 */

export interface PresupuestoCalculado {
  coche: string;
  medidas: string;
  indice: string;
  origenTalla: string;
  /** «S · Urbano»… o «Por confirmar» si el cliente escribió el modelo a mano. */
  talla: string;
  servicio: string;
  zonas: Zona[];
  nivel: string;
  extras: string[];
  extrasPendientes: string[];
  lineas: LineaPresupuesto[];
  total: number;
  /** Con la talla por confirmar: total de la talla más grande (`total` es el de la más pequeña). */
  totalHasta?: number;
  totalTexto: string;
  requiereFotos: boolean;
}

interface Contexto {
  zonasPedidas: { zonas: Zona[]; vez: number } | null;
  pedirZonas(zonas: Zona[]): void;
  /** Presupuesto adjunto al formulario de reserva. */
  adjunto: { presupuesto: PresupuestoCalculado; vez: number } | null;
  adjuntar(p: PresupuestoCalculado): void;
  quitarAdjunto(): void;
}

const Ctx = createContext<Contexto | null>(null);

export function ProveedorPresupuesto({ children }: { children: React.ReactNode }) {
  const [zonasPedidas, setZonasPedidas] = useState<Contexto['zonasPedidas']>(null);
  const [adjunto, setAdjunto] = useState<Contexto['adjunto']>(null);

  const pedirZonas = useCallback(
    (zonas: Zona[]) => setZonasPedidas((p) => ({ zonas, vez: (p?.vez ?? 0) + 1 })),
    [],
  );
  const adjuntar = useCallback(
    (presupuesto: PresupuestoCalculado) => setAdjunto((a) => ({ presupuesto, vez: (a?.vez ?? 0) + 1 })),
    [],
  );
  const quitarAdjunto = useCallback(() => setAdjunto(null), []);

  const valor = useMemo(
    () => ({ zonasPedidas, pedirZonas, adjunto, adjuntar, quitarAdjunto }),
    [zonasPedidas, pedirZonas, adjunto, adjuntar, quitarAdjunto],
  );
  return <Ctx.Provider value={valor}>{children}</Ctx.Provider>;
}

export function usePresupuesto() {
  const c = useContext(Ctx);
  if (!c) throw new Error('usePresupuesto fuera de ProveedorPresupuesto');
  return c;
}
