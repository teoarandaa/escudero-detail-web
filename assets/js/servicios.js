/**
 * Sección de servicios: tarjetas, extras, tabla de precios y tallas.
 * Todo se genera desde assets/js/data/precios.js (fuente única de precios).
 */
import { SERVICIOS, EXTRAS, TALLAS, NIVELES } from './data/precios.js';
import { precioDesde, precioZona, precioExtra, formatoEuros } from './pricing.js';

const ICONOS = {
  integral:
    '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.1"><path d="M20 4l3.2 9.8L33 17l-9.8 3.2L20 30l-3.2-9.8L7 17l9.8-3.2z"/><path d="M32 27l1.2 3.6L37 32l-3.8 1.4L32 37l-1.2-3.6L27 32l3.8-1.4z"/></svg>',
  interior:
    '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.1"><path d="M13 6c3 0 5 2 5.5 5l2.5 14H10.5L9 10c-.4-2.4 1.4-4 4-4z"/><path d="M8 25h17c2 0 3.5 1.5 3.5 3.5V31H8z"/><path d="M12 31v4M25 31v4"/></svg>',
  exterior:
    '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.1"><path d="M5 25v-4l3-1 4-6c.8-1.2 2-2 3.5-2h9c1.4 0 2.6.6 3.4 1.7L32 19l3 1c1 .4 1.5 1.2 1.5 2.2V25c0 .8-.6 1.4-1.4 1.4H33"/><path d="M5 25c0 .8.6 1.4 1.4 1.4H8M14 26.4h12"/><circle cx="11" cy="26.5" r="3"/><circle cx="30" cy="26.5" r="3"/><path d="M13 19h18"/></svg>',
  tapiceria:
    '<svg viewBox="0 0 40 40" fill="none" stroke="currentColor" stroke-width="1.1"><path d="M20 5c5 7 9 11.5 9 17a9 9 0 0 1-18 0c0-5.5 4-10 9-17z"/><path d="M16 23.5a4.5 4.5 0 0 0 4 4"/></svg>',
};

const FLECHA =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6"/></svg>';

/* ---------- Tarjetas de servicio ---------- */
const grid = document.querySelector('[data-servicios]');
if (grid) {
  grid.innerHTML = SERVICIOS.map(
    (s) => `
    <article class="servicio${s.destacado ? ' servicio--destacado' : ''}">
      ${s.destacado ? '<span class="servicio__etiqueta">Más completo</span>' : ''}
      <div class="servicio__icono" aria-hidden="true">${ICONOS[s.id] ?? ICONOS.integral}</div>
      <h3 class="servicio__nombre">${s.nombre}</h3>
      <p class="servicio__desc">${s.descripcion}</p>
      <ul class="servicio__incluye">${s.incluye.map((i) => `<li>${i}</li>`).join('')}</ul>
      <div class="servicio__precio">
        <span class="servicio__desde">Desde</span>
        <span class="servicio__importe">${formatoEuros(precioDesde(s.zonas))}</span>
      </div>
      <a class="enlace" href="#calculadora" data-servicio-calc="${s.id}">Calcular para mi coche ${FLECHA}</a>
    </article>`,
  ).join('');

  // Al pulsar "Calcular", preseleccionar las zonas de ese servicio en la calculadora
  grid.addEventListener('click', (e) => {
    const a = e.target.closest('[data-servicio-calc]');
    if (!a) return;
    const servicio = SERVICIOS.find((s) => s.id === a.dataset.servicioCalc);
    document.dispatchEvent(new CustomEvent('calc:zonas', { detail: servicio.zonas }));
  });
}

/* ---------- Extras ---------- */
const listaExtras = document.querySelector('[data-extras]');
if (listaExtras) {
  listaExtras.innerHTML = EXTRAS.map((x) => {
    const precio = x.precio == null ? 'Precio a consultar' : `desde ${formatoEuros(precioExtra(x, 'S'))}`;
    return `<li>${x.nombre}<span>${precio}</span></li>`;
  }).join('');
}

/* ---------- Tabla de precios con pestañas ---------- */
const tabs = document.querySelector('[data-tarifas-tabs]');
const tabla = document.querySelector('[data-tarifas-tabla]');

function pintarTabla(servicio) {
  const cabecera = TALLAS.map(
    (t) => `<th scope="col"><span class="th-talla">${t.id}</span><span class="th-nombre">${t.nombre}</span></th>`,
  ).join('');
  const filas = NIVELES.map((n) => {
    const celdas = TALLAS.map((t) => {
      const total = servicio.zonas.reduce((s, z) => s + precioZona(z, n.id, t.id), 0);
      return `<td>${total}<span>€</span></td>`;
    }).join('');
    return `<tr><th scope="row">${n.nombre}${n.requiereFotos ? ' *' : ''}<small>${n.descripcion}</small></th>${celdas}</tr>`;
  }).join('');
  tabla.innerHTML = `
    <table class="tabla-precios" id="tabla-${servicio.id}" role="tabpanel" aria-labelledby="tab-${servicio.id}">
      <caption class="sr-only">Precios de ${servicio.nombre} según estado y tamaño del coche</caption>
      <thead><tr><th scope="col">Estado del coche</th>${cabecera}</tr></thead>
      <tbody>${filas}</tbody>
    </table>`;
}

if (tabs && tabla) {
  tabs.innerHTML = SERVICIOS.map(
    (s, i) =>
      `<button class="tab" type="button" role="tab" id="tab-${s.id}" aria-controls="tabla-${s.id}" aria-selected="${i === 0}" ${i === 0 ? '' : 'tabindex="-1"'} data-tab="${s.id}">${s.nombre}</button>`,
  ).join('');

  const seleccionar = (boton) => {
    tabs.querySelectorAll('[role="tab"]').forEach((b) => {
      const activo = b === boton;
      b.setAttribute('aria-selected', String(activo));
      b.tabIndex = activo ? 0 : -1;
    });
    pintarTabla(SERVICIOS.find((s) => s.id === boton.dataset.tab));
  };

  tabs.addEventListener('click', (e) => {
    const b = e.target.closest('[role="tab"]');
    if (b) seleccionar(b);
  });

  // Navegación con flechas entre pestañas
  tabs.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    const lista = [...tabs.querySelectorAll('[role="tab"]')];
    const i = lista.indexOf(document.activeElement);
    let j = i;
    if (e.key === 'ArrowRight') j = (i + 1) % lista.length;
    if (e.key === 'ArrowLeft') j = (i - 1 + lista.length) % lista.length;
    if (e.key === 'Home') j = 0;
    if (e.key === 'End') j = lista.length - 1;
    e.preventDefault();
    lista[j].focus();
    seleccionar(lista[j]);
  });

  pintarTabla(SERVICIOS[0]);
}

/* ---------- Tallas ---------- */
const tallas = document.querySelector('[data-tallas]');
if (tallas) {
  tallas.innerHTML = TALLAS.map(
    (t, i) => `
    <div class="talla revelar" style="--delay:${i * 0.08}s">
      <div class="talla__cab"><span class="talla__id">${t.id}</span><span class="talla__nombre">${t.nombre}</span></div>
      <p>${t.tipos}</p>
      <span class="talla__ej">Ej.: ${t.ejemplo}</span>
    </div>`,
  ).join('');
  // Los elementos creados después de main.js también deben animarse
  const io = new IntersectionObserver(
    (es) => es.forEach((e) => e.isIntersecting && (e.target.classList.add('is-visible'), io.unobserve(e.target))),
    { threshold: 0.1 },
  );
  tallas.querySelectorAll('.revelar').forEach((el) => io.observe(el));
}
