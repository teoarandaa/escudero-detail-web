import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { afterEach, test } from 'vitest';

import { GET as rutaNoEncontrada } from '@/app/api/[...resto]/route';
import { GET as rutaConsultar, POST as rutaBuscar } from '@/app/api/coches/buscar/route';
import { GET as rutaMarcas } from '@/app/api/coches/marcas/route';
import { GET as rutaSalud } from '@/app/api/salud/route';
import { almacenTolerante, crearAlmacenMemoria, type Almacen } from '@/lib/server/almacen';
import { fijarServicio, ipDe } from '@/lib/server/api';
import { crearClienteApify, ErrorProveedor, type ClienteApify, type EntradaActor } from '@/lib/server/apify';
import {
  agruparVersiones,
  candidatosModelo,
  carroceriaEs,
  leerFila,
  marcaCanonica,
  type Fila,
} from '@/lib/server/medidas';
import { crearServicio, ErrorLimite } from '@/lib/server/servicio';
import { clasificarMedidasMm } from '@/lib/pricing';

const silencio = { info() {}, warn() {}, error() {} };

/* ---------- Filas con la forma real de la salida del actor ---------- */
const fila = (generation: string, bodyType: string, yearStart: number, yearEnd: number | null, l: number, w: number, h: number, model = 'Leon') => ({
  make: 'Seat',
  model,
  generation,
  bodyType,
  yearStart,
  yearEnd,
  lengthMm: l,
  widthMm: w,
  heightMm: h,
  dimensions: { length_mm: { value: l, unit: 'mm', source: 'autodata' } },
});

const LEON_2020 = [
  fila('Leon IV', 'Hatchback', 2020, null, 4368, 1800, 1456),
  fila('Leon IV', 'Hatchback', 2020, 2023, 4368, 1800, 1456),
  fila('Leon IV', 'Hatchback', 2020, 2024, 4368, 1800, 1456),
  fila('Leon IV Sportstourer', 'Station wagon (estate)', 2020, null, 4642, 1799, 1448),
  fila('Leon IV Sportstourer', 'Station wagon (estate)', 2020, 2023, 4642, 1799, 1448),
  // Generación anterior que aún se vendía en 2020
  fila('Leon III (facelift 2016)', 'Hatchback', 2016, 2020, 4282, 1816, 1444),
];

const NO_EXISTE = (modelo: string) => [
  { _error: true, error: 'TARGET_NOT_FOUND', errorMessage: `TARGET_NOT_FOUND: auto-data.net lists no Seat model matching "${modelo}"`, source: 'autodata', url: null },
];

const MARCAS = ['Seat', 'Volkswagen', 'Mercedes-Benz', 'BMW', 'Land Rover', 'Alfa Romeo', 'Citroen', 'Mini', 'MG'];

/**
 * Apify simulado: cada modelo pedido devuelve las filas de `datos` (o «no
 * existe») y la ejecución termina tras `vueltas` consultas de estado.
 */
function apifyFalso({ datos = { 'Seat Leon': LEON_2020 } as Record<string, unknown[]>, vueltas = 1, configurado = true } = {}) {
  const ejecuciones = new Map<string, { entrada: EntradaActor; vueltas: number }>();
  const iniciadas: EntradaActor[] = [];
  let n = 0;
  const cliente: ClienteApify & { iniciadas: EntradaActor[]; consultas: number } = {
    configurado,
    iniciadas,
    consultas: 0,
    async iniciar(entrada) {
      const id = `run${++n}`;
      iniciadas.push(entrada);
      ejecuciones.set(id, { entrada, vueltas });
      return { id, estado: 'READY', datasetId: `ds-${id}` };
    },
    async estado(id) {
      cliente.consultas++;
      const e = ejecuciones.get(id)!;
      e.vueltas--;
      return { id, estado: e.vueltas > 0 ? 'RUNNING' : 'SUCCEEDED', datasetId: `ds-${id}` };
    },
    async filas(datasetId) {
      const e = ejecuciones.get(datasetId.replace('ds-', ''))!;
      const pedido = e.entrada.models[0];
      const clave = Object.keys(datos).find((k) => k.toLowerCase() === pedido.toLowerCase());
      if (!clave) return NO_EXISTE(pedido.split(' ').slice(1).join(' '));
      return (datos[clave] as any[]).filter(
        (f) => !f.yearStart || ((f.yearStart <= (e.entrada.yearMax ?? 9999)) && (f.yearEnd ?? 9999) >= (e.entrada.yearMin ?? 0)),
      );
    },
    async marcas() {
      return MARCAS;
    },
  };
  return cliente;
}

