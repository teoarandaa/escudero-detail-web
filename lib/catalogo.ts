/**
 * Lista rápida de coches de la calculadora (medidas aproximadas, sin red).
 */
import { COCHES } from './datos/coches';
import type { Talla } from './datos/precios';
import { clasificarMedidasMm } from './pricing';

export interface CocheCalc {
  id: string;
  marca: string;
  modelo: string;
  anos: string;
  nombre: string;
  largo: number;
  ancho: number;
  alto: number;
  indice: number;
  talla: Talla;
  /** Presente si las medidas son las oficiales de cars-data.com. */
  oficial?: { version: string };
}

interface CocheCatalogo extends CocheCalc {
  desde: number;
  clave: string;
  marcaN: string;
  modeloN: string;
}

export const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export const CATALOGO: CocheCatalogo[] = COCHES.map(([marca, modelo, anos, largo, ancho, alto], i) => {
  const { indice, talla } = clasificarMedidasMm(largo, ancho, alto);
  const base = normalizar(`${marca} ${modelo}`);
  return {
    id: String(i),
    marca,
    modelo,
    anos,
    largo,
    ancho,
    alto,
    indice,
    talla,
    nombre: `${marca} ${modelo}`,
    desde: parseInt(anos, 10) || 0,
    // Texto de búsqueda: con y sin signos ("c-hr" → "c hr" y "chr")
    clave: `${base.replace(/[^a-z0-9]+/g, ' ')} ${base.replace(/[^a-z0-9 ]+/g, '')} ${anos}`,
    marcaN: normalizar(marca),
    modeloN: normalizar(modelo)
      .replace(/[^a-z0-9]+/g, ' ')
      .trim(),
  };
});

/** Busca en la lista rápida: todas las palabras deben aparecer. */
export function buscarCoches(texto: string, max = 40): CocheCalc[] {
  const tokens = normalizar(texto)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (!tokens.length) return [];
  const resultados: { c: CocheCatalogo; puntos: number }[] = [];
  for (const c of CATALOGO) {
    if (!tokens.every((t) => c.clave.includes(t))) continue;
    let puntos = 0;
    for (const t of tokens) {
      if (c.marcaN.startsWith(t)) puntos += 2;
      if (c.modeloN.startsWith(t)) puntos += 3;
      if (c.modeloN.split(' ').includes(t)) puntos += 2;
    }
    resultados.push({ c, puntos });
  }
  resultados.sort(
    (a, b) =>
      b.puntos - a.puntos ||
      a.c.marca.localeCompare(b.c.marca) ||
      a.c.modelo.localeCompare(b.c.modelo) ||
      b.c.desde - a.c.desde,
  );
  return resultados.slice(0, max).map((r) => r.c);
}

/** Coche con las medidas oficiales devueltas por la API. */
export function conMedidas(
  base: Pick<CocheCalc, 'id' | 'marca' | 'modelo' | 'anos' | 'nombre'>,
  med: { largo: number; ancho: number; alto: number; version?: string; nombre?: string },
): CocheCalc {
  const { indice, talla } = clasificarMedidasMm(med.largo, med.ancho, med.alto);
  return {
    id: base.id,
    marca: base.marca,
    modelo: base.modelo,
    anos: base.anos,
    nombre: base.nombre,
    largo: med.largo,
    ancho: med.ancho,
    alto: med.alto,
    indice,
    talla,
    oficial: { version: med.version || med.nombre || '' },
  };
}
