// Camadas do mapa de marcações do caso: limite do lote, polígonos de dano, rascunho e ponto de referência.
import type { FeatureCollection } from 'geojson';
import type { Map as MapLibreMapInstance } from 'maplibre-gl';
import type { LonLatRing } from '@/lib/geo/geoCandidates';
import type { AoiPolygonGeoJson, CaseAnnotations } from '@/types/api';

export const ANNOTATIONS_SOURCE_ID = 'sicam-annotations-source';
// Distância em pixels para o clique "fechar" o polígono no primeiro vértice
export const CLOSE_SNAP_PX = 14;

// O que o usuário já marcou: polígonos de dano (só o anel externo) e o ponto de referência
export interface AnnotationsDraft {
	rings: LonLatRing[];
	referencePoint: [number, number] | null;
}

export type AnnotationTool = 'pan' | 'damage' | 'reference';

// Converte o que está salvo no caso no formato de rascunho usado pela tela
export function toDraft(annotations: CaseAnnotations): AnnotationsDraft {
	return {
		rings: (annotations.damageGeoJson?.coordinates ?? []).map((polygon) => polygon[0] as LonLatRing),
		referencePoint: annotations.referencePoint as [number, number] | null,
	};
}

export function buildAnnotationsCollection(
	aoi: AoiPolygonGeoJson,
	draft: AnnotationsDraft,
	vertices: [number, number][],
): FeatureCollection {
	const features: FeatureCollection['features'] = [
		{ type: 'Feature', properties: { kind: 'lot' }, geometry: aoi },
		...draft.rings.map((ring) => ({
			type: 'Feature' as const,
			properties: { kind: 'damage' },
			geometry: { type: 'Polygon' as const, coordinates: [ring] },
		})),
		...vertices.map((point) => ({
			type: 'Feature' as const,
			properties: { kind: 'vertex' },
			geometry: { type: 'Point' as const, coordinates: point },
		})),
	];
	if (vertices.length > 1) {
		features.push({
			type: 'Feature',
			properties: { kind: 'sketch' },
			geometry: { type: 'LineString', coordinates: vertices },
		});
	}
	if (draft.referencePoint) {
		features.push({
			type: 'Feature',
			properties: { kind: 'reference' },
			geometry: { type: 'Point', coordinates: draft.referencePoint },
		});
	}
	return { type: 'FeatureCollection', features };
}

// Cria a fonte e as camadas do mapa uma única vez. A ordem de criação define quem fica por cima.
export function installAnnotationLayers(map: MapLibreMapInstance, data: FeatureCollection): void {
	if (map.getSource(ANNOTATIONS_SOURCE_ID)) return;
	map.addSource(ANNOTATIONS_SOURCE_ID, { type: 'geojson', data });

	const ofKind = (kind: string) => ['==', ['get', 'kind'], kind] as ['==', ['get', string], string];

	// Dano: preenchimento rosa por baixo
	map.addLayer({
		id: 'ann-damage-fill',
		type: 'fill',
		source: ANNOTATIONS_SOURCE_ID,
		filter: ofKind('damage'),
		paint: { 'fill-color': '#ff2d95', 'fill-opacity': 0.2 },
	});
	// Limite do lote: contorno escuro com tracejado azul por cima, para aparecer sobre qualquer imagem
	map.addLayer({
		id: 'ann-lot-casing',
		type: 'line',
		source: ANNOTATIONS_SOURCE_ID,
		filter: ofKind('lot'),
		paint: { 'line-color': '#0f172a', 'line-width': 4.5 },
	});
	map.addLayer({
		id: 'ann-lot',
		type: 'line',
		source: ANNOTATIONS_SOURCE_ID,
		filter: ofKind('lot'),
		paint: { 'line-color': '#38bdf8', 'line-width': 2.5, 'line-dasharray': [3, 2] },
	});
	// Contorno do dano, linha do desenho em andamento e vértices já clicados
	map.addLayer({
		id: 'ann-damage',
		type: 'line',
		source: ANNOTATIONS_SOURCE_ID,
		filter: ofKind('damage'),
		paint: { 'line-color': '#ff2d95', 'line-width': 2.75 },
	});
	map.addLayer({
		id: 'ann-sketch',
		type: 'line',
		source: ANNOTATIONS_SOURCE_ID,
		filter: ofKind('sketch'),
		paint: { 'line-color': '#facc15', 'line-width': 2.5 },
	});
	map.addLayer({
		id: 'ann-vertex',
		type: 'circle',
		source: ANNOTATIONS_SOURCE_ID,
		filter: ofKind('vertex'),
		paint: { 'circle-radius': 5, 'circle-color': '#ffffff', 'circle-stroke-width': 2, 'circle-stroke-color': '#0284c7' },
	});
	// Ponto de referência: sempre por cima
	map.addLayer({
		id: 'ann-reference',
		type: 'circle',
		source: ANNOTATIONS_SOURCE_ID,
		filter: ofKind('reference'),
		paint: { 'circle-radius': 7, 'circle-color': '#e11d48', 'circle-stroke-width': 2.5, 'circle-stroke-color': '#ffffff' },
	});
}