const nuevoServicio = (apify: ClienteApify, extra: Partial<Parameters<typeof crearServicio>[0]> = {}) =>
  crearServicio({ apify, almacen: crearAlmacenMemoria(), intervaloMs: 0, log: silencio, ...extra });

/** Busca y pregunta hasta que termine (como hace el navegador). */
async function hastaTerminar(s: ReturnType<typeof crearServicio>, c: { marca: string; modelo: string; anio: number }, ip = '1.1.1.1') {
  let r = await s.buscar(c, ip);
  for (let i = 0; r.estado === 'buscando' && i < 20; i++) r = await s.consultar(c);
  return r;
}

/* ---------- Medidas ---------- */
test('leerFila toma las medidas de las columnas planas o anidadas y descarta errores', () => {
  assert.deepEqual(leerFila(LEON_2020[0]), {
    generacion: 'Leon IV',
    carroceria: 'Hatchback',
    desde: 2020,
    hasta: null,
    largo: 4368,
    ancho: 1800,
    alto: 1456,
  });
  const anidada = { generation: 'X', bodyType: 'SUV', dimensions: { length_mm: { value: 4500 }, width_mm: { value: 1850 }, height_mm: { value: 1650 } } };
  assert.equal(leerFila(anidada)?.largo, 4500);
  assert.equal(leerFila(NO_EXISTE('Zzzz')[0]), null);
  assert.equal(leerFila({ ...LEON_2020[0], heightMm: null, dimensions: {} }), null, 'sin alto');
  assert.equal(leerFila({ ...LEON_2020[0], lengthMm: 45, dimensions: {} }), null, 'fuera de rango');
});

test('agruparVersiones: una por generación y carrocería, con la mediana y filtrando el año', () => {
  const filas = LEON_2020.map(leerFila) as Fila[];
  const todas = agruparVersiones(filas);
  assert.deepEqual(
    todas.map((v) => [v.nombre, v.carroceria, v.anios, v.variantes]),
    [
      ['Leon IV', 'Hatchback', '2020–', 3],
      ['Leon IV Sportstourer', 'Familiar', '2020–', 2],
      ['Leon III (facelift 2016)', 'Hatchback', '2016–2020', 1],
    ],
  );
  assert.equal(agruparVersiones(filas, 2022).length, 2, 'en 2022 ya no está el Leon III');
  assert.equal(agruparVersiones(filas, 2015).length, 0);
  const golf = [4284, 4284, 4290, 4295].map((l, i) => leerFila(fila('Golf VIII', 'Hatchback', 2020, 2024, l, 1789, [1456, 1491, 1478, 1465][i], 'Golf'))!);
  const [v] = agruparVersiones(golf);
  assert.deepEqual([v.largo, v.ancho, v.alto], [4287, 1789, 1472]);
  assert.equal(clasificarMedidasMm(v.largo, v.ancho, v.alto).talla.id, 'M');
});

