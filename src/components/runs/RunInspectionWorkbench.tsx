'use client';

import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { VertexEditor } from '@/components/geo/VertexEditor';
import { DismissFeatureModal } from '@/components/runs/DismissFeatureModal';
import { FeaturesCurationTable } from '@/components/runs/FeaturesCurationTable';
import { MultitemporalSwipeMap } from '@/components/runs/MultitemporalSwipeMap';
import { RequestExportModal } from '@/components/runs/RequestExportModal';
import { RunEmissionSection } from '@/components/runs/RunEmissionSection';
import { RunSummaryOverview } from '@/components/runs/RunSummaryOverview';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Spinner } from '@/components/ui/Spinner';
import { Tabs } from '@/components/ui/Tabs';
import { useRunRasters } from '@/hooks/useRunRasters';
import { useRunSharpImage } from '@/hooks/useRunSharpImage';
import { useRunWayback } from '@/hooks/useRunWayback';
import { type ApiProblemError, isApiProblemError } from '@/lib/api/problemDetails';
import { computeFeaturePolygonBbox } from '@/lib/runs/curationLogic';
import type { EditablePolygon } from '@/lib/geo/vertexEditing';
import {
	adjustRunFeatureGeometry,
	confirmAllRunFeatures,
	listRunFeaturesGeoJson,
	reviewRunFeature,
} from '@/lib/runs/curationService';
import type {
	AoiPolygonGeoJson,
	DetectedFeatureGeoJson,
	OperatorRole,
	PaperFormat,
	RunAreaSummary,
	RunDetailResponse,
} from '@/types/api';

export interface RunInspectionWorkbenchProps {
	run: RunDetailResponse;
	aoiGeoJson: AoiPolygonGeoJson | null;
	userRole: OperatorRole | null;
	defaultPaperFormat?: PaperFormat;
	supportedPaperFormats?: readonly PaperFormat[];
	onRunSummaryUpdated: (summary: RunAreaSummary) => void;
	onExportStarted?: () => void;
	// Conteúdo extra no topo da aba Resumo (dados do caso e versões)
	summaryExtras?: ReactNode;
}

