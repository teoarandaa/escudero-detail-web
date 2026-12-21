/**
 * Medidas de coches con el actor "Car Data Scraper" de Apify: caché, topes de
 * gasto y búsquedas en segundo plano.
 *
 * Una búsqueda (marca + modelo + año) arranca una ejecución del actor, que
 * tarda de uno a tres minutos. El navegador pregunta cada pocos segundos cómo
 * va; al terminar, las filas se agrupan en versiones y se guardan.
 *
 * Cada ejecución cuesta dinero (unos 0,005 $ por motorización), así que:
 *  - las medidas se guardan un año por modelo y sirven para otros años de la
 *    misma generación,
 *  - dos búsquedas iguales a la vez comparten la misma ejecución,
 *  - hay topes por IP y hora, por día y por mes, y Apify corta cada ejecución
 *    al llegar a un gasto máximo.
 */
import type { Almacen, Log } from './almacen';
import { enMarcha, ErrorProveedor, type ClienteApify, type Ejecucion } from './apify';
import {
  agruparVersiones,
  candidatosModelo,
  erroresDe,
  leerFila,
  limpiarTexto,
  marcaCanonica,
  slug,
  unirFilas,
  type Fila,
  type Version,
} from './medidas';

const DIA = 86400;
const PREFIJO = 'v2';

export class ErrorLimite extends Error {
  tipo: 'ip' | 'dia' | 'mes';
  constructor(tipo: 'ip' | 'dia' | 'mes') {
    super(`Límite de búsquedas alcanzado (${tipo})`);
    this.name = 'ErrorLimite';
    this.tipo = tipo;
  }
}

export interface Consulta {
  marca: string;
  modelo: string;
  anio: number;
}

export type Respuesta =
  | { estado: 'buscando'; desde: number }
  | { estado: 'listo'; marca: string; modelo: string; anio: number; versiones: Version[]; fuente: 'auto-data.net' }
  /** La marca o el modelo no están en auto-data.net. */
  | { estado: 'no-encontrado'; motivo: 'marca' | 'modelo' }
  /** El modelo existe, pero no hay versiones de ese año. */
  | { estado: 'sin-anio'; marca: string; modelo: string }
  /** No hay ninguna búsqueda en marcha para esa consulta (solo al preguntar). */
  | { estado: 'sin-busqueda' };

export interface Servicio {
  /** Devuelve lo guardado o, si no hay nada, arranca la búsqueda. */
  buscar(consulta: Consulta, ip: string): Promise<Respuesta>;
  /** Cómo va una búsqueda (nunca arranca una nueva). */
  consultar(consulta: Consulta): Promise<Respuesta>;
  marcas(): Promise<string[]>;
}

export interface OpcionesServicio {
  apify: ClienteApify;
  almacen: Almacen;
  limitePorIpHora?: number;
  limitePorDia?: number;
  limitePorMes?: number;
  /** Máximo de motorizaciones por búsqueda (cada una se paga). */
  maxFilas?: number;
  /** Tiempo máximo de cada ejecución (para dar por perdida una búsqueda). */
  timeoutSeg?: number;
  /** Cada cuánto se pregunta a Apify como mucho por la misma búsqueda. */
  intervaloMs?: number;
  log?: Log;
}

interface Trabajo {
  runId: string;
  datasetId: string;
  marca: string;
  candidatos: string[];
  i: number;
  inicio: number;
  comprobado: number;
}

interface DatosModelo {
  filas: Fila[];
  /** Años ya buscados en Apify para este modelo. */
  anios: number[];
}

/** Marca de «no existe» en la caché de alias. */
const NADA = '\u0000';

