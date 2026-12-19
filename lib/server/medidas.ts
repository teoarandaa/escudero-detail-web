/**
 * Interpretación de las respuestas del actor de cars-data.com en Apify.
 *
 * El formato exacto de la salida puede variar entre versiones del actor, así
 * que todo se lee de forma tolerante: varios nombres posibles por campo,
 * valores con o sin unidad y comprobación de rangos razonables.
 */

type Objeto = Record<string, any>;

export type Dimension = 'largo' | 'ancho' | 'alto';
export type Medidas = Record<Dimension, number>;

export interface Resultado {
  id: string;
  nombre: string;
  marca: string;
  modelo: string;
  generacion: string;
  carroceria: string;
  desde: number | null;
  hasta: number | null;
}

export interface ResultadoVisible {
  id: string;
  nombre: string;
  anios: string;
  carroceria: string;
}

export interface ModeloLocal {
  marca: string;
  modelo: string;
  desde?: number | null;
  hasta?: number | null;
}

export const normalizar = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

export const slug = (s: unknown) =>
  normalizar(s)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

export const tokens = (s: unknown) =>
  normalizar(s)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

/** Primer valor no vacío entre varias claves posibles. */
export function campo(obj: unknown, claves: string[]): any {
  if (!obj || typeof obj !== 'object') return undefined;
  for (const k of claves) {
    const v = (obj as Objeto)[k];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return undefined;
}

export const entero = (v: unknown): number | null => {
  const n = parseInt(String(v), 10);
  return Number.isFinite(n) ? n : null;
};

export const textoAnios = (desde: number | null | undefined, hasta: number | null | undefined) =>
  desde ? `${desde}–${hasta ?? ''}` : '';

/* ------------------------------------------------------------------ */
/* Medidas                                                             */
/* ------------------------------------------------------------------ */

/** Rangos válidos en milímetros (los mismos que acepta la calculadora). */
export const RANGOS_MM: Record<Dimension, [number, number]> = {
  largo: [2000, 7500],
  ancho: [1200, 2600],
  alto: [1000, 3300],
};

const CLAVES: Record<Dimension, string[]> = {
  largo: ['length_mm', 'length', 'overall_length_mm', 'body_length_mm', 'length_cm'],
  // Ancho de carrocería, sin retrovisores (es el que usa la fórmula).
  ancho: ['width_mm', 'width', 'body_width_mm', 'width_excl_mirrors_mm', 'width_without_mirrors_mm', 'width_cm'],
  alto: ['height_mm', 'height', 'overall_height_mm', 'body_height_mm', 'height_cm'],
};

const PATRONES: Record<Dimension, RegExp> = {
  largo: /^(overall_|body_|exterior_)?length(_mm|_cm|_m)?$/,
  ancho: /^(overall_|body_|exterior_)?width(_(excl|excluding|without|no)_mirrors)?(_mm|_cm|_m)?$/,
  alto: /^(overall_|body_|exterior_)?height(_mm|_cm|_m)?$/,
};

/** Convierte un valor de especificación a milímetros, dentro de un rango. */
export function aMilimetros(valor: unknown, [min, max]: [number, number], claveUnidad = ''): number | null {
  let v: any = valor;
  let unidad: any = null;
  if (v && typeof v === 'object') {
    unidad = campo(v, ['u', 'unit', 'unidad']);
    v = campo(v, ['v', 'value', 'valor', 'raw']);
  }
  if (v == null || typeof v === 'boolean') return null;

  const texto = String(v).trim();
  const num = texto.match(/\d[\d.,\s]*/);
  if (!num || num.index == null) return null;
  const crudo = num[0].replace(/\s/g, '').replace(/[.,]$/, '');
  const resto = texto
    .slice(num.index + num[0].length)
    .trim()
    .toLowerCase();
  const u = String(unidad ?? resto ?? '').toLowerCase() || claveUnidad;

  // "4.368" puede ser 4,368 m o 4368 mm con separador de miles: probamos ambas.
  const candidatos = [
    parseFloat(crudo.replace(/,/g, '')),
    parseFloat(crudo.replace(/\./g, '').replace(',', '.')),
  ].filter(Number.isFinite);

  const factores = /^mm/.test(u)
    ? [1]
    : /^cm/.test(u)
      ? [10]
      : /^m\b|^m$|^met/.test(u)
        ? [1000]
        : [1, 10, 1000]; // sin unidad: lo que encaje en el rango

  for (const c of candidatos) {
    for (const f of factores) {
      const mm = Math.round(c * f);
      if (mm >= min && mm <= max) return mm;
    }
  }
  return null;
}

/** Convierte specs en array ([{key, value, unit}]) a objeto. */
function specsComoObjeto(specs: unknown): Objeto {
  if (!specs) return {};
  if (Array.isArray(specs)) {
    const obj: Objeto = {};
    for (const s of specs) {
      const k = campo(s, ['key', 'spec_key', 'specKey', 'name', 'id']);
      if (k) obj[k] = s;
    }
    return obj;
  }
  return typeof specs === 'object' ? (specs as Objeto) : {};
}

/**
 * Saca largo, ancho y alto (mm) de un elemento de get_specs.
 * Devuelve null si falta alguna medida o no es razonable.
 */
export function extraerMedidas(item: unknown): Medidas | null {
  if (!item || typeof item !== 'object') return null;
  const it = item as Objeto;
  const fuentes = [specsComoObjeto(it.specs), specsComoObjeto(it.data?.specs), it, it.data ?? {}];
  const resultado: Partial<Medidas> = {};
  for (const dim of Object.keys(CLAVES) as Dimension[]) {
    let mm: number | null = null;
    for (const fuente of fuentes) {
      const claves = [...CLAVES[dim], ...Object.keys(fuente).filter((k) => PATRONES[dim].test(k.toLowerCase()))];
      for (const k of claves) {
        if (!(k in fuente)) continue;
        const unidadClave = /_cm$/.test(k) ? 'cm' : /_mm$/.test(k) ? 'mm' : /_m$/.test(k) ? 'm' : '';
        mm = aMilimetros(fuente[k], RANGOS_MM[dim], unidadClave);
        if (mm != null) break;
      }
      if (mm != null) break;
    }
    if (mm == null) return null;
    resultado[dim] = mm;
  }
  return resultado as Medidas;
}

/* ------------------------------------------------------------------ */
/* Resultados de búsqueda                                              */
/* ------------------------------------------------------------------ */

const CARROCERIAS: [RegExp, string][] = [
  [/hatch/i, 'Compacto'],
  [/estate|wagon|break|tourer|touring|avant|kombi|variant|sw\b/i, 'Familiar'],
  [/sedan|saloon|berline|limousine/i, 'Berlina'],
  [/suv|crossover|off.?road/i, 'SUV'],
  [/mpv|monovol|people/i, 'Monovolumen'],
  [/coup/i, 'Coupé'],
  [/cabrio|convertible|roadster|spider|spyder/i, 'Descapotable'],
  [/pick.?up/i, 'Pick-up'],
  [/van|bus|combi/i, 'Furgoneta'],
];

export const carroceriaEs = (texto: unknown) => {
  if (!texto) return '';
  const t = String(texto);
  return CARROCERIAS.find(([re]) => re.test(t))?.[1] ?? t;
};

/** Quita la motorización del nombre: "Seat Leon 1.5 TSI 130 FR" → "Seat Leon". */
export function nombreSinMotor(nombre: string) {
  const corte = nombre.search(
    /\s(\d{1,3}[.,]\d+\b|\d{2,4}\s?(hp|pk|ps|cv|kw)\b|\d+\s?kwh\b|(e-?)?tsi\b|tdi\b|tfsi\b|hdi\b|dci\b|bluehdi|puretech|ecoboost|electric\b|hybrid\b|phev\b|mhev\b)/i,
  );
  return (corte > 3 ? nombre.slice(0, corte) : nombre).trim();
}

/** Resume un resultado de "search" a lo que necesita la web. */
export function resumirResultado(r: unknown): Resultado | null {
  if (!r || typeof r !== 'object' || (r as Objeto).error) return null;
  const id = campo(r, ['variant_id', 'variantId', 'id']);
  const nombre = String(campo(r, ['display_name', 'displayName', 'name', 'title']) ?? '').trim();
  if (id == null || !nombre) return null;
  return {
    id: String(id),
    nombre,
    marca: String(campo(r, ['brand', 'brand_name', 'brandName', 'brand_slug', 'brandSlug']) ?? ''),
    modelo: String(campo(r, ['model', 'model_name', 'modelName', 'model_slug', 'modelSlug']) ?? ''),
    generacion: String(campo(r, ['generation_id', 'generationId', 'generation']) ?? ''),
    carroceria: String(campo(r, ['body_type_en', 'body_type', 'bodyType', 'body']) ?? ''),
    desde: entero(campo(r, ['year_from', 'yearFrom', 'year_start', 'yearStart'])),
    hasta: entero(campo(r, ['year_to', 'yearTo', 'year_end', 'yearEnd'])),
  };
}

/** Lista para mostrar: una entrada por generación y carrocería. */
export function agruparParaMostrar(resultados: Resultado[], max = 12): ResultadoVisible[] {
  const vistos = new Set<string>();
  const lista: ResultadoVisible[] = [];
  for (const r of resultados) {
    const base = nombreSinMotor(r.nombre);
    const clave = r.generacion
      ? `${r.generacion}|${r.carroceria}`
      : `${normalizar(base)}|${r.desde}|${r.hasta}|${r.carroceria}`;
    if (vistos.has(clave)) continue;
    vistos.add(clave);
    lista.push({
      id: r.id,
      nombre: base,
      anios: textoAnios(r.desde, r.hasta),
      carroceria: carroceriaEs(r.carroceria),
    });
    if (lista.length >= max) break;
  }
  return lista;
}

/* ------------------------------------------------------------------ */
/* Del modelo de la lista local a una versión de cars-data.com         */
/* ------------------------------------------------------------------ */

// Palabras de carrocería → tipo. Suman si coinciden, pero no son obligatorias
// ("León ST" en la lista local es "Leon Sportstourer" en cars-data.com).
const TIPO_CARROCERIA: Record<string, string> = {
  sw: 'familiar',
  st: 'familiar',
  estate: 'familiar',
  variant: 'familiar',
  tourer: 'familiar',
  sportstourer: 'familiar',
  sports: 'familiar',
  touring: 'familiar',
  avant: 'familiar',
  kombi: 'familiar',
  break: 'familiar',
  wagon: 'familiar',
  sportswagon: 'familiar',
  combi: 'familiar',
  shooting: 'familiar',
  brake: 'familiar',
  sportback: 'sportback',
  gran: 'gran',
  grand: 'gran',
  coupe: 'coupe',
  cabrio: 'descapotable',
  cabriolet: 'descapotable',
  convertible: 'descapotable',
  roadster: 'descapotable',
  van: 'furgoneta',
};
const TIPO_POR_CARROCERIA_ES: Record<string, string> = {
  Familiar: 'familiar',
  Coupé: 'coupe',
  Descapotable: 'descapotable',
  Furgoneta: 'furgoneta',
};
const esPalabraCarroceria = (t: string) => t in TIPO_CARROCERIA;

const primeraAlternativa = (s: unknown) => String(s ?? '').split('/')[0].trim();

/** Nombres españoles → los que usa cars-data.com en inglés. */
export function traducirModelo(modelo: string) {
  return primeraAlternativa(modelo)
    .replace(/^clase\s+([a-z]{1,3})\b/i, '$1-Class')
    .replace(/^serie\s+(\d)\b/i, '$1 Series');
}

/** Texto de búsqueda para un modelo de la lista local. */
export function consultaParaModelo(marca: string, modelo: string) {
  return tokens(`${primeraAlternativa(marca)} ${traducirModelo(modelo)}`).join(' ');
}

/**
 * Elige la versión de cars-data.com que corresponde a un modelo local.
 * Exige marca, el nombre del modelo y que los años se solapen; si no hay
 * una coincidencia clara devuelve null (mejor medidas aproximadas que
 * medidas de otro coche).
 */
export function elegirVariante(resultados: Resultado[], { marca, modelo, desde, hasta }: ModeloLocal) {
  const marcas = String(marca ?? '')
    .split('/')
    .map((m) => tokens(m))
    .filter((t) => t.length);
  const tModelo = tokens(traducirModelo(modelo));
  const nucleo = tModelo.filter((t) => !esPalabraCarroceria(t));
  const tiposLocal = new Set(tModelo.filter(esPalabraCarroceria).map((t) => TIPO_CARROCERIA[t]));
  if (!marcas.length || !nucleo.length) return null;

  const anioActual = new Date().getFullYear();
  const ld = desde ?? null;
  const lh = hasta ?? anioActual;

  let mejor: { r: Resultado; puntos: number } | null = null;
  for (const r of resultados) {
    const lista = tokens(`${r.marca} ${r.modelo} ${r.nombre}`);
    const tr = new Set(lista);
    if (!marcas.some((m) => m.every((t) => tr.has(t)))) continue;
    if (!nucleo.every((t) => tr.has(t))) continue;

    const tiposResultado = new Set(lista.filter(esPalabraCarroceria).map((t) => TIPO_CARROCERIA[t]));
    const tipoEs = TIPO_POR_CARROCERIA_ES[carroceriaEs(r.carroceria)];
    if (tipoEs) tiposResultado.add(tipoEs);

    let puntos = 10;
    for (const tipo of tiposLocal) puntos += tiposResultado.has(tipo) ? 4 : -2;
    // Si el modelo local no indica carrocería, preferimos la versión "normal".
    if (!tiposLocal.size) puntos -= tiposResultado.size * 2;

    if (ld != null) {
      if (r.desde == null) continue;
      const rh = r.hasta ?? anioActual;
      const solape = Math.min(lh, rh) - Math.max(ld, r.desde);
      if (solape < 0) continue;
      puntos += Math.min(solape, 6) - Math.abs(r.desde - ld) * 2;
    }
    if (!mejor || puntos > mejor.puntos) mejor = { r, puntos };
  }
  return mejor?.r ?? null;
}
