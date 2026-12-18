'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { CaseSummaryStrip } from '@/components/cases/CaseSummaryStrip';
import { AnalysisPresetPanel } from '@/components/scenes/AnalysisPresetPanel';
import { SceneCandidateList } from '@/components/scenes/SceneCandidateList';
import { SceneSearchForm } from '@/components/scenes/SceneSearchForm';
import { SeasonalityAlert } from '@/components/scenes/SeasonalityAlert';
import { SelectionSummaryCard } from '@/components/scenes/SelectionSummaryCard';
import { AnchorNav } from '@/components/layout/AnchorNav';
import { PageHeader } from '@/components/layout/PageHeader';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Spinner } from '@/components/ui/Spinner';
import { useCaseDetail } from '@/hooks/useCaseDetail';
import { useRunSubmission } from '@/hooks/useRunSubmission';
import { useSceneSelection } from '@/hooks/useSceneSelection';
import { useSystemCapabilities } from '@/hooks/useSystemCapabilities';
import { buildDefaultSearchWindows, STAC_PROVIDER_LABELS } from '@/lib/scenes/sceneSelection';
import type { CustomAlgorithmParams, RunPresetName, SceneSearchBody } from '@/types/api';

const FALLBACK_CUSTOM_PARAMS: CustomAlgorithmParams = {
	ndviForestMin: 0.55,
	ndviClearedMax: 0.3,
	deforestationDeltaMax: -0.25,
	degradationDeltaMax: -0.12,
	regrowthStartMax: 0.32,
	regrowthEndMin: 0.52,
	regrowthDeltaMin: 0.18,
	morphologicalKernel: 3,
	minMappingUnitHa: 0.5,
};