test('carroceriaEs traduce los tipos de auto-data.net', () => {
  assert.equal(carroceriaEs('Station wagon (estate)'), 'Familiar');
  assert.equal(carroceriaEs('Sedan'), 'Berlina');
  assert.equal(carroceriaEs('SUV'), 'SUV');
  assert.equal(carroceriaEs('Minivan (MPV)'), 'Monovolumen');
  assert.equal(carroceriaEs('Cabriolet'), 'Descapotable');
  assert.equal(carroceriaEs('Algo raro'), 'Algo raro');
});

test('marcaCanonica entiende acentos, alias y principios inequívocos', () => {
  assert.equal(marcaCanonica('seat', MARCAS), 'Seat');
  assert.equal(marcaCanonica('Citroën', MARCAS), 'Citroen');
  assert.equal(marcaCanonica('VW', MARCAS), 'Volkswagen');
  assert.equal(marcaCanonica('mercedes', MARCAS), 'Mercedes-Benz');
  assert.equal(marcaCanonica('Mercedes Benz', MARCAS), 'Mercedes-Benz');
  assert.equal(marcaCanonica('landrover', MARCAS), 'Land Rover');
  assert.equal(marcaCanonica('volks', MARCAS), 'Volkswagen');
  assert.equal(marcaCanonica('m', MARCAS), null, 'demasiado corto');
  assert.equal(marcaCanonica('Pegaso', MARCAS), null);
});

test('candidatosModelo: nombres de auto-data.net, sin acentos y de más a menos concreto', () => {
  assert.deepEqual(candidatosModelo('León'), ['Leon']);
  assert.deepEqual(candidatosModelo('León ST', 'Seat'), ['Leon ST', 'Leon']);
  assert.deepEqual(candidatosModelo('Seat Ibiza', 'Seat'), ['Ibiza']);
  assert.deepEqual(candidatosModelo('Serie 3 Touring', 'BMW'), ['3 Series Touring', '3 Series', 'Serie 3 Touring']);
  assert.deepEqual(candidatosModelo('Serie 1'), ['1 Series', 'Serie 1']);
  assert.deepEqual(candidatosModelo('Clase A 180'), ['A-class 180', 'A-class', 'A 180']);
  assert.deepEqual(candidatosModelo('3'), ['3'], 'Mazda 3');
  assert.deepEqual(candidatosModelo('Golf GTI 2.0 TSI'), ['Golf GTI 2.0 TSI', 'Golf GTI 2.0', 'Golf GTI']);
  assert.deepEqual(candidatosModelo('  '), []);
});

/* ---------- Servicio ---------- */
test('buscar arranca una ejecución, consultar la sigue y el resultado queda guardado', async () => {
  const apify = apifyFalso({ vueltas: 3 });
  const s = nuevoServicio(apify);
  const c = { marca: 'seat', modelo: 'León', anio: 2020 };

  const r1 = await s.buscar(c, '1.1.1.1');
  assert.equal(r1.estado, 'buscando');
  assert.deepEqual(apify.iniciadas, [{ inputMode: 'models', models: ['Seat Leon'], yearMin: 2020, yearMax: 2020, maxItems: 20 }]);
  assert.equal((await s.consultar(c)).estado, 'buscando');
  assert.equal((await s.consultar(c)).estado, 'buscando');
  const r = await s.consultar(c);
  assert.equal(r.estado, 'listo');
  if (r.estado !== 'listo') return;
  assert.equal(r.modelo, 'Leon');
  assert.equal(r.fuente, 'auto-data.net');
  assert.deepEqual(r.versiones.map((v) => v.nombre), ['Leon IV', 'Leon IV Sportstourer', 'Leon III (facelift 2016)']);

  // Segunda vez: desde la caché, sin pagar
  assert.equal((await s.buscar(c, '2.2.2.2')).estado, 'listo');
  // Otro año de la misma generación: también desde la caché
  const r2022 = await s.buscar({ ...c, modelo: 'Leon', anio: 2022 }, '2.2.2.2');
  assert.equal(r2022.estado, 'listo');
  assert.equal(r2022.estado === 'listo' && r2022.versiones.length, 2);
  assert.equal(apify.iniciadas.length, 1);
});

