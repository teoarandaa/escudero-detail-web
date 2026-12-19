import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  indiceTamano, tallaPorIndice, clasificarMedidasMm, precioZona,
  calcularPresupuesto, precioDesde, precioExtra,
} from '../public/assets/js/pricing.js';
import { TALLAS, NIVELES, PRECIOS } from '../public/assets/js/data/precios.js';
import { COCHES } from '../public/assets/js/data/coches.js';

test('índice y talla coinciden con los ejemplos del PDF', () => {
  const ejemplos = [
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
  const total = {
    mantenimiento: [130, 155, 180, 210],
    normal: [155, 185, 215, 255],
    intenso: [195, 230, 265, 310],
    'muy-sucio': [230, 270, 310, 365],
  };
  for (const nivel of NIVELES) {
    TALLAS.forEach((t, i) => {
      const suma = ['interior', 'exterior', 'tapiceria']
        .reduce((s, z) => s + precioZona(z, nivel.id, t.id), 0);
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
  assert.equal(precioExtra({ precio: null }, 'S'), null);
  assert.equal(precioExtra({ precio: 20 }, 'XL'), 20);
  assert.equal(precioExtra({ precio: [10, 15, 20, 25] }, 'L'), 20);
});

test('precio "desde" de cada servicio', () => {
  assert.equal(precioDesde(['interior', 'exterior', 'tapiceria']), 130);
  assert.equal(precioDesde(['interior']), 40);
  assert.equal(precioDesde(['exterior']), 60);
  assert.equal(precioDesde(['tapiceria']), 30);
});

test('tabla de precios completa (4 niveles × 4 tallas, números positivos)', () => {
  for (const zona of Object.keys(PRECIOS)) {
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
  const buscar = (marca, modelo, anos) => COCHES.find((c) => c[0] === marca && c[1] === modelo && c[2] === anos);
  const casos = [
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
