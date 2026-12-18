'use client';

import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { AnchorNav } from '@/components/layout/AnchorNav';
import { RunFactsStrip, RunPageHeader } from '@/components/runs/RunPageHeader';
import { RunInspectionWorkbench } from '@/components/runs/RunInspectionWorkbench';
import { RunProgressTracker } from '@/components/runs/RunProgressTracker';
import { RunVersionSelectorBar } from '@/components/runs/RunVersionSelectorBar';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Spinner } from '@/components/ui/Spinner';
import { useAuth } from '@/hooks/useAuth';
import { type RunFailureInfo, useRunEventsStream } from '@/hooks/useRunEventsStream';
import { useRunWorkspaceData } from '@/hooks/useRunWorkspaceData';
import { useSystemCapabilities } from '@/hooks/useSystemCapabilities';
import { isTerminalAnalysisStatus } from '@/lib/runs/runStages';

const READY_FOR_REVIEW_MESSAGE =
	'O motor científico concluiu o processamento na fila geo-analysis e realizou a transição automática para a visualização de resultados.';
const FROZEN_MESSAGE =
	'A emissão cartográfica (300 DPI + pacote .zip) foi concluída em tempo real e a versão foi congelada com selo FROZEN.';

function RunWorkspaceContent() {
	const params = useParams<{ caseId: string; runId: string }>();
	const caseId = typeof params?.caseId === 'string' ? params.caseId : '';
	const runId = typeof params?.runId === 'string' ? params.runId : '';
	const { user } = useAuth();
	// A tela fica dentro do RequireAuth, então sempre existe um operador logado aqui
	const operator = user as NonNullable<typeof user>;
	const { capabilities } = useSystemCapabilities(true);

	const { caseData, runData, setRunData, isLoading, isRefreshing, problem, genericError, refresh } =
		useRunWorkspaceData(caseId, runId);
	const [autoTransitionMessage, setAutoTransitionMessage] = useState<string | null>(null);
	const [exportFailureBanner, setExportFailureBanner] = useState<RunFailureInfo | null>(null);

	const shouldStream = Boolean(runData && !isTerminalAnalysisStatus(runData.status));

	// Quando o servidor avisa que a execução terminou, mostra a mensagem certa e recarrega os dados
	const stream = useRunEventsStream({
		runId,
		initialStatus: runData?.status ?? 'queued',
		enabled: shouldStream,
		onTerminalStatus: (finalStatus, failure) => {
			if (failure) {
				setAutoTransitionMessage(null);
				setExportFailureBanner(failure);
			} else if (finalStatus === 'ready_for_review') {
				setExportFailureBanner(null);
				setAutoTransitionMessage(READY_FOR_REVIEW_MESSAGE);
			} else if (finalStatus === 'frozen') {
				setExportFailureBanner(null);
				setAutoTransitionMessage(FROZEN_MESSAGE);
			}
			void refresh();
		},
	});

	if (isLoading) {
		return (
			<div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-600">
				<Spinner size="md" />
				<span>Conectando à execução analítica...</span>
			</div>
		);
	}

	if (problem || genericError || !runData || !caseData) {
		return (
			<div className="space-y-4">
				<Link
					href={caseId ? `/cases/${caseId}` : '/cases'}
					className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline"
				>
					<ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
					Voltar ao dossiê do caso
				</Link>
				{problem ? <AlertBanner problem={problem} /> : null}
				{genericError ? (
					<AlertBanner variant="error" title="Erro ao carregar execução" message={genericError} />
				) : null}
			</div>
		);
	}

	const effectiveStatus = isTerminalAnalysisStatus(runData.status)
		? runData.status
		: stream.status;
	const effectiveFailure =
		stream.failureInfo ??
		(runData.status === 'failed' && runData.errorCode
			? {
					errorCode: runData.errorCode,
					message: runData.errorDetail ?? 'Falha durante a execução da análise.',
				}
			: null);

	const showSummary =
		runData.status === 'ready_for_review' || runData.status === 'frozen';

	return (
		<div className="space-y-5">
			<RunPageHeader
				caseData={caseData}
				runData={runData}
				effectiveStatus={effectiveStatus}
				isRefreshing={isRefreshing}
				onRefresh={() => void refresh()}
			/>

			{showSummary ? (
				<AnchorNav
					items={[
						{ id: 'resumo', label: 'Resumo e proveniência' },
						{ id: 'comparador', label: 'Comparador T0 × T1' },
						{ id: 'curadoria', label: 'Curadoria' },
						{ id: 'emissao', label: 'Emissão oficial' },
					]}
				/>
			) : null}

			<RunFactsStrip caseData={caseData} runId={runData.id} />

			<RunVersionSelectorBar
				caseId={caseId}
				runs={caseData.runs}
				currentRunId={runData.id}
				isAnalyst={operator.role === 'analyst'}
			/>

			{autoTransitionMessage ? (
				<AlertBanner
					variant="success"
					title="Conclusão em tempo real"
					message={autoTransitionMessage}
				/>
			) : null}

			{exportFailureBanner ? (
				<AlertBanner
					variant="error"
					title={`Falha na emissão (${exportFailureBanner.errorCode})`}
					message={exportFailureBanner.message}
				/>
			) : runData.exportFailure ? (
				<AlertBanner
					variant="error"
					title={`Falha na última emissão (${runData.exportFailure.errorCode})`}
					message={`${runData.exportFailure.errorDetail ?? 'A emissão do pacote técnico falhou.'} A execução permanece em revisão: é possível solicitar a emissão novamente.`}
				/>
			) : null}

			{showSummary ? (
				<RunInspectionWorkbench
					run={runData}
					aoiGeoJson={caseData.aoiGeoJson}
					userRole={operator.role}
					defaultPaperFormat={capabilities?.export.defaultPaperFormat ?? 'A3'}
					supportedPaperFormats={capabilities?.export.supportedPaperFormats ?? ['A3', 'A4']}
					onRunSummaryUpdated={(updatedSummary) =>
						setRunData({ ...runData, summary: updatedSummary })
					}
					onExportStarted={() => {
						setAutoTransitionMessage(null);
						setExportFailureBanner(null);
						setRunData({ ...runData, status: 'exporting' });
					}}
				/>
			) : (
				<RunProgressTracker
					caseId={caseId}
					runVersion={runData.version}
					seasonalityWarning={runData.seasonalityWarning}
					connectionState={stream.connectionState}
					status={effectiveStatus}
					progressPct={stream.progressPct}
					stepText={stream.stepText}
					timeline={stream.timeline}
					failureInfo={effectiveFailure}
					lastHeartbeatAt={stream.lastHeartbeatAt}
					streamProblem={stream.streamProblem}
					canRetryNewRun={operator.role === 'analyst'}
				/>
			)}
		</div>
	);
}

export default function CaseRunDetailPage() {
	return (
		<RequireAuth allowedRoles={['analyst', 'auditor', 'admin']}>
			<RunWorkspaceContent />
		</RequireAuth>
	);
}
