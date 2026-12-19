import assert from 'node:assert/strict';
import { NextRequest } from 'next/server';
import { afterEach, test } from 'vitest';

import { GET as rutaNoEncontrada } from '@/app/api/[...resto]/route';
import { GET as rutaBuscar } from '@/app/api/coches/buscar/route';
import { GET as rutaMedidasId } from '@/app/api/coches/medidas/[id]/route';
import { GET as rutaMedidas } from '@/app/api/coches/medidas/route';
import { GET as rutaSalud } from '@/app/api/salud/route';
import { almacenTolerante, crearAlmacenMemoria, type Almacen } from '@/lib/server/almacen';
import { fijarServicio, ipDe } from '@/lib/server/api';
import { crearClienteApify, ErrorProveedor, type ClienteApify } from '@/lib/server/apify';
import {
  agruparParaMostrar,
  aMilimetros,
  consultaParaModelo,
  elegirVariante,
  extraerMedidas,
  nombreSinMotor,
  resumirResultado,
  type Resultado,
} from '@/lib/server/medidas';
import { crearServicio, ErrorLimite, ErrorNoEncontrado } from '@/lib/server/servicio';

const silencio = { info() {}, warn() {}, error() {} };

/* ---------- Datos de ejemplo con la forma de la salida del actor ---------- */
const LEON = [
  { variant_id: 101, display_name: 'Seat Leon 1.5 eTSI 150 FR', brand_slug: 'seat', model_slug: 'leon', generation_id: 'g1', year_from: 2020, year_to: null, body_type_en: 'Hatchback' },
  { variant_id: 102, display_name: 'Seat Leon Sportstourer 1.5 TSI 130 Style', brand_slug: 'seat', model_slug: 'leon', generation_id: 'g1', year_from: 2020, year_to: null, body_type_en: 'Estate' },
  { variant_id: 201, display_name: 'Seat Leon 1.4 TSI 125 Style', brand_slug: 'seat', model_slug: 'leon', generation_id: 'g0', year_from: 2012, year_to: 2020, body_type_en: 'Hatchback' },
  { variant_id: 301, display_name: 'Cupra Leon 2.0 TSI 300', brand_slug: 'cupra', model_slug: 'leon', generation_id: 'g2', year_from: 2020, year_to: null, body_type_en: 'Hatchback' },
].map((r) => resumirResultado(r) as Resultado);

const SPECS: Record<string, object> = {
  101: { variant_id: 101, display_name: 'Seat Leon 1.5 eTSI 150 FR', year_from: 2020, specs: { length_mm: { v: 4368, u: 'mm' }, width_mm: { v: 1799, u: 'mm' }, height_mm: { v: 1456, u: 'mm' } } },
  201: { variant_id: 201, display_name: 'Seat Leon 1.4 TSI 125 Style', year_from: 2012, year_to: 2020, specs: { length_mm: { v: 4263, u: 'mm' }, width_mm: { v: 1816, u: 'mm' }, height_mm: { v: 1459, u: 'mm' } } },
};

function apifyFalso({ resultados = LEON, specs = SPECS, configurado = true } = {}) {
  const llamadas: (string | number)[][] = [];
  return {
    llamadas,
    configurado,
    async buscar(query: string, limit: number) {
      llamadas.push(['buscar', query, limit]);
      return resultados.map((r) => ({ ...r, variant_id: r.id, display_name: r.nombre, brand_slug: r.marca, model_slug: r.modelo, generation_id: r.generacion, year_from: r.desde, year_to: r.hasta, body_type_en: r.carroceria }));
    },
    async especificaciones(id: string) {
      llamadas.push(['specs', String(id)]);
      return specs[id] ? [specs[id]] : [{ variant_id: id, specs: {} }];
    },
  };
}