test('busca con el nombre siguiente si el primero no existe y recuerda el bueno', async () => {
  const apify = apifyFalso();
  const s = nuevoServicio(apify);
  const r = await hastaTerminar(s, { marca: 'Seat', modelo: 'León ST', anio: 2020 });
  assert.equal(r.estado, 'listo');
  assert.deepEqual(apify.iniciadas.map((e) => e.models[0]), ['Seat Leon ST', 'Seat Leon']);
  // Para otro año ya va directo a «Leon»
  await hastaTerminar(s, { marca: 'Seat', modelo: 'Leon ST', anio: 2012 });
  assert.deepEqual(apify.iniciadas.map((e) => e.models[0]), ['Seat Leon ST', 'Seat Leon', 'Seat Leon']);
});

test('modelo inexistente, marca desconocida y año sin versiones', async () => {
  const apify = apifyFalso({ datos: { 'Seat Leon': LEON_2020, 'Seat Toledo': [] } });
  const s = nuevoServicio(apify);
  assert.deepEqual(await hastaTerminar(s, { marca: 'Seat', modelo: 'Zzzz', anio: 2020 }), { estado: 'no-encontrado', motivo: 'modelo' });
  // Guardado: no se vuelve a pagar
  assert.deepEqual(await s.buscar({ marca: 'Seat', modelo: 'Zzzz', anio: 2021 }, 'x'), { estado: 'no-encontrado', motivo: 'modelo' });
  assert.equal(apify.iniciadas.length, 1);

  assert.deepEqual(await s.buscar({ marca: 'Pegaso', modelo: 'Z-102', anio: 1955 }, 'x'), { estado: 'no-encontrado', motivo: 'marca' });
  assert.equal(apify.iniciadas.length, 1);

  assert.deepEqual(await hastaTerminar(s, { marca: 'Seat', modelo: 'Toledo', anio: 2024 }), { estado: 'sin-anio', marca: 'Seat', modelo: 'Toledo' });
  assert.deepEqual(await hastaTerminar(s, { marca: 'Seat', modelo: 'Leon', anio: 1995 }), { estado: 'sin-anio', marca: 'Seat', modelo: 'Leon' });
  assert.equal((await s.buscar({ marca: 'Seat', modelo: 'Leon', anio: 1995 }, 'x')).estado, 'sin-anio', 'guardado');
});

test('búsquedas iguales a la vez comparten la ejecución; consultar no arranca ninguna', async () => {
  const apify = apifyFalso({ vueltas: 5 });
  const s = nuevoServicio(apify);
  const c = { marca: 'Seat', modelo: 'Leon', anio: 2020 };
  assert.deepEqual(await s.consultar(c), { estado: 'sin-busqueda' });
  const [a, b] = await Promise.all([s.buscar(c, '1.1.1.1'), s.buscar(c, '2.2.2.2')]);
  assert.equal(a.estado, 'buscando');
  assert.equal(b.estado, 'buscando');
  assert.equal((await s.buscar(c, '3.3.3.3')).estado, 'buscando');
  assert.equal(apify.iniciadas.length, 1);
});

test('no pregunta a Apify más de una vez cada pocos segundos', async () => {
  const apify = apifyFalso({ vueltas: 10 });
  const s = nuevoServicio(apify, { intervaloMs: 60_000 });
  const c = { marca: 'Seat', modelo: 'Leon', anio: 2020 };
  await s.buscar(c, '1.1.1.1');
  for (let i = 0; i < 5; i++) await s.consultar(c);
  assert.equal(apify.consultas, 0);
});

