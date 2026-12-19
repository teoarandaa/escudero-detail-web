import { json } from '@/lib/server/api';

export const dynamic = 'force-dynamic';

/** Cualquier otra ruta de /api responde en JSON, no con la página 404. */
const noEncontrado = () => json({ error: 'no-encontrado' }, 404);

export { noEncontrado as GET, noEncontrado as POST, noEncontrado as PUT, noEncontrado as DELETE, noEncontrado as PATCH };
