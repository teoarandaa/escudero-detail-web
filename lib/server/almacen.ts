/**
 * Almacén clave-valor para la caché y los contadores de uso.
 *
 * - En Render se usa Key Value (compatible con Redis) a través de REDIS_URL,
 *   así la caché sobrevive a los reinicios y despliegues.
 * - Sin REDIS_URL (o si no responde) se usa la memoria del proceso.
 */

export interface Almacen {
  tipo: 'memoria' | 'redis';
  get<T = any>(clave: string): Promise<T | null>;
  set(clave: string, valor: unknown, ttlSeg?: number): Promise<void>;
  incr(clave: string, ttlSeg: number): Promise<number>;
  borrar(clave: string): Promise<void>;
  cerrar(): Promise<void>;
}

export interface Log {
  info(...a: unknown[]): void;
  warn(...a: unknown[]): void;
  error(...a: unknown[]): void;
}

interface Entrada {
  v: any;
  caduca: number;
}

export function crearAlmacenMemoria({ maxEntradas = 5000 } = {}): Almacen {
  const datos = new Map<string, Entrada>();
  const vivo = (e: Entrada | undefined): e is Entrada => Boolean(e && (!e.caduca || e.caduca > Date.now()));
  const guardar = (k: string, e: Entrada) => {
    datos.delete(k);
    if (datos.size >= maxEntradas) {
      const primera = datos.keys().next().value;
      if (primera !== undefined) datos.delete(primera);
    }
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
    async borrar(k) {
      datos.delete(k);
    },
    async cerrar() {},
  };
}

export async function crearAlmacenRedis(
  url: string,
  { log = console as Log, esperaMs = 8000 } = {},
): Promise<Almacen> {
  const { createClient } = await import('redis');
  const cliente = createClient({
    url,
    socket: { connectTimeout: esperaMs, reconnectStrategy: (n: number) => Math.min(500 * (n + 1), 5000) },
  });
  let avisado = false;
  cliente.on('error', (e: Error) => {
    if (!avisado) log.warn(`[almacén] Key Value no disponible: ${e.message}`);
    avisado = true;
  });
  cliente.on('ready', () => {
    avisado = false;
  });

  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const limite = new Promise<never>((_, rechazar) => {
    temporizador = setTimeout(() => rechazar(new Error('tiempo de conexión agotado')), esperaMs);
  });
  try {
    await Promise.race([cliente.connect(), limite]);
  } catch (e) {
    cliente.destroy();
    throw e;
  } finally {
    clearTimeout(temporizador);
  }

  return {
    tipo: 'redis',
    async get(k) {
      const v = await cliente.get(k);
      return v == null ? null : JSON.parse(String(v));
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
    async borrar(k) {
      await cliente.del(k);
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
export function almacenTolerante(principal: Almacen, { log = console as Log } = {}): Almacen {
  if (principal.tipo === 'memoria') return principal;
  const respaldo = crearAlmacenMemoria();
  const usar =
    <K extends 'get' | 'set' | 'incr' | 'borrar'>(op: K) =>
    async (...args: Parameters<Almacen[K]>) => {
      try {
        return await (principal[op] as (...a: unknown[]) => Promise<unknown>)(...args);
      } catch (e) {
        log.warn(`[almacén] ${op} falló (${(e as Error).message}); uso memoria`);
        return (respaldo[op] as (...a: unknown[]) => Promise<unknown>)(...args);
      }
    };
  return {
    tipo: principal.tipo,
    get: usar('get') as Almacen['get'],
    set: usar('set') as Almacen['set'],
    incr: usar('incr') as Almacen['incr'],
    borrar: usar('borrar') as Almacen['borrar'],
    cerrar: () => principal.cerrar(),
  };
}
