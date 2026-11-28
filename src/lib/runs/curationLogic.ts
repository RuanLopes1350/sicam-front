import type { Feature, FeatureCollection } from 'geojson';
import type {
	AoiPolygonGeoJson,
	DetectedFeatureGeoJson,
	FeatureClass,
	FeatureReviewStatus,
	RunRasterAssetType,
} from '@/types/api';

export const MIN_DISMISSAL_REASON_LENGTH = 15;
export const MAX_DISMISSAL_REASON_LENGTH = 600;
export const WAYBACK_TEMPORAL_GAP_WARN_DAYS = 90;
const DAY_MS = 86_400_000;

/**
 * Calcula a diferença absoluta em dias inteiros entre uma safra Wayback (YYYY-MM-DD)
 * e a data de aquisição da cena Sentinel-2 (ISO UTC) usada no cálculo espectral ΔNDVI.
 */
export function computeWaybackSentinelGapDays(
	waybackEffectiveDate: string | null | undefined,
	sentinelAcquiredAt: string | null | undefined,
): number | null {
	if (!waybackEffectiveDate || !sentinelAcquiredAt) {
		return null;
	}
	const waybackMs = Date.parse(
		/^\d{4}-\d{2}-\d{2}$/.test(waybackEffectiveDate)
			? `${waybackEffectiveDate}T12:00:00Z`
			: waybackEffectiveDate,
	);
	const sentinelMs = Date.parse(sentinelAcquiredAt);
	if (!Number.isFinite(waybackMs) || !Number.isFinite(sentinelMs)) {
		return null;
	}
	return Math.round(Math.abs(waybackMs - sentinelMs) / DAY_MS);
}

export const FEATURE_CLASS_META: Record<
	FeatureClass,
	{
		label: string;
		badgeVariant: 'danger' | 'warning' | 'success';
		strokeHex: string;
		fillHex: string;
	}
> = {
	deforestation: {
		label: 'Desmatamento / Supressão',
		badgeVariant: 'danger',
		strokeHex: '#ef4444',
		fillHex: '#ef4444',
	},
	degradation: {
		label: 'Degradação Florestal',
		badgeVariant: 'warning',
		strokeHex: '#f59e0b',
		fillHex: '#f59e0b',
	},
	regrowth: {
		label: 'Regeneração Vegetal',
		badgeVariant: 'success',
		strokeHex: '#10b981',
		fillHex: '#10b981',
	},
};

export const REVIEW_STATUS_META: Record<
	FeatureReviewStatus,
	{
		label: string;
		badgeVariant: 'info' | 'success' | 'neutral';
	}
> = {
	auto_detected: {
		label: 'Auto-detectado',
		badgeVariant: 'info',
	},
	confirmed: {
		label: 'Confirmado',
		badgeVariant: 'success',
	},
	dismissed_noise: {
		label: 'Descartado (Ruído)',
		badgeVariant: 'neutral',
	},
};

export type SpectralCompositionMode = 'rgb' | 'false_color';
export type SwipeVisualMode = 'hires_wayback' | SpectralCompositionMode;

export const WAYBACK_VISUAL_MODE_LABEL = 'Alta Resolução (Linha do Tempo)';

export const SPECTRAL_MODE_ASSETS: Record<
	SpectralCompositionMode,
	{
		label: string;
		t0Asset: RunRasterAssetType;
		t1Asset: RunRasterAssetType;
	}
> = {
	rgb: {
		label: 'RGB Cor Natural',
		t0Asset: 't0_rgb',
		t1Asset: 't1_rgb',
	},
	false_color: {
		label: 'Falsa-Cor Infravermelho (NIR)',
		t0Asset: 't0_false_color',
		t1Asset: 't1_false_color',
	},
};

/**
 * Converte bbox [minLon, minLat, maxLon, maxLat] SIRGAS 2000 para os 4 vértices horários [NW, NE, SE, SW]
 * exigidos por ImageSourceSpecification.coordinates do MapLibre GL.
 */
