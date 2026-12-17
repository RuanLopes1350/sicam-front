import { DEFAULT_AOI_LIMITS } from '@/lib/geo/aoiGeometry';

// Tipos e regras dos polígonos importados, sem as bibliotecas de leitura (carregadas só ao importar)

export type LonLatRing = [number, number][];

export interface GeoCandidate {
	/** Camada ou arquivo de onde veio */
	source: string;
	label: string;
	details: string;
	/** Anel externo fechado, [lon, lat] */
	ring: LonLatRing;
	hasHoles: boolean;
	vertexCount: number;
	/** Área aproximada, só para ajudar na escolha; a oficial é calculada pela API */
	approxAreaHa: number;
	searchText: string;
}

export interface GeoReadResult {
	candidates: GeoCandidate[];
	warnings: string[];
}

export const MAX_GEO_FILE_BYTES = 100 * 1024 * 1024;
export function ringContainsPoint(ring: LonLatRing, lon: number, lat: number): boolean {
	let inside = false;
	for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
		const [xi, yi] = ring[i]!;
		const [xj, yj] = ring[j]!;
		if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
	}
	return inside;
}

/** Motivo pelo qual um polígono não pode ser usado, ou null. */
export function candidateProblem(candidate: GeoCandidate): string | null {
	if (candidate.hasHoles) return 'tem buracos (não aceito)';
	if (candidate.vertexCount > DEFAULT_AOI_LIMITS.maxVertices) {
		return `mais de ${DEFAULT_AOI_LIMITS.maxVertices} vértices`;
	}
	return null;
}
