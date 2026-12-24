'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { CaseSummaryStrip } from '@/components/cases/CaseSummaryStrip';
import { AnalysisPresetPanel } from '@/components/scenes/AnalysisPresetPanel';
import { SceneCandidateList } from '@/components/scenes/SceneCandidateList';
import { SceneSearchForm } from '@/components/scenes/SceneSearchForm';
import { SeasonalityAlert } from '@/components/scenes/SeasonalityAlert';
import { SelectionSummaryCard } from '@/components/scenes/SelectionSummaryCard';
import { PageHeader } from '@/components/layout/PageHeader';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Spinner } from '@/components/ui/Spinner';
import { Tabs } from '@/components/ui/Tabs';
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

	const [step, setStep] = useState('periodo');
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
					Voltar aos casos
				</Link>
				{caseProblem ? <AlertBanner problem={caseProblem} /> : null}
				{caseError ? (
					<AlertBanner variant="error" title="Caso indisponível" message={caseError} />
				) : null}
			</div>
		);
	}

	const scroll = (content: ReactNode) => <div className="h-full space-y-3 overflow-y-auto pr-1">{content}</div>;

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3">
			<PageHeader
				parents={[
					{ label: 'Casos', href: '/cases' },
					{ label: caseData.title, href: `/cases/${caseData.id}` },
				]}
				title="Comparar duas datas"
				meta={
					<span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
						{caseData.protocolCode}
					</span>
				}
			/>

			{capabilitiesError ? <AlertBanner problem={capabilitiesError} /> : null}
			{searchProblem ? <AlertBanner problem={searchProblem} /> : null}
			{searchError ? <AlertBanner variant="error" title="Erro na busca" message={searchError} /> : null}

			<Tabs
				className="min-h-0 flex-1"
				panelClassName="pt-3"
				keepMounted
				value={step}
				onChange={setStep}
				label="Etapas da nova análise"
				tabs={[
					{
						id: 'periodo',
						label: '1. Período',
						content: scroll(
							<>
								<CaseSummaryStrip caseData={caseData} />
								<SceneSearchForm
									initialValue={searchBody}
									isSearching={isSearching}
									onSearch={(body) => {
										setStep('cenas');
										void search(body);
									}}
								/>
							</>,
						),
					},
					{
						id: 'cenas',
						label: '2. Cenas',
						content: scroll(
							<>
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

								{searchResult ? (
									<div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
										<SceneCandidateList
											slot="T0"
											title="Antes (T0)"
											subtitle="Cena de referência, anterior ao período avaliado"
											candidates={searchResult.t0Candidates}
											selectedKey={selectedT0?.candidateKey ?? null}
											onSelect={(candidate) => setSelectedT0(candidate)}
										/>

										<SceneCandidateList
											slot="T1"
											title="Depois (T1)"
											subtitle="Cena mais recente, usada para detectar a mudança"
											candidates={searchResult.t1Candidates}
											selectedKey={selectedT1?.candidateKey ?? null}
											onSelect={(candidate) => setSelectedT1(candidate)}
										/>
									</div>
								) : (
									<p className="py-10 text-center text-sm text-slate-500">
										Busque cenas na etapa Período para escolher o antes e o depois.
									</p>
								)}

								<SeasonalityAlert t0={selectedT0} t1={selectedT1} />
							</>,
						),
					},
					{
						id: 'parametros',
						label: '3. Parâmetros',
						content: scroll(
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
							/>,
						),
					},
					{
						id: 'iniciar',
						label: '4. Iniciar',
						content: scroll(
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
							/>,
						),
					},
				]}
			/>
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
