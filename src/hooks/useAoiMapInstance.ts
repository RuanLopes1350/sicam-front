'use client';

import type { FeatureCollection } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMapInstance, MapMouseEvent } from 'maplibre-gl';
import { type Dispatch, type MutableRefObject, type RefObject, type SetStateAction, useEffect } from 'react';
import {
	type AoiOverlayToolMode,
	buildAoiOverlayFeatureCollection,
} from '@/lib/geo/aoiDraftOverlay';
import {
	buildClosedPolygonFromVertices,
	buildRectanglePolygon,
	roundCoord,
} from '@/lib/geo/aoiGeometry';
import {
	CLOSE_SNAP_THRESHOLD_PX,
	installVectorOverlayLayers,
	type ReferenceShapes,
	SOURCE_ID,
	syncReferenceShapes,
} from '@/lib/geo/aoiMapLayers';
import { loadMapLibreGl } from '@/lib/geo/loadMapLibre';
import { bindMiddleButtonPan } from '@/lib/geo/mapMiddleButtonPan';
import { buildBasemapStyle, DEFAULT_RONDONIA_VIEW } from '@/lib/geo/mapStyles';
import type { AoiPolygonGeoJson } from '@/types/api';

// Foto do estado da tela que os ouvintes do mapa precisam ler na hora do clique
export interface AoiMapLiveState {
	toolMode: AoiOverlayToolMode;
	aoi: AoiPolygonGeoJson | null;
	isValidAoi: boolean;
	municipalityBbox: [number, number, number, number] | null;
	rectStart: [number, number] | null;
	draftVertices: [number, number][];
	cursorCoord: [number, number] | null;
	onChangeAoi: (nextAoi: AoiPolygonGeoJson | null) => void;
}

// Coordenada do clique ou do cursor arredondada para o padrão do sistema
function pointFromEvent(event: MapMouseEvent): [number, number] {
	return [roundCoord(event.lngLat.lng), roundCoord(event.lngLat.lat)];
}

export interface AoiMapInstanceParams {
	containerRef: RefObject<HTMLDivElement | null>;
	mapRef: MutableRefObject<MapLibreMapInstance | null>;
	styleReadyRef: MutableRefObject<boolean>;
	stateRef: MutableRefObject<AoiMapLiveState>;
	latestOverlayRef: MutableRefObject<FeatureCollection>;
	shapesRef: MutableRefObject<ReferenceShapes>;
	syncMapOverlayNow: (map: MapLibreMapInstance | null, collection: FeatureCollection) => void;
	setCursorCoord: Dispatch<SetStateAction<[number, number] | null>>;
	setRectStart: Dispatch<SetStateAction<[number, number] | null>>;
	setDraftVertices: Dispatch<SetStateAction<[number, number][]>>;
	setToolMode: Dispatch<SetStateAction<AoiOverlayToolMode>>;
	setWebglError: Dispatch<SetStateAction<string | null>>;
}

