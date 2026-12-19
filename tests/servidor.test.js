import { test } from 'node:test';
import assert from 'node:assert/strict';

import {
  aMilimetros,
  extraerMedidas,
  elegirVariante,
  consultaParaModelo,
  agruparParaMostrar,
  resumirResultado,
  nombreSinMotor,
} from '../server/medidas.js';
import { crearAlmacenMemoria, almacenTolerante } from '../server/almacen.js';
import { crearClienteApify, ErrorProveedor } from '../server/apify.js';
import { crearServicio, ErrorLimite, ErrorNoEncontrado } from '../server/servicio.js';
import { crearApp } from '../server/app.js';

const silencio = { info() {}, warn() {}, error() {} };

/* ---------- Datos de ejemplo con la forma de la salida del actor ---------- */
const LEON = [
  { variant_id: 101, display_name: 'Seat Leon 1.5 eTSI 150 FR', brand_slug: 'seat', model_slug: 'leon', generation_id: 'g1', year_from: 2020, year_to: null, body_type_en: 'Hatchback' },
  { variant_id: 102, display_name: 'Seat Leon Sportstourer 1.5 TSI 130 Style', brand_slug: 'seat', model_slug: 'leon', generation_id: 'g1', year_from: 2020, year_to: null, body_type_en: 'Estate' },
  { variant_id: 201, display_name: 'Seat Leon 1.4 TSI 125 Style', brand_slug: 'seat', model_slug: 'leon', generation_id: 'g0', year_from: 2012, year_to: 2020, body_type_en: 'Hatchback' },
  { variant_id: 301, display_name: 'Cupra Leon 2.0 TSI 300', brand_slug: 'cupra', model_slug: 'leon', generation_id: 'g2', year_from: 2020, year_to: null, body_type_en: 'Hatchback' },
].map(resumirResultado);

const SPECS = {
  101: { variant_id: 101, display_name: 'Seat Leon 1.5 eTSI 150 FR', year_from: 2020, specs: { length_mm: { v: 4368, u: 'mm' }, width_mm: { v: 1799, u: 'mm' }, height_mm: { v: 1456, u: 'mm' } } },
  201: { variant_id: 201, display_name: 'Seat Leon 1.4 TSI 125 Style', year_from: 2012, year_to: 2020, specs: { length_mm: { v: 4263, u: 'mm' }, width_mm: { v: 1816, u: 'mm' }, height_mm: { v: 1459, u: 'mm' } } },
};

function apifyFalso({ resultados = LEON, specs = SPECS, configurado = true } = {}) {
  const llamadas = [];
  return {
    llamadas,
    configurado,
    async buscar(query, limit) {
      llamadas.push(['buscar', query, limit]);
      return resultados.map((r) => ({ ...r, variant_id: r.id, display_name: r.nombre, brand_slug: r.marca, model_slug: r.modelo, generation_id: r.generacion, year_from: r.desde, year_to: r.hasta, body_type_en: r.carroceria }));
    },
    async especificaciones(id) {
      llamadas.push(['specs', String(id)]);
      return specs[id] ? [specs[id]] : [{ variant_id: id, specs: {} }];
    },
  };
}

/* ---------- Medidas ---------- */
test('aMilimetros entiende unidades, separadores y rangos', () => {
  const largo = [2000, 7500];
  assert.equal(aMilimetros({ v: 4368, u: 'mm' }, largo), 4368);
  assert.equal(aMilimetros('4.368 mm', largo), 4368);
  assert.equal(aMilimetros('4,368 mm', largo), 4368);
  assert.equal(aMilimetros('4,37 m', largo), 4370);
  assert.equal(aMilimetros({ value: '436.8', unit: 'cm' }, largo), 4368);
  assert.equal(aMilimetros(4.368, largo), 4368);
  assert.equal(aMilimetros('999 mm', largo), null);
  assert.equal(aMilimetros(true, largo), null);
  assert.equal(aMilimetros(null, largo), null);
});

