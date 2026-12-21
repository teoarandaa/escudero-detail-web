/**
 * Interpretación de la salida del actor "Car Data Scraper" (auto-data.net).
 *
 * El actor devuelve una fila por motorización. Para la calculadora solo
 * importan las medidas de la carrocería, que son las mismas en todas las
 * motorizaciones de una generación, así que las filas se agrupan en
 * «versiones»: generación + carrocería (p. ej. «Leon IV Sportstourer»).
 */

type Objeto = Record<string, any>;

export type Dimension = 'largo' | 'ancho' | 'alto';
export type Medidas = Record<Dimension, number>;

/** Fila del actor reducida a lo que usa la web. */
export interface Fila extends Medidas {
  generacion: string;
  carroceria: string;
  desde: number | null;
  hasta: number | null;
}

/** Versión que se ofrece al cliente para elegir. */
export interface Version extends Medidas {
  id: string;
  nombre: string;
  carroceria: string;
  anios: string;
  /** Motorizaciones encontradas de esta versión. */
  variantes: number;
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

/** Quita acentos y signos raros sin cambiar mayúsculas: «León» → «Leon». */
export const limpiarTexto = (s: unknown) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}&+\-. ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

export const textoAnios = (desde: number | null | undefined, hasta: number | null | undefined) =>
  desde ? `${desde}–${hasta ?? ''}` : '';

/* ------------------------------------------------------------------ */
/* Medidas                                                             */
/* ------------------------------------------------------------------ */

/** Rangos válidos en milímetros (fuera de ellos el dato se descarta). */
export const RANGOS_MM: Record<Dimension, [number, number]> = {
  largo: [2000, 7500],
  ancho: [1200, 2600],
  alto: [1000, 3300],
};

const PLANO: Record<Dimension, string> = { largo: 'lengthMm', ancho: 'widthMm', alto: 'heightMm' };
const ANIDADO: Record<Dimension, string> = { largo: 'length_mm', ancho: 'width_mm', alto: 'height_mm' };

function mm(valor: unknown, [min, max]: [number, number]): number | null {
  const v = valor && typeof valor === 'object' ? (valor as Objeto).value : valor;
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  if (!Number.isFinite(n)) return null;
  const r = Math.round(n);
  return r >= min && r <= max ? r : null;
}

const entero = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : parseInt(String(v ?? ''), 10);
  return Number.isInteger(n) && n > 1900 && n < 2200 ? n : null;
};

/** Convierte una fila del actor; null si es una fila de error o le faltan medidas. */
export function leerFila(fila: unknown): Fila | null {
  if (!fila || typeof fila !== 'object') return null;
  const f = fila as Objeto;
  if (f._error) return null;
  const medidas = {} as Medidas;
  for (const dim of Object.keys(PLANO) as Dimension[]) {
    const v = mm(f[PLANO[dim]], RANGOS_MM[dim]) ?? mm(f.dimensions?.[ANIDADO[dim]], RANGOS_MM[dim]);
    if (v === null) return null;
    medidas[dim] = v;
  }
  const generacion = String(f.generation ?? f.model ?? '').trim();
  if (!generacion) return null;
  return {
    generacion,
    carroceria: String(f.bodyType ?? '').trim(),
    desde: entero(f.yearStart),
    hasta: entero(f.yearEnd),
    ...medidas,
  };
}

/** Código de error de las filas de error del actor (TARGET_NOT_FOUND…). */
export function erroresDe(filas: unknown[]): string[] {
  return filas
    .filter((f): f is Objeto => Boolean(f && typeof f === 'object' && (f as Objeto)._error))
    .map((f) => String(f.error || 'DESCONOCIDO'));
}

const CARROCERIAS: [RegExp, string][] = [
  [/station wagon|estate|wagon|touring|break/i, 'Familiar'],
  // «Compacto» se confundiría con el nombre de la talla M
  [/hatchback/i, 'Hatchback'],
  [/liftback|fastback/i, 'Liftback'],
  [/sedan|saloon|limousine/i, 'Berlina'],
  [/suv|crossover/i, 'SUV'],
  [/off-road|off road/i, 'Todoterreno'],
  [/coupe cabriolet|cabrio|convertible/i, 'Descapotable'],
  [/roadster|spider|spyder/i, 'Roadster'],
  [/coupe/i, 'Coupé'],
  [/minivan|mpv|monospace/i, 'Monovolumen'],
  [/pick-?up/i, 'Pick-up'],
  [/van|minibus|combi|kombi/i, 'Furgoneta'],
  [/quadricycle/i, 'Cuadriciclo'],
];

export const carroceriaEs = (texto: string) => {
  for (const [re, es] of CARROCERIAS) if (re.test(texto)) return es;
  return texto;
};

function mediana(valores: number[]) {
  const v = [...valores].sort((a, b) => a - b);
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
}

/** ¿La fila se fabricaba ese año? (sin año de fin = se sigue fabricando). */
export const cubreAnio = (f: Pick<Fila, 'desde' | 'hasta'>, anio: number) =>
  (f.desde === null || f.desde <= anio) && (f.hasta === null || f.hasta >= anio);

/**
 * Agrupa las filas en versiones (generación + carrocería) con la mediana de
 * sus medidas. Con año, solo las que se fabricaban ese año.
 */
