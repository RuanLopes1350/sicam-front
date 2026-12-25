'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { AssessmentMap, boundsOf, type MapShape } from '@/components/evaluation/AssessmentMap';
import { ContourChoiceCard, type ContourSide, SIDE_COLORS } from '@/components/evaluation/ContourChoiceCard';
import { PartialChangesCard } from '@/components/evaluation/PartialChangesCard';
import { ReferenceCard } from '@/components/evaluation/ReferenceCard';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { useRunSharpImage } from '@/hooks/useRunSharpImage';
import { isApiProblemError } from '@/lib/api/problemDetails';
import type { LonLat } from '@/lib/geo/vertexEditing';
import { fetchAssessmentOverview, fetchContourComparison, sendAssessment } from '@/lib/runs/assessmentService';
import type { AssessmentOverview, ContourComparisonResponse, CreateAssessmentBody } from '@/types/api';

const PARTIAL_COLOR = '#FF9100';
const REFERENCE_COLOR = '#facc15';

const errorText = (error: unknown, fallback: string) => (isApiProblemError(error) ? error.detail : fallback);

export interface AssessmentWorkbenchProps {
	runId: string;
	lot: { type: 'Polygon'; coordinates: number[][][] };
	canAnswer: boolean;
}

// Tela em que o operador confere a marcação: mapa à esquerda, três perguntas à direita
export function AssessmentWorkbench({ runId, lot, canAnswer }: AssessmentWorkbenchProps) {
	const [overview, setOverview] = useState<AssessmentOverview | null>(null);
	const [loadError, setLoadError] = useState<string | null>(null);
	const [comparison, setComparison] = useState<ContourComparisonResponse | null | undefined>(undefined);
	const [visible, setVisible] = useState<ContourSide>('both');
	const [focused, setFocused] = useState<string | null>(null);
	const [draft, setDraft] = useState<LonLat[] | null>(null);
	const [showSharp, setShowSharp] = useState(true);
	const [isSaving, setIsSaving] = useState(false);
	const [saveError, setSaveError] = useState<string | null>(null);
	const background = useRunSharpImage(runId, true);

	const loadOverview = useCallback(async () => {
		try {
			setOverview(await fetchAssessmentOverview(runId));
		} catch (error) {
			setLoadError(errorText(error, 'Não foi possível carregar a conferência desta análise.'));
		}
	}, [runId]);

	const loadComparison = useCallback(async () => {
		try {
			setComparison(await fetchContourComparison(runId));
		} catch {
			setComparison(null);
		}
	}, [runId]);

	useEffect(() => {
		void loadOverview();
		void loadComparison();
	}, [loadOverview, loadComparison]);

	const shapes = useMemo<MapShape[]>(() => {
		const list: MapShape[] = [];
		for (const side of ['a', 'b'] as const) {
			const geometry = comparison?.comparison?.[side].geometry;
			if (geometry && (visible === side || visible === 'both')) {
				// B mais fino, para A continuar visível quando as linhas coincidem
				list.push({ color: SIDE_COLORS[side], geometry: geometry as GeoJSON.Geometry, width: side === 'a' ? 2.5 : 1 });
			}
		}
		for (const change of overview?.partialChanges ?? []) {
			list.push({ color: PARTIAL_COLOR, geometry: change.geometry as GeoJSON.Geometry, width: change.featureId === focused ? 3.5 : 1 });
		}
		for (const reference of overview?.references ?? []) {
			list.push({ color: REFERENCE_COLOR, geometry: reference.geometry as GeoJSON.Geometry });
		}
		if (draft && draft.length > 0) {
			if (draft.length > 1) {
				list.push({ color: REFERENCE_COLOR, geometry: { type: 'LineString', coordinates: [...draft, draft[0]!] } });
			}
			list.push({ color: REFERENCE_COLOR, geometry: { type: 'MultiPoint', coordinates: draft } });
		}
		return list;
	}, [comparison, visible, overview, focused, draft]);

	// Aproxima na área parcial escolhida; sem escolha, nos contornos comparados
	const focus = useMemo(() => {
		const change = overview?.partialChanges.find((item) => item.featureId === focused);
		if (change) {
			return boundsOf([change.geometry.coordinates[0]!]);
		}
		const sides = comparison?.comparison ? [comparison.comparison.a, comparison.comparison.b] : [];
		return boundsOf(sides.flatMap((side) => side.geometry.coordinates.map((polygon) => polygon[0]!)));
	}, [overview, comparison, focused]);

	async function answer(body: CreateAssessmentBody) {
		setIsSaving(true);
		setSaveError(null);
		try {
			await sendAssessment(runId, body);
			if (body.kind === 'reference') {
				setDraft(null);
			}
			await loadOverview();
			// Depois da escolha do contorno os números podem ser mostrados
			if (body.kind === 'contour') {
				await loadComparison();
			}
		} catch (error) {
			setSaveError(errorText(error, 'Não foi possível salvar a resposta. Tente de novo.'));
		} finally {
			setIsSaving(false);
		}
	}

	if (loadError) {
		return <AlertBanner variant="error" title="Conferência indisponível" message={loadError} />;
	}
	if (!overview) {
		return <Spinner label="Carregando a conferência" />;
	}

	return (
		<div className="grid gap-3 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
			<div className="space-y-2">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<p className="min-w-0 flex-1 text-xs font-semibold text-slate-700" aria-live="polite">
						{background.status === 'loading' ? 'Buscando a imagem de 2 m desta data. Pode levar alguns minutos.' : null}
						{background.status === 'ready'
							? `Fundo: ${background.image.sensor}, de ${background.image.acquiredAt.slice(0, 10).split('-').reverse().join('/')}. Tracejado branco: o lote.`
							: null}
						{background.status === 'none' || background.status === 'error'
							? 'Sem imagem de 2 m desta data. O fundo é o mosaico atual da Esri, de data desconhecida.'
							: null}
					</p>
					{background.status === 'ready' ? (
						<Button size="sm" variant="outline" onClick={() => setShowSharp(!showSharp)}>
							{showSharp ? 'Ver mapa atual' : 'Ver imagem de 2 m'}
						</Button>
					) : null}
				</div>
				<AssessmentMap
					lot={lot}
					shapes={shapes}
					background={background}
					showSharp={showSharp}
					focus={focus}
					onPick={draft ? (point) => setDraft([...draft, point]) : undefined}
				/>
			</div>

			<div className="space-y-3">
				{canAnswer ? null : (
					<AlertBanner variant="info" title="Somente leitura" message="Só o perfil de analista responde a conferência." />
				)}
				{saveError ? (
					<AlertBanner variant="error" title="Resposta não salva" message={saveError} />
				) : null}
				<ContourChoiceCard
					data={comparison}
					answer={overview.answers.contour}
					visible={visible}
					canAnswer={canAnswer}
					isSaving={isSaving}
					onShow={setVisible}
					onRetry={() => {
						setComparison(undefined);
						void loadComparison();
					}}
					onAnswer={(body) => void answer(body)}
				/>
				<PartialChangesCard
					changes={overview.partialChanges}
					answers={overview.answers.partialChanges}
					focused={focused}
					canAnswer={canAnswer}
					isSaving={isSaving}
					onFocus={(featureId) => setFocused(featureId === focused ? null : featureId)}
					onAnswer={(body) => void answer(body)}
				/>
				<ReferenceCard
					savedCount={overview.references.length}
					draft={draft}
					canAnswer={canAnswer}
					isSaving={isSaving}
					onDraft={setDraft}
					onAnswer={(body) => void answer(body)}
				/>
			</div>
		</div>
	);
}
