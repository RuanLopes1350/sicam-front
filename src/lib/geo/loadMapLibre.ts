/**
 * Carrega maplibre-gl no navegador garantindo o apontamento explícito do Web Worker ES
 * para /maplibre-gl-worker.mjs (exigido no MapLibre 6.x sob empacotamento Next.js).
 */
export async function loadMapLibreGl() {
	const maplibre = await import('maplibre-gl');
	if (typeof window !== 'undefined' && typeof maplibre.setWorkerUrl === 'function') {
		maplibre.setWorkerUrl('/maplibre-gl-worker.mjs');
	}
	return maplibre;
}