/* ---------- Medidas ---------- */
test('aMilimetros entiende unidades, separadores y rangos', () => {
  const largo: [number, number] = [2000, 7500];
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
  const elegir = (marca: string, modelo: string, desde: number, hasta: number | null = null) => elegirVariante(LEON, { marca, modelo, desde, hasta })?.id;
  assert.equal(elegir('Seat', 'León', 2020), '101');
  assert.equal(elegir('Seat', 'León', 2012, 2020), '201');
  assert.equal(elegir('Seat', 'León ST', 2020), '102');
  assert.equal(elegir('Cupra', 'León', 2020), '301');
  assert.equal(elegir('Seat', 'Ibiza', 2017), undefined);
  assert.equal(elegir('Seat', 'León', 2000, 2005), undefined);

  const mercedes = [
    { variant_id: 1, display_name: 'Mercedes-Benz C-Class C 200', brand_slug: 'mercedes-benz', model_slug: 'c-class', year_from: 2021, body_type_en: 'Sedan' },
    { variant_id: 2, display_name: 'Mercedes-Benz C-Class Estate C 220 d', brand_slug: 'mercedes-benz', model_slug: 'c-class', year_from: 2021, body_type_en: 'Estate' },
  ].map((r) => resumirResultado(r) as Resultado);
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
  await assert.rejects(servicio.medidasPorId('999', 'x'), (e: any) => e.codigo === 'sin-medidas');
  await assert.rejects(servicio.medidasPorId('999', 'x'), (e: any) => e.codigo === 'sin-medidas');
  assert.deepEqual(apify.llamadas, [['buscar', 'seat ibiza', 25], ['specs', '999']]);
});

test('límites por IP y por día', async () => {
  const apify = apifyFalso();
  const servicio = crearServicio({ apify, almacen: crearAlmacenMemoria(), limitePorIpHora: 2, limitePorDia: 3, log: silencio });
  await servicio.buscar('seat leon', 'ip1');
  await servicio.buscar('seat ibiza', 'ip1');
  await assert.rejects(servicio.buscar('seat arona', 'ip1'), (e: any) => e instanceof ErrorLimite && e.tipo === 'ip');
  // Lo ya guardado se sigue sirviendo aunque se haya llegado al límite.
  assert.equal((await servicio.buscar('Seat León', 'ip1')).length, 4);
  await servicio.buscar('seat arona', 'ip2');
  await assert.rejects(servicio.buscar('seat ateca', 'ip3'), (e: any) => e instanceof ErrorLimite && e.tipo === 'dia');
  assert.equal(apify.llamadas.length, 3);
});

test('sin token de Apify: 503 en lo que no está guardado', async () => {
  const servicio = crearServicio({ apify: apifyFalso({ configurado: false }), almacen: crearAlmacenMemoria(), log: silencio });
  await assert.rejects(servicio.buscar('seat leon', 'x'), (e: any) => e instanceof ErrorProveedor && e.estado === 503);
});

test('almacenTolerante usa memoria si Key Value falla', async () => {
  const roto: Almacen = { tipo: 'redis', get: async () => { throw new Error('caído'); }, set: async () => { throw new Error('caído'); }, incr: async () => { throw new Error('caído'); }, cerrar: async () => {} };
  const a = almacenTolerante(roto, { log: silencio });
  await a.set('k', { x: 1 }, 60);
  assert.deepEqual(await a.get('k'), { x: 1 });
  assert.equal(await a.incr('n', 60), 1);
  assert.equal(await a.incr('n', 60), 2);
});

/* ---------- Cliente de Apify ---------- */
test('el cliente de Apify llama al actor con el token en la cabecera', async () => {
  const peticiones: { url: string; op: any }[] = [];
  const fetchFalso = (async (url: string, op: RequestInit) => {
    peticiones.push({ url, op });
    return new Response(JSON.stringify([{ variant_id: 1, display_name: 'X' }, { error: 'parcial' }]), { status: 201 });
  }) as typeof fetch;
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
    fetch: (async () =>
      new Response(JSON.stringify({ error: { type: 'not-enough-usage-to-run-paid-actor' } }), { status: 402 })) as typeof fetch,
  });
  await assert.rejects(fallo.buscar('x', 1), (e: any) => e instanceof ErrorProveedor && /402.*not-enough/.test(e.message));
  await assert.rejects(crearClienteApify({ token: '' }).buscar('x', 1), (e: any) => e.estado === 503);
});

/* ---------- Rutas de la API (route handlers de Next) ---------- */
const pedir = (ruta: string, cabeceras: Record<string, string> = {}) =>
  new NextRequest(`http://localhost${ruta}`, { headers: cabeceras });
const conId = (id: string) => ({ params: Promise.resolve({ id }) });
const tokenOriginal = process.env.APIFY_TOKEN;

afterEach(() => {
  fijarServicio(undefined);
  if (tokenOriginal === undefined) delete process.env.APIFY_TOKEN;
  else process.env.APIFY_TOKEN = tokenOriginal;
});

