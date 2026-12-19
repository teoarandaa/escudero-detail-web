/**
 * Calculadora de precio orientativo.
 * Coche (modelo / tamaño / medidas) → servicio → estado → extras → precio.
 *
 * Las medidas salen primero de la lista local (aproximadas, instantáneas).
 * Si el backend está activo, se comprueban con las medidas oficiales de
 * cars-data.com y se puede buscar cualquier coche en su catálogo completo.
 */
import { CONFIG } from './config.js';
import { COCHES } from './data/coches.js';
import { TALLAS, NIVELES, EXTRAS } from './data/precios.js';
import {
  clasificarMedidasMm,
  indiceTamano,
  tallaPorIndice,
  getTalla,
  getNivel,
  precioZona,
  precioExtra,
  calcularPresupuesto,
  formatoDecimal,
  formatoEuros,
  NOMBRE_ZONA,
} from './pricing.js';

const form = document.querySelector('[data-calc]');

const ZONAS = [
  { id: 'interior', desc: 'Habitáculo, salpicadero, plásticos y cristales' },
  { id: 'exterior', desc: 'Carrocería, llantas, neumáticos y cristales' },
  { id: 'tapiceria', desc: 'Asientos, moquetas y alfombrillas' },
];

const estado = {
  modo: 'modelo',
  coche: null, // elemento de CATALOGO
  tallaElegida: null, // id de talla en modo "tamaño"
  medidas: null, // { largo, ancho, alto, indice, talla } en metros
  fuente: null, // medidas del coche: 'comprobando' · 'oficial' · 'aprox'
  nivelId: null,
  zonas: new Set(ZONAS.map((z) => z.id)),
  extras: new Set(),
};

/* ---------- Utilidades ---------- */
const normalizar = (s) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

const escapar = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const m = (mm) => formatoDecimal(mm / 1000);

/* ---------- Backend de medidas (opcional) ---------- */
const EN_LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const API_BASE = EN_LOCAL ? '' : String(CONFIG.api?.url ?? '').replace(/\/+$/, '');
const api = {
  // 'pendiente' (despertando) · 'lista' · 'no' (sin backend o sin Apify)
  estado: EN_LOCAL || API_BASE ? 'pendiente' : 'no',
  lista: Promise.resolve(false),
};

const FUENTE_HTML = '<a href="https://cars-data.com" target="_blank" rel="noopener">Datos de cars-data.com</a>';

const limiteTiempo = (ms) => (typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined);

async function pedirApi(ruta, ms = 60000) {
  const r = await fetch(API_BASE + ruta, { signal: limiteTiempo(ms) });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) {
    const e = new Error(datos.error || `HTTP ${r.status}`);
    e.codigo = datos.error || String(r.status);
    throw e;
  }
  return datos;
}

/** En el plan gratuito de Render el backend se duerme: lo despertamos al cargar. */
function despertarApi() {
  if (api.estado === 'no') return;
  api.lista = pedirApi('/api/salud', 75000)
    .then((d) => d.medidas === true)
    .catch(() => false)
    .then((ok) => {
      api.estado = ok ? 'lista' : 'no';
      return ok;
    });
}

/** Coche con las medidas oficiales devueltas por el backend. */
function conMedidas(base, med) {
  const { indice, talla } = clasificarMedidasMm(med.largo, med.ancho, med.alto);
  return {
    ...base,
    largo: med.largo,
    ancho: med.ancho,
    alto: med.alto,
    indice,
    talla,
    oficial: { version: med.version || med.nombre || '' },
  };
}

const CATALOGO = COCHES.map(([marca, modelo, anos, largo, ancho, alto], id) => {
  const { indice, talla } = clasificarMedidasMm(largo, ancho, alto);
  const base = normalizar(`${marca} ${modelo}`);
  return {
    id,
    marca,
    modelo,
    anos,
    largo,
    ancho,
    alto,
    indice,
    talla,
    nombre: `${marca} ${modelo}`,
    desde: parseInt(anos, 10) || 0,
    // Texto de búsqueda: con y sin signos ("c-hr" → "c hr" y "chr")
    clave: `${base.replace(/[^a-z0-9]+/g, ' ')} ${base.replace(/[^a-z0-9 ]+/g, '')} ${anos}`,
    marcaN: normalizar(marca),
    modeloN: normalizar(modelo).replace(/[^a-z0-9]+/g, ' ').trim(),
  };
});

