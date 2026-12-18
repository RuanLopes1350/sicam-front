'use client';

import type { FeatureCollection } from 'geojson';
import { Eye } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BasemapSwitcher } from '@/components/geo/BasemapSwitcher';
import { OverZoomWarning, resolutionBadgeText, SwipeCurtainFooter, SwipeMapStage } from '@/components/runs/SwipeMapStage';
import { SwipeMapToolbar, WaybackGapWarning, WaybackVintagePicker } from '@/components/runs/SwipeMapControls';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import type { LoadedRasterMap } from '@/hooks/useRunRasters';
import { SENTINEL_FIT_ZOOM, useSwipeMapCamera } from '@/hooks/useSwipeMapCamera';
import { useSwipeCurtain } from '@/hooks/useSwipeCurtain';
import { useSwipeMapPair } from '@/hooks/useSwipeMapPair';
import { computePolygonBbox } from '@/lib/geo/aoiGeometry';
import { forgetWaybackRelease, MAX_VIEW_ZOOM, syncMapLayers } from '@/lib/geo/swipeMapLayers';
import {
	type BasemapVariant,
	buildBasemapStyle,
} from '@/lib/geo/mapStyles';
import {
	buildSwipeAoiFeatureCollection,
	computeWaybackSentinelGapDays,
	SPECTRAL_MODE_ASSETS,
	type SpectralCompositionMode,
	type SwipeVisualMode,
	WAYBACK_TEMPORAL_GAP_WARN_DAYS,
} from '@/lib/runs/curationLogic';
import { formatDateTimePtBr } from '@/lib/utils/formatters';
import type {
	AoiPolygonGeoJson,
	DetectedFeatureGeoJson,
	WaybackVintageItem,
} from '@/types/api';

export interface MultitemporalSwipeMapProps {
	aoiGeoJson: AoiPolygonGeoJson | null;
	t0AcquiredAt: string;
	t1AcquiredAt: string;
	rasters: LoadedRasterMap;
	isLoadingRasters: boolean;
	waybackVintages?: readonly WaybackVintageItem[];
	selectedT0ReleaseNum?: number | null;
	selectedT1ReleaseNum?: number | null;
	onSelectT0Release?: (releaseNum: number) => void;
	onSelectT1Release?: (releaseNum: number) => void;
	isLoadingWayback?: boolean;
	features: readonly DetectedFeatureGeoJson[];
	selectedFeatureId: string | null;
	focusTargetBounds: [number, number, number, number] | null;
	focusSequence: number;
	onSelectFeature: (featureId: string) => void;
}

