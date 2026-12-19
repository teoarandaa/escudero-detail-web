/**
 * Almacén clave-valor para la caché y los contadores de uso.
 *
 * - En Render se usa Key Value (compatible con Redis) a través de REDIS_URL,
 *   así la caché sobrevive a los reinicios del servicio.
 * - Sin REDIS_URL (o si no responde) se usa la memoria del proceso.
 */

export function crearAlmacenMemoria({ maxEntradas = 5000 } = {}) {
  const datos = new Map();
  const vivo = (e) => e && (!e.caduca || e.caduca > Date.now());
  const guardar = (k, e) => {
    datos.delete(k);
    if (datos.size >= maxEntradas) datos.delete(datos.keys().next().value);
    datos.set(k, e);
  };
  return {
    tipo: 'memoria',
    async get(k) {
      const e = datos.get(k);
      if (!vivo(e)) {
        datos.delete(k);
        return null;
      }
      return e.v;
    },
    async set(k, v, ttlSeg) {
      guardar(k, { v, caduca: ttlSeg ? Date.now() + ttlSeg * 1000 : 0 });
    },
    async incr(k, ttlSeg) {
      const e = datos.get(k);
      const n = (vivo(e) ? e.v : 0) + 1;
      guardar(k, { v: n, caduca: vivo(e) ? e.caduca : Date.now() + ttlSeg * 1000 });
      return n;
    },
    async cerrar() {},
  };
}

export async function crearAlmacenRedis(url, { log = console, esperaMs = 8000 } = {}) {
  const { createClient } = await import('redis');
  const cliente = createClient({
    url,
    socket: { connectTimeout: esperaMs, reconnectStrategy: (n) => Math.min(500 * (n + 1), 5000) },
  });
  let avisado = false;
  cliente.on('error', (e) => {
    if (!avisado) log.warn(`[almacén] Key Value no disponible: ${e.message}`);
    avisado = true;
  });
  cliente.on('ready', () => {
    avisado = false;
  });

  let temporizador;
  const limite = new Promise((_, rechazar) => {
    temporizador = setTimeout(() => rechazar(new Error('tiempo de conexión agotado')), esperaMs);
  });
  try {
    await Promise.race([cliente.connect(), limite]);
  } catch (e) {
    cliente.destroy?.();
    throw e;
  } finally {
    clearTimeout(temporizador);
  }

  return {
    tipo: 'redis',
    async get(k) {
      const v = await cliente.get(k);
      return v == null ? null : JSON.parse(v);
    },
    async set(k, v, ttlSeg) {
      const texto = JSON.stringify(v);
      if (ttlSeg) await cliente.setEx(k, ttlSeg, texto);
      else await cliente.set(k, texto);
    },
    async incr(k, ttlSeg) {
      const n = await cliente.incr(k);
      if (n === 1) await cliente.expire(k, ttlSeg);
      return n;
    },
    async cerrar() {
      await cliente.quit().catch(() => {});
    },
  };
}

/**
 * Envuelve un almacén para que un fallo (p. ej. Key Value caído) no tumbe
 * la API: en ese caso se usa la memoria del proceso.
 */
export function almacenTolerante(principal, { log = console } = {}) {
  const respaldo = crearAlmacenMemoria();
  if (principal.tipo === 'memoria') return principal;
  const usar =
    (op) =>
    async (...args) => {
      try {
        return await principal[op](...args);
      } catch (e) {
        log.warn(`[almacén] ${op} falló (${e.message}); uso memoria`);
        return respaldo[op](...args);
      }
    };
  return {
    tipo: principal.tipo,
    get: usar('get'),
    set: usar('set'),
    incr: usar('incr'),
    cerrar: () => principal.cerrar(),
  };
}
