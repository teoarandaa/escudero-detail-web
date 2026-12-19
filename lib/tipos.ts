/** Tipos compartidos entre el servidor y los componentes. */

export interface Foto {
  miniatura: string;
  grande: string;
  /** URL alternativa de Drive por si la principal falla. */
  respaldo: string;
  titulo: string;
  categoria: string;
  ancho: number | null;
  alto: number | null;
}