function buscar(texto) {
  const tokens = normalizar(texto)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  if (!tokens.length) return [];
  const resultados = [];
  for (const c of CATALOGO) {
    if (!tokens.every((t) => c.clave.includes(t))) continue;
    let puntos = 0;
    for (const t of tokens) {
      if (c.marcaN.startsWith(t)) puntos += 2;
      if (c.modeloN.startsWith(t)) puntos += 3;
      if (c.modeloN.split(' ').includes(t)) puntos += 2;
    }
    resultados.push({ c, puntos });
  }
  resultados.sort(
    (a, b) =>
      b.puntos - a.puntos ||
      a.c.marca.localeCompare(b.c.marca) ||
      a.c.modelo.localeCompare(b.c.modelo) ||
      b.c.desde - a.c.desde,
  );
  return resultados.slice(0, 40).map((r) => r.c);
}

/* ---------- Talla actual según el modo ---------- */
function tallaActual() {
  if (estado.modo === 'modelo') return estado.coche?.talla ?? null;
  if (estado.modo === 'talla') return estado.tallaElegida ? getTalla(estado.tallaElegida) : null;
  if (estado.modo === 'medidas') return estado.medidas?.talla ?? null;
  return null;
}

function descripcionCoche() {
  if (estado.modo === 'modelo' && estado.coche) {
    const c = estado.coche;
    let origen = 'Modelo elegido en la calculadora';
    if (c.oficial) origen += ` · medidas oficiales de cars-data.com${c.oficial.version ? ` (${c.oficial.version})` : ''}`;
    else if (api.estado !== 'no') origen += ' · medidas aproximadas';
    return {
      nombre: c.anos ? `${c.nombre} (${c.anos})` : c.nombre,
      medidas: `${m(c.largo)} × ${m(c.ancho)} × ${m(c.alto)} m`,
      indice: formatoDecimal(c.indice),
      origen,
    };
  }
  if (estado.modo === 'medidas' && estado.medidas) {
    const x = estado.medidas;
    return {
      nombre: '',
      medidas: `${formatoDecimal(x.largo)} × ${formatoDecimal(x.ancho)} × ${formatoDecimal(x.alto)} m`,
      indice: formatoDecimal(x.indice),
      origen: 'Medidas introducidas por el cliente',
    };
  }
  if (estado.modo === 'talla' && estado.tallaElegida) {
    return { nombre: '', medidas: '', indice: '', origen: 'Tamaño elegido por el cliente' };
  }
  return null;
}

function nombreServicio(zonas) {
  if (zonas.length === 3) return 'Limpieza integral';
  return zonas.map((z) => NOMBRE_ZONA[z]).join(' + ');
}

/* ---------- Construcción de opciones ---------- */
function opcion({ tipo, name, value, titulo, desc = '', extra = '', checked = false, attrs = '' }) {
  return `
    <label class="opcion opcion--${tipo}">
      <input type="${tipo}" name="${name}" value="${value}" ${checked ? 'checked' : ''} ${attrs} />
      <span class="opcion__caja">
        <span class="opcion__fila"><span class="opcion__titulo">${titulo}</span><span class="opcion__marca" aria-hidden="true"></span></span>
        ${desc ? `<span class="opcion__desc">${desc}</span>` : ''}
        ${extra}
      </span>
    </label>`;
}

