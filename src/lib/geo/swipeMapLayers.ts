// Camadas do mapa de comparação (cortina T0 e T1): AOI, polígonos detectados, máscara e imagens de fundo.
// Cada função garante que "a camada existe e está como deve": pode ser chamada várias vezes, sempre dá o mesmo resultado.
import type { FeatureCollection } from 'geojson';
import type { GeoJSONSource, ImageSource, Map as MapLibreMapInstance } from 'maplibre-gl';
import type { LoadedRasterAsset } from '@/hooks/useRunRasters';
import { bounds4674ToImageCoordinates } from '@/lib/runs/curationLogic';
import type { WaybackVintageItem } from '@/types/api';

// Limite de aproximação: acima disso o satélite não ganha detalhe e só atrasa o carregamento
export const MAX_VIEW_ZOOM = 16;
const WAYBACK_SOURCE_ID = 'sicam-wayback-hires';
const WAYBACK_LAYER_ID = 'sicam-wayback-hires-layer';
const IMAGE_SOURCE_ID = 'sicam-scene-raster';
const IMAGE_LAYER_ID = 'sicam-scene-raster-layer';
const MASK_SOURCE_ID = 'sicam-delta-mask';
const MASK_LAYER_ID = 'sicam-delta-mask-layer';
const AOI_SOURCE_ID = 'sicam-case-aoi';
const AOI_FILL_LAYER_ID = 'sicam-case-aoi-fill';
const AOI_CASING_LAYER_ID = 'sicam-case-aoi-casing';
const AOI_LINE_LAYER_ID = 'sicam-case-aoi-line';
const AOI_VERTICES_LAYER_ID = 'sicam-case-aoi-vertices';
const AOI_LAYER_IDS = [
	AOI_FILL_LAYER_ID,
	AOI_CASING_LAYER_ID,
	AOI_LINE_LAYER_ID,
	AOI_VERTICES_LAYER_ID,
] as const;
const FEATURES_SOURCE_ID = 'sicam-detected-features';
export const FEATURES_FILL_LAYER_ID = 'sicam-detected-features-fill';
const FEATURES_LINE_LAYER_ID = 'sicam-detected-features-line';

const waybackReleaseByMap = new WeakMap<MapLibreMapInstance, number>();

function syncWaybackTileLayer(
	map: MapLibreMapInstance,
	vintage: WaybackVintageItem | undefined,
	visible: boolean,
	beforeLayerId: string,
) {
	if (!visible || !vintage) {
		if (map.getLayer(WAYBACK_LAYER_ID)) {
			map.setLayoutProperty(WAYBACK_LAYER_ID, 'visibility', 'none');
		}
		return;
	}

	const prevRelease = waybackReleaseByMap.get(map);
	const existingSource = map.getSource(WAYBACK_SOURCE_ID);

	if (!existingSource || prevRelease !== vintage.releaseNum) {
		if (map.getLayer(WAYBACK_LAYER_ID)) {
			map.removeLayer(WAYBACK_LAYER_ID);
		}
		if (existingSource) {
			map.removeSource(WAYBACK_SOURCE_ID);
		}
		map.addSource(WAYBACK_SOURCE_ID, {
			type: 'raster',
			tiles: [vintage.tileUrlTemplate],
			tileSize: 256,
			maxzoom: Math.min(vintage.maxZoom, MAX_VIEW_ZOOM),
			attribution: `Esri Wayback · ${vintage.effectiveDate}`,
		});
		map.addLayer(
			{
				id: WAYBACK_LAYER_ID,
				type: 'raster',
				source: WAYBACK_SOURCE_ID,
				paint: {
					'raster-fade-duration': 0,
					'raster-opacity': 1,
				},
			},
			// A camada da AOI é criada antes das imagens, então sempre existe aqui
			beforeLayerId,
		);
		waybackReleaseByMap.set(map, vintage.releaseNum);
	} else if (map.getLayer(WAYBACK_LAYER_ID)) {
		map.setLayoutProperty(WAYBACK_LAYER_ID, 'visibility', 'visible');
	}
}

