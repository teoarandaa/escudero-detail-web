/**
 * Lógica de precios (sin dependencias del navegador, se prueba con Vitest).
 */
import {
  EXTRAS,
  NIVEL_DESDE,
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

/**
 * Precio «desde» de un conjunto de zonas: el de la talla más barata con el
 * nivel indicado (por defecto, uso normal; ver NIVEL_DESDE).
 */
export function precioDesde(zonas: Zona[], nivelId: NivelId = NIVEL_DESDE) {
  return Math.min(...TALLAS.map((t) => zonas.reduce((s, z) => s + precioZona(z, nivelId, t.id), 0)));
}

export const NOMBRE_ZONA: Record<Zona, string> = { interior: 'Interior', exterior: 'Exterior', tapiceria: 'Tapicería' };

export interface LineaPresupuesto {
  concepto: string;
  precio: number;
  /** Con la talla por confirmar: precio en la talla más grande (`precio` es el de la más pequeña). */
  hasta?: number;
}

export interface Presupuesto {
  total: number;
  /** Con la talla por confirmar: total en la talla más grande (`total` es el de la más pequeña). */
  totalHasta?: number;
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

/**
 * Presupuesto cuando aún no sabemos la talla del coche (el cliente no lo
 * encontró en el buscador): va de la talla más pequeña a la más grande.
 */
export function presupuestoSinTalla({
  nivelId,
  zonas,
  extras = [],
}: {
  nivelId: NivelId;
  zonas: Zona[];
  extras?: string[];
}): Presupuesto {
  const menor = calcularPresupuesto({ tallaId: TALLAS[0].id, nivelId, zonas, extras });
  const mayor = calcularPresupuesto({ tallaId: TALLAS[TALLAS.length - 1].id, nivelId, zonas, extras });
  return {
    ...menor,
    totalHasta: mayor.total,
    lineas: menor.lineas.map((l, i) => ({ ...l, hasta: mayor.lineas[i].precio })),
  };
}

/** 60, 90 → "60–90 €" · 60, 60 → "60 €" · 60 → "60 €" */
export function formatoRango(desde: number, hasta?: number) {
  if (hasta == null || hasta === desde) return formatoEuros(desde);
  return `${desde.toLocaleString('es-ES')}–${formatoEuros(hasta)}`;
}

/** 7.6789 → "7,68" */
export function formatoDecimal(n: number, decimales = 2) {
  return n.toLocaleString('es-ES', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
}

/** 185 → "185 €" */
export function formatoEuros(n: number) {
  return `${n.toLocaleString('es-ES')} €`;
}
