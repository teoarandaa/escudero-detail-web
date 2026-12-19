/**
 * Lógica de las medidas de coches: caché, límites de gasto y llamadas a Apify.
 *
 * Cada llamada a Apify cuesta dinero, así que:
 *  - todo lo que se consulta se guarda (búsquedas 30 días, medidas 1 año),
 *  - dos peticiones iguales a la vez generan una sola llamada,
 *  - hay un tope de llamadas por IP y hora y otro por día.
 * Solo se guarda lo que los clientes consultan de verdad: las condiciones de
 * cars-data.com permiten cachear lo que se usa, pero no copiar el catálogo.
 */
import type { Almacen, Log } from './almacen';
import { ErrorProveedor, type ClienteApify } from './apify';
import {
  agruparParaMostrar,
  campo,
  consultaParaModelo,
  elegirVariante,
  entero,
  extraerMedidas,
  nombreSinMotor,
  resumirResultado,
  slug,
  textoAnios,
  tokens,
  type Medidas,
  type ModeloLocal,
  type Resultado,
  type ResultadoVisible,
} from './medidas';

const DIA = 86400;

export class ErrorLimite extends Error {
  tipo: 'ip' | 'dia';
  constructor(tipo: 'ip' | 'dia') {
    super(`Límite de consultas alcanzado (${tipo})`);
    this.name = 'ErrorLimite';
    this.tipo = tipo;
  }
}

export class ErrorNoEncontrado extends Error {
  codigo: string;
  constructor(codigo: string) {
    super(codigo);
    this.name = 'ErrorNoEncontrado';
    this.codigo = codigo;
  }
}

export interface MedidasCoche extends Medidas {
  id: string;
  nombre: string;
  version: string;
  anios: string;
  fuente: 'cars-data.com';
}

export interface Servicio {
  buscar(texto: string, ip: string): Promise<ResultadoVisible[]>;
  medidasPorId(id: string, ip: string, pista?: Resultado | null): Promise<MedidasCoche>;
  medidasPorModelo(modelo: ModeloLocal, ip: string): Promise<MedidasCoche>;
}

export interface OpcionesServicio {
  apify: ClienteApify;
  almacen: Almacen;
  limitePorIpHora?: number;
  limitePorDia?: number;
  limiteBusqueda?: number;
  log?: Log;
}

export function crearServicio({
  apify,
  almacen,
  limitePorIpHora = 20,
  limitePorDia = 150,
  limiteBusqueda = 25,
  log = console,
}: OpcionesServicio): Servicio {
  const enCurso = new Map<string, Promise<any>>();

  /** Agrupa peticiones idénticas simultáneas en una sola llamada. */
  function unaVez<T>(clave: string, fn: () => Promise<T>): Promise<T> {
    const actual = enCurso.get(clave);
    if (actual) return actual;
    const promesa = fn().finally(() => enCurso.delete(clave));
    enCurso.set(clave, promesa);
    return promesa;
  }

  /** Comprueba los límites antes de cada llamada de pago. */
  async function gastar(ip: string) {
    if (!apify.configurado) throw new ErrorProveedor('Apify sin configurar', 503);
    const hora = Math.floor(Date.now() / 3600000);
    const nIp = await almacen.incr(`v1:lim:ip:${ip}:${hora}`, 3600);
    if (nIp > limitePorIpHora) throw new ErrorLimite('ip');
    const dia = new Date().toISOString().slice(0, 10);
    const nDia = await almacen.incr(`v1:lim:dia:${dia}`, 2 * DIA);
    if (nDia > limitePorDia) {
      if (nDia === limitePorDia + 1) log.warn(`[medidas] Tope diario de ${limitePorDia} consultas alcanzado`);
      throw new ErrorLimite('dia');
    }
  }

  async function busquedaCruda(consulta: string, ip: string): Promise<Resultado[]> {
    const clave = `v1:busq:${consulta}:${limiteBusqueda}`;
    const guardado = await almacen.get<Resultado[]>(clave);
    if (guardado) return guardado;
    return unaVez(clave, async () => {
      await gastar(ip);
      const items = await apify.buscar(consulta, limiteBusqueda);
      const resultados = items.map(resumirResultado).filter((r): r is Resultado => r !== null);
      await almacen.set(clave, resultados, 30 * DIA);
      log.info(`[medidas] búsqueda "${consulta}": ${resultados.length} resultados`);
      return resultados;
    });
  }

  /** Búsqueda libre en el catálogo completo (una entrada por generación). */
  async function buscar(texto: string, ip: string) {
    const consulta = tokens(texto).join(' ');
    return agruparParaMostrar(await busquedaCruda(consulta, ip));
  }

  /** Medidas exactas de una versión concreta. */
  async function medidasPorId(id: string, ip: string, pista: Resultado | null = null): Promise<MedidasCoche> {
    const clave = `v1:med:${id}`;
    const guardado = await almacen.get(clave);
    if (guardado) {
      if (guardado.sinMedidas) throw new ErrorNoEncontrado('sin-medidas');
      return guardado as MedidasCoche;
    }
    return unaVez(clave, async () => {
      await gastar(ip);
      const items = await apify.especificaciones(id);
      const item = items[0];
      const medidas = extraerMedidas(item);
      if (!medidas) {
        await almacen.set(clave, { sinMedidas: true }, 7 * DIA);
        log.warn(`[medidas] la versión ${id} no trae largo/ancho/alto`);
        throw new ErrorNoEncontrado('sin-medidas');
      }
      const version = String(campo(item, ['display_name', 'displayName', 'name']) ?? pista?.nombre ?? '').trim();
      const desde = entero(campo(item, ['year_from', 'yearFrom', 'year_start'])) ?? pista?.desde ?? null;
      const hasta = entero(campo(item, ['year_to', 'yearTo', 'year_end'])) ?? pista?.hasta ?? null;
      const resultado: MedidasCoche = {
        id: String(id),
        nombre: nombreSinMotor(version),
        version,
        anios: textoAnios(desde, hasta),
        ...medidas,
        fuente: 'cars-data.com',
      };
      await almacen.set(clave, resultado, 365 * DIA);
      return resultado;
    });
  }

  /** Medidas exactas para un modelo de la lista local de la web. */
  async function medidasPorModelo({ marca, modelo, desde, hasta }: ModeloLocal, ip: string) {
    const clave = `v1:modelo:${slug(marca)}:${slug(modelo)}:${desde ?? ''}-${hasta ?? ''}`;
    const guardado = await almacen.get(clave);
    if (guardado?.sinCoincidencia) throw new ErrorNoEncontrado('sin-coincidencia');
    if (guardado?.id) return medidasPorId(guardado.id, ip);

    const resultados = await busquedaCruda(consultaParaModelo(marca, modelo), ip);
    const elegido = elegirVariante(resultados, { marca, modelo, desde, hasta });
    if (!elegido) {
      await almacen.set(clave, { sinCoincidencia: true }, 14 * DIA);
      throw new ErrorNoEncontrado('sin-coincidencia');
    }
    await almacen.set(clave, { id: elegido.id }, 180 * DIA);
    return medidasPorId(elegido.id, ip, elegido);
  }

  return { buscar, medidasPorId, medidasPorModelo };
}
