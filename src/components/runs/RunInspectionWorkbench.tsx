'use client';

import { useCallback, useEffect, useState } from 'react';
import { VertexEditor } from '@/components/geo/VertexEditor';
import { DismissFeatureModal } from '@/components/runs/DismissFeatureModal';
import { FeaturesCurationTable } from '@/components/runs/FeaturesCurationTable';
import { MultitemporalSwipeMap } from '@/components/runs/MultitemporalSwipeMap';
import { RequestExportModal } from '@/components/runs/RequestExportModal';
import { RunEmissionSection } from '@/components/runs/RunEmissionSection';
import { RunSummaryOverview } from '@/components/runs/RunSummaryOverview';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Spinner } from '@/components/ui/Spinner';
import { useRunRasters } from '@/hooks/useRunRasters';
import { useRunWayback } from '@/hooks/useRunWayback';
import { type ApiProblemError, isApiProblemError } from '@/lib/api/problemDetails';
import { computeFeaturePolygonBbox } from '@/lib/runs/curationLogic';
import type { EditablePolygon } from '@/lib/geo/vertexEditing';
import { adjustRunFeatureGeometry, listRunFeaturesGeoJson, reviewRunFeature } from '@/lib/runs/curationService';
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
}

export function RunInspectionWorkbench({
	run,
	aoiGeoJson,
	userRole,
	defaultPaperFormat = 'A3',
	supportedPaperFormats = ['A3', 'A4'],
	onRunSummaryUpdated,
	onExportStarted,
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

	return (
		<div className="space-y-5">
			<div id="resumo" className="anchor-target">
				<RunSummaryOverview run={run} hideNextStepBanner />
			</div>

			{rasterError ? (
				typeof rasterError === 'string' ? (
					<AlertBanner variant="warning" title="Rasters PNG" message={rasterError} />
				) : (
					<AlertBanner problem={rasterError} />
				)
			) : null}

			{featuresProblem ? <AlertBanner problem={featuresProblem} /> : null}
			{featuresError ? (
				<AlertBanner variant="error" title="Feições indisponíveis" message={featuresError} />
			) : null}
			{reviewProblem && !dismissTarget ? <AlertBanner problem={reviewProblem} /> : null}
			{reviewSuccessMessage ? (
				<AlertBanner
					variant="success"
					title="Curadoria registrada"
					message={reviewSuccessMessage}
				/>
			) : null}

			<div id="comparador" className="anchor-target">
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
					isSaving={busyFeatureId === adjustTarget.id}
					onSave={(polygon) => void handleSaveVertices(adjustTarget, polygon)}
					onRestoreOriginal={
						adjustTarget.properties.isAdjusted ? () => void handleSaveVertices(adjustTarget, null) : undefined
					}
					onCancel={() => setAdjustTarget(null)}
				/>
			) : null}

			<div id="curadoria" className="anchor-target">
				{isLoadingFeatures ? (
					<div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-600">
						<Spinner size="sm" />
						<span>Carregando feições vetorizadas...</span>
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

			<DismissFeatureModal
				open={dismissTarget !== null}
				feature={dismissTarget}
				isSubmitting={busyFeatureId !== null && busyFeatureId === dismissTarget?.id}
				problem={reviewProblem}
				onClose={() => setDismissTarget(null)}
				onConfirmDismiss={(fid, reason) => void handleConfirmDismiss(fid, reason)}
			/>

			<div id="emissao" className="anchor-target">
				<RunEmissionSection
					run={run}
					userRole={userRole}
					onRequestExport={() => setExportModalOpen(true)}
				/>
			</div>

			<RequestExportModal
				open={exportModalOpen}
				runId={run.id}
				runVersion={run.version}
				activeFeatureCount={run.summary.activeFeatureCount}
				dismissedFeatureCount={run.summary.dismissedFeatureCount}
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
		</div>
	);
}
