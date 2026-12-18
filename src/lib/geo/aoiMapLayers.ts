// Camadas do mapa de desenho da AOI: o desenho em si (retângulo, polígono, vértices) e as referências
// territoriais (município, estado, fronteira nacional e o ponto buscado).
import type { Feature, FeatureCollection } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMapInstance } from 'maplibre-gl';

export const SOURCE_ID = 'sicam-aoi-draw-source';
const EMPTY_COLLECTION: FeatureCollection = { type: 'FeatureCollection', features: [] };

export interface ReferenceShapes {
	municipality: Feature | null;
	state: Feature | null;
	country: Feature | null;
	gotoPoint: [number, number] | null;
}

function ensureShapeSource(map: MapLibreMapInstance, id: string, data: FeatureCollection): void {
	if (!map.getSource(id)) {
		map.addSource(id, { type: 'geojson', data });
	} else {
		(map.getSource(id) as GeoJSONSource).setData(data);
	}
}

// Camadas de referência territorial, abaixo do desenho da AOI:
// fronteira nacional (magenta tracejada), UF (âmbar) e município (azul).
export function syncReferenceShapes(map: MapLibreMapInstance, shapes: ReferenceShapes): void {
	const before = map.getLayer('sicam-mun-bbox-outline') ? 'sicam-mun-bbox-outline' : undefined;
	const wrap = (f: Feature | null): FeatureCollection =>
		f ? { type: 'FeatureCollection', features: [f] } : EMPTY_COLLECTION;

	const fresh = !map.getSource('sicam-country-source');
	ensureShapeSource(map, 'sicam-country-source', wrap(shapes.country));
	ensureShapeSource(map, 'sicam-state-source', wrap(shapes.state));
	ensureShapeSource(map, 'sicam-mun-shape-source', wrap(shapes.municipality));
	ensureShapeSource(
		map,
		'sicam-goto-source',
		shapes.gotoPoint
			? {
					type: 'FeatureCollection',
					features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: shapes.gotoPoint } }],
				}
			: EMPTY_COLLECTION,
	);
	if (!fresh) return;

	map.addLayer(
		{ id: 'sicam-country-casing', type: 'line', source: 'sicam-country-source', paint: { 'line-color': '#0f172a', 'line-width': 4.5, 'line-opacity': 0.55 } },
		before,
	);
	map.addLayer(
		{ id: 'sicam-country-line', type: 'line', source: 'sicam-country-source', paint: { 'line-color': '#e879f9', 'line-width': 2.5, 'line-dasharray': [4, 2] } },
		before,
	);
	map.addLayer(
		{ id: 'sicam-state-casing', type: 'line', source: 'sicam-state-source', paint: { 'line-color': '#0f172a', 'line-width': 4.5, 'line-opacity': 0.55 } },
		before,
	);
	map.addLayer(
		{ id: 'sicam-state-line', type: 'line', source: 'sicam-state-source', paint: { 'line-color': '#fbbf24', 'line-width': 2.5 } },
		before,
	);
	map.addLayer(
		{ id: 'sicam-mun-shape-fill', type: 'fill', source: 'sicam-mun-shape-source', paint: { 'fill-color': '#38bdf8', 'fill-opacity': 0.08 } },
		before,
	);
	map.addLayer(
		{ id: 'sicam-mun-shape-casing', type: 'line', source: 'sicam-mun-shape-source', paint: { 'line-color': '#0f172a', 'line-width': 4, 'line-opacity': 0.6 } },
		before,
	);
	map.addLayer(
		{ id: 'sicam-mun-shape-line', type: 'line', source: 'sicam-mun-shape-source', paint: { 'line-color': '#7dd3fc', 'line-width': 2.25 } },
		before,
	);
	map.addLayer({
		id: 'sicam-goto-halo',
		type: 'circle',
		source: 'sicam-goto-source',
		paint: { 'circle-radius': 14, 'circle-color': '#ef4444', 'circle-opacity': 0.25 },
	});
	map.addLayer({
		id: 'sicam-goto-point',
		type: 'circle',
		source: 'sicam-goto-source',
		paint: { 'circle-radius': 6, 'circle-color': '#ef4444', 'circle-stroke-width': 2.5, 'circle-stroke-color': '#ffffff' },
	});
}
export const CLOSE_SNAP_THRESHOLD_PX = 14;

