'use client';

import { useEffect, useRef, useState } from 'react';
import Flecha from '@/components/Flecha';
import { buscarCoches, conMedidas, normalizar, type CocheCalc } from '@/lib/catalogo';
import { EXTRAS, NIVELES, TALLAS, type NivelId, type TallaId, type Zona } from '@/lib/datos/precios';
import {
  NOMBRE_ZONA,
  calcularPresupuesto,
  formatoDecimal,
  formatoEuros,
  getNivel,
  getTalla,
  indiceTamano,
  precioExtra,
  precioZona,
  tallaPorIndice,
} from '@/lib/pricing';
import { usePresupuesto, type PresupuestoCalculado } from './Presupuesto';

/**
 * Calculadora de precio orientativo.
 * Coche (modelo / tamaño / medidas) → servicio → estado → extras → precio.
 *
 * Las medidas salen primero de la lista rápida (aproximadas, instantáneas).
 * Si la API de medidas está activa, se comprueban con las medidas oficiales
 * de cars-data.com y se puede buscar cualquier coche de su catálogo completo.
 */

type Modo = 'modelo' | 'talla' | 'medidas';
type Fuente = 'comprobando' | 'oficial' | 'aprox' | null;
type Dimension = 'largo' | 'ancho' | 'alto';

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

const MODOS: [Modo, string][] = [
  ['modelo', 'Buscar modelo'],
  ['talla', 'Elegir tamaño'],
  ['medidas', 'Medidas'],
];

const RANGOS: Record<Dimension, [number, number]> = { largo: [2, 7.5], ancho: [1.2, 2.6], alto: [1, 3.3] };
const PISTAS: Record<Dimension, string> = { largo: '4,28', ancho: '1,79', alto: '1,46' };

const m = (mm: number) => formatoDecimal(mm / 1000);

/** Medida escrita por el cliente → metros (admite milímetros), o null. */
function leerMedida(valor: string, dim: Dimension) {
  const v = parseFloat(valor.replace(',', '.').trim());
  if (!Number.isFinite(v)) return null;
  const metros = v > 100 ? v / 1000 : v;
  const [min, max] = RANGOS[dim];
  return metros >= min && metros <= max ? metros : null;
}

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

type OpcionLista = { tipo: 'local'; c: CocheCalc } | { tipo: 'ampliar' } | { tipo: 'remoto'; r: ResultadoRemoto };

const NO_DISPONIBLE = (
  <>
    La búsqueda ampliada no está disponible ahora mismo. <b>Elige el tamaño</b> o escribe las medidas.
  </>
);

function idOpcion(o: OpcionLista, i: number) {
  if (o.tipo === 'local') return `coche-op-${o.c.id}`;
  if (o.tipo === 'ampliar') return 'coche-op-ampliar';
  return `coche-op-r${i}`;
}