function construirOpciones() {
  form.querySelector('[data-opciones-talla]').innerHTML = TALLAS.map((t) =>
    opcion({
      tipo: 'radio',
      name: 'talla',
      value: t.id,
      titulo: `<span class="opcion__talla">${t.id}</span><br>${t.nombre}`,
      desc: `${t.tipos}. <i>Ej.: ${t.ejemplo}</i>`,
    }),
  ).join('');

  form.querySelector('[data-opciones-zona]').innerHTML = ZONAS.map((z) =>
    opcion({
      tipo: 'checkbox',
      name: 'zona',
      value: z.id,
      titulo: NOMBRE_ZONA[z.id],
      desc: z.desc,
      checked: estado.zonas.has(z.id),
      extra: `<span class="opcion__precio" data-precio-zona="${z.id}"></span>`,
    }),
  ).join('');

  form.querySelector('[data-opciones-nivel]').innerHTML = NIVELES.map((n) =>
    opcion({
      tipo: 'radio',
      name: 'nivel',
      value: n.id,
      titulo: n.nombre,
      desc: n.descripcion,
      extra: `<span class="opcion__precio" data-precio-nivel="${n.id}"></span>`,
    }),
  ).join('');

  form.querySelector('[data-opciones-extra]').innerHTML = EXTRAS.map((x) =>
    opcion({
      tipo: 'checkbox',
      name: 'extra',
      value: x.id,
      titulo: x.nombre,
      desc: x.descripcion,
      extra: `<span class="opcion__precio" data-precio-extra="${x.id}"></span>`,
    }),
  ).join('');
}