function NewCaseAnalysisContent() {
	const params = useParams<{ caseId: string }>();
	const caseId = typeof params?.caseId === 'string' ? params.caseId : '';
	const { capabilities, error: capabilitiesError } = useSystemCapabilities(true);

	const { caseData, isLoadingCase, caseProblem, caseError } = useCaseDetail(caseId);

	const [searchBody] = useState<SceneSearchBody>(() => ({
		...buildDefaultSearchWindows(new Date()),
		providers: ['aws_earth_search', 'inpe_bdc'],
		maxGlobalCloudPct: 40,
		limitPerWindow: 15,
	}));

	const {
		isSearching,
		searchProblem,
		searchError,
		searchResult,
		selectedT0,
		selectedT1,
		setSelectedT0,
		setSelectedT1,
		search,
	} = useSceneSelection(caseId);

	const [presetName, setPresetName] = useState<RunPresetName>('TECHNICAL_STANDARD');
	const [customParams, setCustomParams] = useState<CustomAlgorithmParams>(FALLBACK_CUSTOM_PARAMS);
	const hasEditedCustomRef = useRef(false);

	const { idempotencyKey, isSubmittingRun, submitProblem, submitError, triggerRun } = useRunSubmission({
		caseId,
		selectedT0,
		selectedT1,
		presetName,
		customParams,
		hardBounds: capabilities?.analysis.hardBounds,
	});

	useEffect(() => {
		const stdPreset = capabilities?.analysis.presets.TECHNICAL_STANDARD;
		if (stdPreset && !hasEditedCustomRef.current) {
			setCustomParams({ ...stdPreset });
		}
	}, [capabilities]);

	if (isLoadingCase) {
		return (
			<div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-600">
				<Spinner size="md" />
				<span>Carregando parâmetros territoriais do caso...</span>
			</div>
		);
	}

	if (caseProblem || caseError || !caseData) {
		return (
			<div className="space-y-4">
				<Link
					href="/cases"
					className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline"
				>
					<ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
					Voltar ao acervo de casos
				</Link>
				{caseProblem ? <AlertBanner problem={caseProblem} /> : null}
				{caseError ? (
					<AlertBanner variant="error" title="Caso indisponível" message={caseError} />
				) : null}
			</div>
		);
	}

	return (
		<div className="space-y-6">
			<PageHeader
				eyebrow={<span className="rounded-md bg-brand-900 px-2.5 py-0.5 font-mono text-xs font-bold text-white">{caseData.protocolCode}</span>}
				title="Nova análise multitemporal"
				description="Pesquise cenas Sentinel-2 L2A na janela temporal desejada, compare a obstrução real de nuvens na AOI e defina o preset espectral."
				actions={
					<Link
						href={`/cases/${caseData.id}`}
						className="inline-flex min-h-9 items-center justify-center gap-1.5 rounded-lg border border-brand-600 bg-white px-3 text-xs font-semibold text-brand-700 hover:bg-brand-50 sm:min-h-8"
					>
						<ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
						Dossiê do caso
					</Link>
				}
			/>

			<AnchorNav
				items={[
					{ id: 'busca', label: 'Busca de cenas' },
					{ id: 'candidatas', label: 'Cenas candidatas' },
					{ id: 'preset', label: 'Preset espectral' },
					{ id: 'resumo', label: 'Resumo e disparo' },
				]}
			/>

			<CaseSummaryStrip caseData={caseData} />

			{capabilitiesError ? <AlertBanner problem={capabilitiesError} /> : null}
			{searchProblem ? <AlertBanner problem={searchProblem} /> : null}
			{searchError ? (
				<AlertBanner variant="error" title="Erro na busca STAC" message={searchError} />
			) : null}

			<div id="busca" className="anchor-target">
				<SceneSearchForm
					initialValue={searchBody}
					isSearching={isSearching}
					onSearch={(body) => void search(body)}
				/>
			</div>

			{searchResult && searchResult.providerWarnings.length > 0 ? (
				<div className="space-y-2">
					{searchResult.providerWarnings.map((warn, idx) => (
						<AlertBanner
							key={`${warn.provider}-${warn.code}-${idx}`}
							variant="warning"
							title={`[${STAC_PROVIDER_LABELS[warn.provider] ?? warn.provider}] ${warn.code}`}
							message={warn.message}
						/>
					))}
				</div>
			) : null}

			<div id="candidatas" className="anchor-target" />
			{searchResult ? (
				<div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
					<SceneCandidateList
						slot="T0"
						title="Candidatas T0 - Cena Base (Anterior)"
						subtitle="Referência inicial de cobertura florestal antes do período avaliado"
						candidates={searchResult.t0Candidates}
						selectedKey={selectedT0?.candidateKey ?? null}
						onSelect={(candidate) => setSelectedT0(candidate)}
					/>

					<SceneCandidateList
						slot="T1"
						title="Candidatas T1 - Cena Alvo (Posterior)"
						subtitle="Cena mais recente para detecção de ΔNDVI na AOI"
						candidates={searchResult.t1Candidates}
						selectedKey={selectedT1?.candidateKey ?? null}
						onSelect={(candidate) => setSelectedT1(candidate)}
					/>
				</div>
			) : null}

			<SeasonalityAlert t0={selectedT0} t1={selectedT1} />

			<div id="preset" className="anchor-target">
				<AnalysisPresetPanel
					presets={capabilities?.analysis.presets ?? null}
					hardBounds={capabilities?.analysis.hardBounds ?? null}
					presetName={presetName}
					onPresetChange={setPresetName}
					customParams={customParams}
					onCustomParamsChange={(next) => {
						hasEditedCustomRef.current = true;
						setCustomParams(next);
					}}
				/>
			</div>

			<div id="resumo" className="anchor-target">
				<SelectionSummaryCard
					t0={selectedT0}
					t1={selectedT1}
					presetName={presetName}
					customParams={customParams}
					hardBounds={capabilities?.analysis.hardBounds ?? null}
					idempotencyKey={idempotencyKey}
					isSubmitting={isSubmittingRun}
					submitProblem={submitProblem}
					submitError={submitError}
					onTriggerRun={(payload) => void triggerRun(payload)}
				/>
			</div>
		</div>
	);
}

export default function NewCaseAnalysisPage() {
	return (
		<RequireAuth allowedRoles={['analyst']}>
			<NewCaseAnalysisContent />
		</RequireAuth>
	);
}