test('topes por IP y hora, por día y por mes', async () => {
  const datos = { 'Seat Leon': LEON_2020, 'Seat Ibiza': [], 'Seat Arona': [], 'Seat Ateca': [] };
  const s = nuevoServicio(apifyFalso({ datos }), { limitePorIpHora: 1, limitePorDia: 2, limitePorMes: 100 });
  await s.buscar({ marca: 'Seat', modelo: 'Leon', anio: 2020 }, '1.1.1.1');
  await assert.rejects(s.buscar({ marca: 'Seat', modelo: 'Ibiza', anio: 2020 }, '1.1.1.1'), (e: any) => e instanceof ErrorLimite && e.tipo === 'ip');
  await s.buscar({ marca: 'Seat', modelo: 'Ibiza', anio: 2020 }, '2.2.2.2');
  await assert.rejects(s.buscar({ marca: 'Seat', modelo: 'Arona', anio: 2020 }, '3.3.3.3'), (e: any) => e.tipo === 'dia');

  const m = nuevoServicio(apifyFalso({ datos }), { limitePorMes: 1 });
  await m.buscar({ marca: 'Seat', modelo: 'Leon', anio: 2020 }, '1.1.1.1');
  await assert.rejects(m.buscar({ marca: 'Seat', modelo: 'Ibiza', anio: 2020 }, '2.2.2.2'), (e: any) => e.tipo === 'mes');
});

test('una ejecución fallida sin filas da error y se puede volver a buscar', async () => {
  const apify = apifyFalso();
  apify.filas = async () => [{ _error: true, error: 'TARGET_BLOCKED', errorMessage: 'blocked' }];
  const s = nuevoServicio(apify);
  const c = { marca: 'Seat', modelo: 'Leon', anio: 2020 };
  await s.buscar(c, '1.1.1.1');
  await assert.rejects(s.consultar(c), (e: any) => e instanceof ErrorProveedor && /TARGET_BLOCKED/.test(e.message));
  assert.deepEqual(await s.consultar(c), { estado: 'sin-busqueda' });
  assert.equal((await s.buscar(c, '1.1.1.1')).estado, 'buscando');
});

test('sin token de Apify: 503 en lo que no está guardado', async () => {
  const s = nuevoServicio(apifyFalso({ configurado: false }));
  await assert.rejects(s.buscar({ marca: 'Seat', modelo: 'Leon', anio: 2020 }, 'x'), (e: any) => e instanceof ErrorProveedor && e.estado === 503);
});

test('sin lista de marcas se usa la marca escrita', async () => {
  const apify = apifyFalso();
  apify.marcas = async () => {
    throw new ErrorProveedor('caído');
  };
  const s = nuevoServicio(apify);
  assert.deepEqual(await s.marcas(), []);
  assert.equal((await hastaTerminar(s, { marca: 'Seat', modelo: 'Leon', anio: 2020 })).estado, 'listo');
});

test('almacenTolerante usa memoria si Key Value falla', async () => {
  const caido = async () => {
    throw new Error('caído');
  };
  const roto: Almacen = { tipo: 'redis', get: caido, set: caido, incr: caido, borrar: caido, cerrar: async () => {} };
  const a = almacenTolerante(roto, { log: silencio });
  await a.set('k', { x: 1 }, 60);
  assert.deepEqual(await a.get('k'), { x: 1 });
  assert.equal(await a.incr('n', 60), 1);
  assert.equal(await a.incr('n', 60), 2);
  await a.borrar('k');
  assert.equal(await a.get('k'), null);
});

