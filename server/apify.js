/**
 * Cliente mínimo del actor "cars-data.com — Car Specs API" en Apify.
 * https://apify.com/carsdatacom/car-specs-api
 *
 * Se ejecuta el actor de forma síncrona y se leen los resultados del
 * dataset en la misma llamada. El token nunca sale del servidor.
 */

export class ErrorProveedor extends Error {
  constructor(mensaje, estado = 502) {
    super(mensaje);
    this.name = 'ErrorProveedor';
    this.estado = estado;
  }
}

export function crearClienteApify({
  token,
  actor = 'carsdatacom~car-specs-api',
  baseUrl = 'https://api.apify.com',
  locale = 'en',
  timeoutMs = 60000,
  fetch: fetchFn = globalThis.fetch,
} = {}) {
  const base = String(baseUrl).replace(/\/+$/, '');

  async function ejecutar(input) {
    if (!token) throw new ErrorProveedor('Falta APIFY_TOKEN', 503);
    const segundos = Math.ceil(timeoutMs / 1000);
    const url = `${base}/v2/acts/${encodeURIComponent(actor)}/run-sync-get-dataset-items?timeout=${segundos}&clean=true&format=json`;
    let respuesta;
    try {
      respuesta = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify(input),
        signal: AbortSignal.timeout(timeoutMs + 5000),
      });
    } catch (e) {
      throw new ErrorProveedor(`Apify no responde: ${e.name === 'TimeoutError' ? 'tiempo agotado' : e.message}`);
    }
    if (!respuesta.ok) {
      let detalle = '';
      try {
        const cuerpo = await respuesta.json();
        detalle = cuerpo?.error?.type || cuerpo?.error?.message || '';
      } catch {
        /* sin cuerpo JSON */
      }
      throw new ErrorProveedor(`Apify respondió ${respuesta.status}${detalle ? ` (${detalle})` : ''}`);
    }
    const datos = await respuesta.json().catch(() => null);
    if (!Array.isArray(datos)) throw new ErrorProveedor('Respuesta de Apify inesperada');
    const errores = datos.filter((d) => d && d.error);
    const buenos = datos.filter((d) => d && !d.error);
    if (!buenos.length && errores.length) {
      const msg = typeof errores[0].error === 'string' ? errores[0].error : JSON.stringify(errores[0].error);
      throw new ErrorProveedor(`El actor devolvió un error: ${msg.slice(0, 200)}`);
    }
    return buenos;
  }

  return {
    configurado: Boolean(token),
    /** Búsqueda libre: "seat leon", "bmw 3 series"… */
    buscar: (query, limit) => ejecutar({ mode: 'search', query, limit, locale }),
    /** Especificaciones completas de una versión (incluye medidas). */
    especificaciones: (variantId) =>
      ejecutar({
        mode: 'get_specs',
        variantId: /^\d+$/.test(String(variantId)) ? Number(variantId) : variantId,
        locale,
      }),
  };
}
