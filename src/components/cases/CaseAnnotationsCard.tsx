'use client';

import type { FeatureCollection } from 'geojson';
import { Check, FileCode2, MapPin, Pentagon, Save, Trash2, Undo2, X } from 'lucide-react';
import type { GeoJSONSource, Map as MapLibreMapInstance, MapMouseEvent } from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { GeoImportPanel } from '@/components/cases/GeoImportPanel';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { type ApiProblemError, isApiProblemError } from '@/lib/api/problemDetails';
import { updateCaseAnnotations } from '@/lib/cases/caseService';
import { buildClosedPolygonFromVertices, computePolygonBbox, roundCoord } from '@/lib/geo/aoiGeometry';
import type { LonLatRing } from '@/lib/geo/geoCandidates';
import { loadMapLibreGl } from '@/lib/geo/loadMapLibre';
import {
	BASEMAP_LABELS,
	type BasemapVariant,
	buildBasemapStyle,
	DEFAULT_RONDONIA_VIEW,
} from '@/lib/geo/mapStyles';
import { cn } from '@/lib/utils/cn';
import { formatAreaHa } from '@/lib/utils/formatters';
import type { AoiPolygonGeoJson, CaseAnnotations } from '@/types/api';

const SOURCE_ID = 'sicam-annotations-source';
const CLOSE_SNAP_PX = 14;

interface Draft {
	rings: LonLatRing[];
	referencePoint: [number, number] | null;
}

type Tool = 'pan' | 'damage' | 'reference';

export interface CaseAnnotationsCardProps {
	caseId: string;
	aoi: AoiPolygonGeoJson;
	annotations: CaseAnnotations;
	canEdit: boolean;
	onSaved: (next: CaseAnnotations) => void;
}

function toDraft(annotations: CaseAnnotations): Draft {
	return {
		rings: (annotations.damageGeoJson?.coordinates ?? []).map((polygon) => polygon[0] as LonLatRing),
		referencePoint: annotations.referencePoint as [number, number] | null,
	};
}

function buildCollection(
	aoi: AoiPolygonGeoJson,
	draft: Draft,
	vertices: [number, number][],
): FeatureCollection {
	const features: FeatureCollection['features'] = [
		{ type: 'Feature', properties: { kind: 'lot' }, geometry: aoi },
		...draft.rings.map((ring) => ({
			type: 'Feature' as const,
			properties: { kind: 'damage' },
			geometry: { type: 'Polygon' as const, coordinates: [ring] },
		})),
		...vertices.map((point) => ({
			type: 'Feature' as const,
			properties: { kind: 'vertex' },
			geometry: { type: 'Point' as const, coordinates: point },
		})),
	];
	if (vertices.length > 1) {
		features.push({
			type: 'Feature',
			properties: { kind: 'sketch' },
			geometry: { type: 'LineString', coordinates: vertices },
		});
	}
	if (draft.referencePoint) {
		features.push({
			type: 'Feature',
			properties: { kind: 'reference' },
			geometry: { type: 'Point', coordinates: draft.referencePoint },
		});
	}
	return { type: 'FeatureCollection', features };
}

function installLayers(map: MapLibreMapInstance, data: FeatureCollection): void {
	if (map.getSource(SOURCE_ID)) return;
	map.addSource(SOURCE_ID, { type: 'geojson', data });
	const is = (kind: string) => ['==', ['get', 'kind'], kind] as ['==', ['get', string], string];
	map.addLayer({ id: 'ann-damage-fill', type: 'fill', source: SOURCE_ID, filter: is('damage'), paint: { 'fill-color': '#ff2d95', 'fill-opacity': 0.2 } });
	map.addLayer({ id: 'ann-lot-casing', type: 'line', source: SOURCE_ID, filter: is('lot'), paint: { 'line-color': '#0f172a', 'line-width': 4.5 } });
	map.addLayer({ id: 'ann-lot', type: 'line', source: SOURCE_ID, filter: is('lot'), paint: { 'line-color': '#38bdf8', 'line-width': 2.5, 'line-dasharray': [3, 2] } });
	map.addLayer({ id: 'ann-damage', type: 'line', source: SOURCE_ID, filter: is('damage'), paint: { 'line-color': '#ff2d95', 'line-width': 2.75 } });
	map.addLayer({ id: 'ann-sketch', type: 'line', source: SOURCE_ID, filter: is('sketch'), paint: { 'line-color': '#facc15', 'line-width': 2.5 } });
	map.addLayer({ id: 'ann-vertex', type: 'circle', source: SOURCE_ID, filter: is('vertex'), paint: { 'circle-radius': 5, 'circle-color': '#ffffff', 'circle-stroke-width': 2, 'circle-stroke-color': '#0284c7' } });
	map.addLayer({ id: 'ann-reference', type: 'circle', source: SOURCE_ID, filter: is('reference'), paint: { 'circle-radius': 7, 'circle-color': '#e11d48', 'circle-stroke-width': 2.5, 'circle-stroke-color': '#ffffff' } });
}

