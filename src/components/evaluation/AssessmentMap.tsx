'use client';

import type { GeoJSONSource, Map as MapLibreMapInstance } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import type { SharpBackground } from '@/hooks/useRunSharpImage';
import { loadMapLibreGl } from '@/lib/geo/loadMapLibre';
import { buildBasemapStyle } from '@/lib/geo/mapStyles';
import type { LonLat } from '@/lib/geo/vertexEditing';

const SOURCE_ID = 'sicam-assessment';
const SHARP_ID = 'sicam-assessment-sharp';

export interface MapShape {
	color: string;
	geometry: GeoJSON.Geometry;
	width?: number;
}

export type Bounds = [west: number, south: number, east: number, north: number];

// Retângulo que cobre os anéis; null quando não há nenhum
export function boundsOf(rings: number[][][]): Bounds | null {
	const points = rings.flat();
	if (points.length === 0) {
		return null;
	}
	const longitudes = points.map((point) => point[0]!);
	const latitudes = points.map((point) => point[1]!);
	return [Math.min(...longitudes), Math.min(...latitudes), Math.max(...longitudes), Math.max(...latitudes)];
}

const FIT = { padding: 40, maxZoom: 17 };

export interface AssessmentMapProps {
	lot: { type: 'Polygon'; coordinates: number[][][] };
	shapes: MapShape[];
	background: SharpBackground;
	showSharp: boolean;
	// Área para aproximar; sem ela o mapa enquadra o lote
	focus: Bounds | null;
	// Só existe enquanto se desenha: cada clique no mapa vira um ponto
	onPick?: (point: LonLat) => void;
}

function buildCollection(lot: AssessmentMapProps['lot'], shapes: MapShape[]): GeoJSON.FeatureCollection {
	return {
		type: 'FeatureCollection',
		features: [
			{ type: 'Feature', properties: { kind: 'lot' }, geometry: lot },
			...shapes.map((shape) => ({
				type: 'Feature' as const,
				properties: { kind: 'shape', color: shape.color, width: shape.width ?? 2.5 },
				geometry: shape.geometry,
			})),
		],
	};
}

// Mapa da conferência: a imagem de 2 m por baixo e os contornos por cima
export function AssessmentMap({ lot, shapes, background, showSharp, focus, onPick }: AssessmentMapProps) {
	const [mapReady, setMapReady] = useState(false);
	const [mapFailed, setMapFailed] = useState(false);
	const containerRef = useRef<HTMLDivElement | null>(null);
	const mapRef = useRef<MapLibreMapInstance | null>(null);
	const dataRef = useRef(buildCollection(lot, shapes));
	dataRef.current = buildCollection(lot, shapes);
	const pickRef = useRef(onPick);
	pickRef.current = onPick;
	const viewRef = useRef<Bounds>(focus!);
	viewRef.current = focus ?? boundsOf([lot.coordinates[0]!])!;

	// Cria o mapa uma única vez, enquadrando o lote
	useEffect(() => {
		let disposed = false;
		let map: MapLibreMapInstance | null = null;

		async function createMap() {
			try {
				const { Map: MapLibreMap, NavigationControl } = await loadMapLibreGl();
				if (disposed || !containerRef.current) {
					return;
				}
				map = new MapLibreMap({
					container: containerRef.current,
					style: buildBasemapStyle('satellite'),
					bounds: viewRef.current,
					fitBoundsOptions: FIT,
					attributionControl: false,
				});
				map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

				const instance = map;
				instance.on('load', () => {
					instance.addSource(SOURCE_ID, { type: 'geojson', data: dataRef.current });
					instance.addLayer({
						id: 'assessment-halo',
						type: 'line',
						source: SOURCE_ID,
						filter: ['==', ['get', 'kind'], 'shape'],
						paint: { 'line-color': '#000000', 'line-opacity': 0.55, 'line-width': ['+', ['get', 'width'], 1.6] },
					});
					instance.addLayer({
						id: 'assessment-lines',
						type: 'line',
						source: SOURCE_ID,
						filter: ['==', ['get', 'kind'], 'shape'],
						paint: { 'line-color': ['get', 'color'], 'line-width': ['get', 'width'] },
					});
					instance.addLayer({
						id: 'assessment-lot',
						type: 'line',
						source: SOURCE_ID,
						filter: ['==', ['get', 'kind'], 'lot'],
						paint: { 'line-color': '#f8fafc', 'line-width': 1.5, 'line-dasharray': [3, 2] },
					});
					instance.addLayer({
						id: 'assessment-points',
						type: 'circle',
						source: SOURCE_ID,
						filter: ['==', ['geometry-type'], 'Point'],
						paint: { 'circle-color': ['get', 'color'], 'circle-radius': 5, 'circle-stroke-color': '#000000', 'circle-stroke-width': 1.5 },
					});
					setMapReady(true);
				});
				instance.on('click', (event) => pickRef.current?.([event.lngLat.lng, event.lngLat.lat]));
				mapRef.current = instance;
			} catch {
				if (!disposed) {
					setMapFailed(true);
				}
			}
		}

		void createMap();

		return () => {
			disposed = true;
			map?.remove();
			mapRef.current = null;
		};
		// O lote não muda enquanto a tela está aberta
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	useEffect(() => {
		if (mapReady) {
			(mapRef.current!.getSource(SOURCE_ID) as GeoJSONSource).setData(dataRef.current);
		}
	}, [shapes, mapReady]);

	const focusKey = focus?.join(',');

	useEffect(() => {
		if (mapReady) {
			mapRef.current!.fitBounds(viewRef.current, { ...FIT, duration: 0 });
		}
	}, [focusKey, mapReady]);

	const sharpImage = background.image;

	// Põe a imagem de 2 m por baixo das linhas assim que ela chega
	useEffect(() => {
		const map = mapRef.current;
		if (!mapReady || !map || !sharpImage) {
			return;
		}
		map.addSource(SHARP_ID, {
			type: 'image',
			url: sharpImage.imageDataUri,
			coordinates: sharpImage.coordinates as [LonLat, LonLat, LonLat, LonLat],
		});
		map.addLayer({ id: SHARP_ID, type: 'raster', source: SHARP_ID, paint: { 'raster-fade-duration': 0 } }, 'assessment-halo');
	}, [sharpImage, mapReady]);

	useEffect(() => {
		const map = mapRef.current;
		if (mapReady && map?.getLayer(SHARP_ID)) {
			map.setLayoutProperty(SHARP_ID, 'visibility', showSharp ? 'visible' : 'none');
		}
	}, [showSharp, sharpImage, mapReady]);

	return (
		<div className="space-y-2">
			{mapFailed ? (
				<p role="alert" className="text-xs font-semibold text-red-700">
					Mapa indisponível neste navegador; não é possível conferir a marcação aqui.
				</p>
			) : null}
			<div className={`h-[520px] w-full overflow-hidden rounded-lg bg-slate-900 ${onPick ? 'cursor-crosshair' : ''}`}>
				<div ref={containerRef} className="h-full w-full" />
			</div>
		</div>
	);
}
