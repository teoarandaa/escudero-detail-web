/**
 * Comportamiento común a todas las páginas: cabecera, menú móvil,
 * animaciones de entrada, datos de contacto desde config.js.
 */
import { CONFIG } from './config.js';

const header = document.querySelector('[data-header]');
const menuBtn = document.querySelector('[data-menu-btn]');
const nav = document.querySelector('[data-nav]');

/* ---------- Cabecera sólida al hacer scroll ---------- */
function actualizarCabecera() {
  header?.classList.toggle('is-solid', window.scrollY > 40);
}
actualizarCabecera();
window.addEventListener('scroll', actualizarCabecera, { passive: true });

/* ---------- Menú móvil ---------- */
function cerrarMenu() {
  menuBtn?.setAttribute('aria-expanded', 'false');
  menuBtn?.setAttribute('aria-label', 'Abrir menú');
  nav?.classList.remove('is-abierto');
  document.body.classList.remove('menu-abierto');
}

menuBtn?.addEventListener('click', () => {
  const abrir = menuBtn.getAttribute('aria-expanded') !== 'true';
  menuBtn.setAttribute('aria-expanded', String(abrir));
  menuBtn.setAttribute('aria-label', abrir ? 'Cerrar menú' : 'Abrir menú');
  nav?.classList.toggle('is-abierto', abrir);
  document.body.classList.toggle('menu-abierto', abrir);
});

nav?.addEventListener('click', (e) => {
  if (e.target.closest('a')) cerrarMenu();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && nav?.classList.contains('is-abierto')) {
    cerrarMenu();
    menuBtn?.focus();
  }
});

/* ---------- Animaciones de entrada ---------- */
const revelables = document.querySelectorAll('.revelar');
if ('IntersectionObserver' in window) {
  const io = new IntersectionObserver(
    (entradas) => {
      for (const e of entradas) {
        if (e.isIntersecting) {
          e.target.classList.add('is-visible');
          io.unobserve(e.target);
        }
      }
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.08 },
  );
  revelables.forEach((el) => io.observe(el));
} else {
  revelables.forEach((el) => el.classList.add('is-visible'));
}

/* ---------- Enlace activo según la sección visible ---------- */
const enlacesSeccion = document.querySelectorAll('[data-seccion]');
if (enlacesSeccion.length && 'IntersectionObserver' in window) {
  const mapa = new Map([...enlacesSeccion].map((a) => [a.dataset.seccion, a]));
  const ioSecciones = new IntersectionObserver(
    (entradas) => {
      for (const e of entradas) {
        if (e.isIntersecting) {
          enlacesSeccion.forEach((a) => a.classList.remove('is-activo'));
          mapa.get(e.target.id)?.classList.add('is-activo');
        }
      }
    },
    { rootMargin: '-45% 0px -50% 0px' },
  );
  mapa.forEach((_, id) => {
    const s = document.getElementById(id);
    if (s) ioSecciones.observe(s);
  });
}

/* ---------- Datos de contacto desde la configuración ---------- */
const { email, telefono, instagram, zona } = CONFIG.negocio;

document.querySelectorAll('[data-config-email]').forEach((a) => {
  a.href = `mailto:${email}`;
  a.textContent = email;
});

const listaContacto = document.querySelector('[data-footer-contacto]');
if (listaContacto) {
  const extra = [];
  if (telefono) extra.push(`<li><a href="tel:${telefono.replace(/\s+/g, '')}">${telefono}</a></li>`);
  if (instagram) extra.push(`<li><a href="${instagram}" target="_blank" rel="noopener">Instagram</a></li>`);
  if (zona) extra.push(`<li>${zona}</li>`);
  listaContacto.insertAdjacentHTML('beforeend', extra.join(''));
}

document.querySelectorAll('[data-anio]').forEach((el) => {
  el.textContent = String(new Date().getFullYear());
});

/* ---------- Imagen de portada (opcional) ---------- */
const fondo = document.querySelector('[data-hero-fondo]');
if (fondo && CONFIG.imagenPortada) {
  const img = new Image();
  img.onload = () => {
    fondo.style.backgroundImage = `url("${CONFIG.imagenPortada}")`;
    fondo.classList.add('is-cargado');
  };
  img.src = CONFIG.imagenPortada;
}

/* ---------- Foto de "Quiénes somos" (opcional) ---------- */
const visualNosotros = document.querySelector('[data-imagen-nosotros]');
if (visualNosotros && CONFIG.imagenNosotros) {
  const img = new Image();
  img.alt = `Equipo de ${CONFIG.negocio.nombre}`;
  img.loading = 'lazy';
  img.onload = () => visualNosotros.replaceChildren(img);
  img.src = CONFIG.imagenNosotros;
}
