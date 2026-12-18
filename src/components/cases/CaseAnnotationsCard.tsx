'use client';

import { Check, FileCode2, MapPin, Pentagon, Undo2, X } from 'lucide-react';
import type { GeoJSONSource, Map as MapLibreMapInstance, MapMouseEvent } from 'maplibre-gl';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnnotationsSummaryBar } from '@/components/cases/AnnotationsSummaryBar';
import { BasemapSwitcher } from '@/components/geo/BasemapSwitcher';
import { GeoImportPanel } from '@/components/cases/GeoImportPanel';
import { VertexEditor } from '@/components/geo/VertexEditor';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { type ApiProblemError, isApiProblemError } from '@/lib/api/problemDetails';
import { updateCaseAnnotations } from '@/lib/cases/caseService';
import { buildClosedPolygonFromVertices, computePolygonBbox, roundCoord } from '@/lib/geo/aoiGeometry';
import {
	ANNOTATIONS_SOURCE_ID,
	type AnnotationsDraft,
	type AnnotationTool,
	buildAnnotationsCollection,
	CLOSE_SNAP_PX,
	installAnnotationLayers,
	toDraft,
} from '@/lib/geo/annotationsMapLayers';
import type { LonLatRing } from '@/lib/geo/geoCandidates';
import { loadMapLibreGl } from '@/lib/geo/loadMapLibre';
import {
	type BasemapVariant,
	buildBasemapStyle,
	DEFAULT_RONDONIA_VIEW,
} from '@/lib/geo/mapStyles';
import type { AoiPolygonGeoJson, CaseAnnotations } from '@/types/api';

export interface CaseAnnotationsCardProps {
	caseId: string;
	aoi: AoiPolygonGeoJson;
	annotations: CaseAnnotations;
	canEdit: boolean;
	onSaved: (next: CaseAnnotations) => void;
}

// Dano ambiental e ponto de referência marcados sobre o limite do lote (AOI).
export function CaseAnnotationsCard({ caseId, aoi, annotations, canEdit, onSaved }: CaseAnnotationsCardProps) {
	const saved = useMemo(() => toDraft(annotations), [annotations]);
	const [draft, setDraft] = useState<AnnotationsDraft>(saved);
	const [vertices, setVertices] = useState<[number, number][]>([]);
	const [tool, setTool] = useState<AnnotationTool>('pan');
	const [basemap, setBasemap] = useState<BasemapVariant>('satellite');
	const [importOpen, setImportOpen] = useState(false);
	// Índice do polígono de dano com o editor de vértices aberto
	const [editingIndex, setEditingIndex] = useState<number | null>(null);
	const [isSaving, setIsSaving] = useState(false);
	const [problem, setProblem] = useState<ApiProblemError | null>(null);
	const [errorMsg, setErrorMsg] = useState<string | null>(null);

	useEffect(() => {
		setDraft(saved);
		setVertices([]);
		setTool('pan');
		setEditingIndex(null);
	}, [saved]);

	const isDirty = JSON.stringify(draft) !== JSON.stringify(saved);

	const containerRef = useRef<HTMLDivElement | null>(null);
	const mapRef = useRef<MapLibreMapInstance | null>(null);
	const collectionRef = useRef(buildAnnotationsCollection(aoi, draft, vertices));
	collectionRef.current = buildAnnotationsCollection(aoi, draft, vertices);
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
						installAnnotationLayers(instance, collectionRef.current);
						(instance.getSource(ANNOTATIONS_SOURCE_ID) as GeoJSONSource | undefined)?.setData(collectionRef.current);
					} catch {
						// Estilo ainda em transição: o próximo evento reaplica
					}
				};
				instance.on('load', sync);
				instance.on('style.load', sync);
				instance.on('styledata', () => {
					if (!instance.getSource(ANNOTATIONS_SOURCE_ID)) sync();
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
		(mapRef.current?.getSource(ANNOTATIONS_SOURCE_ID) as GeoJSONSource | undefined)?.setData(buildAnnotationsCollection(aoi, draft, vertices));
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

	function startTool(next: AnnotationTool) {
		setVertices([]);
		setTool(next);
		setErrorMsg(null);
	}

	function removeRing(index: number) {
		setEditingIndex(null);
		setDraft((previous) => ({ ...previous, rings: previous.rings.filter((_, i) => i !== index) }));
	}

	function addImportedRings(rings: LonLatRing[]) {
		setDraft((prev) => ({ ...prev, rings: [...prev.rings, ...rings] }));
		setImportOpen(false);
		setErrorMsg(null);
		// Leva o mapa até o que foi importado: o arquivo pode estar longe do lote
		const bbox = computePolygonBbox({ type: 'Polygon', coordinates: [rings.flat()] });
		if (bbox) mapRef.current?.fitBounds(bbox, { padding: 48, maxZoom: 16 });
	}

	// Aplica no rascunho o anel ajustado; só vai para o servidor em "Salvar marcações"
	function replaceRing(index: number, ring: LonLatRing) {
		setDraft((previous) => ({
			...previous,
			rings: previous.rings.map((current, i) => (i === index ? ring : current)),
		}));
		setEditingIndex(null);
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
					<BasemapSwitcher basemap={basemap} onChange={changeBasemap} />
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
					{
						// Sobre o mapa: se ficassem na barra, quebrariam a linha e o mapa desceria durante o desenho
					}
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

				{editingIndex !== null && draft.rings[editingIndex] ? (
					<VertexEditor
						key={editingIndex}
						title={`Ajustar vértices do polígono de dano ${editingIndex + 1}`}
						polygon={{ type: 'Polygon', coordinates: [draft.rings[editingIndex]] }}
						onSave={(polygon) => replaceRing(editingIndex, polygon.coordinates[0] as LonLatRing)}
						onCancel={() => setEditingIndex(null)}
					/>
				) : null}

				<AnnotationsSummaryBar
					draft={draft}
					savedDamageAreaHa={annotations.damageAreaHa}
					isDirty={isDirty}
					isSaving={isSaving}
					canEdit={canEdit}
					onEditRing={setEditingIndex}
					onRemoveRing={removeRing}
					onRemoveReferencePoint={() => setDraft((previous) => ({ ...previous, referencePoint: null }))}
					onDiscard={() => setDraft(saved)}
					onSave={() => void handleSave()}
				/>
			</CardContent>
		</Card>
	);
}