export function installVectorOverlayLayers(
	map: MapLibreMapInstance,
	initialData: FeatureCollection,
): void {
	if (!map.getSource(SOURCE_ID)) {
		map.addSource(SOURCE_ID, {
			type: 'geojson',
			data: initialData,
		});
	}

	if (!map.getLayer('sicam-mun-bbox-outline')) {
		map.addLayer({
			id: 'sicam-mun-bbox-outline',
			type: 'line',
			source: SOURCE_ID,
			filter: ['==', ['get', 'kind'], 'mun_bbox'],
			paint: {
				'line-color': '#38bdf8',
				'line-width': 1.75,
				'line-dasharray': [3, 2],
			},
		});
	}

	if (!map.getLayer('sicam-aoi-fill')) {
		map.addLayer({
			id: 'sicam-aoi-fill',
			type: 'fill',
			source: SOURCE_ID,
			filter: ['==', ['get', 'kind'], 'aoi_polygon'],
			paint: {
				'fill-color': [
					'case',
					['boolean', ['get', 'valid'], true],
					'#10b981',
					'#ef4444',
				],
				'fill-opacity': 0.25,
			},
		});
	}

	if (!map.getLayer('sicam-aoi-outline-casing')) {
		map.addLayer({
			id: 'sicam-aoi-outline-casing',
			type: 'line',
			source: SOURCE_ID,
			filter: ['==', ['get', 'kind'], 'aoi_polygon'],
			paint: {
				'line-color': '#0f172a',
				'line-width': 4.5,
				'line-opacity': 0.85,
			},
		});
	}

	if (!map.getLayer('sicam-aoi-outline')) {
		map.addLayer({
			id: 'sicam-aoi-outline',
			type: 'line',
			source: SOURCE_ID,
			filter: ['==', ['get', 'kind'], 'aoi_polygon'],
			paint: {
				'line-color': [
					'case',
					['boolean', ['get', 'valid'], true],
					'#34d399',
					'#f87171',
				],
				'line-width': 2.5,
			},
		});
	}

	if (!map.getLayer('sicam-draft-fill')) {
		map.addLayer({
			id: 'sicam-draft-fill',
			type: 'fill',
			source: SOURCE_ID,
			filter: ['==', ['get', 'kind'], 'draft_fill'],
			paint: {
				'fill-color': '#facc15',
				'fill-opacity': 0.18,
			},
		});
	}

	if (!map.getLayer('sicam-draft-solid-casing')) {
		map.addLayer({
			id: 'sicam-draft-solid-casing',
			type: 'line',
			source: SOURCE_ID,
			filter: ['==', ['get', 'kind'], 'draft_solid_line'],
			layout: {
				'line-cap': 'round',
				'line-join': 'round',
			},
			paint: {
				'line-color': '#0f172a',
				'line-width': 5,
				'line-opacity': 0.85,
			},
		});
	}

	if (!map.getLayer('sicam-draft-solid-line')) {
		map.addLayer({
			id: 'sicam-draft-solid-line',
			type: 'line',
			source: SOURCE_ID,
			filter: ['==', ['get', 'kind'], 'draft_solid_line'],
			layout: {
				'line-cap': 'round',
				'line-join': 'round',
			},
			paint: {
				'line-color': '#facc15',
				'line-width': 2.75,
			},
		});
	}

	if (!map.getLayer('sicam-draft-rubber-casing')) {
		map.addLayer({
			id: 'sicam-draft-rubber-casing',
			type: 'line',
			source: SOURCE_ID,
			filter: ['==', ['get', 'kind'], 'draft_rubber_line'],
			paint: {
				'line-color': '#0f172a',
				'line-width': 4,
				'line-opacity': 0.75,
			},
		});
	}

	if (!map.getLayer('sicam-draft-rubber-line')) {
		map.addLayer({
			id: 'sicam-draft-rubber-line',
			type: 'line',
			source: SOURCE_ID,
			filter: ['==', ['get', 'kind'], 'draft_rubber_line'],
			paint: {
				'line-color': '#fde047',
				'line-width': 2.25,
				'line-dasharray': [2, 2],
			},
		});
	}

	if (!map.getLayer('sicam-vertex-points')) {
		map.addLayer({
			id: 'sicam-vertex-points',
			type: 'circle',
			source: SOURCE_ID,
			filter: ['==', ['get', 'kind'], 'vertex'],
			paint: {
				'circle-radius': 5,
				'circle-color': '#ffffff',
				'circle-stroke-width': 2.25,
				'circle-stroke-color': '#0284c7',
			},
		});
	}

	if (!map.getLayer('sicam-first-vertex-point')) {
		map.addLayer({
			id: 'sicam-first-vertex-point',
			type: 'circle',
			source: SOURCE_ID,
			filter: ['==', ['get', 'kind'], 'first_vertex'],
			paint: {
				'circle-radius': 7,
				'circle-color': '#facc15',
				'circle-stroke-width': 2.5,
				'circle-stroke-color': '#0f172a',
			},
		});
	}
}
