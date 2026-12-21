import 'server-only';
import { NextResponse, type NextRequest } from 'next/server';
import { almacenTolerante, crearAlmacenMemoria, crearAlmacenRedis, type Almacen, type Log } from './almacen';
import { CONFIG } from '@/lib/config';
import { crearClienteApify, ErrorProveedor } from './apify';
import { ErrorParametros } from './errores';
import { crearServicioReservas, type ServicioReservas } from './reservas';
import { crearClienteResend } from './resend';
import { crearServicio, ErrorLimite, type Servicio } from './servicio';

export { ErrorParametros };

/**
 * Pieza común de las rutas /api: crea una sola vez la caché, el servicio de
 * medidas (Apify) y el de reservas (Resend), y traduce los errores a
 * respuestas JSON. Variables de entorno: ver .env.example y el README.
 */

const env = process.env;
const numero = (v: string | undefined, porDefecto: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : porDefecto;
};

const log: Log = {
  info: (...a) => console.log(...a),
  warn: (...a) => console.warn(...a),
  error: (...a) => console.error(...a),
};

async function crearAlmacen(): Promise<Almacen> {
  if (!env.REDIS_URL) return crearAlmacenMemoria();
  try {
    const redis = await crearAlmacenRedis(env.REDIS_URL, { log });
    log.info('[almacén] Caché en Key Value');
    return almacenTolerante(redis, { log });
  } catch (e) {
    log.warn(`[almacén] No se pudo conectar a Key Value (${(e as Error).message}); uso memoria`);
    return crearAlmacenMemoria();
  }
}

// Se guardan en globalThis para que la recarga en caliente de `next dev` no
// abra una conexión nueva a Key Value cada vez.
const g = globalThis as typeof globalThis & {
  __escuderoAlmacen?: Promise<Almacen>;
  __escuderoApi?: Promise<Servicio>;
  __escuderoReservas?: Promise<ServicioReservas>;
};

/** Caché compartida (medidas y topes de reservas). */
function almacen(): Promise<Almacen> {
  g.__escuderoAlmacen ??= crearAlmacen();
  return g.__escuderoAlmacen;
}

async function crearServicioDesdeEntorno(): Promise<Servicio> {
  const timeoutSeg = numero(env.APIFY_TIMEOUT_SEG, 240);
  const apify = crearClienteApify({
    token: env.APIFY_TOKEN?.trim() || '',
    actor: env.APIFY_ACTOR || undefined,
    baseUrl: env.APIFY_API_URL || undefined,
    timeoutSeg,
    memoriaMb: numero(env.APIFY_MEMORIA_MB, 1024),
    maxCargoUsd: numero(env.APIFY_MAX_USD_BUSQUEDA, 0.15),
  });
  if (!apify.configurado) log.warn('Sin APIFY_TOKEN: la calculadora no podrá buscar medidas (la talla se calcula a mano).');
  return crearServicio({
    apify,
    almacen: await almacen(),
    limitePorIpHora: numero(env.LIMITE_POR_IP_HORA, 5),
    limitePorDia: numero(env.LIMITE_POR_DIA, 15),
    limitePorMes: numero(env.LIMITE_POR_MES, 60),
    maxFilas: numero(env.APIFY_MAX_FILAS, 20),
    timeoutSeg,
    log,
  });
}

export function servicio(): Promise<Servicio> {
  g.__escuderoApi ??= crearServicioDesdeEntorno().catch((e) => {
    g.__escuderoApi = undefined;
    throw e;
  });
  return g.__escuderoApi;
}

/** Solo para las pruebas: usa este servicio en lugar del creado con las variables de entorno. */
export function fijarServicio(s: Servicio | undefined) {
  g.__escuderoApi = s ? Promise.resolve(s) : undefined;
}

export const medidasActivas = () => Boolean(env.APIFY_TOKEN?.trim());

/* ------------------------------------------------------------------ */
/* Reservas (Resend)                                                   */
/* ------------------------------------------------------------------ */

