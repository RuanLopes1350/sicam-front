'use client';

import { useCallback, useEffect, useState } from 'react';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { AssessmentSummaryView } from '@/components/evaluation/AssessmentSummaryView';
import { PageHeader } from '@/components/layout/PageHeader';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { useAuth } from '@/hooks/useAuth';
import { isApiProblemError } from '@/lib/api/problemDetails';
import { downloadAssessmentExport, fetchAssessmentSummary } from '@/lib/runs/assessmentService';
import type { AssessmentSummary } from '@/types/api';

function AssessmentsContent() {
	const { user } = useAuth();
	const [summary, setSummary] = useState<AssessmentSummary | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [isDownloading, setIsDownloading] = useState(false);

	const load = useCallback(async () => {
		try {
			setSummary(await fetchAssessmentSummary());
		} catch (cause) {
			setError(isApiProblemError(cause) ? cause.detail : 'Não foi possível carregar as conferências.');
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	async function download() {
		setIsDownloading(true);
		setError(null);
		try {
			await downloadAssessmentExport();
		} catch (cause) {
			setError(isApiProblemError(cause) ? cause.detail : 'Não foi possível baixar os dados.');
		} finally {
			setIsDownloading(false);
		}
	}

	const canDownload = user?.role === 'analyst' || user?.role === 'admin';

	return (
		<div className="flex flex-col gap-3">
			<PageHeader
				title="Conferências"
				actions={
					canDownload ? (
						<Button size="sm" variant="outline" isLoading={isDownloading} onClick={() => void download()}>
							Baixar dados (GeoJSON)
						</Button>
					) : null
				}
			/>
			<p className="text-xs text-slate-600">
				O que os operadores responderam ao conferir as marcações. Para conferir, abra uma análise pronta e use o botão
				“Conferir marcação”. O arquivo baixado tem contornos de áreas de casos: guarde como material do caso.
			</p>
			{error ? (
				<AlertBanner variant="error" title="Algo deu errado" message={error} />
			) : null}
			{summary ? <AssessmentSummaryView summary={summary} /> : null}
			{!summary && !error ? <Spinner label="Carregando as conferências" /> : null}
		</div>
	);
}

export default function AssessmentsPage() {
	return (
		<RequireAuth allowedRoles={['analyst', 'auditor', 'admin']}>
			<AssessmentsContent />
		</RequireAuth>
	);
}
