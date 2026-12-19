'use client';

import type { FeatureCollection } from 'geojson';
import type { GeoJSONSource, Map as MapLibreMapInstance, MapLayerMouseEvent } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { BasemapSwitcher } from '@/components/geo/BasemapSwitcher';
import { computePolygonBbox } from '@/lib/geo/aoiGeometry';
import {
	buildCasesFeatureCollection,
	type CasesOverviewMapItem,
	computeCombinedBounds,
	installCasesOverviewLayers,
	OVERVIEW_FILL_LAYER_ID,
	OVERVIEW_SOURCE_ID,
} from '@/lib/geo/casesOverviewLayers';
import { loadMapLibreGl } from '@/lib/geo/loadMapLibre';
import {
	type BasemapVariant,
	buildBasemapStyle,
	DEFAULT_RONDONIA_VIEW,
} from '@/lib/geo/mapStyles';

export type { CasesOverviewMapItem };

export interface CasesOverviewMapProps {
	cases: readonly CasesOverviewMapItem[];
	selectedCaseId?: string | null;
	focusCaseId?: string | null;
	focusTrigger?: number;
	onSelectCase?: (caseId: string) => void;
}

export function CasesOverviewMap({
	cases,
	selectedCaseId = null,
	focusCaseId = null,
	focusTrigger = 0,
	onSelectCase,
}: CasesOverviewMapProps) {
	const containerRef = useRef<HTMLDivElement | null>(null);
	const mapRef = useRef<MapLibreMapInstance | null>(null);
	const [basemap, setBasemap] = useState<BasemapVariant>('satellite');
	const [webglUnavailable, setWebglUnavailable] = useState(false);
	// O mapa é criado de forma assíncrona: os efeitos de enquadramento só podem rodar depois dele existir
	const [mapReady, setMapReady] = useState(false);

	const onSelectRef = useRef(onSelectCase);
	onSelectRef.current = onSelectCase;

	const latestDataRef = useRef<FeatureCollection>(buildCasesFeatureCollection(cases, selectedCaseId));
	latestDataRef.current = buildCasesFeatureCollection(cases, selectedCaseId);

	useEffect(() => {
		// O contêiner sempre existe depois da montagem e este efeito só roda no navegador
		const container = containerRef.current as HTMLDivElement;

		let disposed = false;
		let instance: MapLibreMapInstance | null = null;
		let resizeObserver: ResizeObserver | null = null;

		void (async () => {
			try {
				const { Map: MapLibreMap, NavigationControl, ScaleControl } = await loadMapLibreGl();
				if (disposed) return;

				instance = new MapLibreMap({
					container,
					style: buildBasemapStyle('satellite'),
					center: DEFAULT_RONDONIA_VIEW.center,
					zoom: DEFAULT_RONDONIA_VIEW.zoom,
					attributionControl: false,
				});

				instance.addControl(new NavigationControl({ showCompass: false }), 'top-right');
				instance.addControl(
					new ScaleControl({ maxWidth: 100, unit: 'metric' }),
					'bottom-right',
				);

				instance.on('style.load', () => {
					if (!instance) return;
					installCasesOverviewLayers(instance, latestDataRef.current);
				});

				instance.on('click', OVERVIEW_FILL_LAYER_ID, (event: MapLayerMouseEvent) => {
					const clickedId = event.features?.[0]?.properties?.id;
					if (typeof clickedId === 'string') {
						onSelectRef.current?.(clickedId);
					}
				});

				instance.on('mouseenter', OVERVIEW_FILL_LAYER_ID, () => {
					if (instance) instance.getCanvas().style.cursor = 'pointer';
				});

				instance.on('mouseleave', OVERVIEW_FILL_LAYER_ID, () => {
					if (instance) instance.getCanvas().style.cursor = '';
				});

				mapRef.current = instance;
				setMapReady(true);

				resizeObserver = new ResizeObserver(() => instance?.resize());
				resizeObserver.observe(container);
			} catch {
				if (!disposed) {
					setWebglUnavailable(true);
				}
			}
		})();

		return () => {
			disposed = true;
			resizeObserver?.disconnect();
			if (instance) {
				instance.remove();
				mapRef.current = null;
				setMapReady(false);
			}
		};
	}, []);

	useEffect(() => {
		const map = mapRef.current;
		if (!map) return;
		map.setStyle(buildBasemapStyle(basemap));
	}, [basemap]);

	useEffect(() => {
		const map = mapRef.current;
		if (!map || !map.isStyleLoaded()) return;
		installCasesOverviewLayers(map, latestDataRef.current);
		const src = map.getSource(OVERVIEW_SOURCE_ID) as GeoJSONSource | undefined;
		src?.setData(latestDataRef.current);
	});

	// Enquadra todas as AOIs listadas quando o conjunto muda
	useEffect(() => {
		const map = mapRef.current;
		if (!map || cases.length === 0) return;
		const combined = computeCombinedBounds(cases);
		if (!combined) return;
		map.fitBounds(
			[
				[combined[0], combined[1]],
				[combined[2], combined[3]],
			],
			{ padding: 48, maxZoom: 14, duration: 500 },
		);
	}, [cases, mapReady]);

	// Enquadra caso específico solicitado pelo botão "Mapa" na tabela
	useEffect(() => {
		const map = mapRef.current;
		if (!map || !focusCaseId || focusTrigger <= 0) return;
		const target = cases.find((c) => c.id === focusCaseId);
		const bbox = computePolygonBbox(target?.aoiGeoJson);
		if (!bbox) return;
		map.fitBounds(
			[
				[bbox[0], bbox[1]],
				[bbox[2], bbox[3]],
			],
			{ padding: 56, maxZoom: 15, duration: 650 },
		);
	}, [cases, focusCaseId, focusTrigger, mapReady]);

	return (
		<div className="relative h-full min-h-[18rem] w-full overflow-hidden rounded-xl border border-surface-border bg-slate-900">
			{webglUnavailable ? (
				<div className="flex h-full items-center justify-center px-6 py-10 text-xs text-slate-300">
					Mapa indisponível neste dispositivo ({cases.length} área(s) carregada(s)).
				</div>
			) : (
				<div ref={containerRef} className="absolute inset-0" />
			)}
			<div className="absolute bottom-8 right-3 z-10">
				<BasemapSwitcher basemap={basemap} onChange={setBasemap} />
			</div>
		</div>
	);
}