export function crearServicio({
  apify,
  almacen,
  limitePorIpHora = 5,
  limitePorDia = 15,
  limitePorMes = 60,
  maxFilas = 20,
  timeoutSeg = 240,
  intervaloMs = 3000,
  log = console,
}: OpcionesServicio): Servicio {
  const enCurso = new Map<string, Promise<any>>();

  /** Agrupa peticiones idénticas simultáneas en una sola. */
  function unaVez<T>(clave: string, fn: () => Promise<T>): Promise<T> {
    const actual = enCurso.get(clave);
    if (actual) return actual;
    const promesa = fn().finally(() => enCurso.delete(clave));
    enCurso.set(clave, promesa);
    return promesa;
  }

  /* ---------- Marcas ---------- */
  let marcasMemoria: { lista: string[]; hasta: number } | null = null;

  async function marcas(): Promise<string[]> {
    if (marcasMemoria && marcasMemoria.hasta > Date.now()) return marcasMemoria.lista;
    return unaVez('marcas', async () => {
      const clave = `${PREFIJO}:marcas`;
      let lista = await almacen.get<string[]>(clave);
      if (!lista?.length) {
        try {
          lista = await apify.marcas();
          await almacen.set(clave, lista, 7 * DIA);
        } catch (e) {
          log.warn(`[medidas] No se pudo leer la lista de marcas: ${(e as Error).message}`);
          lista = [];
        }
      }
      // Sin lista se reintenta al cabo de 5 minutos
      marcasMemoria = { lista, hasta: Date.now() + (lista.length ? 3600 : 300) * 1000 };
      return lista;
    });
  }

  /* ---------- Topes ---------- */
  async function gastar(ip: string) {
    if (!apify.configurado) throw new ErrorProveedor('Apify sin configurar', 503);
    const ahora = new Date();
    const hora = Math.floor(ahora.getTime() / 3600000);
    if ((await almacen.incr(`${PREFIJO}:lim:ip:${ip}:${hora}`, 3600)) > limitePorIpHora) throw new ErrorLimite('ip');
    const dia = ahora.toISOString().slice(0, 10);
    const nDia = await almacen.incr(`${PREFIJO}:lim:dia:${dia}`, 2 * DIA);
    if (nDia > limitePorDia) {
      if (nDia === limitePorDia + 1) log.warn(`[medidas] Tope diario de ${limitePorDia} búsquedas alcanzado`);
      throw new ErrorLimite('dia');
    }
    const mes = dia.slice(0, 7);
    const nMes = await almacen.incr(`${PREFIJO}:lim:mes:${mes}`, 32 * DIA);
    if (nMes > limitePorMes) {
      if (nMes === limitePorMes + 1) log.warn(`[medidas] Tope mensual de ${limitePorMes} búsquedas alcanzado`);
      throw new ErrorLimite('mes');
    }
  }

  /* ---------- Claves ---------- */
  const claveAlias = (marca: string, modelo: string) => `${PREFIJO}:alias:${slug(marca)}:${slug(modelo)}`;
  const claveModelo = (marca: string, modelo: string) => `${PREFIJO}:modelo:${slug(marca)}:${slug(modelo)}`;
  const claveTrabajo = (marca: string, modelo: string, anio: number) =>
    `${PREFIJO}:trabajo:${slug(marca)}:${slug(modelo)}:${anio}`;

  const ttlTrabajo = () => timeoutSeg + 300;

  /** Normaliza la consulta y resuelve la marca. */
  async function preparar(c: Consulta) {
    const lista = await marcas();
    // Sin lista (Apify caído) se usa la marca tal cual la escribe el cliente
    const marca = lista.length ? marcaCanonica(c.marca, lista) : limpiarTexto(c.marca) || null;
    return { marca, modelo: limpiarTexto(c.modelo), anio: c.anio };
  }

  /** Respuesta desde la caché, si la hay. */
  async function desdeCache(marca: string, modelo: string, anio: number): Promise<Respuesta | null> {
    const alias = await almacen.get<string>(claveAlias(marca, modelo));
    if (alias === NADA) return { estado: 'no-encontrado', motivo: 'modelo' };
    if (!alias) return null;
    const datos = await almacen.get<DatosModelo>(claveModelo(marca, alias));
    if (!datos) return null;
    const versiones = agruparVersiones(datos.filas, anio);
    if (versiones.length) return { estado: 'listo', marca, modelo: alias, anio, versiones, fuente: 'auto-data.net' };
    if (datos.anios.includes(anio)) return { estado: 'sin-anio', marca, modelo: alias };
    return null;
  }

  async function arrancar(t: Omit<Trabajo, 'runId' | 'datasetId' | 'comprobado'>, anio: number): Promise<Trabajo> {
    const ej = await apify.iniciar({
      inputMode: 'models',
      models: [`${t.marca} ${t.candidatos[t.i]}`],
      yearMin: anio,
      yearMax: anio,
      maxItems: maxFilas,
    });
    log.info(`[medidas] Búsqueda «${t.marca} ${t.candidatos[t.i]}» ${anio} (ejecución ${ej.id})`);
    return { ...t, runId: ej.id, datasetId: ej.datasetId, comprobado: Date.now() };
  }

  /** Guarda el resultado de una ejecución terminada. */
  async function guardar(marca: string, modelo: string, anio: number, canon: string, nuevas: Fila[]): Promise<Respuesta> {
    const clave = claveModelo(marca, canon);
    const previo = (await almacen.get<DatosModelo>(clave)) ?? { filas: [], anios: [] };
    const datos: DatosModelo = {
      filas: unirFilas(previo.filas, nuevas),
      anios: [...new Set([...previo.anios, anio])],
    };
    await almacen.set(clave, datos, 365 * DIA);
    await almacen.set(claveAlias(marca, modelo), canon, 365 * DIA);
    if (slug(canon) !== slug(modelo)) await almacen.set(claveAlias(marca, canon), canon, 365 * DIA);
    const versiones = agruparVersiones(datos.filas, anio);
    if (!versiones.length) return { estado: 'sin-anio', marca, modelo: canon };
    return { estado: 'listo', marca, modelo: canon, anio, versiones, fuente: 'auto-data.net' };
  }

  /** Mira cómo va la ejecución y, si ha terminado, procesa sus filas. */
  async function comprobar(clave: string, t: Trabajo, modelo: string, anio: number): Promise<Respuesta> {
    const buscando = { estado: 'buscando' as const, desde: t.inicio };
    if (Date.now() - t.comprobado < intervaloMs) return buscando;

    let ej: Ejecucion;
    try {
      ej = await apify.estado(t.runId);
    } catch (e) {
      // Un fallo puntual al preguntar no da la búsqueda por perdida
      log.warn(`[medidas] ${(e as Error).message}`);
      if (Date.now() - t.inicio < (timeoutSeg + 120) * 1000) return buscando;
      await almacen.borrar(clave);
      throw e;
    }
    if (enMarcha(ej.estado)) {
      if (Date.now() - t.inicio > (timeoutSeg + 120) * 1000) {
        await almacen.borrar(clave);
        throw new ErrorProveedor(`La ejecución ${t.runId} no termina`);
      }
      await almacen.set(clave, { ...t, comprobado: Date.now() }, ttlTrabajo());
      return buscando;
    }

    const crudas = await apify.filas(ej.datasetId || t.datasetId);
    const filas = crudas.map(leerFila).filter((f): f is Fila => f !== null);
    const errores = erroresDe(crudas);
    const canon = t.candidatos[t.i];

    if (filas.length) {
      await almacen.borrar(clave);
      if (ej.estado !== 'SUCCEEDED') log.warn(`[medidas] Ejecución ${t.runId} ${ej.estado}: se usan sus ${filas.length} filas`);
      return guardar(t.marca, modelo, anio, canon, filas);
    }

    const noExiste = errores.some((e) => e === 'TARGET_NOT_FOUND' || e === 'BAD_INPUT');
    if (noExiste) {
      if (t.i + 1 < t.candidatos.length) {
        // Prueba el siguiente nombre: «Leon ST» → «Leon»
        const siguiente = await arrancar({ ...t, i: t.i + 1 }, anio);
        await almacen.set(clave, siguiente, ttlTrabajo());
        return buscando;
      }
      await almacen.borrar(clave);
      await almacen.set(claveAlias(t.marca, modelo), NADA, 7 * DIA);
      log.info(`[medidas] «${t.marca} ${modelo}» no está en auto-data.net`);
      return { estado: 'no-encontrado', motivo: 'modelo' };
    }

    await almacen.borrar(clave);
    if (ej.estado === 'SUCCEEDED' && !errores.length) {
      // El modelo existe pero no tiene versiones ese año
      return guardar(t.marca, modelo, anio, canon, []);
    }
    throw new ErrorProveedor(
      `Ejecución ${t.runId} ${ej.estado} sin medidas${errores.length ? ` (${[...new Set(errores)].join(', ')})` : ''}`,
    );
  }

  async function resolver(c: Consulta, ip: string | null): Promise<Respuesta> {
    const { marca, modelo, anio } = await preparar(c);
    if (!marca) return { estado: 'no-encontrado', motivo: 'marca' };
    const guardado = await desdeCache(marca, modelo, anio);
    if (guardado) return guardado;

    const clave = claveTrabajo(marca, modelo, anio);
    return unaVez(clave, async () => {
      const trabajo = await almacen.get<Trabajo>(clave);
      if (trabajo) return comprobar(clave, trabajo, modelo, anio);
      if (ip === null) return { estado: 'sin-busqueda' };

      // Si ya se sabe cómo se llama el modelo en auto-data.net, no hay que probar nombres
      const alias = await almacen.get<string>(claveAlias(marca, modelo));
      const candidatos = alias ? [alias] : candidatosModelo(modelo, marca);
      if (!candidatos.length) return { estado: 'no-encontrado', motivo: 'modelo' };
      await gastar(ip);
      const nuevo = await arrancar({ marca, candidatos, i: 0, inicio: Date.now() }, anio);
      await almacen.set(clave, nuevo, ttlTrabajo());
      return { estado: 'buscando', desde: nuevo.inicio };
    });
  }

  return {
    buscar: (c, ip) => resolver(c, ip),
    consultar: (c) => resolver(c, null),
    marcas,
  };
}
