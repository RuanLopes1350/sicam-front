// Camadas do mapa geral de casos: uma área colorida por caso, com destaque para o caso selecionado.
import type { Feature, FeatureCollection } from 'geojson';
import type { Map as MapLibreMapInstance } from 'maplibre-gl';
import { computePolygonBbox } from '@/lib/geo/aoiGeometry';
import type { AoiPolygonGeoJson } from '@/types/api';

export interface CasesOverviewMapItem {
	id: string;
	protocolCode: string;
	title: string;
	aoiGeoJson: AoiPolygonGeoJson;
}

export const OVERVIEW_SOURCE_ID = 'sicam-cases-overview-source';
export const OVERVIEW_FILL_LAYER_ID = 'sicam-cases-fill';

// Uma feição por caso; `selected` é o que faz o caso escolhido aparecer em âmbar
export function buildCasesFeatureCollection(
	cases: readonly CasesOverviewMapItem[],
	selectedCaseId: string | null,
): FeatureCollection {
	const features: Feature[] = cases.map((item) => ({
		type: 'Feature',
		properties: {
			id: item.id,
			protocolCode: item.protocolCode,
			title: item.title,
			selected: selectedCaseId === item.id,
		},
		geometry: item.aoiGeoJson,
	}));
	return { type: 'FeatureCollection', features };
}

// Valor de pintura: o primeiro quando o caso está selecionado, o segundo quando não está
function bySelection<T>(whenSelected: T, whenNot: T) {
	return ['case', ['boolean', ['get', 'selected'], false], whenSelected, whenNot];
}

// Cria a fonte e as camadas uma única vez por estilo de mapa
export function installCasesOverviewLayers(map: MapLibreMapInstance, initialData: FeatureCollection): void {
	if (map.getSource(OVERVIEW_SOURCE_ID)) {
		return;
	}

	map.addSource(OVERVIEW_SOURCE_ID, { type: 'geojson', data: initialData });

	map.addLayer({
		id: OVERVIEW_FILL_LAYER_ID,
		type: 'fill',
		source: OVERVIEW_SOURCE_ID,
		paint: {
			'fill-color': bySelection('#f59e0b', '#0ea5e9') as never,
			'fill-opacity': bySelection(0.35, 0.2) as never,
		},
	});

	map.addLayer({
		id: 'sicam-cases-line',
		type: 'line',
		source: OVERVIEW_SOURCE_ID,
		paint: {
			'line-color': bySelection('#fbbf24', '#38bdf8') as never,
			'line-width': bySelection(3, 2) as never,
		},
	});
}

// Retângulo que cobre todas as AOIs da lista; null quando nenhuma tem geometria válida
export function computeCombinedBounds(
	items: readonly CasesOverviewMapItem[],
): [number, number, number, number] | null {
	let minLon = Number.POSITIVE_INFINITY;
	let minLat = Number.POSITIVE_INFINITY;
	let maxLon = Number.NEGATIVE_INFINITY;
	let maxLat = Number.NEGATIVE_INFINITY;
	let found = false;

	for (const item of items) {
		const bbox = computePolygonBbox(item.aoiGeoJson);
		if (!bbox) continue;
		found = true;
		minLon = Math.min(minLon, bbox[0]);
		minLat = Math.min(minLat, bbox[1]);
		maxLon = Math.max(maxLon, bbox[2]);
		maxLat = Math.max(maxLat, bbox[3]);
	}

	return found ? [minLon, minLat, maxLon, maxLat] : null;
}
