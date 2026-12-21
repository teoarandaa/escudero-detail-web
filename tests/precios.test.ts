import assert from 'node:assert/strict';
import { test } from 'vitest';
import { buscarCoches } from '@/lib/catalogo';
import { COCHES } from '@/lib/datos/coches';
import { NIVELES, NIVELES_WEB, PRECIOS, TALLAS, type Extra, type Zona } from '@/lib/datos/precios';
import {
  calcularPresupuesto,
  clasificarMedidasMm,
  indiceTamano,
  formatoRango,
  precioDesde,
  precioExtra,
  precioZona,
  presupuestoSinTalla,
  tallaPorIndice,
} from '@/lib/pricing';

test('índice y talla coinciden con los ejemplos del PDF', () => {
  const ejemplos: [string, number, number, number, number, string][] = [
    ['Fiat 500', 3.63, 1.68, 1.50, 6.17, 'S'],
    ['VW Golf', 4.28, 1.79, 1.46, 7.68, 'M'],
    ['BMW Serie 3', 4.71, 1.83, 1.44, 8.60, 'M'],
    ['VW Passat', 4.89, 1.83, 1.47, 8.99, 'L'],
    ['BMW X5', 4.94, 2.00, 1.76, 10.65, 'XL'],
  ];
  for (const [nombre, l, a, h, indice, talla] of ejemplos) {
    const i = indiceTamano(l, a, h);
    assert.equal(Math.round(i * 100) / 100, indice, nombre);
    assert.equal(tallaPorIndice(i).id, talla, nombre);
  }
});

test('límites de talla: <7,4 S · 7,4–8,72 M · 8,72–9,7 L · ≥9,7 XL', () => {
  assert.equal(tallaPorIndice(7.39).id, 'S');
  assert.equal(tallaPorIndice(7.4).id, 'M');
  assert.equal(tallaPorIndice(8.71).id, 'M');
  assert.equal(tallaPorIndice(8.72).id, 'L');
  assert.equal(tallaPorIndice(9.69).id, 'L');
  assert.equal(tallaPorIndice(9.7).id, 'XL');
  assert.equal(tallaPorIndice(20).id, 'XL');
});

test('tabla Total = interior + exterior + tapicería (valores del PDF)', () => {
  const total: Record<string, number[]> = {
    mantenimiento: [130, 155, 180, 210],
    normal: [155, 185, 215, 255],
    intenso: [195, 230, 265, 310],
    'muy-sucio': [230, 270, 310, 365],
  };
  for (const nivel of NIVELES) {
    TALLAS.forEach((t, i) => {
      const suma = (['interior', 'exterior', 'tapiceria'] as Zona[]).reduce((s, z) => s + precioZona(z, nivel.id, t.id), 0);
      assert.equal(suma, total[nivel.id][i], `${nivel.id}/${t.id}`);
    });
  }
});

test('presupuesto: suma de zonas y extras pendientes', () => {
  const p = calcularPresupuesto({
    tallaId: 'M', nivelId: 'normal',
    zonas: ['interior', 'exterior', 'tapiceria'],
    extras: ['pelo-mascota', 'pulido-faros'],
  });
  assert.equal(p.total, 185);
  assert.equal(p.lineas.length, 3);
  assert.deepEqual(p.extrasPendientes.length, 2);
  assert.equal(p.requiereFotos, false);

  const muy = calcularPresupuesto({ tallaId: 'XL', nivelId: 'muy-sucio', zonas: ['interior'] });
  assert.equal(muy.total, 195);
  assert.equal(muy.requiereFotos, true);
});

test('extras con precio fijo o por talla', () => {
  const extra = (precio: Extra['precio']): Extra => ({ id: 'x', nombre: 'X', descripcion: '', precio });
  assert.equal(precioExtra(extra(null), 'S'), null);
  assert.equal(precioExtra(extra(20), 'XL'), 20);
  assert.equal(precioExtra(extra([10, 15, 20, 25]), 'L'), 20);
});

test('precio "desde" de cada servicio: talla S con uso normal', () => {
  assert.equal(precioDesde(['interior', 'exterior', 'tapiceria']), 155);
  assert.equal(precioDesde(['interior']), 65);
  assert.equal(precioDesde(['exterior']), 60);
  assert.equal(precioDesde(['tapiceria']), 30);
});