/* ---------- Cliente de Apify ---------- */
test('el cliente de Apify arranca, consulta y lee filas con el token en la cabecera', async () => {
  const peticiones: { url: string; op: any }[] = [];
  const respuestas: unknown[] = [
    { data: { id: 'r1', status: 'READY', defaultDatasetId: 'd1' } },
    { data: { id: 'r1', status: 'SUCCEEDED', defaultDatasetId: 'd1' } },
    LEON_2020,
    { data: { taggedBuilds: { latest: { buildId: 'b1' } } } },
    { data: { inputSchema: JSON.stringify({ properties: { brand: { enum: ['Seat', 'BMW', ''] } } }) } },
  ];
  const fetchFalso = (async (url: string, op: RequestInit) => {
    peticiones.push({ url, op });
    return new Response(JSON.stringify(respuestas.shift()), { status: 201 });
  }) as typeof fetch;
  const cliente = crearClienteApify({ token: 'secreto', fetch: fetchFalso, timeoutSeg: 200, memoriaMb: 1024, maxCargoUsd: 0.1 });

  const entrada: EntradaActor = { inputMode: 'models', models: ['Seat Leon'], yearMin: 2020, yearMax: 2020, maxItems: 20 };
  assert.deepEqual(await cliente.iniciar(entrada), { id: 'r1', estado: 'READY', datasetId: 'd1' });
  assert.equal(
    peticiones[0].url,
    'https://api.apify.com/v2/acts/mrbridge~car-data-scraper/runs?timeout=200&memory=1024&maxTotalChargeUsd=0.1',
  );
  assert.equal(peticiones[0].op.method, 'POST');
  assert.equal(peticiones[0].op.headers.Authorization, 'Bearer secreto');
  assert.deepEqual(JSON.parse(peticiones[0].op.body), entrada);

  assert.equal((await cliente.estado('r1')).estado, 'SUCCEEDED');
  assert.equal(peticiones[1].url, 'https://api.apify.com/v2/actor-runs/r1');
  assert.equal((await cliente.filas('d1')).length, LEON_2020.length);
  assert.match(peticiones[2].url, /^https:\/\/api\.apify\.com\/v2\/datasets\/d1\/items\?clean=true&format=json&fields=make%2Cmodel/);
  assert.deepEqual(await cliente.marcas(), ['Seat', 'BMW']);
  assert.equal(peticiones[4].url, 'https://api.apify.com/v2/actor-builds/b1');
  assert.ok(peticiones.every((p) => !p.url.includes('secreto')));

  const fallo = crearClienteApify({
    token: 't',
    fetch: (async () =>
      new Response(JSON.stringify({ error: { type: 'not-enough-usage-to-run-paid-actor' } }), { status: 402 })) as typeof fetch,
  });
  await assert.rejects(fallo.iniciar(entrada), (e: any) => e instanceof ErrorProveedor && /402.*not-enough/.test(e.message));
  await assert.rejects(crearClienteApify({ token: '' }).iniciar(entrada), (e: any) => e.estado === 503);
});

/* ---------- Rutas de la API (route handlers de Next) ---------- */
const pedir = (ruta: string, cabeceras: Record<string, string> = {}) =>
  new NextRequest(`http://localhost${ruta}`, { headers: cabeceras });
const enviar = (cuerpo: unknown, cabeceras: Record<string, string> = {}) =>
  new NextRequest('http://localhost/api/coches/buscar', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...cabeceras },
    body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
  });
const tokenOriginal = process.env.APIFY_TOKEN;

afterEach(() => {
  fijarServicio(undefined);
  if (tokenOriginal === undefined) delete process.env.APIFY_TOKEN;
  else process.env.APIFY_TOKEN = tokenOriginal;
});