test('extraerMedidas lee distintas formas de salida y descarta el ancho con retrovisores', () => {
  assert.deepEqual(extraerMedidas(SPECS[101]), { largo: 4368, ancho: 1799, alto: 1456 });
  assert.deepEqual(
    extraerMedidas({
      specs: [
        { key: 'length_mm', value: '4.513', unit: 'mm' },
        { key: 'width_incl_mirrors_mm', value: 2030, unit: 'mm' },
        { key: 'width_mm', value: 1830, unit: 'mm' },
        { key: 'height_mm', value: 1640, unit: 'mm' },
      ],
    }),
    { largo: 4513, ancho: 1830, alto: 1640 },
  );
  assert.deepEqual(extraerMedidas({ length: '4,72 m', width: '1,85 m', height: '1,47 m' }), {
    largo: 4720,
    ancho: 1850,
    alto: 1470,
  });
  // Solo el ancho con retrovisores: no sirve para la fórmula.
  assert.equal(extraerMedidas({ specs: { length_mm: 4368, width_incl_mirrors_mm: 2000, height_mm: 1456 } }), null);
  assert.equal(extraerMedidas({ specs: {} }), null);
  assert.equal(extraerMedidas(null), null);
});

test('nombreSinMotor y agruparParaMostrar dejan una entrada por generación y carrocería', () => {
  assert.equal(nombreSinMotor('Seat Leon 1.5 eTSI 150 FR'), 'Seat Leon');
  assert.equal(nombreSinMotor('Tesla Model 3 Long Range AWD 498 hp'), 'Tesla Model 3 Long Range AWD');
  assert.equal(nombreSinMotor('Microlino 10.5 kWh Dolce'), 'Microlino');
  assert.equal(nombreSinMotor('Peugeot 208 1.2 PureTech 100'), 'Peugeot 208');
  assert.equal(nombreSinMotor('Peugeot 2008'), 'Peugeot 2008');
  const lista = agruparParaMostrar([LEON[0], { ...LEON[0], id: '103' }, LEON[1], LEON[2]]);
  assert.deepEqual(
    lista.map((r) => [r.id, r.nombre, r.anios, r.carroceria]),
    [
      ['101', 'Seat Leon', '2020–', 'Compacto'],
      ['102', 'Seat Leon Sportstourer', '2020–', 'Familiar'],
      ['201', 'Seat Leon', '2012–2020', 'Compacto'],
    ],
  );
});

test('elegirVariante respeta marca, modelo, carrocería y años', () => {
  const elegir = (marca, modelo, desde, hasta = null) => elegirVariante(LEON, { marca, modelo, desde, hasta })?.id;
  assert.equal(elegir('Seat', 'León', 2020), '101');
  assert.equal(elegir('Seat', 'León', 2012, 2020), '201');
  assert.equal(elegir('Seat', 'León ST', 2020), '102');
  assert.equal(elegir('Cupra', 'León', 2020), '301');
  assert.equal(elegir('Seat', 'Ibiza', 2017), undefined);
  assert.equal(elegir('Seat', 'León', 2000, 2005), undefined);

  const mercedes = [
    { variant_id: 1, display_name: 'Mercedes-Benz C-Class C 200', brand_slug: 'mercedes-benz', model_slug: 'c-class', year_from: 2021, body_type_en: 'Sedan' },
    { variant_id: 2, display_name: 'Mercedes-Benz C-Class Estate C 220 d', brand_slug: 'mercedes-benz', model_slug: 'c-class', year_from: 2021, body_type_en: 'Estate' },
  ].map(resumirResultado);
  assert.equal(elegirVariante(mercedes, { marca: 'Mercedes-Benz', modelo: 'Clase C Estate', desde: 2021 })?.id, '2');
  assert.equal(elegirVariante(mercedes, { marca: 'Mercedes-Benz', modelo: 'Clase C', desde: 2021 })?.id, '1');

  assert.equal(consultaParaModelo('Mercedes-Benz', 'Clase C Estate'), 'mercedes benz c class estate');
  assert.equal(consultaParaModelo('BMW', 'Serie 4 Gran Coupé / i4'), 'bmw 4 series gran coupe');
  assert.equal(consultaParaModelo('KGM / SsangYong', 'Korando'), 'kgm korando');
});

