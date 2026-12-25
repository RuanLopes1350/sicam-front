'use client';

import { RotateCcw, Save, Trash2, Undo2, Waves, X } from 'lucide-react';
import type { GeoJSONSource, Map as MapLibreMapInstance, Marker as MapLibreMarker } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/Button';
import type { SharpBackground } from '@/hooks/useRunSharpImage';
import { roundCoord } from '@/lib/geo/aoiGeometry';
import { loadMapLibreGl } from '@/lib/geo/loadMapLibre';
import { buildBasemapStyle } from '@/lib/geo/mapStyles';
import {
	canRemoveVertex,
	closeRings,
	countVertices,
	type EditablePolygon,
	edgeMidpoints,
	insertVertexAfter,
	type LonLat,
	moveVertex,
	type OpenRing,
	openRings,
	removeVertex,
	simplifyRings,
	type VertexPosition,
} from '@/lib/geo/vertexEditing';

// Mesmo limite que a API usa (MAX_AOI_VERTICES)
export const MAX_EDITABLE_VERTICES = 500;
// Acima disso os botões de "inserir vértice" poluem o mapa; simplifique primeiro
const MAX_VERTICES_WITH_MIDPOINTS = 150;
// Meio pixel do Sentinel-2: tira os degraus sem mudar o desenho de forma visível
const SIMPLIFY_TOLERANCE_M = 7;

const SOURCE_ID = 'sicam-vertex-editor';
const SHARP_ID = 'sicam-vertex-sharp';
const CURRENT_MOSAIC_NOTE = 'O fundo é o mosaico atual da Esri, de data desconhecida: confira antes de mover os vértices.';

// Diz, em uma frase, o que está por baixo do desenho
function backgroundNote(background: SharpBackground, showSharp: boolean): string {
	if (background.status === 'loading') {
		return 'Buscando a imagem de 2 m desta data. Na primeira vez pode levar alguns minutos.';
	}
	if (background.status === 'none') {
		return `Não há imagem de 2 m limpa desta data. ${CURRENT_MOSAIC_NOTE}`;
	}
	// Sobrando sem imagem, é porque a busca falhou
	if (!background.image) {
		return `A imagem de 2 m não carregou. Feche e abra o ajuste para tentar de novo. ${CURRENT_MOSAIC_NOTE}`;
	}
	if (!showSharp) {
		return CURRENT_MOSAIC_NOTE;
	}
	const [year, month, day] = background.image.acquiredAt.slice(0, 10).split('-');
	return `Fundo: ${background.image.sensor}, de ${day}/${month}/${year}.`;
}

export interface VertexEditorProps {
	title: string;
	polygon: { type: 'Polygon'; coordinates: number[][][] };
	// Contorno antes de qualquer ajuste, mostrado em tracejado para comparação
	originalPolygon?: { type: 'Polygon'; coordinates: number[][][] } | null;
	// Imagem de 2 m da data do polígono. Sem ela (polígono sem data), vale o mapa de satélite atual.
	background?: SharpBackground;
	isSaving?: boolean;
	onSave: (polygon: EditablePolygon) => void;
	// Só aparece quando existe um original para voltar
	onRestoreOriginal?: () => void;
	onCancel: () => void;
}

function buildCollection(rings: OpenRing[], originalPolygon: VertexEditorProps['originalPolygon']) {
	const features: GeoJSON.Feature[] = [
		{ type: 'Feature', properties: { kind: 'edited' }, geometry: closeRings(rings) },
	];
	if (originalPolygon) {
		features.push({ type: 'Feature', properties: { kind: 'original' }, geometry: originalPolygon });
	}
	return { type: 'FeatureCollection' as const, features };
}

function createHandle(className: string, label: string): HTMLElement {
	const element = document.createElement('button');
	element.type = 'button';
	element.className = className;
	element.setAttribute('aria-label', label);
	return element;
}

