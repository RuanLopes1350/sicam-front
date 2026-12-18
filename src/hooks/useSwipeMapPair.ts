'use client';

import type { Map as MapLibreMapInstance, MapLayerMouseEvent } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { loadMapLibreGl } from '@/lib/geo/loadMapLibre';
import { buildBasemapStyle, DEFAULT_RONDONIA_VIEW } from '@/lib/geo/mapStyles';
import { FEATURES_FILL_LAYER_ID, MAX_VIEW_ZOOM } from '@/lib/geo/swipeMapLayers';

// Zoom a partir do qual a imagem Sentinel-2 de 10 m já aparece "esticada"
const OVER_ZOOM_THRESHOLD = 15.2;

// Cria os dois mapas da cortina (T0 e T1), mantém a câmera dos dois igual e liga o clique nos polígonos.
// Devolve as referências e o estado de que a tela precisa; quem desenha as camadas é o componente,
// que guarda em `syncBothRef` a função de sincronização chamada quando o estilo de cada mapa fica pronto.
export function useSwipeMapPair(onSelectFeature: (featureId: string) => void) {
	const stageRef = useRef<HTMLDivElement | null>(null);
	const containerT0Ref = useRef<HTMLDivElement | null>(null);
	const containerT1Ref = useRef<HTMLDivElement | null>(null);
	const mapT0Ref = useRef<MapLibreMapInstance | null>(null);
	const mapT1Ref = useRef<MapLibreMapInstance | null>(null);
	const styleReadyT0Ref = useRef(false);
	const styleReadyT1Ref = useRef(false);
	const isSyncingRef = useRef(false);
	const syncBothRef = useRef<() => void>(() => undefined);
	const [mapsReady, setMapsReady] = useState(false);
	const [isOverZoomed, setIsOverZoomed] = useState(false);
	const [webglUnavailable, setWebglUnavailable] = useState(false);

	const onSelectFeatureRef = useRef(onSelectFeature);
	onSelectFeatureRef.current = onSelectFeature;

	useEffect(() => {
		// Os dois contêineres sempre existem depois da montagem e este efeito só roda no navegador
		const containerT0 = containerT0Ref.current as HTMLDivElement;
		const containerT1 = containerT1Ref.current as HTMLDivElement;

		let disposed = false;
		let instT0: MapLibreMapInstance | null = null;
		let resizeObserver: ResizeObserver | null = null;
		let instT1: MapLibreMapInstance | null = null;

		const mirrorCamera = (src: MapLibreMapInstance, dst: MapLibreMapInstance) => {
			if (isSyncingRef.current) return;
			isSyncingRef.current = true;
			dst.jumpTo({
				center: src.getCenter(),
				zoom: src.getZoom(),
				bearing: src.getBearing(),
				pitch: src.getPitch(),
			});
			isSyncingRef.current = false;
		};

		const bindFeatureInteractions = (map: MapLibreMapInstance) => {
			map.on('click', FEATURES_FILL_LAYER_ID, (event: MapLayerMouseEvent) => {
				const clickedId = event.features?.[0]?.properties?.id;
				if (typeof clickedId === 'string') {
					onSelectFeatureRef.current(clickedId);
				}
			});
			map.on('mouseenter', FEATURES_FILL_LAYER_ID, () => {
				map.getCanvas().style.cursor = 'pointer';
			});
			map.on('mouseleave', FEATURES_FILL_LAYER_ID, () => {
				map.getCanvas().style.cursor = '';
			});
		};

		void (async () => {
			try {
				const { Map: MapLibreMap, NavigationControl, ScaleControl } = await loadMapLibreGl();
				if (disposed) {
					return;
				}

				const baseStyle = buildBasemapStyle('satellite');
				instT1 = new MapLibreMap({
					container: containerT1,
					style: baseStyle,
					center: DEFAULT_RONDONIA_VIEW.center,
					zoom: DEFAULT_RONDONIA_VIEW.zoom,
					maxZoom: MAX_VIEW_ZOOM,
					attributionControl: false,
				});

				instT0 = new MapLibreMap({
					container: containerT0,
					style: baseStyle,
					center: DEFAULT_RONDONIA_VIEW.center,
					zoom: DEFAULT_RONDONIA_VIEW.zoom,
					maxZoom: MAX_VIEW_ZOOM,
					attributionControl: false,
				});

				instT1.addControl(new NavigationControl({ showCompass: false }), 'top-right');
				instT1.addControl(new ScaleControl({ maxWidth: 110, unit: 'metric' }), 'bottom-right');

				const markReadyT0 = () => {
					styleReadyT0Ref.current = true;
					syncBothRef.current();
				};
				const markReadyT1 = () => {
					styleReadyT1Ref.current = true;
					syncBothRef.current();
				};

				instT0.on('style.load', markReadyT0);
				instT0.on('load', markReadyT0);
				instT0.on('styledata', markReadyT0);
				instT1.on('style.load', markReadyT1);
				instT1.on('load', markReadyT1);
				instT1.on('styledata', markReadyT1);

				instT0.on('move', () => {
					if (instT0 && instT1) mirrorCamera(instT0, instT1);
				});
				instT1.on('move', () => {
					if (instT0 && instT1) mirrorCamera(instT1, instT0);
				});
				const mapT1 = instT1;
				mapT1.on('zoom', () => {
					const nextOverZoom = mapT1.getZoom() > OVER_ZOOM_THRESHOLD;
					setIsOverZoomed((prev) => (prev === nextOverZoom ? prev : nextOverZoom));
				});

				bindFeatureInteractions(instT0);
				bindFeatureInteractions(instT1);

				mapT0Ref.current = instT0;
				mapT1Ref.current = instT1;
				setMapsReady(true);
				const stageEl = stageRef.current;
				if (stageEl) {
					resizeObserver = new ResizeObserver(() => {
						instT0?.resize();
						instT1?.resize();
					});
					resizeObserver.observe(stageEl);
				}
				markReadyT0();
				markReadyT1();
			} catch {
				if (!disposed) {
					setWebglUnavailable(true);
				}
			}
		})();

		return () => {
			disposed = true;
			styleReadyT0Ref.current = false;
			styleReadyT1Ref.current = false;
			instT0?.remove();
			instT1?.remove();
			resizeObserver?.disconnect();
			mapT0Ref.current = null;
			mapT1Ref.current = null;
			setMapsReady(false);
		};
	}, []);

	return {
		stageRef,
		containerT0Ref,
		containerT1Ref,
		mapT0Ref,
		mapT1Ref,
		styleReadyT0Ref,
		styleReadyT1Ref,
		mapsReady,
		isOverZoomed,
		webglUnavailable,
		syncBothRef,
	};
}