/* ---------- Servicio: caché y límites ---------- */
test('medidasPorModelo busca, elige y guarda: la segunda vez no paga', async () => {
  const apify = apifyFalso();
  const servicio = crearServicio({ apify, almacen: crearAlmacenMemoria(), log: silencio });
  const r = await servicio.medidasPorModelo({ marca: 'Seat', modelo: 'León', desde: 2020, hasta: null }, '1.1.1.1');
  assert.equal(r.id, '101');
  assert.equal(r.nombre, 'Seat Leon');
  assert.deepEqual([r.largo, r.ancho, r.alto], [4368, 1799, 1456]);
  assert.equal(r.fuente, 'cars-data.com');
  assert.deepEqual(apify.llamadas, [['buscar', 'seat leon', 25], ['specs', '101']]);

  await servicio.medidasPorModelo({ marca: 'Seat', modelo: 'León', desde: 2020, hasta: null }, '1.1.1.1');
  // La otra generación reutiliza la búsqueda guardada: solo paga sus medidas.
  const viejo = await servicio.medidasPorModelo({ marca: 'Seat', modelo: 'León', desde: 2012, hasta: 2020 }, '1.1.1.1');
  assert.equal(viejo.anios, '2012–2020');
  assert.deepEqual(apify.llamadas, [['buscar', 'seat leon', 25], ['specs', '101'], ['specs', '201']]);
});

test('peticiones iguales simultáneas generan una sola llamada', async () => {
  const apify = apifyFalso();
  const servicio = crearServicio({ apify, almacen: crearAlmacenMemoria(), log: silencio });
  await Promise.all([servicio.medidasPorId('101', 'a'), servicio.medidasPorId('101', 'b'), servicio.medidasPorId('101', 'c')]);
  assert.equal(apify.llamadas.length, 1);
});

test('sin coincidencia o sin medidas: 404 guardado, sin volver a pagar', async () => {
  const apify = apifyFalso();
  const servicio = crearServicio({ apify, almacen: crearAlmacenMemoria(), log: silencio });
  const modelo = { marca: 'Seat', modelo: 'Ibiza', desde: 2017, hasta: null };
  await assert.rejects(servicio.medidasPorModelo(modelo, 'x'), ErrorNoEncontrado);
  await assert.rejects(servicio.medidasPorModelo(modelo, 'x'), ErrorNoEncontrado);
  await assert.rejects(servicio.medidasPorId('999', 'x'), (e) => e.codigo === 'sin-medidas');
  await assert.rejects(servicio.medidasPorId('999', 'x'), (e) => e.codigo === 'sin-medidas');
  assert.deepEqual(apify.llamadas, [['buscar', 'seat ibiza', 25], ['specs', '999']]);
});

test('límites por IP y por día', async () => {
  const apify = apifyFalso();
  const servicio = crearServicio({ apify, almacen: crearAlmacenMemoria(), limitePorIpHora: 2, limitePorDia: 3, log: silencio });
  await servicio.buscar('seat leon', 'ip1');
  await servicio.buscar('seat ibiza', 'ip1');
  await assert.rejects(servicio.buscar('seat arona', 'ip1'), (e) => e instanceof ErrorLimite && e.tipo === 'ip');
  // Lo ya guardado se sigue sirviendo aunque se haya llegado al límite.
  assert.equal((await servicio.buscar('Seat León', 'ip1')).length, 4);
  await servicio.buscar('seat arona', 'ip2');
  await assert.rejects(servicio.buscar('seat ateca', 'ip3'), (e) => e instanceof ErrorLimite && e.tipo === 'dia');
  assert.equal(apify.llamadas.length, 3);
});

test('sin token de Apify: 503 en lo que no está guardado', async () => {
  const servicio = crearServicio({ apify: apifyFalso({ configurado: false }), almacen: crearAlmacenMemoria(), log: silencio });
  await assert.rejects(servicio.buscar('seat leon', 'x'), (e) => e instanceof ErrorProveedor && e.estado === 503);
});

test('almacenTolerante usa memoria si Key Value falla', async () => {
  const roto = { tipo: 'redis', get: async () => { throw new Error('caído'); }, set: async () => { throw new Error('caído'); }, incr: async () => { throw new Error('caído'); }, cerrar: async () => {} };
  const a = almacenTolerante(roto, { log: silencio });
  await a.set('k', { x: 1 }, 60);
  assert.deepEqual(await a.get('k'), { x: 1 });
  assert.equal(await a.incr('n', 60), 1);
  assert.equal(await a.incr('n', 60), 2);
});

