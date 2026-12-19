/**
 * Rutas HTTP del backend.
 *
 *   GET /api/salud                         → estado (sirve también para "despertar" el servicio)
 *   GET /api/coches/buscar?q=seat leon     → versiones del catálogo completo
 *   GET /api/coches/medidas/:id            → medidas exactas de una versión
 *   GET /api/coches/medidas?marca=&modelo=&desde=&hasta=
 *                                          → medidas exactas de un modelo de la lista local
 */
import express from 'express';
import { ErrorProveedor } from './apify.js';
import { ErrorLimite, ErrorNoEncontrado } from './servicio.js';

class ErrorParametros extends Error {}

function texto(valor, { min = 1, max = 60, nombre }) {
  const v = typeof valor === 'string' ? valor.trim().replace(/\s+/g, ' ') : '';
  if (v.length < min || v.length > max || !/[\p{L}\p{N}]/u.test(v)) {
    throw new ErrorParametros(`Parámetro "${nombre}" no válido`);
  }
  return v;
}

function anio(valor, nombre, opcional = true) {
  if ((valor === undefined || valor === '') && opcional) return null;
  const n = Number(valor);
  if (!Number.isInteger(n) || n < 1950 || n > 2100) throw new ErrorParametros(`Parámetro "${nombre}" no válido`);
  return n;
}

function cors(origenes) {
  const todos = origenes.includes('*');
  return (req, res, next) => {
    const origen = req.headers.origin;
    if (origen && (todos || origenes.includes(origen))) {
      res.set('Access-Control-Allow-Origin', todos ? '*' : origen);
      res.vary('Origin');
    }
    if (req.method === 'OPTIONS') {
      res.set('Access-Control-Allow-Methods', 'GET');
      res.set('Access-Control-Max-Age', '86400');
      return res.sendStatus(204);
    }
    next();
  };
}

export function crearApp({
  servicio,
  medidasActivas,
  origenes = [],
  servirWeb = false,
  dirWeb,
  trustProxy = true,
  log = console,
}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', trustProxy);

  app.use('/api', cors(origenes), (req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });

  const manejar = (fn) => async (req, res) => {
    try {
      const datos = await fn(req);
      res.set('Cache-Control', 'public, max-age=86400');
      res.json(datos);
    } catch (e) {
      res.set('Cache-Control', 'no-store');
      if (e instanceof ErrorParametros) return res.status(400).json({ error: 'parametros', detalle: e.message });
      if (e instanceof ErrorNoEncontrado) return res.status(404).json({ error: e.codigo });
      if (e instanceof ErrorLimite) return res.status(429).json({ error: 'limite' });
      if (e instanceof ErrorProveedor) {
        if (e.estado === 503) return res.status(503).json({ error: 'no-configurado' });
        log.warn(`[api] ${e.message}`);
        return res.status(502).json({ error: 'proveedor' });
      }
      log.error('[api] error inesperado', e);
      return res.status(500).json({ error: 'interno' });
    }
  };

  app.get('/api/salud', (req, res) => {
    res.set('Cache-Control', 'no-store');
    res.json({ ok: true, medidas: medidasActivas });
  });

  app.get(
    '/api/coches/buscar',
    manejar(async (req) => {
      const q = texto(req.query.q, { min: 2, max: 60, nombre: 'q' });
      return { resultados: await servicio.buscar(q, req.ip), fuente: 'cars-data.com' };
    }),
  );

  app.get(
    '/api/coches/medidas/:id',
    manejar(async (req) => {
      const { id } = req.params;
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) throw new ErrorParametros('Parámetro "id" no válido');
      return servicio.medidasPorId(id, req.ip);
    }),
  );

  app.get(
    '/api/coches/medidas',
    manejar(async (req) => {
      const datos = {
        marca: texto(req.query.marca, { nombre: 'marca' }),
        modelo: texto(req.query.modelo, { nombre: 'modelo' }),
        desde: anio(req.query.desde, 'desde'),
        hasta: anio(req.query.hasta, 'hasta'),
      };
      return servicio.medidasPorModelo(datos, req.ip);
    }),
  );

  app.use('/api', (req, res) => res.status(404).json({ error: 'no-encontrado' }));

  // En local se sirve también la web, así basta con "npm start".
  if (servirWeb && dirWeb) app.use(express.static(dirWeb, { extensions: ['html'] }));

  return app;
}
