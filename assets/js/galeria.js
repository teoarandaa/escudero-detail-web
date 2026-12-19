/**
 * Portafolio: lee las fotos de una carpeta pública de Google Drive
 * (o de assets/portfolio/galeria.json si Drive no está configurado).
 *
 * Google Drive:
 *   - Las subcarpetas se convierten en filtros (p. ej. "Interior", "Exterior").
 *   - La descripción de cada foto en Drive (clic derecho → Información del
 *     archivo → Descripción) se usa como pie de foto.
 *   - Las fotos nuevas aparecen solas en la web (caché de 10 minutos).
 */
import { CONFIG } from './config.js';

const galeria = document.querySelector('[data-galeria]');
const filtros = document.querySelector('[data-filtros]');
const estadoEl = document.querySelector('[data-galeria-estado]');

const API = 'https://www.googleapis.com/drive/v3/files';
const CACHE_KEY = 'escudero-galeria-v1';
const CACHE_MS = 10 * 60 * 1000;

const MONOGRAMA = '<img src="assets/img/monograma.svg" alt="" aria-hidden="true" style="width:30%;opacity:.07">';

let fotos = [];
let visibles = [];
let filtroActivo = null;

/* ---------- Fuentes de fotos ---------- */
async function listarDrive(q, campos) {
  const resultado = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({
      q,
      key: CONFIG.drive.apiKey,
      fields: `nextPageToken, files(${campos})`,
      pageSize: '1000',
      orderBy: 'createdTime desc',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const res = await fetch(`${API}?${params}`);
    if (!res.ok) throw new Error(`Google Drive respondió ${res.status}`);
    const data = await res.json();
    resultado.push(...(data.files || []));
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return resultado;
}

const esNombreDeCamara = (n) => /^(img|dscn?|pxl|mvimg|photo|foto|whatsapp|screenshot|captura)[\W_\d]|^[\d\W_]+$/i.test(n);

function pieDesdeNombre(nombre) {
  const base = nombre.replace(/\.[a-z0-9]+$/i, '');
  if (esNombreDeCamara(base)) return '';
  return base.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

async function cargarDrive() {
  const raiz = CONFIG.drive.folderId;
  const carpetas = await listarDrive(
    `'${raiz}' in parents and mimeType = 'application/vnd.google-apps.folder' and trashed = false`,
    'id, name',
  );
  const nombreCarpeta = Object.fromEntries(carpetas.map((c) => [c.id, c.name]));
  const padres = [raiz, ...carpetas.map((c) => c.id)].map((id) => `'${id}' in parents`).join(' or ');
  const archivos = await listarDrive(
    `(${padres}) and mimeType contains 'image/' and trashed = false`,
    'id, name, description, parents, createdTime, imageMediaMetadata(width, height, rotation)',
  );
  return archivos.map((f) => {
    const meta = f.imageMediaMetadata || {};
    const girada = meta.rotation === 1 || meta.rotation === 3;
    return {
      miniatura: `https://lh3.googleusercontent.com/d/${f.id}=w900`,
      grande: `https://lh3.googleusercontent.com/d/${f.id}=w2200`,
      respaldo: `https://drive.google.com/thumbnail?id=${f.id}&sz=w900`,
      titulo: (f.description || pieDesdeNombre(f.name)).trim(),
      categoria: nombreCarpeta[f.parents?.find((p) => p !== raiz)] || '',
      ancho: girada ? meta.height : meta.width,
      alto: girada ? meta.width : meta.height,
    };
  });
}

async function cargarLocal() {
  const res = await fetch('assets/portfolio/galeria.json', { cache: 'no-cache' });
  if (!res.ok) return [];
  const lista = await res.json();
  return lista.map((f) => ({
    miniatura: f.src,
    grande: f.src,
    titulo: f.titulo || '',
    categoria: f.categoria || '',
    ancho: f.ancho,
    alto: f.alto,
  }));
}

async function cargarFotos() {
  const usaDrive = Boolean(CONFIG.drive.folderId && CONFIG.drive.apiKey);
  if (!usaDrive) return cargarLocal();

  try {
    const cache = JSON.parse(sessionStorage.getItem(CACHE_KEY) || 'null');
    if (cache && cache.carpeta === CONFIG.drive.folderId && Date.now() - cache.t < CACHE_MS) return cache.fotos;
  } catch {
    /* caché no disponible */
  }
  const lista = await cargarDrive();
  try {
    sessionStorage.setItem(CACHE_KEY, JSON.stringify({ t: Date.now(), carpeta: CONFIG.drive.folderId, fotos: lista }));
  } catch {
    /* sin espacio: no pasa nada */
  }
  return lista;
}

/* ---------- Pintado ---------- */
const escapar = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const PROPORCIONES = ['4 / 5', '3 / 2', '1 / 1', '4 / 5', '3 / 4', '3 / 2'];

function pintarEsqueleto() {
  galeria.innerHTML = PROPORCIONES.map((ar) => `<div class="esqueleto" style="--ar:${ar}"></div>`).join('');
}

function pintarVacio(mensaje) {
  galeria.innerHTML = PROPORCIONES.map(
    (ar) => `<div class="galeria__placeholder" style="--ar:${ar}">${MONOGRAMA}</div>`,
  ).join('');
  estadoEl.hidden = false;
  estadoEl.textContent = mensaje;
}

function pintarFiltros() {
  const categorias = [...new Set(fotos.map((f) => f.categoria).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  if (categorias.length < 2) {
    filtros.hidden = true;
    return;
  }
  filtros.hidden = false;
  filtros.innerHTML = ['', ...categorias]
    .map(
      (c) =>
        `<button class="filtro" type="button" aria-pressed="${c === (filtroActivo ?? '')}" data-cat="${escapar(c)}">${c ? escapar(c) : 'Todos'}</button>`,
    )
    .join('');
}

function pintarGaleria() {
  visibles = filtroActivo ? fotos.filter((f) => f.categoria === filtroActivo) : fotos;
  galeria.innerHTML = visibles
    .map((f, i) => {
      const dims = f.ancho && f.alto ? `width="${f.ancho}" height="${f.alto}"` : '';
      const alt = f.titulo || `Trabajo de Escudero Detail${f.categoria ? ` · ${f.categoria}` : ''}`;
      return `
        <button class="galeria__item" type="button" data-i="${i}" aria-label="Ampliar foto: ${escapar(alt)}">
          <img src="${escapar(f.miniatura)}" ${dims} alt="${escapar(alt)}" loading="lazy" decoding="async"
            ${f.respaldo ? `data-respaldo="${escapar(f.respaldo)}"` : ''} />
          ${f.titulo ? `<span class="galeria__pie">${escapar(f.titulo)}</span>` : ''}
        </button>`;
    })
    .join('');
}

// Si la URL principal de Drive falla, probar la de respaldo
document.addEventListener(
  'error',
  (e) => {
    const img = e.target;
    if (img.tagName === 'IMG' && img.dataset.respaldo && img.src !== img.dataset.respaldo) {
      img.src = img.dataset.respaldo;
    }
  },
  true,
);

/* ---------- Visor (lightbox) ---------- */
const lb = document.querySelector('[data-lightbox]');
let indice = 0;

function mostrarEnVisor(i) {
  indice = (i + visibles.length) % visibles.length;
  const f = visibles[indice];
  const img = lb.querySelector('[data-lb-img]');
  img.src = f.grande;
  img.alt = f.titulo || 'Trabajo de Escudero Detail';
  if (f.respaldo) img.dataset.respaldo = f.respaldo.replace('sz=w900', 'sz=w2000');
  lb.querySelector('[data-lb-pie]').textContent = f.titulo || f.categoria || '';
  lb.querySelector('[data-lb-contador]').textContent = `${indice + 1} / ${visibles.length}`;
  const variasFotos = visibles.length > 1;
  lb.querySelector('[data-lb-prev]').hidden = !variasFotos;
  lb.querySelector('[data-lb-next]').hidden = !variasFotos;
}

function iniciarVisor() {
  if (!lb || typeof lb.showModal !== 'function') return;
  galeria.addEventListener('click', (e) => {
    const item = e.target.closest('[data-i]');
    if (!item) return;
    mostrarEnVisor(Number(item.dataset.i));
    lb.showModal();
  });
  lb.querySelector('[data-lb-cerrar]').addEventListener('click', () => lb.close());
  lb.querySelector('[data-lb-prev]').addEventListener('click', () => mostrarEnVisor(indice - 1));
  lb.querySelector('[data-lb-next]').addEventListener('click', () => mostrarEnVisor(indice + 1));
  lb.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') mostrarEnVisor(indice - 1);
    if (e.key === 'ArrowRight') mostrarEnVisor(indice + 1);
  });
  lb.addEventListener('click', (e) => {
    if (e.target === lb || e.target.classList.contains('lightbox__figura')) lb.close();
  });
  // Deslizar en móvil
  let x0 = null;
  lb.addEventListener('pointerdown', (e) => (x0 = e.clientX));
  lb.addEventListener('pointerup', (e) => {
    if (x0 == null) return;
    const dx = e.clientX - x0;
    if (Math.abs(dx) > 60) mostrarEnVisor(indice + (dx < 0 ? 1 : -1));
    x0 = null;
  });
  lb.addEventListener('close', () => {
    // Devolver el foco a la foto que se abrió
    galeria.querySelector(`[data-i="${indice}"]`)?.focus({ preventScroll: true });
  });
}

/* ---------- Inicio ---------- */
async function iniciar() {
  pintarEsqueleto();
  try {
    fotos = await cargarFotos();
  } catch (err) {
    console.error('No se pudo cargar el portafolio:', err);
    pintarVacio('No hemos podido cargar las fotos ahora mismo. Inténtalo de nuevo más tarde.');
    return;
  }
  if (!fotos.length) {
    pintarVacio('Muy pronto, fotos de nuestros trabajos.');
    return;
  }
  pintarFiltros();
  pintarGaleria();
}

if (galeria) {
  filtros?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-cat]');
    if (!b) return;
    filtroActivo = b.dataset.cat || null;
    filtros.querySelectorAll('[data-cat]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    pintarGaleria();
  });
  iniciarVisor();
  iniciar();
}