/* ---------- Cliente de Apify ---------- */
test('el cliente de Apify llama al actor con el token en la cabecera', async () => {
  const peticiones = [];
  const fetchFalso = async (url, op) => {
    peticiones.push({ url, op });
    return new Response(JSON.stringify([{ variant_id: 1, display_name: 'X' }, { error: 'parcial' }]), { status: 201 });
  };
  const cliente = crearClienteApify({ token: 'secreto', fetch: fetchFalso, locale: 'en', timeoutMs: 30000 });
  const items = await cliente.buscar('seat leon', 10);
  assert.equal(items.length, 1);
  assert.match(peticiones[0].url, /^https:\/\/api\.apify\.com\/v2\/acts\/carsdatacom~car-specs-api\/run-sync-get-dataset-items\?timeout=30/);
  assert.equal(peticiones[0].op.headers.Authorization, 'Bearer secreto');
  assert.ok(!peticiones[0].url.includes('secreto'));
  assert.deepEqual(JSON.parse(peticiones[0].op.body), { mode: 'search', query: 'seat leon', limit: 10, locale: 'en' });

  await cliente.especificaciones('42164');
  assert.deepEqual(JSON.parse(peticiones[1].op.body), { mode: 'get_specs', variantId: 42164, locale: 'en' });

  const fallo = crearClienteApify({
    token: 't',
    fetch: async () => new Response(JSON.stringify({ error: { type: 'not-enough-usage-to-run-paid-actor' } }), { status: 402 }),
  });
  await assert.rejects(fallo.buscar('x', 1), (e) => e instanceof ErrorProveedor && /402.*not-enough/.test(e.message));
  await assert.rejects(crearClienteApify({ token: '' }).buscar('x', 1), (e) => e.estado === 503);
});

/* ---------- HTTP ---------- */
async function conServidor(opciones, fn) {
  const app = crearApp({ log: silencio, ...opciones });
  const servidor = app.listen(0);
  await new Promise((r) => servidor.once('listening', r));
  const base = `http://127.0.0.1:${servidor.address().port}`;
  try {
    await fn(base);
  } finally {
    servidor.close();
  }
}

test('rutas HTTP: salud, búsqueda, medidas, errores y CORS', async () => {
  const apify = apifyFalso();
  const servicio = crearServicio({ apify, almacen: crearAlmacenMemoria(), log: silencio });
  await conServidor({ servicio, medidasActivas: true, origenes: ['https://escudero-detail.onrender.com'] }, async (base) => {
    const salud = await fetch(`${base}/api/salud`);
    assert.deepEqual(await salud.json(), { ok: true, medidas: true });

    const b = await fetch(`${base}/api/coches/buscar?q=seat%20leon`, { headers: { Origin: 'https://escudero-detail.onrender.com' } });
    assert.equal(b.status, 200);
    assert.equal(b.headers.get('access-control-allow-origin'), 'https://escudero-detail.onrender.com');
    const datos = await b.json();
    assert.equal(datos.fuente, 'cars-data.com');
    assert.equal(datos.resultados[0].nombre, 'Seat Leon');

    const otro = await fetch(`${base}/api/salud`, { headers: { Origin: 'https://otra-web.com' } });
    assert.equal(otro.headers.get('access-control-allow-origin'), null);

    const m = await fetch(`${base}/api/coches/medidas?marca=Seat&modelo=Le%C3%B3n&desde=2020`);
    assert.equal(m.status, 200);
    assert.equal((await m.json()).largo, 4368);
    assert.match(m.headers.get('cache-control'), /max-age/);

    assert.equal((await fetch(`${base}/api/coches/medidas/201`)).status, 200);
    assert.equal((await fetch(`${base}/api/coches/medidas/999`)).status, 404);
    assert.equal((await fetch(`${base}/api/coches/medidas/..%2F..%2Fetc`)).status, 400);
    assert.equal((await fetch(`${base}/api/coches/buscar?q=x`)).status, 400);
    assert.equal((await fetch(`${base}/api/coches/medidas?marca=Seat`)).status, 400);
    assert.equal((await fetch(`${base}/api/coches/medidas?marca=Seat&modelo=Leon&desde=12`)).status, 400);
    assert.equal((await fetch(`${base}/api/nada`)).status, 404);
  });
});

test('rutas HTTP: sin Apify responde 503 y no rompe la web', async () => {
  const servicio = crearServicio({ apify: apifyFalso({ configurado: false }), almacen: crearAlmacenMemoria(), log: silencio });
  await conServidor({ servicio, medidasActivas: false }, async (base) => {
    assert.deepEqual(await (await fetch(`${base}/api/salud`)).json(), { ok: true, medidas: false });
    const r = await fetch(`${base}/api/coches/buscar?q=seat`);
    assert.equal(r.status, 503);
    assert.deepEqual(await r.json(), { error: 'no-configurado' });
  });
});