function syncImageRasterLayer(
	map: MapLibreMapInstance,
	sourceId: string,
	layerId: string,
	asset: LoadedRasterAsset | undefined,
	visible: boolean,
	opacity: number,
	beforeLayerId: string,
	resampling: 'linear' | 'nearest',
) {
	if (!asset) {
		if (map.getLayer(layerId)) {
			map.setLayoutProperty(layerId, 'visibility', 'none');
		}
		return;
	}

	const coordinates = bounds4674ToImageCoordinates(asset.bounds4674);
	const existing = map.getSource(sourceId) as ImageSource | undefined;

	if (existing) {
		existing.updateImage({ url: asset.objectUrl, coordinates });
	} else {
		map.addSource(sourceId, {
			type: 'image',
			url: asset.objectUrl,
			coordinates,
		});
		map.addLayer(
			{
				id: layerId,
				type: 'raster',
				source: sourceId,
				paint: {
					'raster-fade-duration': 0,
					'raster-opacity': opacity,
					'raster-resampling': resampling,
				},
			},
			// A camada da AOI é criada antes das imagens, então sempre existe aqui
			beforeLayerId,
		);
	}

	if (map.getLayer(layerId)) {
		map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
		map.setPaintProperty(layerId, 'raster-opacity', opacity);
		map.setPaintProperty(layerId, 'raster-resampling', resampling);
	}
}


// Esquece qual safra Wayback o mapa mostrava (necessário quando o estilo do mapa-base é trocado)
export function forgetWaybackRelease(map: MapLibreMapInstance): void {
	waybackReleaseByMap.delete(map);
}

// Cor dos polígonos detectados por classe: vermelho desmatamento, laranja degradação, verde regeneração
const FEATURE_CLASS_COLOR = [
	'match',
	['get', 'featureClass'],
	'deforestation',
	'#ef4444',
	'degradation',
	'#f59e0b',
	'regrowth',
	'#10b981',
	'#38bdf8',
] as never;

const AOI_FILTER = ['==', ['get', 'kind'], 'aoi_polygon'] as never;

function upsertGeoJsonSource(map: MapLibreMapInstance, sourceId: string, data: FeatureCollection): boolean {
	const existing = map.getSource(sourceId) as GeoJSONSource | undefined;
	if (existing) {
		existing.setData(data);
		return false;
	}
	map.addSource(sourceId, { type: 'geojson', data });
	return true;
}