/* ---------- Buscador de modelos (combobox accesible) ---------- */
function iniciarBuscador() {
  const input = form.querySelector('[data-buscador]');
  const lista = form.querySelector('[data-lista]');
  const ficha = form.querySelector('[data-ficha]');
  let opciones = []; // { tipo: 'local', c } · { tipo: 'ampliar' } · { tipo: 'remoto', r }
  let activo = -1;
  let cabecera = '';
  let aviso = '';
  let turno = 0; // descarta respuestas que llegan tarde

  const abrir = (abierto) => {
    lista.hidden = !abierto;
    input.setAttribute('aria-expanded', String(abierto));
    if (!abierto) input.removeAttribute('aria-activedescendant');
  };

  const cargando = (texto) => `<span class="cargando-texto">${texto}</span>`;

  const pintarFicha = (mensaje = '') => {
    const c = estado.coche;
    if (!c && !mensaje) {
      ficha.hidden = true;
      ficha.innerHTML = '';
      return;
    }
    ficha.hidden = false;
    if (!c) {
      ficha.innerHTML = `<div class="coche-ficha__mensaje">${mensaje}</div>`;
      return;
    }
    const fuente =
      {
        comprobando: `<span class="coche-ficha__fuente">${cargando('Comprobando medidas oficiales…')}</span>`,
        oficial: `<span class="coche-ficha__fuente is-oficial">Medidas oficiales · ${FUENTE_HTML}</span>`,
        aprox: '<span class="coche-ficha__fuente">Medidas aproximadas</span>',
      }[estado.fuente] ?? '';
    ficha.innerHTML = `
      <div>
        <div class="coche-ficha__nombre">${escapar(c.nombre)} <span class="coche-ficha__anos">${escapar(c.anos)}</span></div>
        <div class="coche-ficha__datos">${m(c.largo)} × ${m(c.ancho)} × ${m(c.alto)} m · índice ${formatoDecimal(c.indice)}</div>
        ${fuente}
      </div>
      <div class="coche-ficha__talla"><b>${c.talla.id}</b><span>${c.talla.nombre}</span></div>`;
  };

  const htmlOpcion = (o, i) => {
    const comun = `role="option" aria-selected="${i === activo}" data-i="${i}"`;
    if (o.tipo === 'local') {
      return `
        <li class="buscador__opcion" id="coche-op-${o.c.id}" ${comun}>
          <span><b>${escapar(o.c.nombre)}</b></span>
          <small>${escapar(o.c.anos)} · Talla ${o.c.talla.id}</small>
        </li>`;
    }
    if (o.tipo === 'ampliar') {
      return `
        <li class="buscador__opcion buscador__ampliar" id="coche-op-ampliar" ${comun}>
          <span>Buscar «${escapar(input.value.trim())}» en la base completa</span>
          <small>+100.000 versiones</small>
        </li>`;
    }
    return `
      <li class="buscador__opcion" id="coche-op-r${i}" ${comun}>
        <span><b>${escapar(o.r.nombre)}</b></span>
        <small>${escapar([o.r.anios, o.r.carroceria].filter(Boolean).join(' · '))}</small>
      </li>`;
  };

  const pintar = () => {
    if (!input.value.trim()) {
      abrir(false);
      return;
    }
    lista.innerHTML = [
      cabecera && `<li class="buscador__cabecera" role="presentation">${cabecera}</li>`,
      aviso && `<li class="buscador__vacio" role="presentation">${aviso}</li>`,
      ...opciones.map(htmlOpcion),
    ]
      .filter(Boolean)
      .join('');
    abrir(true);
    const el = activo >= 0 ? lista.querySelector(`[data-i="${activo}"]`) : null;
    if (el) {
      input.setAttribute('aria-activedescendant', el.id);
      el.scrollIntoView({ block: 'nearest' });
    } else {
      input.removeAttribute('aria-activedescendant');
    }
  };

  const puedeAmpliar = () => api.estado !== 'no' && normalizar(input.value).replace(/[^a-z0-9]/g, '').length >= 3;

  const buscarLocal = () => {
    opciones = buscar(input.value).map((c) => ({ tipo: 'local', c }));
    const ampliar = puedeAmpliar();
    cabecera = '';
    aviso = opciones.length
      ? ''
      : ampliar
        ? 'No está en nuestra lista rápida.'
        : 'No lo encontramos. Prueba con otro nombre o <b>elige el tamaño</b>.';
    if (ampliar) opciones.push({ tipo: 'ampliar' });
    activo = -1;
  };

  const NO_DISPONIBLE = 'La búsqueda ampliada no está disponible ahora mismo. <b>Elige el tamaño</b> o escribe las medidas.';

  const buscarRemoto = async () => {
    const q = input.value.trim();
    const mio = ++turno;
    opciones = [];
    cabecera = '';
    activo = -1;
    aviso = cargando(`Buscando «${escapar(q)}» en la base completa…`);
    pintar();
    const ok = await api.lista;
    if (mio !== turno) return;
    if (!ok) {
      aviso = NO_DISPONIBLE;
    } else {
      try {
        const { resultados = [] } = await pedirApi(`/api/coches/buscar?q=${encodeURIComponent(q)}`);
        if (mio !== turno) return;
        opciones = resultados.map((r) => ({ tipo: 'remoto', r }));
        cabecera = opciones.length ? `Base completa · ${FUENTE_HTML}` : '';
        aviso = opciones.length ? '' : 'Tampoco aparece en la base completa. <b>Elige el tamaño</b> o escribe las medidas.';
      } catch (e) {
        if (mio !== turno) return;
        aviso =
          e.codigo === 'limite'
            ? 'Has hecho muchas búsquedas seguidas. Prueba dentro de un rato o <b>elige el tamaño</b>.'
            : NO_DISPONIBLE;
      }
    }
    if (document.activeElement === input) pintar();
  };

  /** Coche de la lista local: precio al momento y, después, medidas oficiales. */
  const elegirLocal = async (c) => {
    const mio = ++turno;
    estado.coche = c;
    estado.fuente = api.estado === 'no' ? null : 'comprobando';
    input.value = `${c.nombre} (${c.anos})`;
    abrir(false);
    pintarFicha();
    actualizar();
    if (api.estado === 'no') return;

    const ok = await api.lista;
    if (mio !== turno) return;
    if (ok) {
      try {
        const [desde, hasta] = c.anos.split(/[–-]/).map((x) => parseInt(x, 10));
        const p = new URLSearchParams({ marca: c.marca, modelo: c.modelo });
        if (desde) p.set('desde', desde);
        if (hasta) p.set('hasta', hasta);
        const med = await pedirApi(`/api/coches/medidas?${p}`);
        if (mio !== turno) return;
        estado.coche = conMedidas(c, med);
        estado.fuente = 'oficial';
      } catch {
        if (mio !== turno) return;
        estado.fuente = 'aprox';
      }
    } else {
      estado.fuente = null;
    }
    pintarFicha();
    actualizar();
  };

  /** Coche del catálogo completo: hay que esperar a sus medidas. */
  const elegirRemoto = async (r) => {
    const mio = ++turno;
    estado.coche = null;
    estado.fuente = null;
    input.value = r.anios ? `${r.nombre} (${r.anios})` : r.nombre;
    abrir(false);
    pintarFicha(cargando('Cargando medidas…'));
    actualizar();
    try {
      const med = await pedirApi(`/api/coches/medidas/${encodeURIComponent(r.id)}`);
      if (mio !== turno) return;
      estado.coche = conMedidas({ id: `cd-${r.id}`, marca: '', modelo: '', nombre: r.nombre, anos: r.anios }, med);
      estado.fuente = 'oficial';
      pintarFicha();
    } catch (e) {
      if (mio !== turno) return;
      pintarFicha(
        e.codigo === 'sin-medidas'
          ? 'No tenemos las medidas de esta versión. <b>Elige el tamaño</b> o escribe las medidas.'
          : 'No hemos podido cargar las medidas ahora mismo. <b>Elige el tamaño</b> o escribe las medidas.',
      );
    }
    actualizar();
  };

  const elegir = (o) => {
    if (!o) return;
    if (o.tipo === 'local') elegirLocal(o.c);
    else if (o.tipo === 'ampliar') buscarRemoto();
    else elegirRemoto(o.r);
  };

  input.addEventListener('input', () => {
    turno++;
    if (estado.coche || !ficha.hidden) {
      estado.coche = null;
      estado.fuente = null;
      pintarFicha();
      actualizar();
    }
    buscarLocal();
    pintar();
  });

  input.addEventListener('focus', () => {
    if (!estado.coche && input.value.trim() && lista.hidden) {
      buscarLocal();
      pintar();
    }
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (lista.hidden) buscarLocal();
      if (!opciones.length) return;
      e.preventDefault();
      const d = e.key === 'ArrowDown' ? 1 : -1;
      activo = (activo + d + opciones.length) % opciones.length;
      pintar();
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (!lista.hidden && opciones.length) elegir(opciones[Math.max(activo, 0)]);
    } else if (e.key === 'Escape') {
      abrir(false);
    }
  });

  lista.addEventListener('mousedown', (e) => {
    if (!e.target.closest('a')) e.preventDefault(); // no perder el foco
  });
  lista.addEventListener('click', (e) => {
    const li = e.target.closest('[data-i]');
    if (li) elegir(opciones[Number(li.dataset.i)]);
  });

  input.addEventListener('blur', () =>
    setTimeout(() => {
      if (document.activeElement !== input) abrir(false);
    }, 150),
  );
}