// Cria o mapa de desenho da AOI uma única vez e liga os ouvintes de mover, clicar e duplo clique.
// Os ouvintes leem sempre o estado mais recente por `stateRef`, por isso o mapa não precisa ser recriado.
export function useAoiMapInstance({
	containerRef,
	mapRef,
	styleReadyRef,
	stateRef,
	latestOverlayRef,
	shapesRef,
	syncMapOverlayNow,
	setCursorCoord,
	setRectStart,
	setDraftVertices,
	setToolMode,
	setWebglError,
}: AoiMapInstanceParams): void {
	useEffect(() => {
		// O contêiner sempre existe depois da montagem e este efeito só roda no navegador
		const container = containerRef.current as HTMLDivElement;

		let disposed = false;
		let instance: MapLibreMapInstance | null = null;
		let resizeObserver: ResizeObserver | null = null;
		const listenersAbort = new AbortController();

		void (async () => {
			try {
				const { Map: MapLibreMap, NavigationControl, ScaleControl } = await loadMapLibreGl();
				if (disposed) {
					return;
				}

				const map = new MapLibreMap({
					container,
					style: buildBasemapStyle('satellite'),
					center: DEFAULT_RONDONIA_VIEW.center,
					zoom: DEFAULT_RONDONIA_VIEW.zoom,
					attributionControl: false,
				});
				instance = map;

				bindMiddleButtonPan(map, () => stateRef.current.toolMode, listenersAbort.signal);

				map.addControl(new NavigationControl({ showCompass: true }), 'top-right');
				map.addControl(
					new ScaleControl({ maxWidth: 120, unit: 'metric' }),
					'bottom-right',
				);

				const ensureLayersAndSync = () => {
					try {
						installVectorOverlayLayers(map, latestOverlayRef.current);
						syncReferenceShapes(map, shapesRef.current);
						const src = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
						src?.setData(latestOverlayRef.current);
						styleReadyRef.current = true;
					} catch {
						// Aguarda conclusão da árvore de estilo antes de marcar styleReadyRef
					}
				};

				map.on('style.load', ensureLayersAndSync);
				map.on('load', ensureLayersAndSync);
				map.on('styledata', () => {
					if (!map.getSource(SOURCE_ID) && map.getStyle()) {
						ensureLayersAndSync();
					}
				});

				// Desenha de novo a prévia (retângulo ou polígono em andamento) usando o estado atual com ajustes
				const redrawOverlay = (changes: Partial<Parameters<typeof buildAoiOverlayFeatureCollection>[0]>) => {
					const current = stateRef.current;
					syncMapOverlayNow(
						map,
						buildAoiOverlayFeatureCollection({
							toolMode: current.toolMode,
							aoi: current.aoi,
							isValidAoi: current.isValidAoi,
							municipalityBbox: current.municipalityBbox,
							rectStart: current.rectStart,
							draftVertices: current.draftVertices,
							cursorCoord: current.cursorCoord,
							...changes,
						}),
					);
				};

				// Depois de concluir o desenho: entrega a AOI pronta, volta para "Navegar" e mostra o resultado
				const finishDrawing = (built: AoiPolygonGeoJson, cursor: [number, number] | null) => {
					stateRef.current.onChangeAoi(built);
					setToolMode('pan');
					redrawOverlay({
						toolMode: 'pan',
						aoi: built,
						isValidAoi: true,
						rectStart: null,
						draftVertices: [],
						cursorCoord: cursor,
					});
				};

				map.on('mousemove', (event: MapMouseEvent) => {
					const point = pointFromEvent(event);
					const current = stateRef.current;
					const isDrawingRectangle = current.toolMode === 'rectangle' && current.rectStart !== null;
					const isDrawingPolygon = current.toolMode === 'polygon' && current.draftVertices.length > 0;

					if (isDrawingRectangle || isDrawingPolygon) {
						redrawOverlay({ cursorCoord: point });
					}
					setCursorCoord(point);
				});

				map.on('click', (event: MapMouseEvent) => {
					const point = pointFromEvent(event);
					const current = stateRef.current;

					if (current.toolMode === 'rectangle') {
						// Primeiro clique: marca o canto. Segundo clique: fecha o retângulo.
						if (!current.rectStart) {
							setRectStart(point);
							current.onChangeAoi(null);
							redrawOverlay({ aoi: null, isValidAoi: true, rectStart: point, draftVertices: [], cursorCoord: point });
							return;
						}
						const built = buildRectanglePolygon(current.rectStart, point);
						setRectStart(null);
						if (built) {
							finishDrawing(built, point);
						}
						return;
					}

					if (current.toolMode !== 'polygon') {
						return;
					}

					// Clicar perto do primeiro vértice (com 3 ou mais pontos) fecha o polígono
					if (current.draftVertices.length >= 3) {
						const firstProjected = map.project(current.draftVertices[0]!);
						const distancePx = Math.hypot(firstProjected.x - event.point.x, firstProjected.y - event.point.y);
						const built = distancePx <= CLOSE_SNAP_THRESHOLD_PX ? buildClosedPolygonFromVertices(current.draftVertices) : null;
						if (built) {
							setDraftVertices([]);
							finishDrawing(built, point);
							return;
						}
					}

					const nextVertices = [...current.draftVertices, point];
					setDraftVertices(nextVertices);
					current.onChangeAoi(null);
					redrawOverlay({ aoi: null, isValidAoi: true, rectStart: null, draftVertices: nextVertices, cursorCoord: point });
				});

				map.on('dblclick', (event: MapMouseEvent) => {
					const current = stateRef.current;
					if (current.toolMode !== 'polygon' || current.draftVertices.length < 3) {
						return;
					}
					event.preventDefault();
					const built = buildClosedPolygonFromVertices(current.draftVertices);
					if (built) {
						setDraftVertices([]);
						finishDrawing(built, current.cursorCoord);
					}
				});

				mapRef.current = map;
				resizeObserver = new ResizeObserver(() => map.resize());
				resizeObserver.observe(container);
				map.getCanvas().style.cursor =
					stateRef.current.toolMode === 'pan' ? '' : 'crosshair';
				if (stateRef.current.toolMode === 'pan') {
					map.doubleClickZoom.enable();
				} else {
					map.doubleClickZoom.disable();
				}
				if (map.getStyle()) {
					ensureLayersAndSync();
				}
			} catch {
				if (!disposed) {
					setWebglError(
						'Contexto WebGL indisponível neste navegador/ambiente. Utilize o botão "Importar arquivo" para informar a AOI.',
					);
				}
			}
		})();

		return () => {
			disposed = true;
			listenersAbort.abort();
			styleReadyRef.current = false;
			resizeObserver?.disconnect();
			if (instance) {
				instance.remove();
				mapRef.current = null;
			}
		};
	}, [syncMapOverlayNow, mapRef, styleReadyRef, stateRef, latestOverlayRef, shapesRef, containerRef, setCursorCoord, setRectStart, setDraftVertices, setToolMode, setWebglError]);
}
