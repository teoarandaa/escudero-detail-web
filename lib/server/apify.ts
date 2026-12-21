/**
 * Cliente mínimo del actor "Car Data Scraper" en Apify.
 * https://apify.com/mrbridge/car-data-scraper
 *
 * El actor tarda de uno a tres minutos en devolver un modelo, así que no se
 * espera a que termine en la misma petición: se arranca la ejecución, se
 * consulta su estado cada pocos segundos y, al acabar, se leen sus filas.
 * El token nunca sale del servidor.
 */

export class ErrorProveedor extends Error {
  estado: number;
  constructor(mensaje: string, estado = 502) {
    super(mensaje);
    this.name = 'ErrorProveedor';
    this.estado = estado;
  }
}

/** Estados de una ejecución de Apify. */
export type EstadoEjecucion = 'READY' | 'RUNNING' | 'SUCCEEDED' | 'FAILED' | 'TIMING-OUT' | 'TIMED-OUT' | 'ABORTING' | 'ABORTED';

export const enMarcha = (e: string) => e === 'READY' || e === 'RUNNING' || e === 'TIMING-OUT' || e === 'ABORTING';

export interface Ejecucion {
  id: string;
  estado: EstadoEjecucion;
  datasetId: string;
}

/** Entrada del actor (solo los campos que usa la web). */
export interface EntradaActor {
  inputMode: 'models';
  models: string[];
  yearMin?: number;
  yearMax?: number;
  maxItems: number;
}

export interface ClienteApify {
  configurado: boolean;
  iniciar(entrada: EntradaActor): Promise<Ejecucion>;
  estado(id: string): Promise<Ejecucion>;
  filas(datasetId: string): Promise<unknown[]>;
  /** Marcas que acepta el actor (las de su formulario). */
  marcas(): Promise<string[]>;
}

export interface OpcionesApify {
  token?: string;
  actor?: string;
  baseUrl?: string;
  /** Tiempo máximo de cada ejecución en Apify. */
  timeoutSeg?: number;
  memoriaMb?: number;
  /** Tope de gasto por ejecución en dólares (lo aplica Apify). */
  maxCargoUsd?: number;
  fetch?: typeof globalThis.fetch;
}

/** Campos de cada fila que necesita la web (el resto no se descarga). */
const CAMPOS = [
  'make',
  'model',
  'generation',
  'bodyType',
  'yearStart',
  'yearEnd',
  'lengthMm',
  'widthMm',
  'heightMm',
  'dimensions',
  'sourcesDetail',
  '_error',
  'error',
  'errorMessage',
].join(',');

export function crearClienteApify({
  token = '',
  actor = 'mrbridge~car-data-scraper',
  baseUrl = 'https://api.apify.com',
  timeoutSeg = 240,
  memoriaMb = 1024,
  maxCargoUsd = 0.15,
  fetch: fetchFn = globalThis.fetch,
}: OpcionesApify = {}): ClienteApify {
  const base = String(baseUrl).replace(/\/+$/, '');
  const act = encodeURIComponent(actor);

  async function pedir(ruta: string, init: RequestInit = {}, { conToken = true, ms = 20000 } = {}): Promise<any> {
    if (conToken && !token) throw new ErrorProveedor('Falta APIFY_TOKEN', 503);
    const cabeceras: Record<string, string> = { Accept: 'application/json' };
    if (init.body) cabeceras['Content-Type'] = 'application/json';
    if (token) cabeceras.Authorization = `Bearer ${token}`;
    let respuesta: Response;
    try {
      respuesta = await fetchFn(`${base}${ruta}`, {
        ...init,
        headers: cabeceras,
        signal: AbortSignal.timeout(ms),
        cache: 'no-store',
      });
    } catch (e) {
      const err = e as Error;
      throw new ErrorProveedor(`Apify no responde: ${err.name === 'TimeoutError' ? 'tiempo agotado' : err.message}`);
    }
    const cuerpo: any = await respuesta.json().catch(() => null);
    if (!respuesta.ok) {
      const detalle = cuerpo?.error?.type || cuerpo?.error?.message || '';
      throw new ErrorProveedor(`Apify respondió ${respuesta.status}${detalle ? ` (${detalle})` : ''}`);
    }
    if (cuerpo === null) throw new ErrorProveedor('Respuesta de Apify inesperada');
    return cuerpo;
  }

  const aEjecucion = (d: any): Ejecucion => {
    if (!d?.id || !d?.status) throw new ErrorProveedor('Respuesta de Apify inesperada');
    return { id: String(d.id), estado: d.status, datasetId: String(d.defaultDatasetId ?? '') };
  };

  return {
    configurado: Boolean(token),

    async iniciar(entrada) {
      const q = new URLSearchParams({
        timeout: String(timeoutSeg),
        memory: String(memoriaMb),
        maxTotalChargeUsd: String(maxCargoUsd),
      });
      const r = await pedir(`/v2/acts/${act}/runs?${q}`, { method: 'POST', body: JSON.stringify(entrada) });
      return aEjecucion(r.data);
    },

    async estado(id) {
      const r = await pedir(`/v2/actor-runs/${encodeURIComponent(id)}`);
      return aEjecucion(r.data);
    },

    async filas(datasetId) {
      const q = new URLSearchParams({ clean: 'true', format: 'json', fields: CAMPOS, limit: '500' });
      const r = await pedir(`/v2/datasets/${encodeURIComponent(datasetId)}/items?${q}`, {}, { ms: 30000 });
      if (!Array.isArray(r)) throw new ErrorProveedor('Respuesta de Apify inesperada');
      return r;
    },

    async marcas() {
      // La lista sale del formulario del actor: su última versión publicada.
      const actorInfo = await pedir(`/v2/acts/${act}`, {}, { conToken: false });
      const buildId = actorInfo?.data?.taggedBuilds?.latest?.buildId;
      if (!buildId) throw new ErrorProveedor('El actor no tiene versión publicada');
      const build = await pedir(`/v2/actor-builds/${encodeURIComponent(buildId)}`, {}, { conToken: false });
      let esquema = build?.data?.inputSchema;
      if (typeof esquema === 'string') {
        try {
          esquema = JSON.parse(esquema);
        } catch {
          esquema = null;
        }
      }
      const lista = esquema?.properties?.brand?.enum;
      if (!Array.isArray(lista) || !lista.length) throw new ErrorProveedor('El actor no publica su lista de marcas');
      return lista.filter((m: unknown): m is string => typeof m === 'string' && m.trim() !== '');
    },
  };
}