test('rutas: salud, búsqueda, medidas y errores', async () => {
  process.env.APIFY_TOKEN = 'prueba';
  fijarServicio(crearServicio({ apify: apifyFalso(), almacen: crearAlmacenMemoria(), log: silencio }));

  assert.deepEqual(await rutaSalud().json(), { ok: true, medidas: true, reservas: false });

  const b = await rutaBuscar(pedir('/api/coches/buscar?q=seat%20leon'));
  assert.equal(b.status, 200);
  const datos = await b.json();
  assert.equal(datos.fuente, 'cars-data.com');
  assert.equal(datos.resultados[0].nombre, 'Seat Leon');

  const m = await rutaMedidas(pedir('/api/coches/medidas?marca=Seat&modelo=Le%C3%B3n&desde=2020'));
  assert.equal(m.status, 200);
  assert.equal((await m.json()).largo, 4368);
  assert.match(m.headers.get('cache-control') ?? '', /max-age/);

  assert.equal((await rutaMedidasId(pedir('/api/coches/medidas/201'), conId('201'))).status, 200);
  const sin = await rutaMedidasId(pedir('/api/coches/medidas/999'), conId('999'));
  assert.equal(sin.status, 404);
  assert.deepEqual(await sin.json(), { error: 'sin-medidas' });
  assert.equal(sin.headers.get('cache-control'), 'no-store');
  assert.equal((await rutaMedidasId(pedir('/api/coches/medidas/x'), conId('../../etc'))).status, 400);
  assert.equal((await rutaBuscar(pedir('/api/coches/buscar?q=x'))).status, 400);
  assert.equal((await rutaBuscar(pedir('/api/coches/buscar'))).status, 400);
  assert.equal((await rutaMedidas(pedir('/api/coches/medidas?marca=Seat'))).status, 400);
  assert.equal((await rutaMedidas(pedir('/api/coches/medidas?marca=Seat&modelo=Leon&desde=12'))).status, 400);

  const nada = rutaNoEncontrada();
  assert.equal(nada.status, 404);
  assert.deepEqual(await nada.json(), { error: 'no-encontrado' });
});

test('rutas: límite alcanzado → 429; fallo de Apify → 502', async () => {
  process.env.APIFY_TOKEN = 'prueba';
  fijarServicio(
    crearServicio({ apify: apifyFalso(), almacen: crearAlmacenMemoria(), limitePorIpHora: 1, log: silencio }),
  );
  const ip = { 'x-forwarded-for': '9.9.9.9, 10.0.0.1' };
  assert.equal((await rutaBuscar(pedir('/api/coches/buscar?q=seat%20leon', ip))).status, 200);
  const r = await rutaBuscar(pedir('/api/coches/buscar?q=seat%20ibiza', ip));
  assert.equal(r.status, 429);
  assert.deepEqual(await r.json(), { error: 'limite' });
  // Otra IP sigue pudiendo consultar
  assert.equal((await rutaBuscar(pedir('/api/coches/buscar?q=seat%20ibiza', { 'x-forwarded-for': '8.8.8.8' }))).status, 200);

  const roto: ClienteApify = {
    configurado: true,
    buscar: async () => {
      throw new ErrorProveedor('Apify respondió 500');
    },
    especificaciones: async () => [],
  };
  fijarServicio(crearServicio({ apify: roto, almacen: crearAlmacenMemoria(), log: silencio }));
  const fallo = await rutaBuscar(pedir('/api/coches/buscar?q=seat%20leon'));
  assert.equal(fallo.status, 502);
  assert.deepEqual(await fallo.json(), { error: 'proveedor' });
});

test('rutas: sin Apify responde 503 y la web sigue funcionando', async () => {
  delete process.env.APIFY_TOKEN;
  fijarServicio(crearServicio({ apify: apifyFalso({ configurado: false }), almacen: crearAlmacenMemoria(), log: silencio }));
  assert.deepEqual(await rutaSalud().json(), { ok: true, medidas: false, reservas: false });
  const r = await rutaBuscar(pedir('/api/coches/buscar?q=seat'));
  assert.equal(r.status, 503);
  assert.deepEqual(await r.json(), { error: 'no-configurado' });
});

test('ipDe usa la IP real del cliente que añade el proxy', () => {
  assert.equal(ipDe(pedir('/', { 'true-client-ip': '1.2.3.4', 'x-forwarded-for': '5.6.7.8' })), '1.2.3.4');
  assert.equal(ipDe(pedir('/', { 'x-forwarded-for': ' 5.6.7.8 , 10.0.0.1' })), '5.6.7.8');
  assert.equal(ipDe(pedir('/')), 'desconocida');
});