async function crearReservasDesdeEntorno(): Promise<ServicioReservas> {
  const resend = crearClienteResend({
    clave: env.RESEND_API_KEY?.trim() || '',
    baseUrl: env.RESEND_API_URL || undefined,
  });
  if (!resend.configurado) log.warn('Sin RESEND_API_KEY: el formulario de reservas no podrá enviar correos.');
  return crearServicioReservas({
    resend,
    almacen: await almacen(),
    para: env.RESERVAS_PARA?.trim() || CONFIG.correo.destino || CONFIG.negocio.email,
    de: env.RESERVAS_DE?.trim() || `${CONFIG.negocio.nombre} <onboarding@resend.dev>`,
    negocio: CONFIG.negocio.nombre,
    respuestaAutomatica: CONFIG.correo.respuestaAutomatica,
    limitePorIpHora: numero(env.RESERVAS_LIMITE_IP_HORA, 5),
    limitePorDia: numero(env.RESERVAS_LIMITE_DIA, 40),
    log,
  });
}

export function reservas(): Promise<ServicioReservas> {
  g.__escuderoReservas ??= crearReservasDesdeEntorno().catch((e) => {
    g.__escuderoReservas = undefined;
    throw e;
  });
  return g.__escuderoReservas;
}

/** Solo para las pruebas: usa este servicio de reservas en lugar del creado con las variables de entorno. */
export function fijarReservas(s: ServicioReservas | undefined) {
  g.__escuderoReservas = s ? Promise.resolve(s) : undefined;
}

export const reservasActivas = () => Boolean(env.RESEND_API_KEY?.trim());

/* ------------------------------------------------------------------ */
/* Parámetros                                                          */
/* ------------------------------------------------------------------ */

export function texto(valor: string | null, { min = 1, max = 60, nombre }: { min?: number; max?: number; nombre: string }) {
  const v = typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : '';
  if (v.length < min || v.length > max || !/[\p{L}\p{N}]/u.test(v)) {
    throw new ErrorParametros(`Parámetro "${nombre}" no válido`);
  }
  return v;
}

export function anio(valor: unknown, nombre: string) {
  const n = Number(valor);
  if (valor === null || valor === '' || !Number.isInteger(n) || n < 1950 || n > new Date().getFullYear() + 1) {
    throw new ErrorParametros(`Parámetro "${nombre}" no válido`);
  }
  return n;
}

/**
 * IP del cliente para el límite por hora. Render y su CDN añaden la IP real;
 * si no aparece, todas las peticiones comparten el mismo contador (el tope
 * diario sigue protegiendo el gasto).
 */
export function ipDe(req: NextRequest) {
  const h = req.headers;
  const ip =
    h.get('true-client-ip') ||
    h.get('cf-connecting-ip') ||
    h.get('x-forwarded-for')?.split(',')[0] ||
    h.get('x-real-ip') ||
    'desconocida';
  return ip.trim().slice(0, 64);
}

/* ------------------------------------------------------------------ */
/* Respuestas                                                          */
/* ------------------------------------------------------------------ */

const CABECERAS_BASE = { 'X-Content-Type-Options': 'nosniff' };

export function json(datos: unknown, estado = 200, cache = 'no-store') {
  return NextResponse.json(datos, { status: estado, headers: { ...CABECERAS_BASE, 'Cache-Control': cache } });
}

/** Ejecuta la consulta y traduce los errores a códigos HTTP. */
export async function responder(fn: (servicio: Servicio) => Promise<unknown>, cache = 'no-store') {
  try {
    return json(await fn(await servicio()), 200, cache);
  } catch (e) {
    if (e instanceof ErrorParametros) return json({ error: 'parametros', detalle: e.message }, 400);
    if (e instanceof ErrorLimite) return json({ error: 'limite', tipo: e.tipo }, 429);
    if (e instanceof ErrorProveedor) {
      if (e.estado === 503) return json({ error: 'no-configurado' }, 503);
      log.warn(`[api] ${e.message}`);
      return json({ error: 'proveedor' }, 502);
    }
    log.error('[api] error inesperado', e);
    return json({ error: 'interno' }, 500);
  }
}