export function MultitemporalSwipeMap({
	aoiGeoJson,
	t0AcquiredAt,
	t1AcquiredAt,
	rasters,
	isLoadingRasters,
	waybackVintages = [],
	selectedT0ReleaseNum = null,
	selectedT1ReleaseNum = null,
	onSelectT0Release,
	onSelectT1Release,
	isLoadingWayback = false,
	features,
	selectedFeatureId,
	focusTargetBounds,
	focusSequence,
	onSelectFeature,
}: MultitemporalSwipeMapProps) {
	const { stageRef, containerT0Ref, containerT1Ref, mapT0Ref, mapT1Ref, styleReadyT0Ref, styleReadyT1Ref, mapsReady, isOverZoomed, webglUnavailable, syncBothRef } =
		useSwipeMapPair(onSelectFeature);
	const prevBasemapRef = useRef<BasemapVariant>('satellite');

	const [basemap, setBasemap] = useState<BasemapVariant>('satellite');
	const [visualMode, setVisualMode] = useState<SwipeVisualMode>('hires_wayback');
	const [showMask, setShowMask] = useState(false);
	const [maskOpacity, setMaskOpacity] = useState(0.55);
	const [showAoiOverlay, setShowAoiOverlay] = useState(true);
	const [showVectors, setShowVectors] = useState(true);
	const [rasterResampling, setRasterResampling] = useState<'linear' | 'nearest'>('linear');

	const aoiCollection = useMemo<FeatureCollection>(
		() => buildSwipeAoiFeatureCollection(aoiGeoJson),
		[aoiGeoJson],
	);

	const featuresCollection = useMemo<FeatureCollection>(
		() => ({
			type: 'FeatureCollection',
			features: features.map((feat) => ({
				type: 'Feature',
				id: feat.id,
				geometry: feat.geometry,
				properties: {
					...feat.properties,
					selected: selectedFeatureId === feat.id,
				},
			})),
		}),
		[features, selectedFeatureId],
	);

	const isHiResMode = visualMode === 'hires_wayback';
	const activeSpectralMode: SpectralCompositionMode =
		visualMode === 'false_color' ? 'false_color' : 'rgb';
	const modeAssets = SPECTRAL_MODE_ASSETS[activeSpectralMode];
	const rasterT0 = rasters[modeAssets.t0Asset];
	const rasterT1 = rasters[modeAssets.t1Asset];
	const maskRaster = rasters.delta_ndvi_mask;

	const waybackT0 = useMemo(
		() =>
			waybackVintages.find((v) => v.releaseNum === selectedT0ReleaseNum) ??
			waybackVintages.at(-1),
		[waybackVintages, selectedT0ReleaseNum],
	);
	const waybackT1 = useMemo(
		() =>
			waybackVintages.find((v) => v.releaseNum === selectedT1ReleaseNum) ??
			waybackVintages[0],
		[waybackVintages, selectedT1ReleaseNum],
	);

	const waybackT0GapDays = useMemo(
		() => computeWaybackSentinelGapDays(waybackT0?.effectiveDate, t0AcquiredAt),
		[waybackT0?.effectiveDate, t0AcquiredAt],
	);
	const waybackT1GapDays = useMemo(
		() => computeWaybackSentinelGapDays(waybackT1?.effectiveDate, t1AcquiredAt),
		[waybackT1?.effectiveDate, t1AcquiredAt],
	);
	const hasWaybackTemporalGap =
		isHiResMode &&
		((waybackT0GapDays !== null && waybackT0GapDays > WAYBACK_TEMPORAL_GAP_WARN_DAYS) ||
			(waybackT1GapDays !== null && waybackT1GapDays > WAYBACK_TEMPORAL_GAP_WARN_DAYS));

	const defaultBounds = useMemo<[number, number, number, number] | null>(() => {
		const aoiBbox = computePolygonBbox(aoiGeoJson);
		if (aoiBbox) return aoiBbox;
		const firstRaster = Object.values(rasters).find(Boolean);
		return firstRaster?.bounds4674 ?? null;
	}, [aoiGeoJson, rasters]);

	syncBothRef.current = () => {
		if (mapT0Ref.current) {
			syncMapLayers(mapT0Ref.current, {
				ready: styleReadyT0Ref.current,
				isHiResMode,
				waybackVintage: waybackT0,
				sceneRaster: rasterT0,
				maskRaster: undefined,
				showMask: false,
				maskOpacity,
				showAoiOverlay,
				showVectors,
				sceneResampling: rasterResampling,
				aoiCollection,
				featuresCollection,
			});
		}
		if (mapT1Ref.current) {
			syncMapLayers(mapT1Ref.current, {
				ready: styleReadyT1Ref.current,
				isHiResMode,
				waybackVintage: waybackT1,
				sceneRaster: rasterT1,
				maskRaster,
				showMask,
				maskOpacity,
				showAoiOverlay,
				showVectors,
				sceneResampling: rasterResampling,
				aoiCollection,
				featuresCollection,
			});
		}
	};

	useEffect(() => {
		if (prevBasemapRef.current === basemap) {
			return;
		}
		prevBasemapRef.current = basemap;
		const style = buildBasemapStyle(basemap);
		if (mapT0Ref.current) {
			styleReadyT0Ref.current = false;
			forgetWaybackRelease(mapT0Ref.current);
			mapT0Ref.current.setStyle(style);
		}
		if (mapT1Ref.current) {
			styleReadyT1Ref.current = false;
			forgetWaybackRelease(mapT1Ref.current);
			mapT1Ref.current.setStyle(style);
		}
	}, [basemap]);

	useEffect(() => {
		syncBothRef.current();
	});

	const { fitMapsToBounds } = useSwipeMapCamera({
		mapT0Ref,
		mapT1Ref,
		mapsReady,
		defaultBounds,
		isHiResMode,
		focusTargetBounds,
		focusSequence,
	});
	const { swipePct, setSwipePct, startDragging } = useSwipeCurtain(stageRef);

	return (
		<Card className="overflow-hidden">
			<CardHeader className="space-y-3 bg-slate-50/80 pb-3">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<CardTitle className="flex items-center gap-2">
						<Eye className="h-4 w-4 text-brand-600" aria-hidden="true" />
						Mesa de Inspeção Multitemporal (Cortina Before / After T0 × T1)
					</CardTitle>

					<BasemapSwitcher basemap={basemap} onChange={setBasemap} />
				</div>

				<SwipeMapToolbar
					visualMode={visualMode}
					onVisualModeChange={setVisualMode}
					isHiResMode={isHiResMode}
					showMask={showMask}
					onShowMaskChange={setShowMask}
					maskOpacity={maskOpacity}
					onMaskOpacityChange={setMaskOpacity}
					showAoiOverlay={showAoiOverlay}
					onShowAoiOverlayChange={setShowAoiOverlay}
					showVectors={showVectors}
					onShowVectorsChange={setShowVectors}
					rasterResampling={rasterResampling}
					onRasterResamplingChange={setRasterResampling}
					onFitAoi={
						defaultBounds
							? () => fitMapsToBounds(defaultBounds, 450, isHiResMode ? MAX_VIEW_ZOOM : SENTINEL_FIT_ZOOM)
							: undefined
					}
				/>

				<WaybackVintagePicker
					isHiResMode={isHiResMode}
					isLoadingWayback={isLoadingWayback}
					vintages={waybackVintages}
					t0Release={waybackT0?.releaseNum}
					t1Release={waybackT1?.releaseNum}
					onSelectT0Release={onSelectT0Release}
					onSelectT1Release={onSelectT1Release}
				/>

				{hasWaybackTemporalGap ? (
					<WaybackGapWarning
						t0AcquiredAt={t0AcquiredAt}
						t1AcquiredAt={t1AcquiredAt}
						waybackT0={waybackT0}
						waybackT1={waybackT1}
					/>
				) : null}
			</CardHeader>

			<CardContent className="space-y-3 p-0">
				{isLoadingRasters ? (
					<div className="flex items-center justify-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2 text-xs text-slate-600">
						<Spinner size="sm" />
						<span>Carregando composições PNG autenticadas (T0/T1)...</span>
					</div>
				) : null}

				{webglUnavailable ? (
					<div className="p-4">
						<AlertBanner
							variant="warning"
							title="Visualizador WebGL indisponível neste dispositivo"
							message="As camadas cartográficas continuam disponíveis na tabela e nos pacotes exportados."
						/>
					</div>
				) : null}

				<SwipeMapStage
					stageRef={stageRef}
					containerT0Ref={containerT0Ref}
					containerT1Ref={containerT1Ref}
					swipePct={swipePct}
					onStartDragging={startDragging}
					isHiResMode={isHiResMode}
					t0Label={isHiResMode && waybackT0 ? waybackT0.effectiveDate : formatDateTimePtBr(t0AcquiredAt).slice(0, 10)}
					t1Label={isHiResMode && waybackT1 ? waybackT1.effectiveDate : formatDateTimePtBr(t1AcquiredAt).slice(0, 10)}
					resolutionText={resolutionBadgeText(isHiResMode, waybackT1?.resolutionM, rasterResampling)}
				/>

				{!isHiResMode && isOverZoomed ? (
					<OverZoomWarning onFitAoi={() => defaultBounds && fitMapsToBounds(defaultBounds, 450, SENTINEL_FIT_ZOOM)} />
				) : null}

				<SwipeCurtainFooter swipePct={swipePct} onChange={setSwipePct} />
			</CardContent>
		</Card>
	);
}