export function agruparVersiones(filas: Fila[], anio?: number | null): Version[] {
  const grupos = new Map<string, Fila[]>();
  for (const f of filas) {
    if (anio && !cubreAnio(f, anio)) continue;
    const clave = `${f.generacion}|${f.carroceria}`;
    const g = grupos.get(clave);
    if (g) g.push(f);
    else grupos.set(clave, [f]);
  }
  const versiones = [...grupos.values()].map((g) => {
    const desdes = g.map((f) => f.desde).filter((d): d is number => d !== null);
    const desde = desdes.length ? Math.min(...desdes) : null;
    const hasta = g.some((f) => f.hasta === null) ? null : Math.max(...g.map((f) => f.hasta as number));
    return {
      id: slug(`${g[0].generacion}-${g[0].carroceria}`),
      nombre: g[0].generacion,
      carroceria: carroceriaEs(g[0].carroceria),
      anios: textoAnios(desde, hasta),
      largo: mediana(g.map((f) => f.largo)),
      ancho: mediana(g.map((f) => f.ancho)),
      alto: mediana(g.map((f) => f.alto)),
      variantes: g.length,
      desde: desde ?? 0,
    };
  });
  versiones.sort((a, b) => b.desde - a.desde || a.nombre.localeCompare(b.nombre) || a.carroceria.localeCompare(b.carroceria));
  return versiones.map(({ desde: _desde, ...v }) => v);
}

/** Une filas nuevas con las guardadas, sin repetir. */
export function unirFilas(guardadas: Fila[], nuevas: Fila[]): Fila[] {
  const vistas = new Set<string>();
  const res: Fila[] = [];
  for (const f of [...guardadas, ...nuevas]) {
    const k = [f.generacion, f.carroceria, f.desde, f.hasta, f.largo, f.ancho, f.alto].join('|');
    if (vistas.has(k)) continue;
    vistas.add(k);
    res.push(f);
  }
  return res;
}

/* ------------------------------------------------------------------ */
/* Marca y modelo                                                      */
/* ------------------------------------------------------------------ */

/** Formas habituales de escribir algunas marcas. */
const ALIAS_MARCA: Record<string, string> = {
  vw: 'Volkswagen',
  volkswagen: 'Volkswagen',
  mercedes: 'Mercedes-Benz',
  'mercedes-amg': 'Mercedes-Benz',
  merche: 'Mercedes-Benz',
  benz: 'Mercedes-Benz',
  alfa: 'Alfa Romeo',
  'range-rover': 'Land Rover',
  landrover: 'Land Rover',
  'ds-automobiles': 'DS',
  citroen: 'Citroen',
  'rolls-royce': 'Rolls-Royce',
  ssangyong: 'SsangYong',
  kgm: 'SsangYong',
};

/**
 * Marca escrita por el cliente → marca tal como la conoce el actor.
 * null si no está en su lista.
 */
export function marcaCanonica(texto: string, marcas: string[]): string | null {
  const s = slug(texto);
  if (!s) return null;
  const porSlug = new Map(marcas.map((m) => [slug(m), m]));
  const exacta = porSlug.get(s);
  if (exacta) return exacta;
  const alias = ALIAS_MARCA[s];
  if (alias) return porSlug.get(slug(alias)) ?? null;
  const sinGuion = s.replace(/-/g, '');
  for (const [k, m] of porSlug) if (k.replace(/-/g, '') === sinGuion) return m;
  // Principio inequívoco: «merce» → Mercedes-Benz
  const empiezan = marcas.filter((m) => slug(m).startsWith(s));
  return s.length >= 3 && empiezan.length === 1 ? empiezan[0] : null;
}

/** Quita la marca si el cliente la repite en el modelo: «Seat Leon» → «Leon». */
function sinMarca(modelo: string, marca: string) {
  const m = normalizar(marca);
  const t = normalizar(modelo);
  if (t.startsWith(`${m} `)) return modelo.slice(marca.length).trim();
  return modelo;
}

/**
 * Nombres de modelo a probar, de más a menos concreto. auto-data.net usa los
 * nombres en inglés y sin versión: «Serie 3 Touring» → «3 Series Touring»,
 * «3 Series»; «Clase A 180» → «A-class 180», «A-class»; «León ST» → «Leon ST», «Leon».
 */
export function candidatosModelo(modelo: string, marca = '', max = 3): string[] {
  const base = limpiarTexto(sinMarca(modelo, marca));
  if (!base) return [];
  const formas: string[] = [];
  const serie = base.match(/^serie\s+(\d)\b\s*(.*)$/i);
  const clase = base.match(/^clase\s+([a-z]{1,3})\b\s*(.*)$/i);
  if (serie) formas.push(`${serie[1]} Series ${serie[2]}`.trim());
  if (clase) {
    const x = clase[1].toUpperCase();
    formas.push(`${x}-class ${clase[2]}`.trim(), `${x} ${clase[2]}`.trim());
  }
  const traducido = formas.length > 0;
  formas.push(base);
  const lista: string[] = [];
  for (const f of formas) {
    const palabras = f.split(' ');
    // El nombre en español («Serie 3») se prueba entero, sin recortar
    const minimo = traducido && f === base ? palabras.length : 1;
    for (let n = palabras.length; n >= minimo; n--) {
      const c = palabras.slice(0, n).join(' ');
      // Al recortar, no quedarse en una letra o un número sueltos («3», «A»)
      if (n < palabras.length && (c.length < 2 || /^\d+$/.test(c))) continue;
      if (!lista.some((l) => normalizar(l) === normalizar(c))) lista.push(c);
    }
  }
  return lista.slice(0, max);
}
