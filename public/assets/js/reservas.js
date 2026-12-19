/**
 * Formulario de reservas: validación, presupuesto adjunto desde la
 * calculadora y envío del correo desde la propia web.
 */
import { CONFIG } from './config.js';
import { enviarCorreo } from './mailer.js';

const form = document.querySelector('[data-reserva]');

const escapar = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

let presupuesto = null;

/* ---------- Presupuesto adjunto ---------- */
function mostrarPresupuesto(p) {
  presupuesto = p;
  const adjunto = form.querySelector('[data-adjunto]');
  const campoServicio = form.querySelector('[data-campo-servicio]');
  const selectServicio = campoServicio.querySelector('select');

  const campoVehiculo = form.querySelector('[name="vehiculo"]').closest('.campo');
  campoVehiculo.classList.toggle('campo--full', Boolean(p));

  if (!p) {
    adjunto.hidden = true;
    campoServicio.hidden = false;
    selectServicio.required = true;
    return;
  }

  const filas = [
    ['Coche', p.coche || `Talla ${p.talla}`],
    p.coche ? ['Talla', p.talla] : null,
    ['Servicio', p.servicio],
    ['Estado', p.nivel],
    p.extras.length ? ['Extras', p.extras.join(', ')] : null,
  ].filter(Boolean);

  form.querySelector('[data-adjunto-datos]').innerHTML =
    filas.map(([k, v]) => `<dt>${k}</dt><dd>${escapar(v)}</dd>`).join('') +
    `<dt>Precio</dt><dd class="total">${escapar(p.totalTexto)}</dd>`;
  adjunto.hidden = false;

  // El servicio ya viene de la calculadora
  campoServicio.hidden = true;
  selectServicio.required = false;

  const vehiculo = form.querySelector('[name="vehiculo"]');
  if (p.coche && (!vehiculo.value || vehiculo.dataset.autocompletado === 'true')) {
    vehiculo.value = p.coche;
    vehiculo.dataset.autocompletado = 'true';
  }
}

/* ---------- Validación ---------- */
const MENSAJES = {
  nombre: 'Escribe tu nombre.',
  telefono: 'Escribe un teléfono válido.',
  email: 'Escribe un correo válido.',
  vehiculo: 'Indica la marca y el modelo.',
  servicio: 'Elige un servicio.',
  direccion: 'Indica dónde está el coche.',
  fecha: 'Elige una fecha a partir de mañana.',
  privacidad: 'Debes aceptar la política de privacidad.',
};

function manana() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function validarCampo(input) {
  const v = input.type === 'checkbox' ? input.checked : input.value.trim();
  let ok = true;
  if (input.required && !v) ok = false;
  else if (input.name === 'email' && v) ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
  else if (input.name === 'telefono' && v) ok = v.replace(/\D/g, '').length >= 9;
  else if (input.name === 'nombre' && v) ok = v.length >= 2;
  else if (input.name === 'fecha' && v) ok = v >= manana();

  const campo = input.closest('.campo');
  campo?.classList.toggle('is-error', !ok);
  const error = campo?.querySelector('.campo__error');
  if (error) error.textContent = ok ? '' : MENSAJES[input.name] || 'Revisa este campo.';
  if (input.type !== 'checkbox') input.setAttribute('aria-invalid', String(!ok));
  return ok;
}

function camposValidables() {
  return [...form.querySelectorAll('input[name], select[name], textarea[name]')].filter(
    (el) => el.name !== 'web' && !el.closest('[hidden]'),
  );
}

