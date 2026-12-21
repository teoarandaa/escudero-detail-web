'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { CONFIG } from '@/lib/config';
import { enviarCorreo, ErrorEnvio } from '@/lib/mailer';
import { formatoRango } from '@/lib/pricing';
import { usePresupuesto, type PresupuestoCalculado } from './Presupuesto';

/**
 * Formulario de reservas: validación, presupuesto adjunto desde la
 * calculadora y envío del correo desde la propia web.
 */

type Campo = 'nombre' | 'telefono' | 'email' | 'vehiculo' | 'servicio' | 'direccion' | 'fecha' | 'franja' | 'mensaje' | 'web';
type Validable = Exclude<Campo, 'franja' | 'mensaje' | 'web'> | 'privacidad';

const VACIO: Record<Campo, string> = {
  nombre: '',
  telefono: '',
  email: '',
  vehiculo: '',
  servicio: '',
  direccion: '',
  fecha: '',
  franja: 'Indiferente',
  mensaje: '',
  web: '',
};

const SERVICIOS = [
  'Limpieza integral',
  'Interior',
  'Exterior',
  'Tapicería',
  'Interior + tapicería',
  'No lo sé, necesito consejo',
];

const MENSAJES: Record<Validable, string> = {
  nombre: 'Escribe tu nombre.',
  telefono: 'Escribe un teléfono válido.',
  email: 'Escribe un correo válido.',
  vehiculo: 'Indica la marca y el modelo.',
  servicio: 'Elige un servicio.',
  direccion: 'Indica dónde está el coche.',
  fecha: 'Elige una fecha a partir de mañana.',
  privacidad: 'Debes aceptar la política de privacidad.',
};

/** Orden en el que aparecen (para llevar el foco al primer error). */
const ORDEN: Validable[] = ['nombre', 'telefono', 'email', 'vehiculo', 'servicio', 'direccion', 'fecha', 'privacidad'];
const OBLIGATORIOS = new Set<Validable>(['nombre', 'telefono', 'email', 'vehiculo', 'servicio', 'direccion', 'privacidad']);

function manana() {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Devuelve el mensaje de error del campo, o '' si está bien. */
function validar(campo: Validable, valor: string | boolean): string {
  const v = typeof valor === 'string' ? valor.trim() : valor;
  let ok = true;
  if (OBLIGATORIOS.has(campo) && !v) ok = false;
  else if (typeof v === 'string' && v) {
    if (campo === 'email') ok = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v);
    else if (campo === 'telefono') ok = v.replace(/\D/g, '').length >= 9;
    else if (campo === 'nombre') ok = v.length >= 2;
    else if (campo === 'fecha') ok = v >= manana();
  }
  return ok ? '' : MENSAJES[campo];
}

function fechaLarga(iso: string) {
  if (!iso) return 'Sin preferencia';
  const d = new Date(`${iso}T12:00:00`);
  return d.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}

function construirCorreo(datos: Record<Campo, string>, p: PresupuestoCalculado | null) {
  const campos: Record<string, string> = {
    Nombre: datos.nombre,
    Teléfono: datos.telefono,
    Coche: datos.vehiculo,
    Servicio: p ? p.servicio : datos.servicio,
    'Dirección / localidad': datos.direccion,
    'Fecha preferida': fechaLarga(datos.fecha),
    'Franja horaria': datos.franja,
    Comentarios: datos.mensaje || '—',
  };
  if (p) {
    Object.assign(campos, {
      'Precio orientativo': p.totalTexto,
      Desglose: p.lineas.map((l) => `${l.concepto}: ${formatoRango(l.precio, l.hasta)}`).join(' · '),
      'Estado del coche': p.nivel + (p.requiereFotos ? ' (pedir fotos antes de ir)' : ''),
      Talla: p.talla,
      'Cómo se calculó la talla': p.origenTalla,
      ...(p.medidas ? { 'Medidas (L × A × H)': p.medidas } : {}),
      ...(p.indice ? { 'Índice de tamaño': p.indice } : {}),
      Extras: p.extras.length ? p.extras.join(', ') : 'Ninguno',
    });
  } else {
    campos['Precio orientativo'] = 'No usó la calculadora';
  }
  return {
    asunto: `Nueva solicitud de reserva · ${datos.nombre} · ${datos.vehiculo}`,
    nombre: datos.nombre,
    email: datos.email,
    campos,
  };
}

function MensajeError({ mensaje }: { mensaje?: string }) {
  return (
    <span className="campo__error" aria-live="polite">
      {mensaje}
    </span>
  );
}