/* ---------- Pestañas de modo (modelo / tamaño / medidas) ---------- */
function cambiarModo(modo, { foco = false } = {}) {
  estado.modo = modo;
  form.querySelectorAll('[data-modo]').forEach((b) => {
    const activo = b.dataset.modo === modo;
    b.setAttribute('aria-selected', String(activo));
    b.tabIndex = activo ? 0 : -1;
    if (activo && foco) b.focus();
  });
  form.querySelectorAll('[data-panel]').forEach((p) => {
    p.hidden = p.dataset.panel !== modo;
  });
  actualizar();
}

function iniciarModos() {
  const tabs = [...form.querySelectorAll('[data-modo]')];
  tabs.forEach((b) => b.addEventListener('click', () => cambiarModo(b.dataset.modo)));
  tabs[0].parentElement.addEventListener('keydown', (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    const i = tabs.findIndex((t) => t.dataset.modo === estado.modo);
    const j = (i + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    e.preventDefault();
    cambiarModo(tabs[j].dataset.modo, { foco: true });
  });
  form.querySelectorAll('[data-ir-modo]').forEach((b) =>
    b.addEventListener('click', () => cambiarModo(b.dataset.irModo, { foco: true })),
  );
}

/* ---------- Medidas manuales ---------- */
const RANGOS = { largo: [2, 7.5], ancho: [1.2, 2.6], alto: [1, 3.3] };

function leerMedida(input) {
  const v = parseFloat(String(input.value).replace(',', '.').trim());
  if (!Number.isFinite(v)) return null;
  const metros = v > 100 ? v / 1000 : v; // admite milímetros
  const [min, max] = RANGOS[input.dataset.medida];
  return metros >= min && metros <= max ? metros : null;
}

function iniciarMedidas() {
  const inputs = [...form.querySelectorAll('[data-medida]')];
  const ficha = form.querySelector('[data-ficha-medidas]');
  const calcular = () => {
    const valores = Object.fromEntries(inputs.map((i) => [i.dataset.medida, leerMedida(i)]));
    inputs.forEach((i) => {
      const invalido = i.value.trim() !== '' && valores[i.dataset.medida] == null;
      i.closest('.campo').classList.toggle('is-error', invalido);
    });
    if (Object.values(valores).every((v) => v != null)) {
      const indice = indiceTamano(valores.largo, valores.ancho, valores.alto);
      estado.medidas = { ...valores, indice, talla: tallaPorIndice(indice) };
      ficha.hidden = false;
      ficha.innerHTML = `
        <div>
          <div class="coche-ficha__nombre">Índice ${formatoDecimal(indice)}</div>
          <div class="coche-ficha__datos">I = L × A × (1 + 0,25 × (H − 1,45))</div>
        </div>
        <div class="coche-ficha__talla"><b>${estado.medidas.talla.id}</b><span>${estado.medidas.talla.nombre}</span></div>`;
    } else {
      estado.medidas = null;
      ficha.hidden = true;
    }
    actualizar();
  };
  inputs.forEach((i) => i.addEventListener('input', calcular));
}

/* ---------- Resumen y precios ---------- */
const $ = (sel) => form.querySelector(sel);

function actualizar() {
  const talla = tallaActual();
  const zonas = ZONAS.map((z) => z.id).filter((z) => estado.zonas.has(z));
  const nivelId = estado.nivelId;

  // Precios en las tarjetas
  form.querySelectorAll('[data-precio-zona]').forEach((el) => {
    const z = el.dataset.precioZona;
    if (talla && nivelId) el.textContent = formatoEuros(precioZona(z, nivelId, talla.id));
    else if (talla) el.textContent = `desde ${formatoEuros(Math.min(...NIVELES.map((n) => precioZona(z, n.id, talla.id))))}`;
    else el.textContent = '';
  });
  form.querySelectorAll('[data-precio-nivel]').forEach((el) => {
    el.textContent =
      talla && zonas.length
        ? formatoEuros(zonas.reduce((s, z) => s + precioZona(z, el.dataset.precioNivel, talla.id), 0))
        : '';
  });
  form.querySelectorAll('[data-precio-extra]').forEach((el) => {
    const extra = EXTRAS.find((x) => x.id === el.dataset.precioExtra);
    const precio = precioExtra(extra, talla?.id ?? 'S');
    el.classList.toggle('opcion__precio--pend', precio == null);
    el.textContent = precio == null ? 'Precio a consultar' : `+ ${formatoEuros(precio)}`;
  });

  $('[data-aviso-fotos]').hidden = !getNivel(nivelId)?.requiereFotos;

  // Qué falta
  const faltan = [];
  if (!talla) faltan.push('elegir tu coche');
  if (!zonas.length) faltan.push('marcar al menos una zona');
  if (!nivelId) faltan.push('indicar el estado');

  const lineas = [];
  if (talla) {
    const desc = descripcionCoche();
    const nombre = desc?.nombre ? escapar(estado.coche?.nombre ?? '') + ' · ' : '';
    lineas.push(`<li class="is-meta"><span>Coche</span><span>${nombre}Talla ${talla.id}</span></li>`);
  }
  if (nivelId) lineas.push(`<li class="is-meta"><span>Estado</span><span>${getNivel(nivelId).nombre}</span></li>`);

  const total = $('[data-total]');
  const sub = $('[data-subtitulo]');
  const botones = [$('[data-reservar]'), document.querySelector('[data-reservar-barra]')];
  const barraTotal = document.querySelector('[data-barra-total]');

  if (faltan.length) {
    total.classList.add('resumen__precio--vacio');
    total.textContent = '—';
    sub.textContent = 'Completa los pasos para ver tu precio';
    $('[data-faltan]').textContent = `Falta: ${faltan.join(', ')}.`;
    if (barraTotal) barraTotal.textContent = '—';
    botones.forEach((b) => b && (b.disabled = true));
    $('[data-lineas]').innerHTML = lineas.join('');
    estado.presupuesto = null;
    pintarBarra();
    return;
  }

  const p = calcularPresupuesto({ tallaId: talla.id, nivelId, zonas, extras: [...estado.extras] });
  for (const l of p.lineas) lineas.push(`<li><span>${l.concepto}</span><span>${formatoEuros(l.precio)}</span></li>`);
  for (const nombre of p.extrasPendientes) lineas.push(`<li class="is-pend"><span>${nombre}</span><span>A consultar</span></li>`);

  total.classList.remove('resumen__precio--vacio');
  total.innerHTML = `${p.total.toLocaleString('es-ES')}<span class="moneda">€</span>`;
  sub.textContent = nombreServicio(zonas) + (p.extrasPendientes.length ? ' · extras a consultar' : '');
  $('[data-faltan]').textContent = '';
  $('[data-lineas]').innerHTML = lineas.join('');
  if (barraTotal) barraTotal.textContent = formatoEuros(p.total);
  botones.forEach((b) => b && (b.disabled = false));

  const coche = descripcionCoche();
  estado.presupuesto = {
    coche: coche?.nombre || '',
    medidas: coche?.medidas || '',
    indice: coche?.indice || '',
    origenTalla: coche?.origen || '',
    talla: `${talla.id} · ${talla.nombre}`,
    servicio: nombreServicio(zonas),
    zonas,
    nivel: getNivel(nivelId).nombre,
    extras: [...estado.extras].map((id) => EXTRAS.find((x) => x.id === id)?.nombre).filter(Boolean),
    extrasPendientes: p.extrasPendientes,
    lineas: p.lineas,
    total: p.total,
    totalTexto: formatoEuros(p.total) + (p.extrasPendientes.length ? ' + extras a consultar' : ''),
    requiereFotos: p.requiereFotos,
  };
  pintarBarra();
}

/* ---------- Eventos de las opciones ---------- */
function iniciarOpciones() {
  form.addEventListener('change', (e) => {
    const t = e.target;
    if (t.name === 'talla') estado.tallaElegida = t.value;
    if (t.name === 'nivel') estado.nivelId = t.value;
    if (t.name === 'zona') t.checked ? estado.zonas.add(t.value) : estado.zonas.delete(t.value);
    if (t.name === 'extra') t.checked ? estado.extras.add(t.value) : estado.extras.delete(t.value);
    actualizar();
  });

  // Desde las tarjetas de servicios: preseleccionar zonas
  document.addEventListener('calc:zonas', (e) => {
    estado.zonas = new Set(e.detail);
    form.querySelectorAll('input[name="zona"]').forEach((i) => (i.checked = estado.zonas.has(i.value)));
    actualizar();
  });

  const reservar = () => {
    if (!estado.presupuesto) return;
    document.dispatchEvent(new CustomEvent('presupuesto:reservar', { detail: { ...estado.presupuesto } }));
    document.getElementById('reservas')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  $('[data-reservar]').addEventListener('click', reservar);
  document.querySelector('[data-reservar-barra]')?.addEventListener('click', reservar);
}

/* ---------- Barra flotante en móvil ---------- */
let pintarBarra = () => {};

function iniciarBarra() {
  const barra = document.querySelector('[data-calc-barra]');
  const seccion = document.getElementById('calculadora');
  const resumen = $('[data-resumen]');
  if (!barra || !seccion || !('IntersectionObserver' in window)) return;
  let enSeccion = false;
  let resumenVisible = false;
  const pintar = () => {
    const visible = enSeccion && !resumenVisible && Boolean(estado.presupuesto);
    barra.classList.toggle('is-visible', visible);
    barra.setAttribute('aria-hidden', String(!visible));
    barra.querySelector('button').tabIndex = visible ? 0 : -1;
  };
  pintarBarra = pintar;
  new IntersectionObserver(([e]) => {
    enSeccion = e.isIntersecting;
    pintar();
  }, { rootMargin: '-30% 0px -30% 0px' }).observe(seccion);
  new IntersectionObserver(([e]) => {
    resumenVisible = e.isIntersecting;
    pintar();
  }).observe(resumen);
}

if (form) {
  despertarApi();
  construirOpciones();
  iniciarBuscador();
  iniciarModos();
  iniciarMedidas();
  iniciarOpciones();
  iniciarBarra();
  actualizar();
}

// Exportado para pruebas
export { buscar, CATALOGO };
