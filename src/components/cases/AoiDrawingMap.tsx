'use client';

import type { Feature, FeatureCollection } from 'geojson';
import { Layers } from 'lucide-react';
import type { GeoJSONSource, Map as MapLibreMapInstance } from 'maplibre-gl';
import { useCallback, useEffect, useRef, useState } from 'react';
import { type AoiMapLiveState, useAoiMapInstance } from '@/hooks/useAoiMapInstance';
import { BasemapSwitcher } from '@/components/geo/BasemapSwitcher';
import { AoiGotoForm, AoiStatusBar, AoiToolbar } from '@/components/cases/AoiDrawingControls';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import {
	type AoiOverlayToolMode,
	buildAoiOverlayFeatureCollection,
} from '@/lib/geo/aoiDraftOverlay';
import {
	buildClosedPolygonFromVertices,
	computePolygonBbox,
} from '@/lib/geo/aoiGeometry';
import { parseCoordinateInput } from '@/lib/geo/coordinateParser';
import {
	installVectorOverlayLayers,
	type ReferenceShapes,
	SOURCE_ID,
	syncReferenceShapes,
} from '@/lib/geo/aoiMapLayers';
import {
	type BasemapVariant,
	buildBasemapStyle,
} from '@/lib/geo/mapStyles';
import type { AoiPolygonGeoJson } from '@/types/api';

export type DrawingToolMode = AoiOverlayToolMode;

export interface AoiDrawingMapProps {
	aoi: AoiPolygonGeoJson | null;
	isValidAoi: boolean;
	municipalityBbox: [number, number, number, number] | null;
	// Divisão territorial real do município em foco (Feature GeoJSON)
	municipalityShape?: Feature | null;
	stateShape?: Feature | null;
	countryShape?: Feature | null;
	focusBounds: [number, number, number, number] | null;
	focusSequence: number;
	onChangeAoi: (nextAoi: AoiPolygonGeoJson | null) => void;
	onOpenGeoJsonModal: () => void;
}

