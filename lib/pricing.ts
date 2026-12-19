/**
 * Lógica de precios (sin dependencias del navegador, se prueba con Vitest).
 */
import {
  EXTRAS,
  NIVELES,
  PRECIOS,
  TALLAS,
  type Extra,
  type NivelId,
  type Talla,
  type TallaId,
  type Zona,
} from './datos/precios';

const INDICE_TALLA = Object.fromEntries(TALLAS.map((t, i) => [t.id, i])) as Record<TallaId, number>;

/**
 * Índice de tamaño del coche. Medidas en metros, ancho sin retrovisores.
 * I = L × A × (1 + 0,25 × (H − 1,45))
 */
export function indiceTamano(largo: number, ancho: number, alto: number) {
  return largo * ancho * (1 + 0.25 * (alto - 1.45));
}

/** Devuelve la talla (objeto de TALLAS) correspondiente a un índice. */
export function tallaPorIndice(indice: number): Talla {
  return TALLAS.find((t) => indice < t.hasta) ?? TALLAS[TALLAS.length - 1];
}

/** Medidas en milímetros → { indice, talla } */
export function clasificarMedidasMm(largoMm: number, anchoMm: number, altoMm: number) {
  const indice = indiceTamano(largoMm / 1000, anchoMm / 1000, altoMm / 1000);
  return { indice, talla: tallaPorIndice(indice) };
}

export function getTalla(id: string) {
  return TALLAS.find((t) => t.id === id);
}

export function getNivel(id: string) {
  return NIVELES.find((n) => n.id === id);
}

/** Precio de una zona (interior/exterior/tapiceria) para un nivel y talla. */
export function precioZona(zona: Zona, nivelId: NivelId, tallaId: TallaId): number {
  const fila = PRECIOS[zona]?.[nivelId];
  const col = INDICE_TALLA[tallaId];
  if (!fila || col === undefined) throw new Error(`Precio no encontrado: ${zona}/${nivelId}/${tallaId}`);
  return fila[col];
}

/** Precio de un extra para una talla, o null si está pendiente de definir. */
export function precioExtra(extra: Extra, tallaId: TallaId): number | null {
  if (extra.precio == null) return null;
  if (Array.isArray(extra.precio)) return extra.precio[INDICE_TALLA[tallaId]] ?? null;
  return extra.precio;
}

/** Precio mínimo ("desde") de un conjunto de zonas en toda la tabla. */
export function precioDesde(zonas: Zona[]) {
  let min = Infinity;
  for (const nivel of NIVELES) {
    for (const talla of TALLAS) {
      const total = zonas.reduce((s, z) => s + precioZona(z, nivel.id, talla.id), 0);
      min = Math.min(min, total);
    }
  }
  return min;
}

export const NOMBRE_ZONA: Record<Zona, string> = { interior: 'Interior', exterior: 'Exterior', tapiceria: 'Tapicería' };

export interface LineaPresupuesto {
  concepto: string;
  precio: number;
}

export interface Presupuesto {
  total: number;
  lineas: LineaPresupuesto[];
  extrasPendientes: string[];
  requiereFotos: boolean;
}

/** Presupuesto orientativo. */
export function calcularPresupuesto({
  tallaId,
  nivelId,
  zonas,
  extras = [],
}: {
  tallaId: TallaId;
  nivelId: NivelId;
  zonas: Zona[];
  extras?: string[];
}): Presupuesto {
  const lineas: LineaPresupuesto[] = zonas.map((z) => ({
    concepto: NOMBRE_ZONA[z] ?? z,
    precio: precioZona(z, nivelId, tallaId),
  }));
  const extrasPendientes: string[] = [];
  for (const id of extras) {
    const extra = EXTRAS.find((e) => e.id === id);
    if (!extra) continue;
    const precio = precioExtra(extra, tallaId);
    if (precio == null) extrasPendientes.push(extra.nombre);
    else lineas.push({ concepto: extra.nombre, precio });
  }
  const total = lineas.reduce((s, l) => s + l.precio, 0);
  return {
    total,
    lineas,
    extrasPendientes,
    requiereFotos: Boolean(getNivel(nivelId)?.requiereFotos),
  };
}

/** 7.6789 → "7,68" */
export function formatoDecimal(n: number, decimales = 2) {
  return n.toLocaleString('es-ES', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
}

/** 185 → "185 €" */
export function formatoEuros(n: number) {
  return `${n.toLocaleString('es-ES')} €`;
}
