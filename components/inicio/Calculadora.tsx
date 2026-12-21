'use client';

import { useEffect, useRef, useState } from 'react';
import Flecha from '@/components/Flecha';
import { buscarCoches, conMedidas, normalizar, type CocheCalc } from '@/lib/catalogo';
import { EXTRAS, NIVELES_WEB, TALLAS, type NivelId, type TallaId, type Zona } from '@/lib/datos/precios';
import {
  NOMBRE_ZONA,
  calcularPresupuesto,
  formatoDecimal,
  formatoEuros,
  formatoRango,
  getNivel,
  precioExtra,
  precioZona,
  presupuestoSinTalla,
} from '@/lib/pricing';
import { usePresupuesto, type PresupuestoCalculado } from './Presupuesto';

/**
 * Calculadora de precio orientativo.
 * Coche → servicio → estado → extras → precio.
 *
 * Las medidas salen primero de la lista rápida (aproximadas, instantáneas).
 * Si la API de medidas está activa, se comprueban con las medidas oficiales
 * de cars-data.com y se puede buscar cualquier coche de su catálogo completo.
 *
 * Si el cliente no encuentra su coche, escribe el modelo y nosotros
 * calculamos la talla a mano: mientras, se muestra el precio de la talla más
 * pequeña a la más grande.
 */

type Fuente = 'comprobando' | 'oficial' | 'aprox' | null;

interface Seleccion {
  coche: CocheCalc | null;
  fuente: Fuente;
  /** Mensaje de la ficha cuando no hay coche (cargando, error…). */
  mensaje: React.ReactNode;
}

interface ResultadoRemoto {
  id: string;
  nombre: string;
  anios: string;
  carroceria: string;
}

interface MedidasApi {
  largo: number;
  ancho: number;
  alto: number;
  version?: string;
  nombre?: string;
}

const ZONAS: { id: Zona; desc: string }[] = [
  { id: 'interior', desc: 'Habitáculo, salpicadero, plásticos y cristales' },
  { id: 'exterior', desc: 'Carrocería, llantas, neumáticos y cristales' },
  { id: 'tapiceria', desc: 'Asientos, moquetas y alfombrillas' },
];

/** Mínimo de letras del modelo escrito a mano para darlo por bueno. */
const MIN_MODELO = 3;
const TALLA_MENOR = TALLAS[0].id;
const TALLA_MAYOR = TALLAS[TALLAS.length - 1].id;

const m = (mm: number) => formatoDecimal(mm / 1000);

function nombreServicio(zonas: Zona[]) {
  if (zonas.length === 3) return 'Limpieza integral';
  return zonas.map((z) => NOMBRE_ZONA[z]).join(' + ');
}

/* ------------------------------------------------------------------ */
/* API de medidas                                                      */
/* ------------------------------------------------------------------ */

class ErrorApi extends Error {
  codigo: string;
  constructor(codigo: string) {
    super(codigo);
    this.codigo = codigo;
  }
}

async function pedirApi<T>(ruta: string, ms = 60000): Promise<T> {
  const r = await fetch(ruta, { signal: AbortSignal.timeout(ms) });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorApi(datos.error || String(r.status));
  return datos as T;
}

interface Api {
  /** 'pendiente' (comprobando) · 'lista' · 'no' (sin token de Apify o sin respuesta). */
  estado: 'pendiente' | 'lista' | 'no';
  lista: React.RefObject<Promise<boolean>>;
}

/** Comprueba al cargar si las medidas oficiales están disponibles. */
function useApiMedidas(): Api {
  const [estado, setEstado] = useState<Api['estado']>('pendiente');
  const lista = useRef<Promise<boolean>>(Promise.resolve(false));
  useEffect(() => {
    let vivo = true;
    const p = pedirApi<{ medidas?: boolean }>('/api/salud', 20000)
      .then((d) => d.medidas === true)
      .catch(() => false);
    lista.current = p;
    p.then((ok) => vivo && setEstado(ok ? 'lista' : 'no'));
    return () => {
      vivo = false;
    };
  }, []);
  return { estado, lista };
}

const FuenteDatos = () => (
  <a href="https://cars-data.com" target="_blank" rel="noopener">
    Datos de cars-data.com
  </a>
);

