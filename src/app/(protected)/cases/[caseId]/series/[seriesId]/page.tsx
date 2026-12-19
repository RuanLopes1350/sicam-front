'use client';

import { Download } from 'lucide-react';
import { useParams } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { SeriesComparisonsCard } from '@/components/series/SeriesComparisonsCard';
import { SeriesEpochsCard } from '@/components/series/SeriesEpochsCard';
import { SeriesPlanCard } from '@/components/series/SeriesPlanCard';
import { SeriesExportPanel } from '@/components/series/SeriesExportPanel';
import { PageHeader } from '@/components/layout/PageHeader';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { Tabs } from '@/components/ui/Tabs';
import { messageFromError } from '@/lib/api/problemDetails';
import { triggerBrowserBlobDownload } from '@/lib/exports/exportService';
import {
	downloadSeriesCsv,
	getSeries,
	isSeriesInProgress,
	SERIES_STATUS_META,
} from '@/lib/series/seriesService';
import type { SeriesDetailResponse } from '@/types/api';

const POLL_MS = 4000;
function SeriesContent() {
	const params = useParams<{ caseId: string; seriesId: string }>();
	const caseId = String(params?.caseId ?? '');
	const seriesId = String(params?.seriesId ?? '');
	const [data, setData] = useState<SeriesDetailResponse | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [downloading, setDownloading] = useState(false);
	const { user } = useAuth();

	const load = useCallback(async () => {
		try {
			setData(await getSeries(seriesId));
			setError(null);
		} catch (err) {
			setError(messageFromError(err, 'Não foi possível carregar a série.'));
		}
	}, [seriesId]);

	useEffect(() => {
		void load();
	}, [load]);

	const inProgress = data ? isSeriesInProgress(data.status) : false;
	useEffect(() => {
		if (!inProgress) return;
		const t = setInterval(() => void load(), POLL_MS);
		return () => clearInterval(t);
	}, [inProgress, load]);

	async function handleCsv() {
		setDownloading(true);
		try {
			const { blob, fileName } = await downloadSeriesCsv(seriesId);
			triggerBrowserBlobDownload(blob, fileName);
		} catch (err) {
			setError(messageFromError(err, 'Falha ao baixar o CSV.'));
		} finally {
			setDownloading(false);
		}
	}

	if (!data) {
		return error ? (
			<AlertBanner variant="error" message={error} />
		) : (
			<div className="flex justify-center py-16">
				<Spinner />
			</div>
		);
	}

	const meta = SERIES_STATUS_META[data.status];
	const epochs = [...data.epochs].sort((a, b) => b.year - a.year);
	const comparisons = [...data.comparisons].sort((a, b) => a.fromYear - b.fromYear || a.toYear - b.toYear);

	const scrollPanel = (content: ReactNode) => <div className="h-full space-y-3 overflow-y-auto">{content}</div>;

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3">
			<PageHeader
				parents={[
					{ label: 'Casos', href: '/cases' },
					{ label: 'Caso', href: `/cases/${caseId}` },
				]}
				title={`Série #${data.seriesNumber} · referência ${data.referenceYear}`}
				meta={<Badge variant={meta.variant}>{meta.label}</Badge>}
				actions={
					<Button size="sm" variant="outline" onClick={() => void handleCsv()} isLoading={downloading}>
						<Download className="h-3.5 w-3.5" aria-hidden="true" />
						Baixar CSV
					</Button>
				}
			/>

			{error ? <AlertBanner variant="error" message={error} /> : null}
			{data.errorDetail ? <AlertBanner variant="error" title="Falha na série" message={data.errorDetail} /> : null}

			<Tabs
				className="min-h-0 flex-1"
				panelClassName="pt-3"
				label="Seções da série"
				tabs={[
					{
						id: 'plano',
						label: 'Plano',
						content: scrollPanel(
							<>
								<p className="text-sm text-slate-600">{STRATEGY_DESCRIPTION[data.strategy]}</p>
								<SeriesPlanCard series={data} inProgress={inProgress} />
							</>,
						),
					},
					{ id: 'epocas', label: 'Épocas', badge: epochs.length, content: scrollPanel(<SeriesEpochsCard epochs={epochs} />) },
					{
						id: 'comparacoes',
						label: 'Comparações',
						badge: comparisons.length,
						content: scrollPanel(<SeriesComparisonsCard caseId={caseId} comparisons={comparisons} />),
					},
					{
						id: 'exportacao',
						label: 'Exportação',
						content: scrollPanel(
							<SeriesExportPanel
								seriesId={seriesId}
								canRequest={user?.role === 'analyst'}
								reviewableRunIds={comparisons.filter((c) => c.status === 'ready_for_review').map((c) => c.runId)}
								canExport={
									comparisons.length > 0 &&
									!inProgress &&
									comparisons.every((c) => ['ready_for_review', 'exporting', 'frozen'].includes(c.status))
								}
							/>,
						),
					},
				]}
			/>
		</div>
	);
}

const STRATEGY_DESCRIPTION: Record<SeriesDetailResponse['strategy'], string> = {
	back_to_forest: 'Busca automática: do ano de referência até o último ano com mata na área desmatada.',
	annual_history: 'História anual: todos os anos desde 2016, marcando quando cada parte perdeu a mata.',
	fixed_years: 'Anos definidos pelo operador.',
};

export default function SeriesPage() {
	return (
		<RequireAuth allowedRoles={['analyst', 'auditor', 'admin']}>
			<SeriesContent />
		</RequireAuth>
	);
}