// Editor de vértices: arraste um ponto para mover, clique no ponto pequeno para inserir um novo.
export function VertexEditor({
	title,
	polygon,
	originalPolygon = null,
	background,
	isSaving = false,
	onSave,
	onRestoreOriginal,
	onCancel,
}: VertexEditorProps) {
	const [rings, setRings] = useState<OpenRing[]>(() => openRings(polygon));
	const [history, setHistory] = useState<OpenRing[][]>([]);
	const [selected, setSelected] = useState<VertexPosition | null>(null);
	const [mapReady, setMapReady] = useState(false);
	const [mapFailed, setMapFailed] = useState(false);
	const [showSharp, setShowSharp] = useState(true);

	const containerRef = useRef<HTMLDivElement | null>(null);
	const mapRef = useRef<MapLibreMapInstance | null>(null);
	const markerClassRef = useRef<typeof MapLibreMarker | null>(null);
	const ringsRef = useRef(rings);
	ringsRef.current = rings;

	const vertexCount = countVertices(rings);

	function applyChange(next: OpenRing[]) {
		setHistory((previous) => [...previous, ringsRef.current]);
		setRings(next);
	}

	function undo() {
		// O botão Desfazer fica desabilitado sem histórico, então sempre existe um último estado
		const last = history[history.length - 1] as OpenRing[];
		setRings(last);
		setHistory(history.slice(0, -1));
		setSelected(null);
	}

	// Cria o mapa uma única vez
	useEffect(() => {
		let disposed = false;
		let map: MapLibreMapInstance | null = null;

		async function createMap() {
			try {
				const { Map: MapLibreMap, Marker, NavigationControl } = await loadMapLibreGl();
				if (disposed || !containerRef.current) {
					return;
				}

				const outline = openRings(polygon)[0]!;
				const longitudes = outline.map((point) => point[0]);
				const latitudes = outline.map((point) => point[1]);
				map = new MapLibreMap({
					container: containerRef.current,
					style: buildBasemapStyle('satellite'),
					bounds: [Math.min(...longitudes), Math.min(...latitudes), Math.max(...longitudes), Math.max(...latitudes)],
					fitBoundsOptions: { padding: 60, maxZoom: 18 },
					attributionControl: false,
				});
				map.addControl(new NavigationControl({ showCompass: false }), 'top-right');

				const instance = map;
				instance.on('load', () => {
					instance.addSource(SOURCE_ID, { type: 'geojson', data: buildCollection(ringsRef.current, originalPolygon) });
					instance.addLayer({
						id: 'vertex-original',
						type: 'line',
						source: SOURCE_ID,
						filter: ['==', ['get', 'kind'], 'original'],
						paint: { 'line-color': '#f8fafc', 'line-width': 2, 'line-dasharray': [2, 2] },
					});
					instance.addLayer({
						id: 'vertex-edited',
						type: 'line',
						source: SOURCE_ID,
						filter: ['==', ['get', 'kind'], 'edited'],
						paint: { 'line-color': '#facc15', 'line-width': 2.5 },
					});
					setMapReady(true);
				});

				mapRef.current = instance;
				markerClassRef.current = Marker;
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
		// O polígono inicial não muda enquanto o editor está aberto
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, []);

	// Redesenha o contorno e os pontos arrastáveis a cada mudança
	useEffect(() => {
		const map = mapRef.current;
		const Marker = markerClassRef.current;
		if (!mapReady || !map || !Marker) {
			return;
		}

		const source = map.getSource(SOURCE_ID) as GeoJSONSource;
		source.setData(buildCollection(rings, originalPolygon));

		const markers: MapLibreMarker[] = [];

		for (const [ringIndex, ring] of rings.entries()) {
			for (const [vertexIndex, point] of ring.entries()) {
				const isSelected = selected?.ringIndex === ringIndex && selected.vertexIndex === vertexIndex;
				const element = createHandle(
					`h-3.5 w-3.5 rounded-full border-2 ${isSelected ? 'border-white bg-red-600' : 'border-sky-700 bg-white'}`,
					`Vértice ${vertexIndex + 1}`,
				);
				element.addEventListener('click', (event) => {
					event.stopPropagation();
					setSelected({ ringIndex, vertexIndex });
				});

				const marker = new Marker({ element, draggable: true }).setLngLat(point).addTo(map);
				marker.on('dragend', () => {
					const { lng, lat } = marker.getLngLat();
					const moved: LonLat = [roundCoord(lng), roundCoord(lat)];
					applyChange(moveVertex(ringsRef.current, { ringIndex, vertexIndex }, moved));
					setSelected({ ringIndex, vertexIndex });
				});
				markers.push(marker);
			}
		}

		if (countVertices(rings) <= MAX_VERTICES_WITH_MIDPOINTS) {
			for (const midpoint of edgeMidpoints(rings)) {
				const element = createHandle(
					'h-2.5 w-2.5 rounded-full border border-white bg-sky-500/80',
					`Inserir vértice depois do ${midpoint.vertexIndex + 1}`,
				);
				element.addEventListener('click', (event) => {
					event.stopPropagation();
					const point: LonLat = [roundCoord(midpoint.point[0]), roundCoord(midpoint.point[1])];
					applyChange(insertVertexAfter(ringsRef.current, midpoint, point));
					setSelected({ ringIndex: midpoint.ringIndex, vertexIndex: midpoint.vertexIndex + 1 });
				});
				markers.push(new Marker({ element }).setLngLat(midpoint.point).addTo(map));
			}
		}

		return () => {
			for (const marker of markers) {
				marker.remove();
			}
		};
	}, [rings, selected, mapReady, originalPolygon]);

	const sharpImage = background?.image ?? null;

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
		map.addLayer({ id: SHARP_ID, type: 'raster', source: SHARP_ID, paint: { 'raster-fade-duration': 0 } }, 'vertex-original');
	}, [sharpImage, mapReady]);

	useEffect(() => {
		const map = mapRef.current;
		if (mapReady && map?.getLayer(SHARP_ID)) {
			map.setLayoutProperty(SHARP_ID, 'visibility', showSharp ? 'visible' : 'none');
		}
	}, [showSharp, sharpImage, mapReady]);

	function deleteSelected() {
		// O botão Apagar fica desabilitado sem vértice selecionado
		applyChange(removeVertex(rings, selected as VertexPosition));
		setSelected(null);
	}

	function simplify() {
		applyChange(simplifyRings(rings, SIMPLIFY_TOLERANCE_M));
		setSelected(null);
	}

	const tooManyVertices = vertexCount > MAX_EDITABLE_VERTICES;

	return (
		<div className="space-y-2 rounded-lg border border-slate-300 bg-white p-3">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<h3 className="text-sm font-bold text-slate-900">{title}</h3>
				<span className="text-xs text-slate-600">{vertexCount} vértices</span>
			</div>
			<p className="text-xs text-slate-600">
				Arraste um ponto para mover. Clique num ponto pequeno para inserir. Para apagar, clique no ponto e use
				“Apagar vértice”. O tracejado branco é o contorno original.
			</p>

			{mapFailed ? (
				<p role="alert" className="text-xs font-semibold text-red-700">
					Mapa indisponível neste navegador; não é possível ajustar os vértices aqui.
				</p>
			) : null}
			{tooManyVertices ? (
				<p role="alert" className="text-xs font-semibold text-amber-700">
					O limite é {MAX_EDITABLE_VERTICES} vértices. Use “Simplificar contorno” antes de salvar.
				</p>
			) : null}

			{background ? (
				<div className="flex flex-wrap items-center justify-between gap-2">
					<p className="min-w-0 flex-1 text-xs font-semibold text-slate-700" aria-live="polite">
						{backgroundNote(background, showSharp)}
					</p>
					{sharpImage ? (
						<Button size="sm" variant="outline" onClick={() => setShowSharp(!showSharp)}>
							{showSharp ? 'Ver mapa atual' : 'Ver imagem de 2 m'}
						</Button>
					) : null}
				</div>
			) : null}

			<div className="h-[420px] w-full overflow-hidden rounded-lg bg-slate-900">
				<div ref={containerRef} className="h-full w-full" />
			</div>

			<div className="flex flex-wrap items-center gap-1.5">
				<Button size="sm" variant="outline" onClick={undo} disabled={history.length === 0}>
					<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
					Desfazer
				</Button>
				<Button
					size="sm"
					variant="outline"
					onClick={deleteSelected}
					disabled={!selected || !canRemoveVertex(rings, selected)}
				>
					<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
					Apagar vértice
				</Button>
				<Button size="sm" variant="outline" onClick={simplify}>
					<Waves className="h-3.5 w-3.5" aria-hidden="true" />
					Simplificar contorno
				</Button>
				{onRestoreOriginal ? (
					<Button size="sm" variant="outline" onClick={onRestoreOriginal} disabled={isSaving}>
						<RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
						Voltar ao original
					</Button>
				) : null}
				<span className="flex-1" />
				<Button size="sm" variant="ghost" onClick={onCancel} disabled={isSaving}>
					<X className="h-3.5 w-3.5" aria-hidden="true" />
					Cancelar
				</Button>
				<Button
					size="sm"
					onClick={() => onSave(closeRings(rings))}
					disabled={history.length === 0 || tooManyVertices}
					isLoading={isSaving}
				>
					<Save className="h-3.5 w-3.5" aria-hidden="true" />
					Salvar ajuste
				</Button>
			</div>
		</div>
	);
}