const Cargando = ({ children }: { children: React.ReactNode }) => <span className="cargando-texto">{children}</span>;

/* ------------------------------------------------------------------ */
/* Opciones (tarjetas con radio o checkbox)                            */
/* ------------------------------------------------------------------ */

function Opcion({
  tipo,
  name,
  value,
  checked,
  onChange,
  titulo,
  desc,
  precio,
}: {
  tipo: 'radio' | 'checkbox';
  name: string;
  value: string;
  checked: boolean;
  onChange: (marcado: boolean) => void;
  titulo: React.ReactNode;
  desc?: React.ReactNode;
  precio?: React.ReactNode;
}) {
  return (
    <label className={`opcion opcion--${tipo}`}>
      <input type={tipo} name={name} value={value} checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="opcion__caja">
        <span className="opcion__fila">
          <span className="opcion__titulo">{titulo}</span>
          <span className="opcion__marca" aria-hidden="true"></span>
        </span>
        {desc && <span className="opcion__desc">{desc}</span>}
        {precio}
      </span>
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Buscador de modelos (combobox accesible)                            */
/* ------------------------------------------------------------------ */

type OpcionLista =
  | { tipo: 'local'; c: CocheCalc }
  | { tipo: 'ampliar' }
  | { tipo: 'remoto'; r: ResultadoRemoto }
  /** «No lo encuentro»: el cliente nos envía el modelo. */
  | { tipo: 'manual' };

const MANUAL: OpcionLista = { tipo: 'manual' };

function idOpcion(o: OpcionLista, i: number) {
  if (o.tipo === 'local') return `coche-op-${o.c.id}`;
  if (o.tipo === 'ampliar') return 'coche-op-ampliar';
  if (o.tipo === 'manual') return 'coche-op-manual';
  return `coche-op-r${i}`;
}

function Buscador({
  api,
  seleccion,
  setSeleccion,
  alNoEncontrar,
}: {
  api: Api;
  seleccion: Seleccion;
  setSeleccion: (s: Seleccion) => void;
  /** Pasa al modo «envíanos tu modelo», con lo que el cliente haya escrito. */
  alNoEncontrar: (modelo: string) => void;
}) {
  const [texto, setTexto] = useState('');
  const [abierta, setAbierta] = useState(false);
  const [opciones, setOpciones] = useState<OpcionLista[]>([]);
  const [activo, setActivo] = useState(-1);
  const [cabecera, setCabecera] = useState<React.ReactNode>(null);
  const [aviso, setAviso] = useState<React.ReactNode>(null);
  const turno = useRef(0); // descarta respuestas que llegan tarde
  const input = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLUListElement>(null);

  const visible = abierta && texto.trim() !== '';

  useEffect(() => {
    if (visible && activo >= 0) lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [visible, activo]);

  const puedeAmpliar = (q: string) => api.estado !== 'no' && normalizar(q).replace(/[^a-z0-9]/g, '').length >= 3;

  const buscarLocal = (q: string) => {
    const ops: OpcionLista[] = buscarCoches(q).map((c) => ({ tipo: 'local', c }));
    const hayLocales = ops.length > 0;
    const ampliar = puedeAmpliar(q);
    setCabecera(null);
    setAviso(hayLocales ? null : ampliar ? 'No está en nuestra lista rápida.' : 'No lo encontramos en nuestra lista.');
    if (ampliar) ops.push({ tipo: 'ampliar' });
    // Sin resultados, ofrece enviarnos el modelo (con resultados, queda el enlace de debajo)
    if (!hayLocales) ops.push(MANUAL);
    setOpciones(ops);
    setActivo(-1);
    return ops;
  };

  const buscarRemoto = async () => {
    const q = texto.trim();
    const mio = ++turno.current;
    setOpciones([]);
    setCabecera(null);
    setActivo(-1);
    setAviso(<Cargando>Buscando «{q}» en la base completa…</Cargando>);
    setAbierta(true);
    const ok = await api.lista.current;
    if (mio !== turno.current) return;
    const noDisponible = 'La búsqueda ampliada no está disponible ahora mismo.';
    if (!ok) {
      setAviso(noDisponible);
      setOpciones([MANUAL]);
    } else {
      try {
        const { resultados = [] } = await pedirApi<{ resultados?: ResultadoRemoto[] }>(
          `/api/coches/buscar?q=${encodeURIComponent(q)}`,
        );
        if (mio !== turno.current) return;
        setOpciones([...resultados.map((r): OpcionLista => ({ tipo: 'remoto', r })), MANUAL]);
        setCabecera(
          resultados.length ? (
            <>
              Base completa · <FuenteDatos />
            </>
          ) : null,
        );
        setAviso(resultados.length ? null : 'Tampoco aparece en la base completa.');
      } catch (e) {
        if (mio !== turno.current) return;
        setAviso(
          (e as ErrorApi).codigo === 'limite'
            ? 'Has hecho muchas búsquedas seguidas. Prueba dentro de un rato.'
            : noDisponible,
        );
        setOpciones([MANUAL]);
      }
    }
    if (document.activeElement === input.current) setAbierta(true);
  };

  /** Coche de la lista rápida: precio al momento y, después, medidas oficiales. */
  const elegirLocal = async (c: CocheCalc) => {
    const mio = ++turno.current;
    const sinApi = api.estado === 'no';
    setSeleccion({ coche: c, fuente: sinApi ? null : 'comprobando', mensaje: null });
    setTexto(`${c.nombre} (${c.anos})`);
    setAbierta(false);
    if (sinApi) return;

    const ok = await api.lista.current;
    if (mio !== turno.current) return;
    if (!ok) {
      setSeleccion({ coche: c, fuente: null, mensaje: null });
      return;
    }
    try {
      const [desde, hasta] = c.anos.split(/[–-]/).map((x) => parseInt(x, 10));
      const p = new URLSearchParams({ marca: c.marca, modelo: c.modelo });
      if (desde) p.set('desde', String(desde));
      if (hasta) p.set('hasta', String(hasta));
      const med = await pedirApi<MedidasApi>(`/api/coches/medidas?${p}`);
      if (mio !== turno.current) return;
      setSeleccion({ coche: conMedidas(c, med), fuente: 'oficial', mensaje: null });
    } catch {
      if (mio !== turno.current) return;
      setSeleccion({ coche: c, fuente: 'aprox', mensaje: null });
    }
  };

  /** Coche del catálogo completo: hay que esperar a sus medidas. */
  const elegirRemoto = async (r: ResultadoRemoto) => {
    const mio = ++turno.current;
    setTexto(r.anios ? `${r.nombre} (${r.anios})` : r.nombre);
    setAbierta(false);
    setSeleccion({ coche: null, fuente: null, mensaje: <Cargando>Cargando medidas…</Cargando> });
    try {
      const med = await pedirApi<MedidasApi>(`/api/coches/medidas/${encodeURIComponent(r.id)}`);
      if (mio !== turno.current) return;
      const base = { id: `cd-${r.id}`, marca: '', modelo: '', nombre: r.nombre, anos: r.anios };
      setSeleccion({ coche: conMedidas(base, med), fuente: 'oficial', mensaje: null });
    } catch (e) {
      if (mio !== turno.current) return;
      const sinMedidas = (e as ErrorApi).codigo === 'sin-medidas';
      const modelo = r.anios ? `${r.nombre} (${r.anios})` : r.nombre;
      setSeleccion({
        coche: null,
        fuente: null,
        mensaje: (
          <>
            {sinMedidas
              ? 'No tenemos las medidas de esta versión. '
              : 'No hemos podido cargar las medidas ahora mismo. '}
            <button className="enlace enlace--texto" type="button" onClick={() => alNoEncontrar(modelo)}>
              Envíanos el modelo
            </button>{' '}
            y calculamos nosotros la talla.
          </>
        ),
      });
    }
  };

  const elegir = (o: OpcionLista | undefined) => {
    if (!o) return;
    if (o.tipo === 'local') elegirLocal(o.c);
    else if (o.tipo === 'ampliar') buscarRemoto();
    else if (o.tipo === 'remoto') elegirRemoto(o.r);
    else {
      setAbierta(false);
      alNoEncontrar(texto.trim());
    }
  };

  const alEscribir = (valor: string) => {
    turno.current++;
    setTexto(valor);
    if (seleccion.coche || seleccion.mensaje) setSeleccion({ coche: null, fuente: null, mensaje: null });
    buscarLocal(valor);
    setAbierta(true);
  };

  const alPulsarTecla = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const ops = visible ? opciones : buscarLocal(texto);
      if (!ops.length) return;
      e.preventDefault();
      const d = e.key === 'ArrowDown' ? 1 : -1;
      const desde = visible ? activo : -1;
      setActivo((desde + d + ops.length) % ops.length);
      setAbierta(true);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (visible && opciones.length) elegir(opciones[Math.max(activo, 0)]);
    } else if (e.key === 'Escape') {
      setAbierta(false);
    }
  };

  const { coche, fuente, mensaje } = seleccion;

  return (
    <>
      <div className="buscador">
        <label className="sr-only" htmlFor="buscar-coche">
          Marca y modelo
        </label>
        <svg
          className="buscador__lupa"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          aria-hidden="true"
        >
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          ref={input}
          className="campo-input buscador__input"
          id="buscar-coche"
          type="text"
          placeholder="Escribe marca y modelo: Seat León, Golf, Qashqai…"
          autoComplete="off"
          spellCheck={false}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={visible}
          aria-controls="lista-coches"
          aria-activedescendant={visible && activo >= 0 && opciones[activo] ? idOpcion(opciones[activo], activo) : undefined}
          value={texto}
          onChange={(e) => alEscribir(e.target.value)}
          onFocus={() => {
            if (!coche && texto.trim() && !abierta) {
              buscarLocal(texto);
              setAbierta(true);
            }
          }}
          onKeyDown={alPulsarTecla}
          onBlur={() =>
            setTimeout(() => {
              if (document.activeElement !== input.current) setAbierta(false);
            }, 150)
          }
        />
        <ul
          ref={lista}
          className="buscador__lista"
          id="lista-coches"
          role="listbox"
          aria-label="Modelos"
          hidden={!visible}
          // No perder el foco del campo al pulsar una opción
          onMouseDown={(e) => {
            if (!(e.target as HTMLElement).closest('a')) e.preventDefault();
          }}
        >
          {cabecera && (
            <li className="buscador__cabecera" role="presentation">
              {cabecera}
            </li>
          )}
          {aviso && (
            <li className="buscador__vacio" role="presentation">
              {aviso}
            </li>
          )}
          {opciones.map((o, i) => (
            <li
              key={idOpcion(o, i)}
              id={idOpcion(o, i)}
              className={`buscador__opcion${o.tipo === 'ampliar' || o.tipo === 'manual' ? ' buscador__ampliar' : ''}`}
              role="option"
              aria-selected={i === activo}
              onClick={() => elegir(o)}
            >
              {o.tipo === 'local' && (
                <>
                  <span>
                    <b>{o.c.nombre}</b>
                  </span>
                  <small>
                    {o.c.anos} · Talla {o.c.talla.id}
                  </small>
                </>
              )}
              {o.tipo === 'ampliar' && (
                <>
                  <span>Buscar «{texto.trim()}» en la base completa</span>
                  <small>+100.000 versiones</small>
                </>
              )}
              {o.tipo === 'remoto' && (
                <>
                  <span>
                    <b>{o.r.nombre}</b>
                  </span>
                  <small>{[o.r.anios, o.r.carroceria].filter(Boolean).join(' · ')}</small>
                </>
              )}
              {o.tipo === 'manual' && (
                <>
                  <span>No lo encuentro: enviar «{texto.trim()}»</span>
                  <small>Calculamos nosotros la talla</small>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>

      <div className="coche-ficha" hidden={!coche && !mensaje} aria-live="polite">
        {coche ? (
          <>
            <div>
              <div className="coche-ficha__nombre">
                {coche.nombre} <span className="coche-ficha__anos">{coche.anos}</span>
              </div>
              <div className="coche-ficha__datos">
                {m(coche.largo)} × {m(coche.ancho)} × {m(coche.alto)} m · índice {formatoDecimal(coche.indice)}
              </div>
              {fuente === 'comprobando' && (
                <span className="coche-ficha__fuente">
                  <Cargando>Comprobando medidas oficiales…</Cargando>
                </span>
              )}
              {fuente === 'oficial' && (
                <span className="coche-ficha__fuente is-oficial">
                  Medidas oficiales · <FuenteDatos />
                </span>
              )}
              {fuente === 'aprox' && <span className="coche-ficha__fuente">Medidas aproximadas</span>}
            </div>
            <div className="coche-ficha__talla">
              <b>{coche.talla.id}</b>
              <span>{coche.talla.nombre}</span>
            </div>
          </>
        ) : (
          mensaje && <div className="coche-ficha__mensaje">{mensaje}</div>
        )}
      </div>

      <p className="nota-pequena">
        ¿No encuentras tu coche?{' '}
        <button className="enlace" type="button" onClick={() => alNoEncontrar(coche ? '' : texto.trim())}>
          Envíanos el modelo
        </button>
      </p>
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Calculadora                                                         */
/* ------------------------------------------------------------------ */

export default function Calculadora() {
  const { zonasPedidas, adjuntar } = usePresupuesto();
  const api = useApiMedidas();

  const [seleccion, setSeleccion] = useState<Seleccion>({ coche: null, fuente: null, mensaje: null });
  /** El cliente no encuentra su coche y nos escribe el modelo. */
  const [manual, setManual] = useState(false);
  const [modeloManual, setModeloManual] = useState('');
  const [nivelId, setNivelId] = useState<NivelId | null>(null);
  const [zonasMarcadas, setZonasMarcadas] = useState<Set<Zona>>(() => new Set(ZONAS.map((z) => z.id)));
  const [extrasMarcados, setExtrasMarcados] = useState<Set<string>>(() => new Set());

  const campoManual = useRef<HTMLInputElement>(null);
  const seccion = useRef<HTMLElement>(null);
  const resumen = useRef<HTMLElement>(null);
  const [enSeccion, setEnSeccion] = useState(false);
  const [resumenVisible, setResumenVisible] = useState(false);

  // Desde las tarjetas de servicios: preseleccionar zonas
  useEffect(() => {
    if (zonasPedidas) setZonasMarcadas(new Set(zonasPedidas.zonas));
  }, [zonasPedidas]);

  // Barra flotante en móvil: visible dentro de la calculadora si el resumen no se ve
  useEffect(() => {
    if (!seccion.current || !resumen.current || !('IntersectionObserver' in window)) return;
    const a = new IntersectionObserver(([e]) => setEnSeccion(e.isIntersecting), { rootMargin: '-30% 0px -30% 0px' });
    const b = new IntersectionObserver(([e]) => setResumenVisible(e.isIntersecting));
    a.observe(seccion.current);
    b.observe(resumen.current);
    return () => {
      a.disconnect();
      b.disconnect();
    };
  }, []);

  /** Pasa a «envíanos tu modelo», con lo que el cliente haya escrito en el buscador. */
  const pedirModelo = (modelo: string) => {
    setManual(true);
    if (modelo) setModeloManual(modelo);
    setTimeout(() => campoManual.current?.focus(), 0);
  };

  /* ---------- Talla y descripción del coche ---------- */
  const modeloEscrito = modeloManual.trim().replace(/\s+/g, ' ');
  const talla = manual ? null : (seleccion.coche?.talla ?? null);
  /** Con el modelo escrito a mano la talla está por confirmar. */
  const cocheListo = manual ? modeloEscrito.length >= MIN_MODELO : Boolean(talla);
  /** Tallas posibles del coche: la suya o, si está por confirmar, de la más pequeña a la más grande. */
  const tallasPosibles: TallaId[] = !cocheListo ? [] : talla ? [talla.id] : [TALLA_MENOR, TALLA_MAYOR];

  const descripcionCoche = () => {
    if (manual) {
      return {
        nombre: modeloEscrito,
        medidas: '',
        indice: '',
        origen: 'El cliente no encontró su coche en la calculadora: calcular la talla con sus medidas',
      };
    }
    const c = seleccion.coche;
    if (!c) return null;
    let origen = 'Modelo elegido en la calculadora';
    if (c.oficial) origen += ` · medidas oficiales de cars-data.com${c.oficial.version ? ` (${c.oficial.version})` : ''}`;
    else if (api.estado !== 'no') origen += ' · medidas aproximadas';
    return {
      nombre: c.anos ? `${c.nombre} (${c.anos})` : c.nombre,
      medidas: `${m(c.largo)} × ${m(c.ancho)} × ${m(c.alto)} m`,
      indice: formatoDecimal(c.indice),
      origen,
    };
  };

  /* ---------- Presupuesto ---------- */
  const zonas = ZONAS.map((z) => z.id).filter((z) => zonasMarcadas.has(z));
  const extras = EXTRAS.map((x) => x.id).filter((id) => extrasMarcados.has(id));
  const nivel = nivelId ? getNivel(nivelId) : undefined;

  const faltan: string[] = [];
  if (!cocheListo) faltan.push(manual ? 'escribir el modelo de tu coche' : 'elegir tu coche');
  if (!zonas.length) faltan.push('marcar al menos una zona');
  if (!nivelId) faltan.push('indicar el estado');

  let presupuesto: PresupuestoCalculado | null = null;
  if (cocheListo && nivelId && nivel && zonas.length) {
    const p = talla
      ? calcularPresupuesto({ tallaId: talla.id, nivelId, zonas, extras })
      : presupuestoSinTalla({ nivelId, zonas, extras });
    const coche = descripcionCoche();
    presupuesto = {
      coche: coche?.nombre || '',
      medidas: coche?.medidas || '',
      indice: coche?.indice || '',
      origenTalla: coche?.origen || '',
      talla: talla ? `${talla.id} · ${talla.nombre}` : 'Por confirmar',
      servicio: nombreServicio(zonas),
      zonas,
      nivel: nivel.nombre,
      extras: extras.map((id) => EXTRAS.find((x) => x.id === id)?.nombre ?? id),
      extrasPendientes: p.extrasPendientes,
      lineas: p.lineas,
      total: p.total,
      totalHasta: p.totalHasta,
      totalTexto:
        formatoRango(p.total, p.totalHasta) +
        (talla ? '' : ' según la talla, por confirmar') +
        (p.extrasPendientes.length ? ' + extras a consultar' : ''),
      requiereFotos: p.requiereFotos,
    };
  }
  const esRango = presupuesto?.totalHasta != null && presupuesto.totalHasta !== presupuesto.total;

  const reservar = () => {
    if (!presupuesto) return;
    adjuntar(presupuesto);
    document.getElementById('reservas')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const barraVisible = enSeccion && !resumenVisible && Boolean(presupuesto);

  /* ---------- Textos de precio en las tarjetas ---------- */
  /** Precio en la talla del coche, o rango de la más pequeña a la más grande. */
  const rango = (precio: (t: TallaId) => number) =>
    formatoRango(precio(tallasPosibles[0]), precio(tallasPosibles[tallasPosibles.length - 1]));
  const precioDeZona = (z: Zona) => {
    if (!tallasPosibles.length) return '';
    if (nivelId) return rango((t) => precioZona(z, nivelId, t));
    return `desde ${formatoEuros(Math.min(...NIVELES_WEB.map((n) => precioZona(z, n.id, tallasPosibles[0]))))}`;
  };
  const precioDeNivel = (n: NivelId) =>
    tallasPosibles.length && zonas.length ? rango((t) => zonas.reduce((s, z) => s + precioZona(z, n, t), 0)) : '';

  const alternar = <T,>(conjunto: Set<T>, valor: T, marcado: boolean) => {
    const nuevo = new Set(conjunto);
    if (marcado) nuevo.add(valor);
    else nuevo.delete(valor);
    return nuevo;
  };

  return (
    <section ref={seccion} className="seccion seccion--alt seccion--borde" id="calculadora" aria-labelledby="calc-titulo">
      <div className="container">
        <header className="cabecera-seccion revelar">
          <span className="eyebrow">Calculadora</span>
          <h2 className="titulo" id="calc-titulo">
            Calcula tu <em>precio</em>
          </h2>
          <p className="lead">
            Elige tu coche, el servicio y cómo está. Te damos un precio orientativo al momento; el precio final lo
            confirmamos al ver el coche en persona.
          </p>
        </header>

        <form className="calc" noValidate onSubmit={(e) => e.preventDefault()}>
          <div className="calc__pasos">
            {/* Paso 1: coche */}
            <fieldset className="paso">
              <legend className="sr-only">Paso 1: tu coche</legend>
              <div className="paso__cab" aria-hidden="true">
                <span className="paso__num">01</span>
                <h3 className="paso__titulo">Tu coche</h3>
              </div>

              <div hidden={manual}>
                <Buscador api={api} seleccion={seleccion} setSeleccion={setSeleccion} alNoEncontrar={pedirModelo} />
              </div>

              {/* No encuentra su coche: nos envía el modelo y calculamos la talla a mano */}
              <div className="coche-manual" hidden={!manual}>
                <div className="campo">
                  <label htmlFor="coche-manual">Marca, modelo y año de tu coche</label>
                  <input
                    ref={campoManual}
                    id="coche-manual"
                    type="text"
                    maxLength={120}
                    autoComplete="off"
                    placeholder="Ej.: Seat León ST 2019"
                    value={modeloManual}
                    onChange={(e) => setModeloManual(e.target.value)}
                  />
                </div>
                <p className="nota-pequena">
                  Con el modelo buscamos sus medidas, calculamos la talla y te confirmamos el precio al responder a tu
                  solicitud. Mientras, te mostramos el precio de la talla más pequeña a la más grande.
                </p>
                <p className="nota-pequena">
                  <button className="enlace" type="button" onClick={() => setManual(false)}>
                    Volver al buscador
                  </button>
                </p>
              </div>
            </fieldset>

            {/* Paso 2: servicio */}
            <fieldset className="paso">
              <legend className="sr-only">Paso 2: servicio</legend>
              <div className="paso__cab" aria-hidden="true">
                <span className="paso__num">02</span>
                <h3 className="paso__titulo">Servicio</h3>
              </div>
              <p className="paso__ayuda">Marca las zonas a limpiar. Las tres juntas son la limpieza integral.</p>
              <div className="opciones opciones--3">
                {ZONAS.map((z) => (
                  <Opcion
                    key={z.id}
                    tipo="checkbox"
                    name="zona"
                    value={z.id}
                    checked={zonasMarcadas.has(z.id)}
                    onChange={(marcado) => setZonasMarcadas((s) => alternar(s, z.id, marcado))}
                    titulo={NOMBRE_ZONA[z.id]}
                    desc={z.desc}
                    precio={<span className="opcion__precio">{precioDeZona(z.id)}</span>}
                  />
                ))}
              </div>
            </fieldset>

            {/* Paso 3: estado */}
            <fieldset className="paso">
              <legend className="sr-only">Paso 3: estado del coche</legend>
              <div className="paso__cab" aria-hidden="true">
                <span className="paso__num">03</span>
                <h3 className="paso__titulo">¿Cómo está tu coche?</h3>
              </div>
              <div className="opciones opciones--3">
                {NIVELES_WEB.map((n) => (
                  <Opcion
                    key={n.id}
                    tipo="radio"
                    name="nivel"
                    value={n.id}
                    checked={nivelId === n.id}
                    onChange={() => setNivelId(n.id)}
                    titulo={n.nombre}
                    desc={n.descripcion}
                    precio={<span className="opcion__precio">{precioDeNivel(n.id)}</span>}
                  />
                ))}
              </div>
              <div className="aviso" hidden={!nivel?.requiereFotos}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} aria-hidden="true">
                  <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                  <circle cx="12" cy="13" r="3.5" />
                </svg>
                <span>
                  El estado «Muy sucio» se presupuesta con fotos antes de ir. Tras recibir tu solicitud te pediremos
                  unas fotos del coche.
                </span>
              </div>
            </fieldset>

            {/* Paso 4: extras */}
            <fieldset className="paso">
              <legend className="sr-only">Paso 4: extras</legend>
              <div className="paso__cab" aria-hidden="true">
                <span className="paso__num">04</span>
                <h3 className="paso__titulo">
                  Extras <span style={{ color: 'var(--gris-5)', fontSize: '0.6em' }}>(opcional)</span>
                </h3>
              </div>
              <div className="opciones opciones--2">
                {EXTRAS.map((x) => {
                  const precio = precioExtra(x, tallasPosibles[0] ?? TALLA_MENOR);
                  const hasta = precioExtra(x, tallasPosibles[tallasPosibles.length - 1] ?? TALLA_MENOR);
                  return (
                    <Opcion
                      key={x.id}
                      tipo="checkbox"
                      name="extra"
                      value={x.id}
                      checked={extrasMarcados.has(x.id)}
                      onChange={(marcado) => setExtrasMarcados((s) => alternar(s, x.id, marcado))}
                      titulo={x.nombre}
                      desc={x.descripcion}
                      precio={
                        <span className={`opcion__precio${precio == null ? ' opcion__precio--pend' : ''}`}>
                          {precio == null ? 'Precio a consultar' : `+ ${formatoRango(precio, hasta ?? undefined)}`}
                        </span>
                      }
                    />
                  );
                })}
              </div>
            </fieldset>
          </div>

          {/* Resumen */}
          <aside ref={resumen} className="resumen" aria-labelledby="resumen-titulo">
            <span className="resumen__etiqueta" id="resumen-titulo">
              Precio orientativo
            </span>
            <div
              className={`resumen__precio${presupuesto ? '' : ' resumen__precio--vacio'}${esRango ? ' resumen__precio--rango' : ''}`}
              aria-live="polite"
            >
              {presupuesto ? (
                <>
                  {presupuesto.total.toLocaleString('es-ES')}
                  {esRango && `–${presupuesto.totalHasta?.toLocaleString('es-ES')}`}
                  <span className="moneda">€</span>
                </>
              ) : (
                '—'
              )}
            </div>
            <div className="resumen__sub">
              {presupuesto
                ? presupuesto.servicio +
                  (talla ? '' : ' · según la talla, por confirmar') +
                  (presupuesto.extrasPendientes.length ? ' · extras a consultar' : '')
                : 'Completa los pasos para ver tu precio'}
            </div>
            <ul className="resumen__lineas">
              {cocheListo && (
                <li className="is-meta">
                  <span>Coche</span>
                  <span>
                    {talla ? `${seleccion.coche?.nombre ?? ''} · Talla ${talla.id}` : `${modeloEscrito} · talla por confirmar`}
                  </span>
                </li>
              )}
              {nivel && (
                <li className="is-meta">
                  <span>Estado</span>
                  <span>{nivel.nombre}</span>
                </li>
              )}
              {presupuesto?.lineas.map((l) => (
                <li key={l.concepto}>
                  <span>{l.concepto}</span>
                  <span>{formatoRango(l.precio, l.hasta)}</span>
                </li>
              ))}
              {presupuesto?.extrasPendientes.map((nombre) => (
                <li key={nombre} className="is-pend">
                  <span>{nombre}</span>
                  <span>A consultar</span>
                </li>
              ))}
            </ul>
            <p className="resumen__disclaimer">
              Precio orientativo. El precio final se da cuando veamos el coche en persona, según el estado real de cada
              zona.
            </p>
            <button className="btn btn--oro btn--bloque" type="button" disabled={!presupuesto} onClick={reservar}>
              Reservar con estos datos
              <Flecha />
            </button>
            <p className="resumen__faltan">{faltan.length ? `Falta: ${faltan.join(', ')}.` : ''}</p>
          </aside>
        </form>
      </div>

      <div className={`calc-barra${barraVisible ? ' is-visible' : ''}`} aria-hidden={!barraVisible}>
        <div className="calc-barra__precio">
          <small>Precio orientativo</small>
          <span>{presupuesto ? formatoRango(presupuesto.total, presupuesto.totalHasta) : '—'}</span>
        </div>
        <button
          className="btn btn--oro"
          type="button"
          disabled={!presupuesto}
          tabIndex={barraVisible ? 0 : -1}
          onClick={reservar}
        >
          Reservar
        </button>
      </div>
    </section>
  );
}
