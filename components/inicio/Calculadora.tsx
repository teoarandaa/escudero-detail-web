'use client';

import { useEffect, useRef, useState } from 'react';
import Flecha from '@/components/Flecha';
import { EXTRAS, NIVELES_WEB, TALLAS, type NivelId, type Talla, type TallaId, type Zona } from '@/lib/datos/precios';
import {
  NOMBRE_ZONA,
  calcularPresupuesto,
  clasificarMedidasMm,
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
 * El cliente escribe marca, modelo y año. Con «Buscar medidas» la web pide
 * las medidas a auto-data.net con el actor «Car Data Scraper» de Apify; la
 * búsqueda tarda de uno a tres minutos y va en segundo plano. Al terminar,
 * el cliente elige su versión (generación y carrocería) y el precio pasa a
 * ser el de su talla.
 *
 * Mientras tanto, o si no se encuentra el coche, se muestra el precio de la
 * talla más pequeña a la más grande y la reserva llega con el modelo escrito:
 * el equipo calcula la talla a mano.
 */

/** Versión devuelta por la API (generación + carrocería, medidas en mm). */
interface Version {
  id: string;
  nombre: string;
  carroceria: string;
  anios: string;
  largo: number;
  ancho: number;
  alto: number;
  variantes: number;
}

type RespuestaApi =
  | { estado: 'buscando'; desde: number }
  | { estado: 'listo'; marca: string; modelo: string; versiones: Version[] }
  | { estado: 'no-encontrado'; motivo: 'marca' | 'modelo' }
  | { estado: 'sin-anio'; marca: string; modelo: string }
  | { estado: 'sin-busqueda' };

type Busqueda =
  | { estado: 'inactiva' }
  | { estado: 'buscando'; clave: string; desde: number }
  | { estado: 'listo'; clave: string; modelo: string; versiones: Version[] }
  | { estado: 'no-encontrado'; clave: string; motivo: 'marca' | 'modelo' }
  | { estado: 'sin-anio'; clave: string }
  | { estado: 'error'; clave: string; codigo: string };

interface DatosCoche {
  marca: string;
  modelo: string;
  anio: string;
}

const ZONAS: { id: Zona; desc: string }[] = [
  { id: 'interior', desc: 'Habitáculo, salpicadero, plásticos y cristales' },
  { id: 'exterior', desc: 'Carrocería, llantas, neumáticos y cristales' },
  { id: 'tapiceria', desc: 'Asientos, moquetas y alfombrillas' },
];

const TALLA_MENOR = TALLAS[0].id;
const TALLA_MAYOR = TALLAS[TALLAS.length - 1].id;

const ANIO_ACTUAL = new Date().getFullYear();
const ANIOS = Array.from({ length: ANIO_ACTUAL - 1980 + 1 }, (_, i) => ANIO_ACTUAL - i);

/** Cada cuánto se pregunta cómo va la búsqueda, y cuándo se da por perdida. */
const INTERVALO_MS = 4000;
const ESPERA_MAX_MS = 7 * 60 * 1000;

const m = (mm: number) => formatoDecimal(mm / 1000);
const limpio = (s: string) => s.trim().replace(/\s+/g, ' ');
const normalizar = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
const claveDe = (c: DatosCoche) => `${normalizar(limpio(c.marca))}|${normalizar(limpio(c.modelo))}|${c.anio}`;

function nombreServicio(zonas: Zona[]) {
  if (zonas.length === 3) return 'Limpieza integral';
  return zonas.map((z) => NOMBRE_ZONA[z]).join(' + ');
}

function tiempo(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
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

async function pedirApi<T>(ruta: string, init: RequestInit = {}, ms = 30000): Promise<T> {
  const r = await fetch(ruta, { ...init, signal: AbortSignal.timeout(ms) });
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorApi(datos.error || String(r.status));
  return datos as T;
}

/** Comprueba al cargar si la búsqueda de medidas está disponible. */
function useApiMedidas() {
  const [estado, setEstado] = useState<'pendiente' | 'lista' | 'no'>('pendiente');
  useEffect(() => {
    let vivo = true;
    pedirApi<{ medidas?: boolean }>('/api/salud', {}, 20000)
      .then((d) => d.medidas === true)
      .catch(() => false)
      .then((ok) => vivo && setEstado(ok ? 'lista' : 'no'));
    return () => {
      vivo = false;
    };
  }, []);
  return estado;
}

/** Marcas que se pueden buscar (se cargan la primera vez que hacen falta). */
function useMarcas() {
  const [marcas, setMarcas] = useState<string[]>([]);
  const pedidas = useRef(false);
  const cargar = () => {
    if (pedidas.current) return;
    pedidas.current = true;
    pedirApi<{ marcas?: string[] }>('/api/coches/marcas')
      .then((d) => setMarcas(Array.isArray(d.marcas) ? d.marcas : []))
      .catch(() => {
        pedidas.current = false;
      });
  };
  return { marcas, cargar };
}

const FuenteDatos = () => (
  <a href="https://www.auto-data.net" target="_blank" rel="noopener">
    auto-data.net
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
/* Campo de marca con sugerencias (combobox accesible)                 */
/* ------------------------------------------------------------------ */

function sugerencias(texto: string, marcas: string[], max = 8) {
  const t = normalizar(limpio(texto));
  if (!t) return [];
  const empiezan: string[] = [];
  const contienen: string[] = [];
  for (const marca of marcas) {
    const n = normalizar(marca);
    if (n === t) continue; // ya está escrita entera
    if (n.startsWith(t)) empiezan.push(marca);
    else if (n.includes(t) || n.replace(/[^a-z0-9]/g, '').startsWith(t.replace(/[^a-z0-9]/g, ''))) contienen.push(marca);
  }
  return [...empiezan, ...contienen].slice(0, max);
}

function CampoMarca({
  valor,
  setValor,
  marcas,
  alEnfocar,
}: {
  valor: string;
  setValor: (v: string) => void;
  marcas: string[];
  alEnfocar: () => void;
}) {
  const [abierta, setAbierta] = useState(false);
  const [activo, setActivo] = useState(-1);
  const input = useRef<HTMLInputElement>(null);
  const opciones = sugerencias(valor, marcas);
  const visible = abierta && opciones.length > 0;

  const elegir = (marca: string) => {
    setValor(marca);
    setAbierta(false);
    setActivo(-1);
  };

  return (
    <div className="campo buscador">
      <label htmlFor="coche-marca">Marca</label>
      <input
        ref={input}
        id="coche-marca"
        type="text"
        maxLength={40}
        placeholder="Seat, Volkswagen…"
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={visible}
        aria-controls="lista-marcas"
        aria-activedescendant={visible && activo >= 0 ? `marca-op-${activo}` : undefined}
        value={valor}
        onFocus={alEnfocar}
        onChange={(e) => {
          setValor(e.target.value);
          setAbierta(true);
          setActivo(-1);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            if (!opciones.length) return;
            e.preventDefault();
            const d = e.key === 'ArrowDown' ? 1 : -1;
            setActivo((a) => ((visible ? a : -1) + d + opciones.length) % opciones.length);
            setAbierta(true);
          } else if (e.key === 'Enter' && visible && activo >= 0) {
            e.preventDefault();
            elegir(opciones[activo]);
          } else if (e.key === 'Escape') {
            setAbierta(false);
          }
        }}
        onBlur={() =>
          setTimeout(() => {
            if (document.activeElement !== input.current) setAbierta(false);
          }, 150)
        }
      />
      <ul
        className="buscador__lista buscador__lista--campo"
        id="lista-marcas"
        role="listbox"
        aria-label="Marcas"
        hidden={!visible}
        onMouseDown={(e) => e.preventDefault()}
      >
        {opciones.map((marca, i) => (
          <li
            key={marca}
            id={`marca-op-${i}`}
            className="buscador__opcion"
            role="option"
            aria-selected={i === activo}
            onClick={() => elegir(marca)}
          >
            <b>{marca}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Búsqueda de medidas en segundo plano                                */
/* ------------------------------------------------------------------ */

function useBusqueda() {
  const [busqueda, setBusqueda] = useState<Busqueda>({ estado: 'inactiva' });
  const turno = useRef(0);
  const temporizador = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => () => clearTimeout(temporizador.current), []);

  /** Aplica la respuesta; true si hay que seguir preguntando. */
  const aplicar = (clave: string, desde: number, r: RespuestaApi): boolean => {
    if (r.estado === 'buscando') {
      setBusqueda({ estado: 'buscando', clave, desde });
      return true;
    }
    if (r.estado === 'listo') setBusqueda({ estado: 'listo', clave, modelo: r.modelo, versiones: r.versiones });
    else if (r.estado === 'no-encontrado') setBusqueda({ estado: 'no-encontrado', clave, motivo: r.motivo });
    else if (r.estado === 'sin-anio') setBusqueda({ estado: 'sin-anio', clave });
    else setBusqueda({ estado: 'error', clave, codigo: 'perdida' });
    return false;
  };

  const buscar = async (c: DatosCoche) => {
    clearTimeout(temporizador.current);
    const mio = ++turno.current;
    const clave = claveDe(c);
    const datos = { marca: limpio(c.marca), modelo: limpio(c.modelo), anio: Number(c.anio) };
    const inicio = Date.now();
    setBusqueda({ estado: 'buscando', clave, desde: inicio });

    const fallo = (e: unknown) => {
      if (mio !== turno.current) return;
      setBusqueda({ estado: 'error', clave, codigo: (e as ErrorApi).codigo || 'red' });
    };

    const preguntar = async () => {
      if (mio !== turno.current) return;
      if (Date.now() - inicio > ESPERA_MAX_MS) return fallo(new ErrorApi('tiempo'));
      try {
        const q = new URLSearchParams({ marca: datos.marca, modelo: datos.modelo, anio: String(datos.anio) });
        const r = await pedirApi<RespuestaApi>(`/api/coches/buscar?${q}`);
        if (mio !== turno.current) return;
        if (aplicar(clave, inicio, r)) temporizador.current = setTimeout(preguntar, INTERVALO_MS);
      } catch (e) {
        // Un fallo de red puntual no corta la búsqueda: se vuelve a preguntar
        if (e instanceof ErrorApi) return fallo(e);
        if (mio === turno.current) temporizador.current = setTimeout(preguntar, INTERVALO_MS);
      }
    };

    try {
      const r = await pedirApi<RespuestaApi>('/api/coches/buscar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(datos),
      });
      if (mio !== turno.current) return;
      if (aplicar(clave, inicio, r)) temporizador.current = setTimeout(preguntar, INTERVALO_MS);
    } catch (e) {
      fallo(e);
    }
  };

  return { busqueda, buscar };
}

/** Cronómetro de la espera. */
function Espera({ desde }: { desde: number }) {
  const [ahora, setAhora] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setAhora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <span className="busqueda__tiempo">{tiempo(ahora - desde)}</span>;
}

/* ------------------------------------------------------------------ */
/* Paso 1: el coche                                                    */
/* ------------------------------------------------------------------ */

function EstadoBusqueda({
  busqueda,
  coche,
  versionId,
  setVersionId,
  reintentar,
}: {
  busqueda: Busqueda;
  coche: DatosCoche;
  versionId: string | null;
  setVersionId: (id: string) => void;
  reintentar: () => void;
}) {
  const nombre = `${limpio(coche.marca)} ${limpio(coche.modelo)}`;
  const seguir = 'Puedes seguir igualmente: con lo que has escrito calculamos nosotros la talla.';

  if (busqueda.estado === 'buscando') {
    return (
      <div className="busqueda busqueda--buscando" role="status">
        <p className="busqueda__titulo">
          <Cargando>
            Buscando las medidas del {nombre} de {coche.anio}…
          </Cargando>{' '}
          <Espera desde={busqueda.desde} />
        </p>
        <p className="busqueda__texto">
          Suele tardar entre 1 y 3 minutos. Mientras, sigue con los pasos: el precio se ajustará a tu coche al
          terminar.
        </p>
      </div>
    );
  }

  if (busqueda.estado === 'listo') {
    return (
      <div className="busqueda" role="status">
        <p className="busqueda__titulo">
          {busqueda.versiones.length === 1 ? 'Tu versión' : 'Elige tu versión'}
        </p>
        <div className="opciones opciones--2 versiones" role="radiogroup" aria-label="Versiones">
          {busqueda.versiones.map((v) => {
            const { indice, talla } = clasificarMedidasMm(v.largo, v.ancho, v.alto);
            return (
              <Opcion
                key={v.id}
                tipo="radio"
                name="version"
                value={v.id}
                checked={versionId === v.id}
                onChange={() => setVersionId(v.id)}
                titulo={
                  <>
                    {v.nombre} <span className="version__anios">{v.anios}</span>
                  </>
                }
                desc={
                  <>
                    {v.carroceria} · {m(v.largo)} × {m(v.ancho)} × {m(v.alto)} m · índice {formatoDecimal(indice)}
                  </>
                }
                precio={
                  <span className="opcion__precio version__talla">
                    Talla {talla.id}
                  </span>
                }
              />
            );
          })}
        </div>
        <p className="nota-pequena">
          Medidas de <FuenteDatos />. ¿No ves la tuya? No elijas ninguna: calculamos nosotros la talla.
        </p>
      </div>
    );
  }

  if (busqueda.estado === 'no-encontrado') {
    return (
      <div className="busqueda busqueda--aviso" role="status">
        {busqueda.motivo === 'marca' ? (
          <p className="busqueda__texto">Esa marca no está en la base de datos de medidas. {seguir}</p>
        ) : (
          <p className="busqueda__texto">
            No encontramos el <b>{nombre}</b> en <FuenteDatos />. Prueba con el nombre del modelo sin versión ni motor
            (por ejemplo «Leon» en vez de «Leon FR 1.5 TSI»), o sigue igualmente: calculamos nosotros la talla.
          </p>
        )}
      </div>
    );
  }

  if (busqueda.estado === 'sin-anio') {
    return (
      <div className="busqueda busqueda--aviso" role="status">
        <p className="busqueda__texto">
          No hay versiones del <b>{nombre}</b> fabricadas en {coche.anio}. Revisa el año o sigue igualmente: calculamos
          nosotros la talla.
        </p>
      </div>
    );
  }

  if (busqueda.estado === 'error') {
    const limite = busqueda.codigo === 'limite';
    return (
      <div className="busqueda busqueda--aviso" role="status">
        <p className="busqueda__texto">
          {limite
            ? 'Se han hecho muchas búsquedas seguidas y la búsqueda de medidas está en pausa. '
            : 'No hemos podido buscar las medidas ahora mismo. '}
          {seguir}{' '}
          {!limite && (
            <button className="enlace enlace--texto" type="button" onClick={reintentar}>
              Volver a intentarlo
            </button>
          )}
        </p>
      </div>
    );
  }

  return null;
}

/* ------------------------------------------------------------------ */
/* Calculadora                                                         */
/* ------------------------------------------------------------------ */

export default function Calculadora() {
  const { zonasPedidas, adjuntar } = usePresupuesto();
  const apiMedidas = useApiMedidas();
  const { marcas, cargar: cargarMarcas } = useMarcas();
  const { busqueda: busquedaActual, buscar } = useBusqueda();

  const [coche, setCoche] = useState<DatosCoche>({ marca: '', modelo: '', anio: '' });
  const [versionId, setVersionId] = useState<string | null>(null);
  const [nivelId, setNivelId] = useState<NivelId | null>(null);
  const [zonasMarcadas, setZonasMarcadas] = useState<Set<Zona>>(() => new Set(ZONAS.map((z) => z.id)));
  const [extrasMarcados, setExtrasMarcados] = useState<Set<string>>(() => new Set());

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

  /* ---------- Coche, búsqueda y talla ---------- */
  const clave = claveDe(coche);
  /** La búsqueda solo vale si es de lo que hay escrito ahora. */
  const busqueda: Busqueda = busquedaActual.estado !== 'inactiva' && busquedaActual.clave === clave ? busquedaActual : { estado: 'inactiva' };
  const versiones = busqueda.estado === 'listo' ? busqueda.versiones : [];
  const version = versiones.find((v) => v.id === versionId) ?? null;
  const medida = version ? clasificarMedidasMm(version.largo, version.ancho, version.alto) : null;
  const talla: Talla | null = medida?.talla ?? null;

  // Con una sola versión, se elige sola
  useEffect(() => {
    if (versiones.length === 1 && versionId !== versiones[0].id) setVersionId(versiones[0].id);
  }, [versiones, versionId]);

  const cambiar = (campo: keyof DatosCoche, valor: string) => {
    setCoche((c) => ({ ...c, [campo]: valor }));
    setVersionId(null);
  };

  const datosCompletos = limpio(coche.marca).length >= 2 && limpio(coche.modelo).length >= 1 && coche.anio !== '';
  const puedeBuscar = apiMedidas !== 'no' && datosCompletos && busqueda.estado !== 'buscando';
  const buscarMedidas = () => {
    if (!puedeBuscar) return;
    setVersionId(null);
    buscar(coche);
  };

  const cocheListo = datosCompletos;
  /** Tallas posibles del coche: la suya o, si está por confirmar, de la más pequeña a la más grande. */
  const tallasPosibles: TallaId[] = !cocheListo ? [] : talla ? [talla.id] : [TALLA_MENOR, TALLA_MAYOR];
  const nombreCoche = `${limpio(coche.marca)} ${limpio(coche.modelo)}`;

  const descripcionCoche = () => {
    if (version && medida) {
      return {
        nombre: `${nombreCoche} (${coche.anio}) · ${version.nombre}, ${version.carroceria.toLowerCase()}`,
        medidas: `${m(version.largo)} × ${m(version.ancho)} × ${m(version.alto)} m`,
        indice: formatoDecimal(medida.indice),
        origen: 'Versión elegida en la calculadora · medidas de auto-data.net',
      };
    }
    const motivo: Record<Busqueda['estado'], string> = {
      inactiva: apiMedidas === 'no' ? 'La búsqueda de medidas no estaba disponible' : 'El cliente no buscó las medidas',
      buscando: 'La búsqueda de medidas no había terminado',
      listo: `El cliente no eligió ninguna de las ${versiones.length} versiones encontradas`,
      'no-encontrado': 'No aparece en auto-data.net',
      'sin-anio': 'auto-data.net no tiene versiones de ese año',
      error: 'La búsqueda de medidas falló',
    };
    return {
      nombre: `${nombreCoche} (${coche.anio})`,
      medidas: '',
      indice: '',
      origen: `${motivo[busqueda.estado]}: calcular la talla a mano`,
    };
  };

  /* ---------- Presupuesto ---------- */
  const zonas = ZONAS.map((z) => z.id).filter((z) => zonasMarcadas.has(z));
  const extras = EXTRAS.map((x) => x.id).filter((id) => extrasMarcados.has(id));
  const nivel = nivelId ? getNivel(nivelId) : undefined;

  const faltan: string[] = [];
  if (!cocheListo) faltan.push('indicar marca, modelo y año de tu coche');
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

              <div className="coche-campos">
                <CampoMarca
                  valor={coche.marca}
                  setValor={(v) => cambiar('marca', v)}
                  marcas={marcas}
                  alEnfocar={cargarMarcas}
                />
                <div className="campo">
                  <label htmlFor="coche-modelo">Modelo</label>
                  <input
                    id="coche-modelo"
                    type="text"
                    maxLength={60}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="León, Golf, Clase A…"
                    aria-describedby="coche-ayuda"
                    value={coche.modelo}
                    onChange={(e) => cambiar('modelo', e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        buscarMedidas();
                      }
                    }}
                  />
                </div>
                <div className="campo">
                  <label htmlFor="coche-anio">Año</label>
                  <select id="coche-anio" value={coche.anio} onChange={(e) => cambiar('anio', e.target.value)}>
                    <option value="">Año</option>
                    {ANIOS.map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <p className="nota-pequena" id="coche-ayuda">
                Escribe solo el modelo, sin versión ni motor: «León», no «León FR 1.5 TSI».
              </p>

              {apiMedidas !== 'no' ? (
                <div className="coche-buscar">
                  <button className="btn btn--linea" type="button" disabled={!puedeBuscar} onClick={buscarMedidas}>
                    {busqueda.estado === 'buscando' ? 'Buscando medidas…' : 'Buscar medidas'}
                  </button>
                  {busqueda.estado === 'inactiva' && (
                    <span className="coche-buscar__nota">
                      Para el precio exacto de tu coche. Si prefieres no esperar, sigue: calculamos nosotros la talla.
                    </span>
                  )}
                </div>
              ) : (
                <p className="nota-pequena">
                  Con la marca, el modelo y el año calculamos nosotros la talla y te confirmamos el precio al responder a
                  tu solicitud.
                </p>
              )}

              <EstadoBusqueda
                busqueda={busqueda}
                coche={coche}
                versionId={versionId}
                setVersionId={setVersionId}
                reintentar={buscarMedidas}
              />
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
                    {nombreCoche} · {talla ? `Talla ${talla.id}` : 'talla por confirmar'}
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
