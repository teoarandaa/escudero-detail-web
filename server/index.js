/**
 * Arranque del backend de Escudero Detail.
 * Variables de entorno: ver .env.example y el README.
 */
import { fileURLToPath } from 'node:url';
import { crearAlmacenMemoria, crearAlmacenRedis, almacenTolerante } from './almacen.js';
import { crearClienteApify } from './apify.js';
import { crearServicio } from './servicio.js';
import { crearApp } from './app.js';

const env = process.env;
const numero = (v, porDefecto) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : porDefecto;
};
const si = (v, porDefecto) => (v == null || v === '' ? porDefecto : !/^(0|no|false)$/i.test(v));

const log = {
  info: (...a) => console.log(...a),
  warn: (...a) => console.warn(...a),
  error: (...a) => console.error(...a),
};

async function almacen() {
  if (!env.REDIS_URL) return crearAlmacenMemoria();
  try {
    const redis = await crearAlmacenRedis(env.REDIS_URL, { log });
    log.info('[almacén] Caché en Key Value');
    return almacenTolerante(redis, { log });
  } catch (e) {
    log.warn(`[almacén] No se pudo conectar a Key Value (${e.message}); uso memoria`);
    return crearAlmacenMemoria();
  }
}

const apify = crearClienteApify({
  token: env.APIFY_TOKEN || '',
  actor: env.APIFY_ACTOR || undefined,
  baseUrl: env.APIFY_API_URL || undefined,
  locale: env.APIFY_LOCALE || 'en',
  timeoutMs: numero(env.APIFY_TIMEOUT_SEG, 60) * 1000,
});

const servicio = crearServicio({
  apify,
  almacen: await almacen(),
  limitePorIpHora: numero(env.LIMITE_POR_IP_HORA, 20),
  limitePorDia: numero(env.LIMITE_POR_DIA, 150),
  limiteBusqueda: numero(env.APIFY_LIMITE_BUSQUEDA, 25),
  log,
});

const app = crearApp({
  servicio,
  medidasActivas: apify.configurado,
  origenes: (env.ORIGENES_PERMITIDOS || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean),
  servirWeb: si(env.SERVIR_WEB, true),
  dirWeb: fileURLToPath(new URL('../public', import.meta.url)),
  log,
});

const puerto = numero(env.PORT, 8080);
app.listen(puerto, () => {
  log.info(`Escudero Detail escuchando en http://localhost:${puerto}`);
  if (!apify.configurado) log.warn('Sin APIFY_TOKEN: la calculadora usará solo las medidas aproximadas.');
});