// Fonte e camadas da AOI e dos polígonos detectados. A ordem de criação define quem fica por cima.
function ensureVectorLayers(map: MapLibreMapInstance, aoi: FeatureCollection, features: FeatureCollection): void {
	upsertGeoJsonSource(map, AOI_SOURCE_ID, aoi);
	if (!map.getLayer(AOI_FILL_LAYER_ID)) {
		map.addLayer({
			id: AOI_FILL_LAYER_ID,
			type: 'fill',
			source: AOI_SOURCE_ID,
			filter: AOI_FILTER,
			paint: { 'fill-color': '#10b981', 'fill-opacity': 0.22 },
		});
	}

	const featuresSourceIsNew = upsertGeoJsonSource(map, FEATURES_SOURCE_ID, features);
	if (featuresSourceIsNew) {
		map.addLayer({
			id: FEATURES_FILL_LAYER_ID,
			type: 'fill',
			source: FEATURES_SOURCE_ID,
			paint: {
				'fill-color': FEATURE_CLASS_COLOR,
				// Ruído descartado quase some; o polígono selecionado fica mais forte
				'fill-opacity': ['case', ['==', ['get', 'reviewStatus'], 'dismissed_noise'], 0.1, ['boolean', ['get', 'selected'], false], 0.4, 0.24],
			},
		});
	}

	if (!map.getLayer(AOI_CASING_LAYER_ID)) {
		map.addLayer({
			id: AOI_CASING_LAYER_ID,
			type: 'line',
			source: AOI_SOURCE_ID,
			filter: AOI_FILTER,
			paint: { 'line-color': '#0f172a', 'line-width': 4.5, 'line-opacity': 0.85 },
		});
	}
	if (!map.getLayer(AOI_LINE_LAYER_ID)) {
		map.addLayer({
			id: AOI_LINE_LAYER_ID,
			type: 'line',
			source: AOI_SOURCE_ID,
			filter: AOI_FILTER,
			paint: { 'line-color': '#34d399', 'line-width': 2.5 },
		});
	}
	if (!map.getLayer(FEATURES_LINE_LAYER_ID)) {
		map.addLayer({
			id: FEATURES_LINE_LAYER_ID,
			type: 'line',
			source: FEATURES_SOURCE_ID,
			paint: {
				// Selecionado: branco. Ruído descartado: cinza. Os demais: cor da classe.
				'line-color': ['case', ['boolean', ['get', 'selected'], false], '#ffffff', ['==', ['get', 'reviewStatus'], 'dismissed_noise'], '#94a3b8', FEATURE_CLASS_COLOR],
				'line-width': ['case', ['boolean', ['get', 'selected'], false], 3, 1.75],
			},
		});
	}
	if (!map.getLayer(AOI_VERTICES_LAYER_ID)) {
		map.addLayer({
			id: AOI_VERTICES_LAYER_ID,
			type: 'circle',
			source: AOI_SOURCE_ID,
			filter: ['==', ['get', 'kind'], 'aoi_vertex'],
			paint: { 'circle-radius': 5, 'circle-color': '#ffffff', 'circle-stroke-width': 2.25, 'circle-stroke-color': '#0284c7' },
		});
	}
}

function setLayersVisible(map: MapLibreMapInstance, layerIds: readonly string[], visible: boolean): void {
	for (const layerId of layerIds) {
		if (map.getLayer(layerId)) {
			map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
		}
	}
}

export interface SyncMapLayersParams {
	ready: boolean;
	isHiResMode: boolean;
	waybackVintage: WaybackVintageItem | undefined;
	sceneRaster: LoadedRasterAsset | undefined;
	maskRaster: LoadedRasterAsset | undefined;
	showMask: boolean;
	maskOpacity: number;
	showAoiOverlay: boolean;
	showVectors: boolean;
	sceneResampling: 'linear' | 'nearest';
	aoiCollection: FeatureCollection;
	featuresCollection: FeatureCollection;
}

// Deixa o mapa igual ao que a tela pede: camadas criadas, visíveis ou escondidas, imagens atualizadas
export function syncMapLayers(map: MapLibreMapInstance, params: SyncMapLayersParams): void {
	// Não depende de map.isStyleLoaded() (que retorna false se algum tile externo falhar)
	if (!params.ready) {
		return;
	}
	try {
		if (!map.getStyle()) {
			return;
		}
		ensureVectorLayers(map, params.aoiCollection, params.featuresCollection);
		setLayersVisible(map, AOI_LAYER_IDS, params.showAoiOverlay);
		setLayersVisible(map, [FEATURES_FILL_LAYER_ID, FEATURES_LINE_LAYER_ID], params.showVectors);

		// Posiciona tiles Wayback / rasters Sentinel-2 abaixo de todas as camadas da AOI e feições
		syncWaybackTileLayer(map, params.waybackVintage, params.isHiResMode, AOI_FILL_LAYER_ID);
		syncImageRasterLayer(map, IMAGE_SOURCE_ID, IMAGE_LAYER_ID, params.sceneRaster, !params.isHiResMode, 1, AOI_FILL_LAYER_ID, params.sceneResampling);
		syncImageRasterLayer(map, MASK_SOURCE_ID, MASK_LAYER_ID, params.maskRaster, params.showMask, params.maskOpacity, AOI_FILL_LAYER_ID, 'nearest');
	} catch {
		// Estilo ainda em transição durante troca de mapa-base
	}
}