/** Segundos tras los que se avisa de que el envío va lento. */
const AVISO_LENTO_MS = 8000;

/** Mensaje para el cliente según por qué falló el envío. */
function mensajeDeError(err: unknown): React.ReactNode {
  const email = CONFIG.negocio.email;
  const enlace = <a href={`mailto:${email}`}>{email}</a>;
  const motivo = err instanceof ErrorEnvio ? err.motivo : 'proveedor';
  if (motivo === 'activacion') {
    return <>Las reservas online aún no están activadas. Mientras tanto, escríbenos a {enlace}.</>;
  }
  if (motivo === 'limite') {
    return <>Hemos recibido varias solicitudes seguidas desde tu conexión. Si necesitas algo más, escríbenos a {enlace}.</>;
  }
  if (motivo === 'tiempo') {
    return (
      <>
        El servicio de correo no ha respondido a tiempo y no sabemos si tu solicitud ha llegado. Escríbenos a {enlace}{' '}
        para confirmarla o inténtalo de nuevo en unos minutos.
      </>
    );
  }
  return <>No hemos podido enviar tu solicitud. Inténtalo de nuevo en unos minutos o escríbenos a {enlace}.</>;
}

export default function Reservas() {
  const { adjunto, quitarAdjunto } = usePresupuesto();
  const p = adjunto?.presupuesto ?? null;

  const [valores, setValores] = useState(VACIO);
  const [privacidad, setPrivacidad] = useState(false);
  const [errores, setErrores] = useState<Partial<Record<Validable, string>>>({});
  const [aviso, setAviso] = useState<{ contenido: React.ReactNode; validacion: boolean } | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [lento, setLento] = useState(false);
  const [exito, setExito] = useState(false);
  const [minFecha, setMinFecha] = useState<string>();

  const form = useRef<HTMLFormElement>(null);
  const panelExito = useRef<HTMLDivElement>(null);
  const autocompletado = useRef(false);

  // La fecha mínima depende del día del navegador
  useEffect(() => setMinFecha(manana()), []);

  // Si el envío tarda, se avisa (el servicio de correo a veces va lento)
  useEffect(() => {
    if (!enviando) {
      setLento(false);
      return;
    }
    const t = setTimeout(() => setLento(true), AVISO_LENTO_MS);
    return () => clearTimeout(t);
  }, [enviando]);

  // Presupuesto que llega desde la calculadora
  useEffect(() => {
    if (!adjunto) return;
    const coche = adjunto.presupuesto.coche;
    if (coche) {
      setValores((v) => {
        if (v.vehiculo && !autocompletado.current) return v;
        autocompletado.current = true;
        return { ...v, vehiculo: coche };
      });
      setErrores((e) => ({ ...e, vehiculo: '' }));
    }
    const t = setTimeout(() => campo('nombre')?.focus({ preventScroll: true }), 600);
    return () => clearTimeout(t);
  }, [adjunto]);

  useEffect(() => {
    if (!exito) return;
    panelExito.current?.focus({ preventScroll: true });
    panelExito.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }, [exito]);

  const campo = (nombre: string) => form.current?.querySelector<HTMLElement>(`[name="${nombre}"]`);

  /** Campos que se comprueban (el servicio no, si viene de la calculadora). */
  const validables = () => ORDEN.filter((c) => !(c === 'servicio' && p));
  const valorDe = (c: Validable) => (c === 'privacidad' ? privacidad : valores[c]);

  const cambiar = (c: Campo, v: string) => {
    if (c === 'vehiculo') autocompletado.current = false;
    setValores((x) => ({ ...x, [c]: v }));
  };

  /** Comprueba un campo y quita el aviso general si ya no queda ningún error. */
  const comprobar = (c: Validable, valor: string | boolean) => {
    const nuevos = { ...errores, [c]: validar(c, valor) };
    setErrores(nuevos);
    if (aviso?.validacion && !validables().some((x) => nuevos[x])) setAviso(null);
  };

  const alSalir = (c: Validable) => () => {
    if (valorDe(c) || errores[c]) comprobar(c, valorDe(c));
  };

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault();
    setAviso(null);

    const nuevos: Partial<Record<Validable, string>> = {};
    for (const c of validables()) nuevos[c] = validar(c, valorDe(c));
    setErrores(nuevos);
    const primero = validables().find((c) => nuevos[c]);
    if (primero) {
      campo(primero)?.focus();
      setAviso({ contenido: 'Revisa los campos marcados.', validacion: true });
      return;
    }

    // Trampa para bots: si el campo oculto viene relleno, fingimos éxito
    if (valores.web) {
      setExito(true);
      return;
    }

    setEnviando(true);
    try {
      await enviarCorreo(construirCorreo(valores, p));
      setExito(true);
    } catch (err) {
      console.error('No se pudo enviar la solicitud:', err);
      if (err instanceof ErrorEnvio && err.motivo === 'activacion') {
        console.warn(
          `FormSubmit: falta activar el formulario. Pulsa "Activate Form" en el correo que ha llegado a ${CONFIG.correo.destino} (mira en spam).`,
        );
      }
      if (err instanceof ErrorEnvio && err.motivo === 'configuracion') {
        console.warn('Reservas: falta la variable RESEND_API_KEY en el servidor (Render → Environment).');
      }
      setAviso({ contenido: mensajeDeError(err), validacion: false });
    } finally {
      setEnviando(false);
    }
  };

  const reiniciar = () => {
    setValores(VACIO);
    setPrivacidad(false);
    setErrores({});
    setAviso(null);
    autocompletado.current = false;
    quitarAdjunto();
    setExito(false);
    setTimeout(() => campo('nombre')?.focus(), 0);
  };

  const estado =
    aviso?.contenido ?? (enviando && lento ? 'El envío está tardando más de lo normal. No cierres la página…' : null);

  const claseCampo = (c: Validable, extra = '') => `campo${extra}${errores[c] ? ' is-error' : ''}`;
  const invalido = (c: Validable) => (errores[c] === undefined ? undefined : Boolean(errores[c]));

  const texto = (c: Exclude<Validable, 'privacidad' | 'servicio'>, etiqueta: React.ReactNode, props: React.ComponentProps<'input'>, extra = '') => (
    <div className={claseCampo(c, extra)}>
      <label htmlFor={`r-${c}`}>{etiqueta}</label>
      <input
        id={`r-${c}`}
        name={c}
        value={valores[c]}
        onChange={(e) => cambiar(c, e.target.value)}
        onBlur={alSalir(c)}
        aria-invalid={invalido(c)}
        {...props}
      />
      <MensajeError mensaje={errores[c]} />
    </div>
  );

  const filasAdjunto: [string, string][] = p
    ? ([
        ['Coche', p.coche || `Talla ${p.talla}`],
        p.coche ? ['Talla', p.talla] : null,
        ['Servicio', p.servicio],
        ['Estado', p.nivel],
        p.extras.length ? ['Extras', p.extras.join(', ')] : null,
      ].filter(Boolean) as [string, string][])
    : [];

  return (
    <section className="seccion seccion--borde" id="reservas" aria-labelledby="reservas-titulo">
      <div className="container reserva">
        <div className="reserva__info revelar">
          <span className="eyebrow">Reservas</span>
          <h2 className="titulo" id="reservas-titulo">
            Reserva tu <em>cita</em>
          </h2>
          <p className="lead">
            Envíanos tu solicitud desde aquí mismo. Te responderemos por correo para confirmar el día, la hora y el
            precio final.
          </p>
          <ol className="pasos-reserva">
            <li>
              <b>Envía tu solicitud</b>
              <span>Con tus datos y, si quieres, el presupuesto de la calculadora.</span>
            </li>
            <li>
              <b>Te confirmamos</b>
              <span>Respondemos con la fecha disponible y cualquier duda sobre tu coche.</span>
            </li>
            <li>
              <b>Dejamos tu coche impecable</b>
              <span>Revisamos el coche en persona y cerramos el precio final.</span>
            </li>
          </ol>
          <div className="contacto-directo">
            <small>¿Prefieres escribirnos?</small>
            <a href={`mailto:${CONFIG.negocio.email}`}>{CONFIG.negocio.email}</a>
          </div>
        </div>

        <div className="revelar" style={{ '--delay': '0.1s' } as React.CSSProperties}>
          <form ref={form} className="formulario" noValidate onSubmit={enviar} hidden={exito}>
            <div className="presupuesto-adjunto" hidden={!p}>
              <div className="presupuesto-adjunto__cab">
                <span className="presupuesto-adjunto__titulo">Presupuesto de la calculadora</span>
                <button className="presupuesto-adjunto__quitar" type="button" onClick={quitarAdjunto}>
                  Quitar
                </button>
              </div>
              <dl>
                {filasAdjunto.map(([k, v]) => (
                  <Fragment key={k}>
                    <dt>{k}</dt>
                    <dd>{v}</dd>
                  </Fragment>
                ))}
                {p && (
                  <>
                    <dt>Precio</dt>
                    <dd className="total">{p.totalTexto}</dd>
                  </>
                )}
              </dl>
            </div>

            <div className="form-grid">
              {texto('nombre', 'Nombre', { type: 'text', autoComplete: 'name', required: true })}
              {texto('telefono', 'Teléfono', { type: 'tel', autoComplete: 'tel', inputMode: 'tel', required: true })}
              {texto('email', 'Correo electrónico', { type: 'email', autoComplete: 'email', required: true }, ' campo--full')}
              {texto(
                'vehiculo',
                'Coche (marca y modelo)',
                { type: 'text', placeholder: 'Ej.: Seat León', required: true },
                p ? ' campo--full' : '',
              )}
              <div className={claseCampo('servicio')} hidden={Boolean(p)}>
                <label htmlFor="r-servicio">Servicio</label>
                <select
                  id="r-servicio"
                  name="servicio"
                  required={!p}
                  value={valores.servicio}
                  onChange={(e) => cambiar('servicio', e.target.value)}
                  onBlur={alSalir('servicio')}
                  aria-invalid={invalido('servicio')}
                >
                  <option value="">Elige un servicio</option>
                  {SERVICIOS.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
                <MensajeError mensaje={errores.servicio} />
              </div>
              {texto(
                'direccion',
                'Dirección o localidad del servicio',
                { type: 'text', autoComplete: 'street-address', required: true },
                ' campo--full',
              )}
              {texto(
                'fecha',
                <>
                  Fecha preferida <span className="opcional">(opcional)</span>
                </>,
                { type: 'date', min: minFecha },
              )}
              <div className="campo">
                <label htmlFor="r-franja">Franja horaria</label>
                <select id="r-franja" name="franja" value={valores.franja} onChange={(e) => cambiar('franja', e.target.value)}>
                  <option>Indiferente</option>
                  <option>Mañana</option>
                  <option>Tarde</option>
                </select>
              </div>
              <div className="campo campo--full">
                <label htmlFor="r-mensaje">
                  Comentarios <span className="opcional">(opcional)</span>
                </label>
                <textarea
                  id="r-mensaje"
                  name="mensaje"
                  placeholder="Cualquier detalle que debamos saber: manchas, olores, mascotas…"
                  value={valores.mensaje}
                  onChange={(e) => cambiar('mensaje', e.target.value)}
                />
              </div>
              <div className="hp" aria-hidden="true">
                <label htmlFor="r-web">No rellenar</label>
                <input
                  id="r-web"
                  name="web"
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  value={valores.web}
                  onChange={(e) => cambiar('web', e.target.value)}
                />
              </div>
              <div className={claseCampo('privacidad', ' campo--full')}>
                <label className="check">
                  <input
                    type="checkbox"
                    name="privacidad"
                    required
                    checked={privacidad}
                    onChange={(e) => {
                      setPrivacidad(e.target.checked);
                      comprobar('privacidad', e.target.checked);
                    }}
                  />
                  <span>
                    He leído y acepto la{' '}
                    <Link href="/privacidad" target="_blank" rel="noopener">
                      política de privacidad
                    </Link>
                    .
                  </span>
                </label>
                <MensajeError mensaje={errores.privacidad} />
              </div>
            </div>

            <div className="form-pie">
              <div className={`form-estado${aviso ? ' form-estado--error' : ''}`} hidden={!estado} role="status">
                {estado}
              </div>
              <button
                className={`btn btn--oro btn--bloque${enviando ? ' is-cargando' : ''}`}
                type="submit"
                disabled={enviando}
              >
                <span className="spinner" aria-hidden="true"></span>
                <span>{enviando ? 'Enviando…' : 'Enviar solicitud'}</span>
              </button>
            </div>
          </form>

          <div ref={panelExito} className="exito" hidden={!exito} tabIndex={-1}>
            <svg className="exito__icono" viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth={1.2} aria-hidden="true">
              <circle cx="32" cy="32" r="30" />
              <path d="m20 33 8 8 16-18" />
            </svg>
            <h3>Solicitud enviada</h3>
            <p>Gracias. Hemos recibido tu solicitud y te responderemos por correo lo antes posible para confirmar la cita.</p>
            <button className="btn btn--linea" type="button" onClick={reiniciar}>
              Enviar otra solicitud
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