test('rutas: salud, marcas, búsqueda en dos pasos y errores', async () => {
  process.env.APIFY_TOKEN = 'prueba';
  fijarServicio(nuevoServicio(apifyFalso({ vueltas: 2 })));

  assert.deepEqual(await rutaSalud().json(), { ok: true, medidas: true, reservas: false });

  const marcas = await rutaMarcas();
  assert.deepEqual(await marcas.json(), { marcas: MARCAS });
  assert.match(marcas.headers.get('cache-control') ?? '', /max-age/);

  const inicio = await rutaBuscar(enviar({ marca: 'Seat', modelo: 'León', anio: 2020 }));
  assert.equal(inicio.status, 200);
  assert.equal((await inicio.json()).estado, 'buscando');
  assert.equal(inicio.headers.get('cache-control'), 'no-store');

  const url = '/api/coches/buscar?marca=Seat&modelo=Le%C3%B3n&anio=2020';
  assert.equal((await (await rutaConsultar(pedir(url))).json()).estado, 'buscando');
  const fin = await (await rutaConsultar(pedir(url))).json();
  assert.equal(fin.estado, 'listo');
  assert.equal(fin.versiones[0].largo, 4368);

  assert.equal((await rutaBuscar(enviar({ marca: 'Seat', modelo: 'Leon' }))).status, 400, 'sin año');
  assert.equal((await rutaBuscar(enviar({ marca: 'Seat', modelo: 'Leon', anio: 12 }))).status, 400);
  assert.equal((await rutaBuscar(enviar({ marca: '', modelo: 'Leon', anio: 2020 }))).status, 400);
  assert.equal((await rutaBuscar(enviar({ marca: 'Seat', modelo: 'x'.repeat(61), anio: 2020 }))).status, 400);
  assert.equal((await rutaBuscar(enviar('no es json'))).status, 400);
  assert.equal((await rutaConsultar(pedir('/api/coches/buscar?marca=Seat'))).status, 400);

  const nada = rutaNoEncontrada();
  assert.equal(nada.status, 404);
  assert.deepEqual(await nada.json(), { error: 'no-encontrado' });
});

test('rutas: límite alcanzado → 429; fallo de Apify → 502', async () => {
  process.env.APIFY_TOKEN = 'prueba';
  fijarServicio(nuevoServicio(apifyFalso({ datos: { 'Seat Leon': LEON_2020, 'Seat Ibiza': [] } }), { limitePorIpHora: 1 }));
  const ip = { 'x-forwarded-for': '9.9.9.9, 10.0.0.1' };
  assert.equal((await rutaBuscar(enviar({ marca: 'Seat', modelo: 'Leon', anio: 2020 }, ip))).status, 200);
  const r = await rutaBuscar(enviar({ marca: 'Seat', modelo: 'Ibiza', anio: 2020 }, ip));
  assert.equal(r.status, 429);
  assert.deepEqual(await r.json(), { error: 'limite', tipo: 'ip' });
  // Otra IP sigue pudiendo buscar
  assert.equal((await rutaBuscar(enviar({ marca: 'Seat', modelo: 'Ibiza', anio: 2020 }, { 'x-forwarded-for': '8.8.8.8' }))).status, 200);

  const roto = apifyFalso();
  roto.iniciar = async () => {
    throw new ErrorProveedor('Apify respondió 500');
  };
  fijarServicio(nuevoServicio(roto));
  const fallo = await rutaBuscar(enviar({ marca: 'Seat', modelo: 'Leon', anio: 2020 }));
  assert.equal(fallo.status, 502);
  assert.deepEqual(await fallo.json(), { error: 'proveedor' });
});

test('rutas: sin Apify responde 503 y la web sigue funcionando', async () => {
  delete process.env.APIFY_TOKEN;
  fijarServicio(nuevoServicio(apifyFalso({ configurado: false })));
  assert.deepEqual(await rutaSalud().json(), { ok: true, medidas: false, reservas: false });
  const r = await rutaBuscar(enviar({ marca: 'Seat', modelo: 'Leon', anio: 2020 }));
  assert.equal(r.status, 503);
  assert.deepEqual(await r.json(), { error: 'no-configurado' });
});

test('ipDe usa la IP real del cliente que añade el proxy', () => {
  assert.equal(ipDe(pedir('/', { 'true-client-ip': '1.2.3.4', 'x-forwarded-for': '5.6.7.8' })), '1.2.3.4');
  assert.equal(ipDe(pedir('/', { 'x-forwarded-for': ' 5.6.7.8 , 10.0.0.1' })), '5.6.7.8');
  assert.equal(ipDe(pedir('/')), 'desconocida');
});
