import 'server-only';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Foto } from '@/lib/tipos';

/**
 * Portafolio: lee las fotos de una carpeta pública de Google Drive en el
 * servidor (la clave nunca llega al navegador). Si Drive no está configurado,
 * usa public/assets/portfolio/galeria.json.
 *
 *  - Las subcarpetas se convierten en filtros (p. ej. "Interior", "Exterior").
 *  - La descripción de cada foto en Drive (clic derecho → Información del
 *    archivo → Descripción) se usa como pie de foto.
 *  - Las fotos nuevas aparecen solas en la web (la lista se refresca cada
 *    10 minutos).
 */

export const REFRESCO_SEG = 600;

interface ArchivoDrive {
  id: string;
  name: string;
  description?: string;
  parents?: string[];
  imageMediaMetadata?: { width?: number; height?: number; rotation?: number };
}

export type ResultadoGaleria = { fotos: Foto[]; error: boolean };

const config = () => ({
  carpeta: process.env.DRIVE_FOLDER_ID?.trim() || '',
  clave: process.env.DRIVE_API_KEY?.trim() || '',
  api: (process.env.DRIVE_API_URL || 'https://www.googleapis.com/drive/v3').replace(/\/+$/, ''),
});

async function listarDrive(q: string, campos: string) {
  const { clave, api } = config();
  const resultado: ArchivoDrive[] = [];
  let pageToken = '';
  do {
    const params = new URLSearchParams({
      q,
      key: clave,
      fields: `nextPageToken, files(${campos})`,
      pageSize: '1000',
      orderBy: 'createdTime desc',
      supportsAllDrives: 'true',
      includeItemsFromAllDrives: 'true',
    });
    if (pageToken) params.set('pageToken', pageToken);
    const res = await fetch(`${api}/files?${params}`, {
      next: { revalidate: REFRESCO_SEG },
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Google Drive respondió ${res.status}`);
    const data = await res.json();
    resultado.push(...(data.files || []));
    pageToken = data.nextPageToken || '';
  } while (pageToken);
  return resultado;
}

const esNombreDeCamara = (n: string) =>
  /^(img|dscn?|pxl|mvimg|photo|foto|whatsapp|screenshot|captura)[\W_\d]|^[\d\W_]+$/i.test(n);

export function pieDesdeNombre(nombre: string) {
  const base = nombre.replace(/\.[a-z0-9]+$/i, '');
  if (esNombreDeCamara(base)) return '';
  return base.replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

async function cargarDrive(): Promise<Foto[]> {
  const { carpeta: raiz } = config();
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
    const subcarpeta = f.parents?.find((p) => p !== raiz);
    return {
      miniatura: `https://lh3.googleusercontent.com/d/${f.id}=w900`,
      grande: `https://lh3.googleusercontent.com/d/${f.id}=w2200`,
      respaldo: `https://drive.google.com/thumbnail?id=${f.id}&sz=w900`,
      titulo: (f.description || pieDesdeNombre(f.name)).trim(),
      categoria: (subcarpeta && nombreCarpeta[subcarpeta]) || '',
      ancho: (girada ? meta.height : meta.width) ?? null,
      alto: (girada ? meta.width : meta.height) ?? null,
    };
  });
}

async function cargarLocal(): Promise<Foto[]> {
  try {
    const ruta = path.join(process.cwd(), 'public', 'assets', 'portfolio', 'galeria.json');
    const lista = JSON.parse(await readFile(ruta, 'utf8'));
    if (!Array.isArray(lista)) return [];
    // Acepta 'assets/portfolio/x.jpg' y '/assets/portfolio/x.jpg' (y URLs completas).
    const conBarra = (src: string) => (/^(https?:)?\/\//.test(src) || src.startsWith('/') ? src : '/' + src);
    return lista
      .filter((f) => f && typeof f.src === 'string' && f.src.trim())
      .map((f) => ({
        miniatura: conBarra(f.src.trim()),
        grande: conBarra(f.src.trim()),
        respaldo: '',
        titulo: f.titulo || '',
        categoria: f.categoria || '',
        ancho: f.ancho ?? null,
        alto: f.alto ?? null,
      }));
  } catch {
    return [];
  }
}

export async function cargarGaleria(): Promise<ResultadoGaleria> {
  const { carpeta, clave } = config();
  if (!carpeta || !clave) return { fotos: await cargarLocal(), error: false };
  try {
    return { fotos: await cargarDrive(), error: false };
  } catch (e) {
    console.error('[portafolio] No se pudo leer Google Drive:', (e as Error).message);
    return { fotos: [], error: true };
  }
}