test('«Mantenimiento mensual» no sale en la calculadora, pero conserva sus precios', () => {
  assert.deepEqual(
    NIVELES_WEB.map((n) => n.id),
    ['normal', 'intenso', 'muy-sucio'],
  );
  assert.equal(precioZona('interior', 'mantenimiento', 'S'), 40);
});

test('los precios nunca bajan al subir de talla (el rango va de S a XL)', () => {
  for (const zona of Object.keys(PRECIOS) as Zona[]) {
    for (const nivel of NIVELES) {
      const fila = PRECIOS[zona][nivel.id];
      fila.slice(1).forEach((v, i) => assert.ok(v >= fila[i], `${zona}/${nivel.id}`));
    }
  }
});

test('presupuesto con la talla por confirmar: de la talla S a la XL', () => {
  const p = presupuestoSinTalla({ nivelId: 'normal', zonas: ['interior', 'exterior', 'tapiceria'], extras: ['pelo-mascota'] });
  assert.equal(p.total, 155);
  assert.equal(p.totalHasta, 255);
  assert.deepEqual(
    p.lineas.map((l) => [l.concepto, l.precio, l.hasta]),
    [
      ['Interior', 65, 120],
      ['Exterior', 60, 90],
      ['Tapicería', 30, 45],
    ],
  );
  assert.deepEqual(p.extrasPendientes, ['Eliminación de pelo de mascota']);
  assert.equal(presupuestoSinTalla({ nivelId: 'muy-sucio', zonas: ['interior'] }).requiereFotos, true);
});

test('formato de rangos de precio', () => {
  assert.equal(formatoRango(155, 255), '155–255 €');
  assert.equal(formatoRango(60, 60), '60 €');
  assert.equal(formatoRango(60), '60 €');
  assert.equal(formatoRango(1200, 1500), '1200–1500 €');
});

test('tabla de precios completa (4 niveles × 4 tallas, números positivos)', () => {
  for (const zona of Object.keys(PRECIOS) as Zona[]) {
    for (const nivel of NIVELES) {
      const fila = PRECIOS[zona][nivel.id];
      assert.equal(fila.length, 4, `${zona}/${nivel.id}`);
      fila.forEach((v) => assert.ok(Number.isFinite(v) && v > 0));
    }
  }
});

test('base de coches: datos válidos y sin duplicados', () => {
  assert.ok(COCHES.length > 300, `hay ${COCHES.length} coches`);
  const vistos = new Set();
  for (const c of COCHES) {
    const [marca, modelo, anos, l, a, h] = c;
    const clave = `${marca}|${modelo}|${anos}`;
    assert.ok(!vistos.has(clave), `duplicado: ${clave}`);
    vistos.add(clave);
    assert.ok(l > 2300 && l < 6500, `largo raro: ${clave}`);
    assert.ok(a > 1300 && a < 2200, `ancho raro: ${clave}`);
    assert.ok(h > 1150 && h < 2900, `alto raro: ${clave}`);
  }
});

test('modelos de referencia caen en la talla esperada', () => {
  const buscar = (marca: string, modelo: string, anos: string) => COCHES.find((c) => c[0] === marca && c[1] === modelo && c[2] === anos);
  const casos: [string, string, string, string][] = [
    ['Fiat', '500e (eléctrico)', '2020–', 'S'],
    ['Seat', 'Ibiza', '2017–', 'S'],
    ['Volkswagen', 'Golf', '2019–', 'M'],
    ['BMW', 'Serie 3', '2019–', 'M'],
    ['Volkswagen', 'Passat Variant', '2014–2023', 'L'],
    ['BMW', 'X5', '2018–', 'XL'],
  ];
  for (const [marca, modelo, anos, talla] of casos) {
    const c = buscar(marca, modelo, anos);
    assert.ok(c, `${marca} ${modelo} no está`);
    assert.equal(clasificarMedidasMm(c[3], c[4], c[5]).talla.id, talla, `${marca} ${modelo}`);
  }
});

test('buscador de la lista rápida: acentos, signos y orden', () => {
  assert.equal(buscarCoches('seat leon')[0].nombre, 'Seat León');
  assert.ok(buscarCoches('chr').some((c) => c.modelo === 'C-HR'), 'C-HR sin guion');
  assert.ok(buscarCoches('c-hr').some((c) => c.modelo === 'C-HR'), 'C-HR con guion');
  assert.equal(buscarCoches('golf')[0].marca, 'Volkswagen');
  assert.deepEqual(buscarCoches(''), []);
  assert.deepEqual(buscarCoches('zzzz'), []);
});