export function AoiDrawingMap({
	aoi,
	isValidAoi,
	municipalityBbox,
	municipalityShape = null,
	stateShape = null,
	countryShape = null,
	focusBounds,
	focusSequence,
	onChangeAoi,
	onOpenGeoJsonModal,
}: AoiDrawingMapProps) {
	const [gotoPoint, setGotoPoint] = useState<[number, number] | null>(null);
	const [gotoText, setGotoText] = useState('');
	const [gotoError, setGotoError] = useState<string | null>(null);
	const shapesRef = useRef<ReferenceShapes>({ municipality: null, state: null, country: null, gotoPoint: null });
	shapesRef.current = { municipality: municipalityShape, state: stateShape, country: countryShape, gotoPoint };
	const containerRef = useRef<HTMLDivElement | null>(null);
	const mapRef = useRef<MapLibreMapInstance | null>(null);
	const styleReadyRef = useRef(false);
	const prevBasemapRef = useRef<BasemapVariant>('satellite');

	const [basemap, setBasemap] = useState<BasemapVariant>('satellite');
	const [toolMode, setToolMode] = useState<DrawingToolMode>('pan');
	const [rectStart, setRectStart] = useState<[number, number] | null>(null);
	const [draftVertices, setDraftVertices] = useState<[number, number][]>([]);
	const [cursorCoord, setCursorCoord] = useState<[number, number] | null>(null);
	const [webglError, setWebglError] = useState<string | null>(null);

	// Os ouvintes do mapa são criados uma vez só; por isso leem o estado mais recente por esta referência
	const liveState: AoiMapLiveState = {
		toolMode,
		aoi,
		isValidAoi,
		municipalityBbox,
		rectStart,
		draftVertices,
		cursorCoord,
		onChangeAoi,
	};
	const stateRef = useRef(liveState);
	stateRef.current = liveState;

	const buildOverlayGeoJson = useCallback(
		(): FeatureCollection =>
			buildAoiOverlayFeatureCollection({
				toolMode,
				aoi,
				isValidAoi,
				municipalityBbox,
				rectStart,
				draftVertices,
				cursorCoord,
			}),
		[aoi, cursorCoord, draftVertices, isValidAoi, municipalityBbox, rectStart, toolMode],
	);

	const latestOverlayRef = useRef<FeatureCollection>({
		type: 'FeatureCollection',
		features: [],
	});
	latestOverlayRef.current = buildOverlayGeoJson();

	const syncMapOverlayNow = useCallback(
		(map: MapLibreMapInstance | null, collection: FeatureCollection) => {
			latestOverlayRef.current = collection;
			if (!map) return;
			try {
				if (!map.getSource(SOURCE_ID)) {
					installVectorOverlayLayers(map, collection);
					styleReadyRef.current = true;
				}
				const src = map.getSource(SOURCE_ID) as GeoJSONSource | undefined;
				src?.setData(collection);
			} catch {
				// Estilo ainda em transição: os eventos style.load/styledata reaplicam latestOverlayRef.current
			}
		},
		[],
	);

	useAoiMapInstance({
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
	});

	// Troca estilo base somente quando usuário alterna Satélite / OSM / Grade Offline
	useEffect(() => {
		if (prevBasemapRef.current === basemap) {
			return;
		}
		prevBasemapRef.current = basemap;
		const map = mapRef.current;
		if (!map) return;
		styleReadyRef.current = false;
		map.setStyle(buildBasemapStyle(basemap));
	}, [basemap]);

	// Sincroniza cursor e doubleClickZoom conforme ferramenta ativa
	useEffect(() => {
		const map = mapRef.current;
		if (!map) return;
		const canvas = map.getCanvas();
		canvas.style.cursor = toolMode === 'pan' ? '' : 'crosshair';
		if (toolMode === 'pan') {
			map.doubleClickZoom.enable();
		} else {
			map.doubleClickZoom.disable();
		}
	}, [toolMode]);

	// Atualiza fonte GeoJSON reativamente sem depender de map.isStyleLoaded() (tiles raster externos podem estar pendentes)
	useEffect(() => {
		const nextCollection = buildOverlayGeoJson();
		syncMapOverlayNow(mapRef.current, nextCollection);
	}, [buildOverlayGeoJson, syncMapOverlayNow]);

	// Desenha as referências territoriais (município, UF, fronteira nacional) e o ponto buscado
	useEffect(() => {
		const map = mapRef.current;
		if (!map) return;
		try {
			syncReferenceShapes(map, { municipality: municipalityShape, state: stateShape, country: countryShape, gotoPoint });
		} catch {
			// Estilo em transição: ensureLayersAndSync reaplica as formas ao concluir
		}
	}, [municipalityShape, stateShape, countryShape, gotoPoint]);

	function handleGoto() {
		const parsed = parseCoordinateInput(gotoText);
		if (!parsed) {
			setGotoError('Coordenada inválida. Use graus decimais (-12,7405 -60,1452) ou graus, minutos e segundos (12° 44\' 25" S 60° 08\' 42" W).');
			return;
		}
		setGotoError(null);
		const pt: [number, number] = [parsed.lon, parsed.lat];
		setGotoPoint(pt);
		mapRef.current?.flyTo({ center: pt, zoom: 15, duration: 900 });
	}

	// Enquadra município IBGE ou GeoJSON recém-importado
	useEffect(() => {
		const map = mapRef.current;
		if (!map || !focusBounds || focusSequence <= 0) {
			return;
		}
		const [minLon, minLat, maxLon, maxLat] = focusBounds;
		map.fitBounds(
			[
				[minLon, minLat],
				[maxLon, maxLat],
			],
			{ padding: 52, maxZoom: 15, duration: 750 },
		);
	}, [focusBounds, focusSequence]);

	function handleSelectTool(mode: DrawingToolMode) {
		setToolMode(mode);
		setRectStart(null);
		// Navegar mantém os vértices já marcados; os outros modos começam um desenho novo
		if (mode !== 'pan') {
			setDraftVertices([]);
		}
	}

	function handleClearGoto() {
		setGotoPoint(null);
		setGotoText('');
		setGotoError(null);
	}

	function handleFinishPolygon() {
		const built = buildClosedPolygonFromVertices(draftVertices);
		if (built) {
			setDraftVertices([]);
			onChangeAoi(built);
			setToolMode('pan');
		}
	}

	function handleClearAll() {
		setRectStart(null);
		setDraftVertices([]);
		onChangeAoi(null);
	}

	function handleFitCurrentAoi() {
		const bbox = computePolygonBbox(aoi);
		const map = mapRef.current;
		if (!bbox || !map) return;
		map.fitBounds(
			[
				[bbox[0], bbox[1]],
				[bbox[2], bbox[3]],
			],
			{ padding: 56, maxZoom: 15, duration: 600 },
		);
	}

	return (
		<Card className="overflow-hidden">
			<CardHeader className="space-y-3 bg-slate-50/80 pb-3">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<CardTitle className="flex items-center gap-2">
						<Layers className="h-4 w-4 text-brand-600" aria-hidden="true" />
						Carta WebGL de Delimitação da Área de Interesse (AOI)
					</CardTitle>

					<BasemapSwitcher basemap={basemap} onChange={setBasemap} />
				</div>

				<AoiToolbar
					toolMode={toolMode}
					draftVertexCount={draftVertices.length}
					hasAoi={aoi !== null}
					hasRectStart={rectStart !== null}
					onSelectTool={handleSelectTool}
					onOpenGeoJsonModal={onOpenGeoJsonModal}
					onUndoVertex={() => setDraftVertices((previous) => previous.slice(0, -1))}
					onFinishPolygon={handleFinishPolygon}
					onFitAoi={handleFitCurrentAoi}
					onClearAll={handleClearAll}
				/>

				<AoiGotoForm
					text={gotoText}
					onTextChange={setGotoText}
					error={gotoError}
					hasPoint={gotoPoint !== null}
					onSubmit={handleGoto}
					onClear={handleClearGoto}
				/>
			</CardHeader>

			<CardContent className="p-0">
				{webglError ? (
					<div className="p-4">
						<AlertBanner
							variant="warning"
							title="Modo sem aceleração WebGL"
							message={webglError}
						/>
					</div>
				) : null}

				<div className="relative h-[480px] w-full bg-slate-900">
					<div ref={containerRef} className="h-full w-full" />

					<AoiStatusBar
						cursorCoord={cursorCoord}
						toolMode={toolMode}
						hasRectStart={rectStart !== null}
						draftVertexCount={draftVertices.length}
					/>
				</div>
			</CardContent>
		</Card>
	);
}