/* ---------- Envío ---------- */
function fechaLarga(iso) {
  if (!iso) return 'Sin preferencia';
  const d = new Date(`${iso}T12:00:00`);
  return d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function construirCorreo(datos) {
  const coche = datos.vehiculo;
  const campos = {
    Nombre: datos.nombre,
    Teléfono: datos.telefono,
    Coche: coche,
    Servicio: presupuesto ? presupuesto.servicio : datos.servicio,
    'Dirección / localidad': datos.direccion,
    'Fecha preferida': fechaLarga(datos.fecha),
    'Franja horaria': datos.franja,
    Comentarios: datos.mensaje || '—',
  };
  if (presupuesto) {
    Object.assign(campos, {
      'Precio orientativo': presupuesto.totalTexto,
      'Desglose': presupuesto.lineas.map((l) => `${l.concepto}: ${l.precio} €`).join(' · '),
      'Estado del coche': presupuesto.nivel + (presupuesto.requiereFotos ? ' (pedir fotos antes de ir)' : ''),
      Talla: presupuesto.talla,
      'Cómo se calculó la talla': presupuesto.origenTalla,
      ...(presupuesto.medidas ? { 'Medidas (L × A × H)': presupuesto.medidas } : {}),
      ...(presupuesto.indice ? { 'Índice de tamaño': presupuesto.indice } : {}),
      Extras: presupuesto.extras.length ? presupuesto.extras.join(', ') : 'Ninguno',
    });
  } else {
    campos['Precio orientativo'] = 'No usó la calculadora';
  }
  return {
    asunto: `Nueva solicitud de reserva · ${datos.nombre} · ${coche}`,
    nombre: datos.nombre,
    email: datos.email,
    campos,
  };
}

function estadoMensaje(tipo, html) {
  const el = form.querySelector('[data-estado]');
  el.hidden = !tipo;
  el.className = `form-estado${tipo ? ` form-estado--${tipo}` : ''}`;
  el.innerHTML = html || '';
}

function cargando(si) {
  const btn = form.querySelector('[data-enviar]');
  btn.disabled = si;
  btn.classList.toggle('is-cargando', si);
  form.querySelector('[data-enviar-texto]').textContent = si ? 'Enviando…' : 'Enviar solicitud';
}

function mostrarExito() {
  const exito = document.querySelector('[data-exito]');
  form.hidden = true;
  exito.hidden = false;
  exito.focus({ preventScroll: true });
  exito.scrollIntoView({ behavior: 'smooth', block: 'center' });
}

async function enviar(e) {
  e.preventDefault();
  estadoMensaje(null);

  const campos = camposValidables();
  const validos = campos.map(validarCampo);
  if (validos.includes(false)) {
    const primero = campos[validos.indexOf(false)];
    primero.focus();
    estadoMensaje('error', 'Revisa los campos marcados.');
    form.querySelector('[data-estado]').dataset.validacion = 'true';
    return;
  }

  const datos = Object.fromEntries(new FormData(form).entries());

  // Trampa para bots: si el campo oculto viene relleno, fingimos éxito
  if (datos.web) {
    mostrarExito();
    return;
  }

  cargando(true);
  try {
    await enviarCorreo(construirCorreo(datos));
    mostrarExito();
  } catch (err) {
    console.error('No se pudo enviar la solicitud:', err);
    const email = CONFIG.negocio.email;
    estadoMensaje(
      'error',
      `No hemos podido enviar tu solicitud. Inténtalo de nuevo en unos minutos o escríbenos a <a href="mailto:${email}">${email}</a>.`,
    );
  } finally {
    cargando(false);
  }
}

function reiniciar() {
  form.reset();
  form.querySelectorAll('.campo').forEach((c) => c.classList.remove('is-error'));
  form.querySelectorAll('.campo__error').forEach((c) => (c.textContent = ''));
  form.querySelector('[name="vehiculo"]').dataset.autocompletado = '';
  mostrarPresupuesto(null);
  estadoMensaje(null);
  document.querySelector('[data-exito]').hidden = true;
  form.hidden = false;
  form.querySelector('[name="nombre"]').focus();
}

if (form) {
  form.querySelector('[name="fecha"]').min = manana();

  form.addEventListener('submit', enviar);
  // Al corregir los campos, quitar el aviso general de "Revisa los campos"
  const limpiarAvisoSiTodoBien = () => {
    const estado = form.querySelector('[data-estado]');
    if (estado.dataset.validacion === 'true' && !form.querySelector('.campo.is-error')) {
      estadoMensaje(null);
      estado.dataset.validacion = '';
    }
  };
  form.addEventListener('focusout', (e) => {
    const el = e.target;
    if (el.name && el.name !== 'web' && (el.value || el.closest('.campo')?.classList.contains('is-error'))) {
      validarCampo(el);
      limpiarAvisoSiTodoBien();
    }
  });
  form.addEventListener('change', (e) => {
    if (e.target.type === 'checkbox' && e.target.name === 'privacidad') {
      validarCampo(e.target);
      limpiarAvisoSiTodoBien();
    }
  });
  form.querySelector('[name="vehiculo"]').addEventListener('input', (e) => {
    e.target.dataset.autocompletado = '';
  });

  form.querySelector('[data-quitar-adjunto]').addEventListener('click', () => mostrarPresupuesto(null));
  document.querySelector('[data-nueva]')?.addEventListener('click', reiniciar);

  document.addEventListener('presupuesto:reservar', (e) => {
    mostrarPresupuesto(e.detail);
    setTimeout(() => form.querySelector('[name="nombre"]').focus({ preventScroll: true }), 600);
  });
}