export function RunInspectionWorkbench({
	run,
	aoiGeoJson,
	userRole,
	defaultPaperFormat = 'A3',
	supportedPaperFormats = ['A3', 'A4'],
	onRunSummaryUpdated,
	onExportStarted,
	summaryExtras,
}: RunInspectionWorkbenchProps) {
	const [features, setFeatures] = useState<DetectedFeatureGeoJson[]>([]);
	const [isLoadingFeatures, setIsLoadingFeatures] = useState(true);
	const [featuresProblem, setFeaturesProblem] = useState<ApiProblemError | null>(null);
	const [featuresError, setFeaturesError] = useState<string | null>(null);

	const [selectedFeatureId, setSelectedFeatureId] = useState<string | null>(null);
	const [focusTargetBounds, setFocusTargetBounds] = useState<
		[number, number, number, number] | null
	>(null);
	const [focusSequence, setFocusSequence] = useState(0);

	const [busyFeatureId, setBusyFeatureId] = useState<string | null>(null);
	const [dismissTarget, setDismissTarget] = useState<DetectedFeatureGeoJson | null>(null);
	const [reviewProblem, setReviewProblem] = useState<ApiProblemError | null>(null);
	const [reviewSuccessMessage, setReviewSuccessMessage] = useState<string | null>(null);
	const [exportModalOpen, setExportModalOpen] = useState(false);
	// Polígono com o editor de vértices aberto
	const [adjustTarget, setAdjustTarget] = useState<DetectedFeatureGeoJson | null>(null);
	const sharpBackground = useRunSharpImage(run.id, adjustTarget !== null);

	const { rasters, isLoadingRasters, rasterError } = useRunRasters(
		run.id,
		run.rasterAssets,
		true,
	);
	const {
		vintages: waybackVintages,
		selectedT0ReleaseNum,
		selectedT1ReleaseNum,
		setSelectedT0ReleaseNum,
		setSelectedT1ReleaseNum,
		selectedT0Vintage,
		selectedT1Vintage,
		isLoadingWayback,
	} = useRunWayback(run.id, true);

	const loadFeatures = useCallback(async () => {
		setIsLoadingFeatures(true);
		setFeaturesProblem(null);
		setFeaturesError(null);
		try {
			const collection = await listRunFeaturesGeoJson(run.id);
			setFeatures(collection.features);
		} catch (err) {
			if (isApiProblemError(err)) {
				setFeaturesProblem(err);
			} else {
				setFeaturesError('Não foi possível carregar os polígonos detectados desta análise.');
			}
		} finally {
			setIsLoadingFeatures(false);
		}
	}, [run.id]);

	useEffect(() => {
		void loadFeatures();
	}, [loadFeatures]);

	// Marcações do sistema que ainda esperam confirmação ou descarte; a emissão pede resolver isso
	const unreviewedFeatureCount = features.filter(
		(feature) => feature.properties.reviewStatus === 'auto_detected',
	).length;

	// Confirma tudo de uma vez e recarrega a lista, que mudou de estado
	async function handleConfirmAllFeatures() {
		const confirmedCount = await confirmAllRunFeatures(run.id);
		await loadFeatures();
		setReviewSuccessMessage(`${confirmedCount} marcação(ões) confirmada(s) de uma vez.`);
	}

	const canCurate = userRole === 'analyst' && run.status === 'ready_for_review';
	const readOnlyReason =
		run.status === 'frozen'
			? 'Esta versão está congelada (FROZEN) após emissão cartográfica e não aceita alterações na curadoria.'
			: userRole !== 'analyst'
				? 'Somente operadores com perfil Analista podem confirmar ou descartar polígonos.'
				: null;

	function applyReviewedFeatureResponse(
		updatedProps: DetectedFeatureGeoJson['properties'],
		updatedSummary: RunAreaSummary,
	) {
		setFeatures((prev) =>
			prev.map((feat) =>
				feat.id === updatedProps.id ? { ...feat, properties: updatedProps } : feat,
			),
		);
		onRunSummaryUpdated(updatedSummary);
	}

	// Roda uma ação de curadoria sobre um polígono: marca o polígono como ocupado, limpa os avisos antigos
	// e, se o servidor recusar, mostra o problema. `fallbackMessage` aparece quando o erro não veio do servidor.
	async function runFeatureAction(featureId: string, action: () => Promise<void>, fallbackMessage?: string) {
		setBusyFeatureId(featureId);
		setReviewProblem(null);
		setReviewSuccessMessage(null);
		try {
			await action();
		} catch (err) {
			if (isApiProblemError(err)) {
				setReviewProblem(err);
			} else if (fallbackMessage) {
				setFeaturesError(fallbackMessage);
			}
		} finally {
			setBusyFeatureId(null);
		}
	}

	// Confirma o polígono ou, se ele estava descartado, devolve para "detectado automaticamente"
	function handleConfirmOrRestore(feature: DetectedFeatureGeoJson) {
		return runFeatureAction(feature.id, async () => {
			const nextStatus = feature.properties.reviewStatus === 'dismissed_noise' ? 'auto_detected' : 'confirmed';
			const res = await reviewRunFeature(run.id, feature.id, { reviewStatus: nextStatus, dismissalReason: null });
			applyReviewedFeatureResponse(res.feature, res.updatedSummary);
			setReviewSuccessMessage(
				nextStatus === 'confirmed'
					? `Polígono ${res.feature.label} confirmado com sucesso.`
					: `Polígono ${res.feature.label} restaurado e áreas recalculadas.`,
			);
		});
	}

	function handleConfirmDismiss(featureId: string, dismissalReason: string) {
		return runFeatureAction(featureId, async () => {
			const res = await reviewRunFeature(run.id, featureId, { reviewStatus: 'dismissed_noise', dismissalReason });
			applyReviewedFeatureResponse(res.feature, res.updatedSummary);
			setDismissTarget(null);
			setReviewSuccessMessage(
				`Polígono ${res.feature.label} descartado como ruído e áreas recalculadas no PostGIS.`,
			);
		});
	}

	// polygon null = voltar ao contorno detectado pelo sistema
	function handleSaveVertices(feature: DetectedFeatureGeoJson, polygon: EditablePolygon | null) {
		return runFeatureAction(
			feature.id,
			async () => {
				const res = await adjustRunFeatureGeometry(run.id, feature.id, polygon);
				const geometry = polygon ?? feature.properties.originalGeometry ?? feature.geometry;
				setFeatures((previous) =>
					previous.map((item) => (item.id === feature.id ? { ...item, geometry, properties: res.feature } : item)),
				);
				onRunSummaryUpdated(res.updatedSummary);
				setAdjustTarget(null);
				setReviewSuccessMessage(
					polygon
						? `Vértices do polígono ${res.feature.label} salvos; o contorno original foi guardado.`
						: `Polígono ${res.feature.label} voltou ao contorno detectado.`,
				);
			},
			'Não foi possível salvar os vértices.',
		);
	}

	function handleSelectAndZoom(feature: DetectedFeatureGeoJson) {
		setSelectedFeatureId(feature.id);
		const bbox = computeFeaturePolygonBbox(feature.geometry);
		if (bbox) {
			setFocusTargetBounds(bbox);
			setFocusSequence((prev) => prev + 1);
		}
	}

	const alerts = (
		<>
			{rasterError ? (
				typeof rasterError === 'string' ? (
					<AlertBanner variant="warning" title="Imagens" message={rasterError} />
				) : (
					<AlertBanner problem={rasterError} />
				)
			) : null}

			{featuresProblem ? <AlertBanner problem={featuresProblem} /> : null}
			{featuresError ? <AlertBanner variant="error" title="Polígonos indisponíveis" message={featuresError} /> : null}
			{reviewProblem && !dismissTarget ? <AlertBanner problem={reviewProblem} /> : null}
			{reviewSuccessMessage ? (
				<AlertBanner variant="success" title="Revisão registrada" message={reviewSuccessMessage} />
			) : null}
		</>
	);

	const reviewTab = (
		<div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto">
			{alerts}

			<div className="min-h-[36rem] shrink-0 sm:min-h-[32rem] lg:flex-[3]">
				<MultitemporalSwipeMap
					aoiGeoJson={aoiGeoJson}
					t0AcquiredAt={run.t0.acquiredAt}
					t1AcquiredAt={run.t1.acquiredAt}
					rasters={rasters}
					isLoadingRasters={isLoadingRasters}
					waybackVintages={waybackVintages}
					selectedT0ReleaseNum={selectedT0ReleaseNum}
					selectedT1ReleaseNum={selectedT1ReleaseNum}
					onSelectT0Release={(rel) => setSelectedT0ReleaseNum(rel)}
					onSelectT1Release={(rel) => setSelectedT1ReleaseNum(rel)}
					isLoadingWayback={isLoadingWayback}
					features={features}
					selectedFeatureId={selectedFeatureId}
					focusTargetBounds={focusTargetBounds}
					focusSequence={focusSequence}
					onSelectFeature={(featureId) => setSelectedFeatureId(featureId)}
				/>
			</div>

			{adjustTarget ? (
				<VertexEditor
					key={adjustTarget.id}
					title={`Ajustar vértices do polígono ${adjustTarget.properties.label}`}
					polygon={adjustTarget.geometry}
					originalPolygon={adjustTarget.properties.originalGeometry}
					background={sharpBackground}
					isSaving={busyFeatureId === adjustTarget.id}
					onSave={(polygon) => void handleSaveVertices(adjustTarget, polygon)}
					onRestoreOriginal={
						adjustTarget.properties.isAdjusted ? () => void handleSaveVertices(adjustTarget, null) : undefined
					}
					onCancel={() => setAdjustTarget(null)}
				/>
			) : null}

			<div className="min-h-[12rem] shrink-0 overflow-y-auto lg:flex-[2]">
				{isLoadingFeatures ? (
					<div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-600">
						<Spinner size="sm" />
						<span>Carregando polígonos...</span>
					</div>
				) : (
					<FeaturesCurationTable
						features={features}
						selectedFeatureId={selectedFeatureId}
						canCurate={canCurate}
						readOnlyReason={readOnlyReason}
						busyFeatureId={busyFeatureId}
						onSelectAndZoom={handleSelectAndZoom}
						onConfirmFeature={(feat) => void handleConfirmOrRestore(feat)}
						onAdjustVertices={(feat) => {
							setReviewProblem(null);
							setReviewSuccessMessage(null);
							setAdjustTarget(feat);
						}}
						onOpenDismissModal={(feat) => {
							setReviewProblem(null);
							setDismissTarget(feat);
						}}
					/>
				)}
			</div>
		</div>
	);

	return (
		<>
			<Tabs
				className="min-h-0 flex-1"
				panelClassName="pt-3"
				label="Etapas da análise"
				tabs={[
					{ id: 'revisar', label: 'Revisar', badge: run.summary.activeFeatureCount, content: reviewTab },
					{
						id: 'resumo',
						label: 'Resumo',
						content: (
							<div className="h-full space-y-3 overflow-y-auto">
								{summaryExtras}
								<RunSummaryOverview run={run} hideNextStepBanner />
							</div>
						),
					},
					{
						id: 'emissao',
						label: 'Emissão',
						content: (
							<div className="h-full overflow-y-auto">
								<RunEmissionSection run={run} userRole={userRole} onRequestExport={() => setExportModalOpen(true)} />
							</div>
						),
					},
				]}
			/>

			<DismissFeatureModal
				open={dismissTarget !== null}
				feature={dismissTarget}
				isSubmitting={busyFeatureId !== null && busyFeatureId === dismissTarget?.id}
				problem={reviewProblem}
				onClose={() => setDismissTarget(null)}
				onConfirmDismiss={(fid, reason) => void handleConfirmDismiss(fid, reason)}
			/>

			<RequestExportModal
				open={exportModalOpen}
				runId={run.id}
				runVersion={run.version}
				activeFeatureCount={run.summary.activeFeatureCount}
				dismissedFeatureCount={run.summary.dismissedFeatureCount}
				unreviewedFeatureCount={unreviewedFeatureCount}
				onConfirmAllFeatures={handleConfirmAllFeatures}
				defaultPaperFormat={defaultPaperFormat}
				supportedPaperFormats={supportedPaperFormats}
				t0WaybackReleaseNum={selectedT0ReleaseNum}
				t1WaybackReleaseNum={selectedT1ReleaseNum}
				waybackT0Label={selectedT0Vintage?.effectiveDate}
				waybackT1Label={selectedT1Vintage?.effectiveDate}
				onClose={() => setExportModalOpen(false)}
				onExportRequested={() => {
					onExportStarted?.();
				}}
			/>
		</>
	);
}