function Buscador({
  api,
  seleccion,
  setSeleccion,
}: {
  api: Api;
  seleccion: Seleccion;
  setSeleccion: (s: Seleccion) => void;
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
    const ampliar = puedeAmpliar(q);
    setCabecera(null);
    setAviso(
      ops.length ? null : ampliar ? (
        'No está en nuestra lista rápida.'
      ) : (
        <>
          No lo encontramos. Prueba con otro nombre o <b>elige el tamaño</b>.
        </>
      ),
    );
    if (ampliar) ops.push({ tipo: 'ampliar' });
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
    if (!ok) {
      setAviso(NO_DISPONIBLE);
    } else {
      try {
        const { resultados = [] } = await pedirApi<{ resultados?: ResultadoRemoto[] }>(
          `/api/coches/buscar?q=${encodeURIComponent(q)}`,
        );
        if (mio !== turno.current) return;
        setOpciones(resultados.map((r) => ({ tipo: 'remoto', r })));
        setCabecera(
          resultados.length ? (
            <>
              Base completa · <FuenteDatos />
            </>
          ) : null,
        );
        setAviso(
          resultados.length ? null : (
            <>
              Tampoco aparece en la base completa. <b>Elige el tamaño</b> o escribe las medidas.
            </>
          ),
        );
      } catch (e) {
        if (mio !== turno.current) return;
        setAviso(
          (e as ErrorApi).codigo === 'limite' ? (
            <>
              Has hecho muchas búsquedas seguidas. Prueba dentro de un rato o <b>elige el tamaño</b>.
            </>
          ) : (
            NO_DISPONIBLE
          ),
        );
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
      setSeleccion({
        coche: null,
        fuente: null,
        mensaje: (
          <>
            {sinMedidas
              ? 'No tenemos las medidas de esta versión. '
              : 'No hemos podido cargar las medidas ahora mismo. '}
            <b>Elige el tamaño</b> o escribe las medidas.
          </>
        ),
      });
    }
  };

  const elegir = (o: OpcionLista | undefined) => {
    if (!o) return;
    if (o.tipo === 'local') elegirLocal(o.c);
    else if (o.tipo === 'ampliar') buscarRemoto();
    else elegirRemoto(o.r);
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
              className={`buscador__opcion${o.tipo === 'ampliar' ? ' buscador__ampliar' : ''}`}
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
    </>
  );
}

/* ------------------------------------------------------------------ */
/* Calculadora                                                         */
/* ------------------------------------------------------------------ */

export default function Calculadora() {
  const { zonasPedidas, adjuntar } = usePresupuesto();
  const api = useApiMedidas();

  const [modo, setModo] = useState<Modo>('modelo');
  const [seleccion, setSeleccion] = useState<Seleccion>({ coche: null, fuente: null, mensaje: null });
  const [tallaElegida, setTallaElegida] = useState<TallaId | null>(null);
  const [medidasTexto, setMedidasTexto] = useState<Record<Dimension, string>>({ largo: '', ancho: '', alto: '' });
  const [nivelId, setNivelId] = useState<NivelId | null>(null);
  const [zonasMarcadas, setZonasMarcadas] = useState<Set<Zona>>(() => new Set(ZONAS.map((z) => z.id)));
  const [extrasMarcados, setExtrasMarcados] = useState<Set<string>>(() => new Set());

  const pestanas = useRef<Partial<Record<Modo, HTMLButtonElement | null>>>({});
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

  const cambiarModo = (nuevo: Modo, foco = false) => {
    setModo(nuevo);
    if (foco) pestanas.current[nuevo]?.focus();
  };

  /* ---------- Medidas manuales ---------- */
  const valores = {
    largo: leerMedida(medidasTexto.largo, 'largo'),
    ancho: leerMedida(medidasTexto.ancho, 'ancho'),
    alto: leerMedida(medidasTexto.alto, 'alto'),
  };
  const medidas =
    valores.largo != null && valores.ancho != null && valores.alto != null
      ? (() => {
          const indice = indiceTamano(valores.largo, valores.ancho, valores.alto);
          return { largo: valores.largo, ancho: valores.ancho, alto: valores.alto, indice, talla: tallaPorIndice(indice) };
        })()
      : null;

  /* ---------- Talla y descripción del coche según el modo ---------- */
  const talla =
    modo === 'modelo'
      ? (seleccion.coche?.talla ?? null)
      : modo === 'talla'
        ? ((tallaElegida && getTalla(tallaElegida)) ?? null)
        : (medidas?.talla ?? null);

  const descripcionCoche = () => {
    if (modo === 'modelo' && seleccion.coche) {
      const c = seleccion.coche;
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
    if (modo === 'medidas' && medidas) {
      return {
        nombre: '',
        medidas: `${formatoDecimal(medidas.largo)} × ${formatoDecimal(medidas.ancho)} × ${formatoDecimal(medidas.alto)} m`,
        indice: formatoDecimal(medidas.indice),
        origen: 'Medidas introducidas por el cliente',
      };
    }
    if (modo === 'talla' && tallaElegida) {
      return { nombre: '', medidas: '', indice: '', origen: 'Tamaño elegido por el cliente' };
    }
    return null;
  };

  /* ---------- Presupuesto ---------- */
  const zonas = ZONAS.map((z) => z.id).filter((z) => zonasMarcadas.has(z));
  const extras = EXTRAS.map((x) => x.id).filter((id) => extrasMarcados.has(id));
  const nivel = nivelId ? getNivel(nivelId) : undefined;

  const faltan: string[] = [];
  if (!talla) faltan.push('elegir tu coche');
  if (!zonas.length) faltan.push('marcar al menos una zona');
  if (!nivelId) faltan.push('indicar el estado');

  let presupuesto: PresupuestoCalculado | null = null;
  if (talla && nivelId && nivel && zonas.length) {
    const p = calcularPresupuesto({ tallaId: talla.id, nivelId, zonas, extras });
    const coche = descripcionCoche();
    presupuesto = {
      coche: coche?.nombre || '',
      medidas: coche?.medidas || '',
      indice: coche?.indice || '',
      origenTalla: coche?.origen || '',
      talla: `${talla.id} · ${talla.nombre}`,
      servicio: nombreServicio(zonas),
      zonas,
      nivel: nivel.nombre,
      extras: extras.map((id) => EXTRAS.find((x) => x.id === id)?.nombre ?? id),
      extrasPendientes: p.extrasPendientes,
      lineas: p.lineas,
      total: p.total,
      totalTexto: formatoEuros(p.total) + (p.extrasPendientes.length ? ' + extras a consultar' : ''),
      requiereFotos: p.requiereFotos,
    };
  }

  const reservar = () => {
    if (!presupuesto) return;
    adjuntar(presupuesto);
    document.getElementById('reservas')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const barraVisible = enSeccion && !resumenVisible && Boolean(presupuesto);
  const desc = talla ? descripcionCoche() : null;

  /* ---------- Textos de precio en las tarjetas ---------- */
  const precioDeZona = (z: Zona) => {
    if (talla && nivelId) return formatoEuros(precioZona(z, nivelId, talla.id));
    if (talla) return `desde ${formatoEuros(Math.min(...NIVELES.map((n) => precioZona(z, n.id, talla.id))))}`;
    return '';
  };
  const precioDeNivel = (n: NivelId) =>
    talla && zonas.length ? formatoEuros(zonas.reduce((s, z) => s + precioZona(z, n, talla.id), 0)) : '';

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

              <div
                className="tabs modo-tabs"
                role="tablist"
                aria-label="Cómo indicar el coche"
                onKeyDown={(e) => {
                  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
                  const i = MODOS.findIndex(([id]) => id === modo);
                  const j = (i + (e.key === 'ArrowRight' ? 1 : -1) + MODOS.length) % MODOS.length;
                  e.preventDefault();
                  cambiarModo(MODOS[j][0], true);
                }}
              >
                {MODOS.map(([id, texto]) => (
                  <button
                    key={id}
                    ref={(el) => {
                      pestanas.current[id] = el;
                    }}
                    className="tab"
                    type="button"
                    role="tab"
                    id={`modo-tab-${id}`}
                    aria-selected={modo === id}
                    aria-controls={`modo-${id}`}
                    tabIndex={modo === id ? 0 : -1}
                    onClick={() => cambiarModo(id)}
                  >
                    {texto}
                  </button>
                ))}
              </div>

              {/* Modo: buscar modelo */}
              <div id="modo-modelo" role="tabpanel" aria-labelledby="modo-tab-modelo" hidden={modo !== 'modelo'}>
                <Buscador api={api} seleccion={seleccion} setSeleccion={setSeleccion} />
                <p className="nota-pequena">
                  ¿No encuentras tu coche?{' '}
                  <button className="enlace" type="button" onClick={() => cambiarModo('talla', true)}>
                    Elige el tamaño
                  </button>
                </p>
              </div>

              {/* Modo: elegir tamaño */}
              <div id="modo-talla" role="tabpanel" aria-labelledby="modo-tab-talla" hidden={modo !== 'talla'}>
                <div className="opciones opciones--4">
                  {TALLAS.map((t) => (
                    <Opcion
                      key={t.id}
                      tipo="radio"
                      name="talla"
                      value={t.id}
                      checked={tallaElegida === t.id}
                      onChange={() => setTallaElegida(t.id)}
                      titulo={
                        <>
                          <span className="opcion__talla">{t.id}</span>
                          <br />
                          {t.nombre}
                        </>
                      }
                      desc={
                        <>
                          {t.tipos}. <i>Ej.: {t.ejemplo}</i>
                        </>
                      }
                    />
                  ))}
                </div>
              </div>

              {/* Modo: medidas manuales */}
              <div id="modo-medidas" role="tabpanel" aria-labelledby="modo-tab-medidas" hidden={modo !== 'medidas'}>
                <p className="paso__ayuda" style={{ marginTop: 0 }}>
                  Mira la ficha técnica de tu coche. Ancho sin retrovisores. Puedes escribir metros (4,28) o milímetros
                  (4280).
                </p>
                <div className="medidas">
                  {(['largo', 'ancho', 'alto'] as Dimension[]).map((dim) => {
                    const invalido = medidasTexto[dim].trim() !== '' && valores[dim] == null;
                    return (
                      <div key={dim} className={`campo${invalido ? ' is-error' : ''}`}>
                        <label htmlFor={`m-${dim}`}>{dim[0].toUpperCase() + dim.slice(1)}</label>
                        <input
                          id={`m-${dim}`}
                          type="text"
                          inputMode="decimal"
                          placeholder={PISTAS[dim]}
                          value={medidasTexto[dim]}
                          onChange={(e) => setMedidasTexto((v) => ({ ...v, [dim]: e.target.value }))}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="coche-ficha" hidden={!medidas} aria-live="polite">
                  {medidas && (
                    <>
                      <div>
                        <div className="coche-ficha__nombre">Índice {formatoDecimal(medidas.indice)}</div>
                        <div className="coche-ficha__datos">I = L × A × (1 + 0,25 × (H − 1,45))</div>
                      </div>
                      <div className="coche-ficha__talla">
                        <b>{medidas.talla.id}</b>
                        <span>{medidas.talla.nombre}</span>
                      </div>
                    </>
                  )}
                </div>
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
              <div className="opciones opciones--2">
                {NIVELES.map((n) => (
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
                  const precio = precioExtra(x, talla?.id ?? 'S');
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
                          {precio == null ? 'Precio a consultar' : `+ ${formatoEuros(precio)}`}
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
            <div className={`resumen__precio${presupuesto ? '' : ' resumen__precio--vacio'}`} aria-live="polite">
              {presupuesto ? (
                <>
                  {presupuesto.total.toLocaleString('es-ES')}
                  <span className="moneda">€</span>
                </>
              ) : (
                '—'
              )}
            </div>
            <div className="resumen__sub">
              {presupuesto
                ? presupuesto.servicio + (presupuesto.extrasPendientes.length ? ' · extras a consultar' : '')
                : 'Completa los pasos para ver tu precio'}
            </div>
            <ul className="resumen__lineas">
              {talla && (
                <li className="is-meta">
                  <span>Coche</span>
                  <span>
                    {desc?.nombre ? `${seleccion.coche?.nombre ?? ''} · ` : ''}Talla {talla.id}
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
                  <span>{formatoEuros(l.precio)}</span>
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
          <span>{presupuesto ? formatoEuros(presupuesto.total) : '—'}</span>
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
