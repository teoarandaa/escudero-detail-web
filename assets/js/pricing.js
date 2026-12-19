/**
 * Lógica de precios (sin dependencias del navegador, se puede testear con Node).
 */
import { TALLAS, NIVELES, PRECIOS, EXTRAS } from './data/precios.js';

const INDICE_TALLA = Object.fromEntries(TALLAS.map((t, i) => [t.id, i]));

/**
 * Índice de tamaño del coche. Medidas en metros, ancho sin retrovisores.
 * I = L × A × (1 + 0,25 × (H − 1,45))
 */
export function indiceTamano(largo, ancho, alto) {
  return largo * ancho * (1 + 0.25 * (alto - 1.45));
}

/** Devuelve la talla (objeto de TALLAS) correspondiente a un índice. */
export function tallaPorIndice(indice) {
  return TALLAS.find((t) => indice < t.hasta) ?? TALLAS[TALLAS.length - 1];
}

/** Medidas en milímetros → { indice, talla } */
export function clasificarMedidasMm(largoMm, anchoMm, altoMm) {
  const indice = indiceTamano(largoMm / 1000, anchoMm / 1000, altoMm / 1000);
  return { indice, talla: tallaPorIndice(indice) };
}

export function getTalla(id) {
  return TALLAS.find((t) => t.id === id);
}

export function getNivel(id) {
  return NIVELES.find((n) => n.id === id);
}

/** Precio de una zona (interior/exterior/tapiceria) para un nivel y talla. */
export function precioZona(zona, nivelId, tallaId) {
  const fila = PRECIOS[zona]?.[nivelId];
  const col = INDICE_TALLA[tallaId];
  if (!fila || col === undefined) throw new Error(`Precio no encontrado: ${zona}/${nivelId}/${tallaId}`);
  return fila[col];
}

/** Precio de un extra para una talla, o null si está pendiente de definir. */
export function precioExtra(extra, tallaId) {
  if (extra.precio == null) return null;
  if (Array.isArray(extra.precio)) return extra.precio[INDICE_TALLA[tallaId]] ?? null;
  return extra.precio;
}

/** Precio mínimo ("desde") de un conjunto de zonas en toda la tabla. */
export function precioDesde(zonas) {
  let min = Infinity;
  for (const nivel of NIVELES) {
    for (const talla of TALLAS) {
      const total = zonas.reduce((s, z) => s + precioZona(z, nivel.id, talla.id), 0);
      min = Math.min(min, total);
    }
  }
  return min;
}

export const NOMBRE_ZONA = { interior: 'Interior', exterior: 'Exterior', tapiceria: 'Tapicería' };

/**
 * Presupuesto orientativo.
 * @param {{ tallaId: string, nivelId: string, zonas: string[], extras?: string[] }} sel
 */
export function calcularPresupuesto({ tallaId, nivelId, zonas, extras = [] }) {
  const lineas = zonas.map((z) => ({
    concepto: NOMBRE_ZONA[z] ?? z,
    precio: precioZona(z, nivelId, tallaId),
  }));
  const extrasPendientes = [];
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
export function formatoDecimal(n, decimales = 2) {
  return n.toLocaleString('es-ES', { minimumFractionDigits: decimales, maximumFractionDigits: decimales });
}

/** 185 → "185 €" */
export function formatoEuros(n) {
  return `${n.toLocaleString('es-ES')} €`;
}
