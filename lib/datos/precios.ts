/**
 * TABLA DE PRECIOS — Escudero Detail
 * ------------------------------------------------------------------
 * Copia fiel de "Tabla de precios Escudero Detail" (6 dic. 2026).
 * Precios en euros. Para actualizar precios, cambia solo los números.
 *
 * Orden de columnas en cada fila: [S, M, L, XL]
 */

export type TallaId = 'S' | 'M' | 'L' | 'XL';
export type NivelId = 'mantenimiento' | 'normal' | 'intenso' | 'muy-sucio';
export type Zona = 'interior' | 'exterior' | 'tapiceria';
type Fila = [number, number, number, number];

export interface Talla {
  id: TallaId;
  nombre: string;
  /** El coche es de esta talla si su índice es menor que `hasta`. */
  hasta: number;
  tipos: string;
  ejemplo: string;
}

export interface Nivel {
  id: NivelId;
  nombre: string;
  descripcion: string;
  requiereFotos?: boolean;
  /** Solo se ofrece en persona: no aparece en la calculadora. */
  soloEnPersona?: boolean;
}

export interface Servicio {
  id: string;
  nombre: string;
  zonas: Zona[];
  destacado?: boolean;
  descripcion: string;
  incluye: string[];
}

export interface Extra {
  id: string;
  nombre: string;
  descripcion: string;
  precio: number | Fila | null;
}

/** Tallas del coche según el índice I = L × A × (1 + 0,25 × (H − 1,45)) */
export const TALLAS: Talla[] = [
  {
    id: 'S',
    nombre: 'Urbano',
    hasta: 7.4, // índice menor que 7,4
    tipos: 'Utilitarios y urbanos',
    ejemplo: 'Fiat 500',
  },
  {
    id: 'M',
    nombre: 'Compacto',
    hasta: 8.72, // de 7,4 a 8,72
    tipos: 'Compactos, cupés y cabrios pequeños, crossovers pequeños',
    ejemplo: 'VW Golf',
  },
  {
    id: 'L',
    nombre: 'Mediano-grande',
    hasta: 9.7, // de 8,72 a 9,7
    tipos: 'Berlinas medias y grandes, familiares, SUV medianos, cupés medianos',
    ejemplo: 'VW Passat',
  },
  {
    id: 'XL',
    nombre: 'Grande',
    hasta: Infinity, // 9,7 o más
    tipos: 'SUV grandes, monovolúmenes, pick-ups, todoterrenos y furgonetas',
    ejemplo: 'BMW X5',
  },
];

/** Niveles de suciedad */
export const NIVELES: Nivel[] = [
  {
    id: 'mantenimiento',
    nombre: 'Mantenimiento mensual',
    descripcion: 'Coche limpio con polvo ligero, que se limpia con regularidad.',
    // Por ahora se ofrece en persona. Pendiente de decidir cómo ofrecerlo en la web:
    // al quitar esta línea vuelve a aparecer en la calculadora con sus precios.
    soloEnPersona: true,
  },
  {
    id: 'normal',
    nombre: 'Uso normal',
    descripcion: 'Suciedad normal de varios meses: polvo, manchas leves y huellas.',
  },
  {
    id: 'intenso',
    nombre: 'Uso intenso / sucio',
    descripcion: 'Barro, insectos incrustados, arena, manchas en tapicería, suciedad general.',
  },
  {
    id: 'muy-sucio',
    nombre: 'Muy sucio',
    descripcion: 'Años sin limpiar o estado extremo: comida o líquidos derramados, olores, moho o barro seco.',
    requiereFotos: true, // "Muy sucio" se presupuesta con fotos antes de ir
  },
];

/** Niveles que el cliente puede elegir en la calculadora. */
export const NIVELES_WEB: Nivel[] = NIVELES.filter((n) => !n.soloEnPersona);

/** Nivel del que salen los precios «desde» de las tarjetas de servicios. */
export const NIVEL_DESDE: NivelId = 'normal';

/** Precios por zona: PRECIOS[zona][nivel] = [S, M, L, XL] */
export const PRECIOS: Record<Zona, Record<NivelId, Fila>> = {
  interior: {
    mantenimiento: [40, 50, 60, 75],
    normal: [65, 80, 95, 120],
    intenso: [80, 100, 120, 150],
    'muy-sucio': [105, 130, 155, 195],
  },
  exterior: {
    mantenimiento: [60, 70, 80, 90],
    normal: [60, 70, 80, 90],
    intenso: [70, 80, 90, 100],
    'muy-sucio': [70, 80, 90, 100],
  },
  tapiceria: {
    mantenimiento: [30, 35, 40, 45],
    normal: [30, 35, 40, 45],
    intenso: [45, 50, 55, 60],
    'muy-sucio': [55, 60, 65, 70],
  },
};

/**
 * Servicios que se muestran en la web. `zonas` indica qué tablas se suman.
 * La limpieza integral = interior + exterior + tapicería (tabla "Total").
 * Las descripciones y "incluye" son texto orientativo: revisadlas.
 */
export const SERVICIOS: Servicio[] = [
  {
    id: 'integral',
    nombre: 'Limpieza integral',
    zonas: ['interior', 'exterior', 'tapiceria'],
    destacado: true,
    descripcion: 'Interior, exterior y tapicería en un solo servicio. Tu coche, como el primer día.',
    incluye: ['Todo el servicio de interior', 'Lavado exterior completo', 'Limpieza de tapicería'],
  },
  {
    id: 'interior',
    nombre: 'Interior',
    zonas: ['interior'],
    descripcion: 'Habitáculo a fondo: cada rincón, cada superficie.',
    incluye: ['Aspirado completo', 'Salpicadero, consola y plásticos', 'Cristales interiores'],
  },
  {
    id: 'exterior',
    nombre: 'Exterior',
    zonas: ['exterior'],
    descripcion: 'Carrocería, llantas y cristales con acabado impecable.',
    incluye: ['Lavado de carrocería', 'Llantas y neumáticos', 'Cristales y secado sin marcas'],
  },
  {
    id: 'tapiceria',
    nombre: 'Tapicería',
    zonas: ['tapiceria'],
    descripcion: 'Asientos y moquetas limpios, sin manchas ni olores.',
    incluye: ['Asientos', 'Moquetas y alfombrillas', 'Tratamiento de manchas'],
  },
];

/**
 * EXTRAS (PENDIENTE: precios por definir).
 * precio: null              → se muestra "Precio a consultar" y no suma.
 * precio: 20                → mismo precio para todas las tallas.
 * precio: [15, 20, 25, 30]  → precio por talla [S, M, L, XL].
 */
export const EXTRAS: Extra[] = [
  {
    id: 'pelo-mascota',
    nombre: 'Eliminación de pelo de mascota',
    descripcion: 'Retirada a fondo de pelo de perro o gato en asientos y moquetas.',
    precio: null,
  },
  {
    id: 'pulido-faros',
    nombre: 'Pulido de faros',
    descripcion: 'Recupera la transparencia de los faros amarillentos u opacos.',
    precio: null,
  },
];