/** Dano ambiental e ponto de referência marcados sobre o limite do lote (AOI). */
export function CaseAnnotationsCard({ caseId, aoi, annotations, canEdit, onSaved }: CaseAnnotationsCardProps) {
	const saved = useMemo(() => toDraft(annotations), [annotations]);
	const [draft, setDraft] = useState<Draft>(saved);
	const [vertices, setVertices] = useState<[number, number][]>([]);
	const [tool, setTool] = useState<Tool>('pan');
	const [basemap, setBasemap] = useState<BasemapVariant>('satellite');
	const [importOpen, setImportOpen] = useState(false);
	const [isSaving, setIsSaving] = useState(false);
	const [problem, setProblem] = useState<ApiProblemError | null>(null);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);

	useEffect(() => {
		setDraft(saved);
		setVertices([]);
		setTool('pan');
	}, [saved]);

	const isDirty = JSON.stringify(draft) !== JSON.stringify(saved);

	const containerRef = useRef<HTMLDivElement | null>(null);
	const mapRef = useRef<MapLibreMapInstance | null>(null);
	const collectionRef = useRef(buildCollection(aoi, draft, vertices));
	collectionRef.current = buildCollection(aoi, draft, vertices);
	const toolRef = useRef(tool);
	toolRef.current = tool;
	const verticesRef = useRef(vertices);
	verticesRef.current = vertices;

	const closePolygon = useCallback((points: [number, number][]) => {
		const polygon = buildClosedPolygonFromVertices(points);
		if (!polygon) return;
		setDraft((prev) => ({ ...prev, rings: [...prev.rings, polygon.coordinates[0] as LonLatRing] }));
		setVertices([]);
		setTool('pan');
	}, []);

	useEffect(() => {
		let disposed = false;
		let map: MapLibreMapInstance | null = null;

		void (async () => {
			try {
				const { Map: MapLibreMap, NavigationControl, ScaleControl } = await loadMapLibreGl();
				if (disposed || !containerRef.current) return;
				const bbox = computePolygonBbox(aoi);
				map = new MapLibreMap({
					container: containerRef.current,
					style: buildBasemapStyle('satellite'),
					...(bbox
						? { bounds: bbox, fitBoundsOptions: { padding: 48, maxZoom: 16 } }
						: { center: DEFAULT_RONDONIA_VIEW.center, zoom: DEFAULT_RONDONIA_VIEW.zoom }),
					attributionControl: false,
				});
				map.addControl(new NavigationControl({ showCompass: true }), 'top-right');
				map.addControl(new ScaleControl({ maxWidth: 120, unit: 'metric' }), 'bottom-right');
				const instance = map;
				const sync = () => {
					try {
						installLayers(instance, collectionRef.current);
						(instance.getSource(SOURCE_ID) as GeoJSONSource | undefined)?.setData(collectionRef.current);
					} catch {
						// Estilo ainda em transição: o próximo evento reaplica
					}
				};
				instance.on('load', sync);
				instance.on('style.load', sync);
				instance.on('styledata', () => {
					if (!instance.getSource(SOURCE_ID)) sync();
				});
				instance.on('click', (event: MapMouseEvent) => {
					const point: [number, number] = [roundCoord(event.lngLat.lng), roundCoord(event.lngLat.lat)];
					if (toolRef.current === 'damage') {
						const points = verticesRef.current;
						const first = points.length >= 3 ? instance.project(points[0]!) : null;
						if (first && Math.hypot(first.x - event.point.x, first.y - event.point.y) <= CLOSE_SNAP_PX) {
							closePolygon(points);
							return;
						}
						setVertices((prev) => [...prev, point]);
					} else if (toolRef.current === 'reference') {
						setDraft((prev) => ({ ...prev, referencePoint: point }));
						setTool('pan');
					}
				});
				mapRef.current = instance;
			} catch {
				if (!disposed) setErrorMsg('Mapa indisponível neste navegador. Use "Importar arquivo" para informar o dano.');
			}
		})();

		return () => {
			disposed = true;
			map?.remove();
			mapRef.current = null;
		};
	}, [aoi, closePolygon]);

	useEffect(() => {
		(mapRef.current?.getSource(SOURCE_ID) as GeoJSONSource | undefined)?.setData(buildCollection(aoi, draft, vertices));
	}, [aoi, draft, vertices]);

	useEffect(() => {
		const map = mapRef.current;
		if (!map) return;
		map.getCanvas().style.cursor = tool === 'pan' ? '' : 'crosshair';
		if (tool === 'pan') map.doubleClickZoom.enable();
		else map.doubleClickZoom.disable();
	}, [tool]);

	function changeBasemap(variant: BasemapVariant) {
		setBasemap(variant);
		mapRef.current?.setStyle(buildBasemapStyle(variant));
	}

	function startTool(next: Tool) {
		setVertices([]);
		setTool(next);
		setErrorMsg(null);
	}

	function addImportedRings(rings: LonLatRing[]) {
		setDraft((prev) => ({ ...prev, rings: [...prev.rings, ...rings] }));
		setImportOpen(false);
		setErrorMsg(null);
		// Leva o mapa até o que foi importado: o arquivo pode estar longe do lote
		const bbox = computePolygonBbox({ type: 'Polygon', coordinates: [rings.flat()] });
		if (bbox) mapRef.current?.fitBounds(bbox, { padding: 48, maxZoom: 16 });
	}

	async function handleSave() {
		setIsSaving(true);
		setProblem(null);
		setErrorMsg(null);
		try {
			const next = await updateCaseAnnotations(caseId, {
				damageGeoJson: draft.rings.length
					? { type: 'MultiPolygon', coordinates: draft.rings.map((ring) => [ring]) }
					: null,
				referencePoint: draft.referencePoint,
			});
			onSaved(next);
		} catch (err) {
			if (isApiProblemError(err)) setProblem(err);
			else setErrorMsg('Não foi possível salvar as marcações.');
		} finally {
			setIsSaving(false);
		}
	}

	return (
		<Card id="dano" className="anchor-target overflow-hidden">
			<CardHeader className="space-y-3">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<CardTitle className="flex items-center gap-2">
						<Pentagon className="h-4 w-4 text-brand-600" aria-hidden="true" />
						Dano ambiental e ponto de referência
					</CardTitle>
					<div className="flex items-center gap-1.5">
						{(Object.keys(BASEMAP_LABELS) as BasemapVariant[]).map((variant) => (
							<button
								key={variant}
								type="button"
								onClick={() => changeBasemap(variant)}
								className={cn(
									'rounded-md border px-2.5 py-1 text-[11px] font-medium',
									basemap === variant
										? 'border-brand-600 bg-brand-600 text-white'
										: 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100',
								)}
							>
								{BASEMAP_LABELS[variant]}
							</button>
						))}
					</div>
				</div>
				<CardDescription>
					O tracejado azul é o limite do lote. As marcações saem na carta, com área e vértices do dano;
					cartas já emitidas não mudam.
				</CardDescription>

				{canEdit ? (
					<div className="flex flex-wrap items-center gap-1.5">
						<Button size="sm" variant={tool === 'damage' ? 'primary' : 'outline'} onClick={() => startTool('damage')}>
							<Pentagon className="h-3.5 w-3.5" aria-hidden="true" />
							Desenhar polígono de dano
						</Button>
						<Button size="sm" variant={tool === 'reference' ? 'primary' : 'outline'} onClick={() => startTool('reference')}>
							<MapPin className="h-3.5 w-3.5" aria-hidden="true" />
							Marcar ponto de referência
						</Button>
						<Button size="sm" variant="outline" onClick={() => setImportOpen((open) => !open)}>
							<FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
							Importar arquivo
						</Button>
					</div>
				) : null}

				{importOpen ? (
					<GeoImportPanel mode="multiple" confirmLabel="Adicionar ao dano" onConfirm={addImportedRings} />
				) : null}

				{errorMsg ? <AlertBanner variant="error" title="Marcação não aplicada" message={errorMsg} /> : null}
				{problem ? <AlertBanner problem={problem} /> : null}
			</CardHeader>

			<CardContent className="space-y-3">
				<div className="relative h-[420px] w-full overflow-hidden rounded-lg bg-slate-900">
					<div ref={containerRef} className="h-full w-full" />
					{/* Sobre o mapa: se ficassem na barra, quebrariam a linha e o mapa desceria durante o desenho */}
					{tool !== 'pan' ? (
						<div className="absolute left-2 top-2 z-10 flex flex-wrap items-center gap-1.5 rounded-lg bg-white/95 p-1.5 shadow">
							{tool === 'damage' && vertices.length > 0 ? (
								<Button size="sm" variant="outline" onClick={() => setVertices((prev) => prev.slice(0, -1))}>
									<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
									Desfazer vértice
								</Button>
							) : null}
							{tool === 'damage' && vertices.length >= 3 ? (
								<Button size="sm" variant="primary" onClick={() => closePolygon(vertices)}>
									<Check className="h-3.5 w-3.5" aria-hidden="true" />
									Fechar polígono ({vertices.length} pts)
								</Button>
							) : null}
							<Button size="sm" variant="ghost" onClick={() => startTool('pan')}>
								<X className="h-3.5 w-3.5" aria-hidden="true" />
								Cancelar
							</Button>
							<span className="px-1 text-[11px] text-slate-600">
								{tool === 'damage'
									? 'Clique nos vértices; no primeiro para fechar'
									: 'Clique no ponto de referência'}
							</span>
						</div>
					) : null}
				</div>

				<div className="flex flex-wrap items-center justify-between gap-3 text-xs">
					<ul className="flex flex-wrap items-center gap-2">
						<li className="font-semibold text-slate-700">
							Área do dano:{' '}
							<span className="font-mono text-slate-900">
								{isDirty
									? 'calculada ao salvar'
									: annotations.damageAreaHa !== null
										? formatAreaHa(annotations.damageAreaHa, 4)
										: 'não marcada'}
							</span>
						</li>
						{draft.rings.map((ring, index) => (
							<li key={JSON.stringify(ring)} className="flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1">
								Polígono {index + 1} ({ring.length - 1} vértices)
								{canEdit ? (
									<button
										type="button"
										aria-label={`Remover polígono ${index + 1}`}
										onClick={() => setDraft((prev) => ({ ...prev, rings: prev.rings.filter((_, i) => i !== index) }))}
										className="text-red-700"
									>
										<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
									</button>
								) : null}
							</li>
						))}
						{draft.referencePoint ? (
							<li className="flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1">
								Referência {draft.referencePoint[1].toFixed(5)}°, {draft.referencePoint[0].toFixed(5)}°
								{canEdit ? (
									<button
										type="button"
										aria-label="Remover ponto de referência"
										onClick={() => setDraft((prev) => ({ ...prev, referencePoint: null }))}
										className="text-red-700"
									>
										<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
									</button>
								) : null}
							</li>
						) : null}
					</ul>

					{canEdit && isDirty ? (
						<div className="flex items-center gap-1.5">
							<Button size="sm" variant="ghost" onClick={() => setDraft(saved)} disabled={isSaving}>
								Descartar
							</Button>
							<Button size="sm" variant="primary" onClick={() => void handleSave()} isLoading={isSaving}>
								<Save className="h-3.5 w-3.5" aria-hidden="true" />
								Salvar marcações
							</Button>
						</div>
					) : null}
				</div>
			</CardContent>
		</Card>
	);
}