export function bounds4674ToImageCoordinates(
	bounds4674: readonly [number, number, number, number],
): [[number, number], [number, number], [number, number], [number, number]] {
	const [minLon, minLat, maxLon, maxLat] = bounds4674;
	return [
		[minLon, maxLat],
		[maxLon, maxLat],
		[maxLon, minLat],
		[minLon, minLat],
	];
}

export function computeFeaturePolygonBbox(
	geometry: DetectedFeatureGeoJson['geometry'],
): [number, number, number, number] | null {
	const ring = geometry?.coordinates?.[0];
	if (!ring || ring.length === 0) {
		return null;
	}

	let minLon = Number.POSITIVE_INFINITY;
	let minLat = Number.POSITIVE_INFINITY;
	let maxLon = Number.NEGATIVE_INFINITY;
	let maxLat = Number.NEGATIVE_INFINITY;

	for (const [lon, lat] of ring) {
		if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
			return null;
		}
		if (lon < minLon) minLon = lon;
		if (lon > maxLon) maxLon = lon;
		if (lat < minLat) minLat = lat;
		if (lat > maxLat) maxLat = lat;
	}

	return [minLon, minLat, maxLon, maxLat];
}

export function validateDismissalReason(rawReason: string): string | null {
	const clean = rawReason.trim();
	if (clean.length < MIN_DISMISSAL_REASON_LENGTH) {
		return `Informe uma justificativa técnica com pelo menos ${MIN_DISMISSAL_REASON_LENGTH} caracteres úteis (atual: ${clean.length}).`;
	}
	if (clean.length > MAX_DISMISSAL_REASON_LENGTH) {
		return `A justificativa técnica não pode exceder ${MAX_DISMISSAL_REASON_LENGTH} caracteres.`;
	}
	return null;
}

export function filterAndSortFeatures(
	features: readonly DetectedFeatureGeoJson[],
	filters: {
		featureClass: 'all' | FeatureClass;
		reviewStatus: 'all' | FeatureReviewStatus;
	},
): DetectedFeatureGeoJson[] {
	const filtered = features.filter((feat) => {
		if (filters.featureClass !== 'all' && feat.properties.featureClass !== filters.featureClass) {
			return false;
		}
		if (filters.reviewStatus !== 'all' && feat.properties.reviewStatus !== filters.reviewStatus) {
			return false;
		}
		return true;
	});

	filtered.sort(
		(a, b) =>
			b.properties.areaHa - a.properties.areaHa ||
			a.properties.featureSequence - b.properties.featureSequence,
	);

	return filtered;
}

/**
 * Constrói a coleção GeoJSON da Área de Interesse (AOI) para o comparador multitemporal:
 * polígono colorido translúcido ('aoi_polygon') e pontos dos vértices marcados ('aoi_vertex'),
 * sem duplicar o ponto repetido de fechamento do anel GeoJSON.
 */
export function buildSwipeAoiFeatureCollection(
	aoiGeoJson: AoiPolygonGeoJson | null,
): FeatureCollection {
	if (!aoiGeoJson) {
		return { type: 'FeatureCollection', features: [] };
	}

	const features: Feature[] = [
		{
			type: 'Feature',
			properties: { kind: 'aoi_polygon' },
			geometry: aoiGeoJson,
		},
	];

	const ring = aoiGeoJson.coordinates?.[0] ?? [];
	const lastPt = ring[ring.length - 1];
	const firstPt = ring[0];
	const closesRing =
		ring.length >= 2 &&
		firstPt !== undefined &&
		lastPt !== undefined &&
		Math.abs(firstPt[0] - lastPt[0]) < 1e-7 &&
		Math.abs(firstPt[1] - lastPt[1]) < 1e-7;
	const vertexCount = closesRing ? ring.length - 1 : ring.length;

	for (let i = 0; i < vertexCount; i++) {
		const pt = ring[i];
		if (pt) {
			features.push({
				type: 'Feature',
				properties: { kind: 'aoi_vertex', index: i + 1 },
				geometry: { type: 'Point', coordinates: pt },
			});
		}
	}

	return { type: 'FeatureCollection', features };
}
