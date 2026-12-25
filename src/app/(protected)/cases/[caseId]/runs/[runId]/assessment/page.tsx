'use client';

import { useParams } from 'next/navigation';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { AssessmentWorkbench } from '@/components/evaluation/AssessmentWorkbench';
import { PageHeader } from '@/components/layout/PageHeader';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Spinner } from '@/components/ui/Spinner';
import { useAuth } from '@/hooks/useAuth';
import { useRunWorkspaceData } from '@/hooks/useRunWorkspaceData';

function AssessmentContent() {
	const params = useParams<{ caseId: string; runId: string }>();
	const caseId = typeof params?.caseId === 'string' ? params.caseId : '';
	const runId = typeof params?.runId === 'string' ? params.runId : '';
	const { user } = useAuth();
	const { caseData, runData, isLoading, problem, genericError } = useRunWorkspaceData(caseId, runId);

	if (isLoading) {
		return <Spinner label="Carregando a análise" />;
	}
	if (!caseData || !runData) {
		return (
			<AlertBanner
				variant="error"
				problem={problem}
				title="Análise não encontrada"
				message={genericError ?? 'Volte para a lista de casos e abra a análise de novo.'}
			/>
		);
	}

	return (
		<div className="flex flex-col gap-3">
			<PageHeader
				parents={[
					{ label: 'Casos', href: '/cases' },
					{ label: caseData.title, href: `/cases/${caseData.id}` },
					{ label: `Execução v${runData.version}`, href: `/cases/${caseData.id}/runs/${runData.id}` },
				]}
				title="Conferir marcação"
			/>
			<p className="text-xs text-slate-600">
				Suas respostas não mudam a análise nem a carta. Elas servem para medir e ajustar o sistema.
			</p>
			<AssessmentWorkbench runId={runData.id} lot={caseData.aoiGeoJson} canAnswer={user?.role === 'analyst'} />
		</div>
	);
}

export default function AssessmentPage() {
	return (
		<RequireAuth allowedRoles={['analyst', 'auditor', 'admin']}>
			<AssessmentContent />
		</RequireAuth>
	);
}
