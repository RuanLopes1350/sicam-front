'use client';

import type { Map as MapLibreMapInstance } from 'maplibre-gl';
import { type RefObject, useCallback, useEffect, useRef } from 'react';
import { MAX_VIEW_ZOOM } from '@/lib/geo/swipeMapLayers';

type Bounds = [number, number, number, number];

// Zoom máximo ao enquadrar a AOI com imagem Sentinel-2 (acima disso a imagem de 10 m fica borrada)
export const SENTINEL_FIT_ZOOM = 14.2;
const SENTINEL_FOCUS_ZOOM = 15.2;

// Folga em volta da AOI para o limite de recuo: 60% da largura e da altura de cada lado
const MAX_BOUNDS_PADDING_RATIO = 0.6;
const MIN_BOUNDS_PADDING_DEG = 0.003;

export interface SwipeMapCameraParams {
	mapT0Ref: RefObject<MapLibreMapInstance | null>;
	mapT1Ref: RefObject<MapLibreMapInstance | null>;
	mapsReady: boolean;
	// Retângulo da AOI (ou da primeira imagem); null enquanto não se sabe onde olhar
	defaultBounds: Bounds | null;
	isHiResMode: boolean;
	// Polígono que o usuário pediu para ver de perto na tabela
	focusTargetBounds: Bounds | null;
	focusSequence: number;
}

// Cuida da câmera dos dois mapas: primeiro enquadramento, limite de recuo e foco em um polígono.
// Devolve `fitMapsToBounds`, usado também pelos botões "Enquadrar AOI".
export function useSwipeMapCamera({
	mapT0Ref,
	mapT1Ref,
	mapsReady,
	defaultBounds,
	isHiResMode,
	focusTargetBounds,
	focusSequence,
}: SwipeMapCameraParams) {
	const hasFittedInitialRef = useRef(false);

	const fitMapsToBounds = useCallback(
		(bounds: Bounds, duration = 500, maxZoom = MAX_VIEW_ZOOM) => {
			const [minLon, minLat, maxLon, maxLat] = bounds;
			const target: [[number, number], [number, number]] = [
				[minLon, minLat],
				[maxLon, maxLat],
			];
			mapT1Ref.current?.fitBounds(target, { padding: 56, maxZoom, duration });
			mapT0Ref.current?.fitBounds(target, { padding: 56, maxZoom, duration });
		},
		[mapT0Ref, mapT1Ref],
	);

	// Primeiro enquadramento: uma única vez, sem animação
	useEffect(() => {
		if (!hasFittedInitialRef.current && defaultBounds && mapT1Ref.current) {
			hasFittedInitialRef.current = true;
			fitMapsToBounds(defaultBounds, 0, isHiResMode ? MAX_VIEW_ZOOM : SENTINEL_FIT_ZOOM);
		}
	}, [defaultBounds, fitMapsToBounds, isHiResMode, mapsReady, mapT1Ref]);

	// Limite de recuo: nunca mais longe do que a AOI inteira com uma folga, em vez do planeta todo
	useEffect(() => {
		if (!defaultBounds || !mapsReady) return;
		const applyLimits = () => {
			const [minLon, minLat, maxLon, maxLat] = defaultBounds;
			const padLon = Math.max((maxLon - minLon) * MAX_BOUNDS_PADDING_RATIO, MIN_BOUNDS_PADDING_DEG);
			const padLat = Math.max((maxLat - minLat) * MAX_BOUNDS_PADDING_RATIO, MIN_BOUNDS_PADDING_DEG);
			const padded: [[number, number], [number, number]] = [
				[minLon - padLon, minLat - padLat],
				[maxLon + padLon, maxLat + padLat],
			];
			// Com os mapas prontos, as duas referências estão preenchidas
			for (const map of [mapT0Ref.current, mapT1Ref.current] as MapLibreMapInstance[]) {
				const camera = map.cameraForBounds(padded, { padding: 0 });
				if (camera?.zoom != null) {
					map.setMinZoom(camera.zoom);
					map.setMaxBounds(padded);
				}
			}
		};
		applyLimits();
		// A janela mudou de tamanho: o zoom mínimo precisa ser recalculado
		window.addEventListener('resize', applyLimits);
		return () => window.removeEventListener('resize', applyLimits);
	}, [defaultBounds, mapsReady, mapT0Ref, mapT1Ref]);

	// Foco pedido pelo usuário (botão de zoom na tabela de polígonos)
	useEffect(() => {
		if (focusTargetBounds && focusSequence > 0) {
			fitMapsToBounds(focusTargetBounds, 550, isHiResMode ? MAX_VIEW_ZOOM : SENTINEL_FOCUS_ZOOM);
		}
	}, [focusTargetBounds, focusSequence, fitMapsToBounds, isHiResMode]);

	return { fitMapsToBounds };
}
