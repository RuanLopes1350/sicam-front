'use client';

import { Download } from 'lucide-react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { AnchorNav } from '@/components/layout/AnchorNav';
import { SeriesExportPanel } from '@/components/series/SeriesExportPanel';
import { PageHeader } from '@/components/layout/PageHeader';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { isApiProblemError } from '@/lib/api/problemDetails';
import { triggerBrowserBlobDownload } from '@/lib/exports/exportService';
import {
	downloadSeriesCsv,
	EPOCH_ROLE_LABELS,
	EPOCH_STATUS_LABELS,
	RUN_STATUS_LABELS,
	getSeries,
	isSeriesInProgress,
	PLAN_OUTCOME_LABELS,
	SERIES_STATUS_META,
} from '@/lib/series/seriesService';
import { formatDateTimePtBr } from '@/lib/utils/formatters';
import type { SeriesDetailResponse } from '@/types/api';

const POLL_MS = 4000;
const ha = (v: number | null) => (v == null ? '-' : v.toLocaleString('pt-BR', { maximumFractionDigits: 2 }));
const pct = (v: number | null) => (v == null ? '-' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`);

function WorkingIndicator() {
	const [seconds, setSeconds] = useState(0);
	useEffect(() => {
		const timer = setInterval(() => setSeconds((v) => v + 1), 1000);
		return () => clearInterval(timer);
	}, []);
	const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
	const ss = String(seconds % 60).padStart(2, '0');
	return (
		<div role="status" aria-live="polite" className="rounded-lg border border-brand-200 bg-brand-50 p-3">
			<div className="flex items-center gap-2.5 text-sm font-semibold text-brand-900">
				<Spinner size="md" className="text-brand-600" label="Análise em andamento" />
				<span>Análise em andamento. Pode levar alguns minutos.</span>
				<span className="ml-auto font-mono text-xs font-medium text-brand-700">{mm}:{ss}</span>
			</div>
			<div className="relative mt-2.5 h-1.5 w-full overflow-hidden rounded bg-brand-100">
				<div className="sicam-indeterminate absolute inset-y-0 w-1/3 rounded bg-brand-600" />
			</div>
			<p className="mt-2 text-[11px] text-brand-800">
				O sistema está buscando as imagens de satélite e comparando os anos. Você pode deixar esta página aberta; ela se
				atualiza sozinha.
			</p>
		</div>
	);
}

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
			setError(isApiProblemError(err) ? err.detail || err.title : 'Não foi possível carregar a série.');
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
			setError(isApiProblemError(err) ? err.detail || err.title : 'Falha ao baixar o CSV.');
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
	const { progress } = data;

	return (
		<div className="space-y-5">
			<PageHeader
				title={`Série #${data.seriesNumber} · referência ${data.referenceYear}`}
				description={
					data.strategy === 'back_to_forest'
						? 'Busca automática: do ano de referência até o último ano com mata na área desmatada.'
						: 'Anos definidos pelo operador.'
				}
				actions={
					<div className="flex items-center gap-2">
						<Badge variant={meta.variant}>{meta.label}</Badge>
						<Button size="sm" variant="outline" onClick={() => void handleCsv()} isLoading={downloading}>
							<Download className="h-3.5 w-3.5" aria-hidden="true" />
							Consolidado CSV
						</Button>
					</div>
				}
			/>
			<AnchorNav
				items={[
					{ id: 'plano', label: 'Plano' },
					{ id: 'epocas', label: `Épocas (${epochs.length})` },
					{ id: 'comparacoes', label: `Comparações (${comparisons.length})` },
					{ id: 'exportacao', label: 'Exportação' },
				]}
			/>
			{error ? <AlertBanner variant="error" message={error} /> : null}
			{data.errorDetail ? <AlertBanner variant="error" title="Falha na série" message={data.errorDetail} /> : null}

			<Card id="plano" className="anchor-target">
				<CardHeader>
					<CardTitle>Plano e andamento</CardTitle>
					<CardDescription>
						{data.planSummary ? PLAN_OUTCOME_LABELS[data.planSummary.outcome] : 'Escolhendo a cena de cada ano...'}
					</CardDescription>
				</CardHeader>
				<CardContent className="space-y-3 text-xs text-slate-700">
					{inProgress ? <WorkingIndicator /> : null}
					{data.planSummary ? (
						<ul className="list-disc space-y-1 pl-5">
							{data.planSummary.notes.map((n) => (
								<li key={n}>{n}</li>
							))}
						</ul>
					) : null}
					<p>
						Comparações: {progress.completed} concluídas, {progress.running} em andamento, {progress.failed} com falha de{' '}
						{progress.totalComparisons}.
					</p>
					{progress.totalComparisons > 0 ? (
						<div className="h-2 w-full overflow-hidden rounded bg-slate-200" role="progressbar" aria-valuenow={progress.completed} aria-valuemax={progress.totalComparisons}>
							<div
								className="h-full bg-brand-600 transition-all"
								style={{ width: `${(progress.completed / progress.totalComparisons) * 100}%` }}
							/>
						</div>
					) : null}
					{data.planSummary?.anchor ? (
						<div className="rounded-lg border border-brand-100 bg-brand-50 p-3">
							<p className="font-bold text-brand-900">
								Âncora legal {data.planSummary.anchor.year} · {data.planSummary.anchor.sensor} ·{' '}
								{data.planSummary.anchor.acquiredAt}
							</p>
							<dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
								<div>
									<dt className="text-slate-600">Hoje sem mata</dt>
									<dd className="font-bold">{ha(data.planSummary.anchor.clearedNowHa)} ha</dd>
								</div>
								<div>
									<dt className="text-slate-600">Já sem mata em {data.planSummary.anchor.year}</dt>
									<dd className="font-bold">{ha(data.planSummary.anchor.consolidatedHa)} ha</dd>
								</div>
								<div>
									<dt className="text-slate-600">Desmatado depois</dt>
									<dd className="font-bold">{ha(data.planSummary.anchor.afterCutoffHa)} ha</dd>
								</div>
								<div>
									<dt className="text-slate-600">Ambíguo (sensores discordam)</dt>
									<dd className="font-bold">{ha(data.planSummary.anchor.ambiguousHa)} ha</dd>
								</div>
								<div>
									<dt className="text-slate-600">Indeterminado (nuvem)</dt>
									<dd className="font-bold">{ha(data.planSummary.anchor.undeterminedHa)} ha</dd>
								</div>
							</dl>
							<p className="mt-2 text-slate-600">
								{data.planSummary.anchor.paired
									? 'Comparação Landsat × Landsat (2008 × ano de referência), que neutraliza o viés de sensor. '
									: 'Sem Landsat de controle: comparação Landsat × Sentinel‑2, sujeita a viés de sensor. '}
								Classificação binária em 30 m; indicativa, confirme por curadoria antes de uso pericial.
							</p>
						</div>
					) : null}
					<p className="text-slate-500">Criada em {formatDateTimePtBr(data.queuedAt)}</p>
				</CardContent>
			</Card>

			<Card id="epocas" className="anchor-target">
				<CardHeader>
					<CardTitle>Épocas (uma cena por ano)</CardTitle>
					<CardDescription>
						“Mata na área hoje sem mata” indica quanto da área atualmente desmatada ainda era mata naquele ano.
					</CardDescription>
				</CardHeader>
				<CardContent>
					<div className="scroll-x">
						<table className="w-full min-w-[680px] whitespace-nowrap divide-y divide-slate-200 text-left text-xs">
							<thead className="bg-surface-subtle text-[11px] font-bold uppercase tracking-wider text-slate-600">
								<tr>
									<th className="px-3 py-2.5">Ano</th>
									<th className="px-3 py-2.5">Papel</th>
									<th className="px-3 py-2.5">Cena</th>
									<th className="px-3 py-2.5">Mata na AOI</th>
									<th className="px-3 py-2.5">Mata na área hoje sem mata</th>
									<th className="px-3 py-2.5">Status</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-slate-100">
								{epochs.map((e) => (
									<tr key={e.id}>
										<td className="px-3 py-2 font-semibold">{e.year}</td>
										<td className="px-3 py-2">{e.role ? EPOCH_ROLE_LABELS[e.role] : '-'}</td>
										<td className="px-3 py-2">
											{e.acquiredAt ? `${e.acquiredAt.slice(0, 10)} · ${e.provider}` : 'sem cena utilizável'}
										</td>
										<td className="px-3 py-2">{pct(e.forestCoverPct)}</td>
										<td className="px-3 py-2">{pct(e.forestInClearedPct)}</td>
										<td className="px-3 py-2">{EPOCH_STATUS_LABELS[e.status] ?? e.status}</td>
									</tr>
								))}
							</tbody>
						</table>
					</div>
				</CardContent>
			</Card>

			<Card id="comparacoes" className="anchor-target">
				<CardHeader>
					<CardTitle>Comparações</CardTitle>
					<CardDescription>Cada linha é uma execução completa, com curadoria e exportação próprias.</CardDescription>
				</CardHeader>
				<CardContent>
					{comparisons.length === 0 ? (
						<p className="text-xs text-slate-600">Ainda não há comparações.</p>
					) : (
						<div className="scroll-x">
							<table className="w-full min-w-[680px] whitespace-nowrap divide-y divide-slate-200 text-left text-xs">
								<thead className="bg-surface-subtle text-[11px] font-bold uppercase tracking-wider text-slate-600">
									<tr>
										<th className="px-3 py-2.5">Período</th>
										<th className="px-3 py-2.5">Desmatamento (ha)</th>
										<th className="px-3 py-2.5">Degradação (ha)</th>
										<th className="px-3 py-2.5">Rebrota (ha)</th>
										<th className="px-3 py-2.5">Status</th>
										<th className="px-3 py-2.5" />
									</tr>
								</thead>
								<tbody className="divide-y divide-slate-100">
									{comparisons.map((c) => (
										<tr key={c.runId}>
											<td className="px-3 py-2 font-semibold">
												{c.fromYear} → {c.toYear}
											</td>
											<td className="px-3 py-2">{ha(c.deforestationHa)}</td>
											<td className="px-3 py-2">{ha(c.degradationHa)}</td>
											<td className="px-3 py-2">{ha(c.regrowthHa)}</td>
											<td className="px-3 py-2">{RUN_STATUS_LABELS[c.status] ?? c.status}</td>
											<td className="px-3 py-2">
												<Link href={`/cases/${caseId}/runs/${c.runId}`} className="font-semibold text-brand-700 hover:underline">
													Abrir
												</Link>
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}
				</CardContent>
			</Card>

			<SeriesExportPanel
				seriesId={seriesId}
				canRequest={user?.role === 'analyst'}
				canExport={
					comparisons.length > 0 &&
					!inProgress &&
					comparisons.every((c) => ['ready_for_review', 'exporting', 'frozen'].includes(c.status))
				}
			/>
		</div>
	);
}

export default function SeriesPage() {
	return (
		<RequireAuth allowedRoles={['analyst', 'auditor', 'admin']}>
			<SeriesContent />
		</RequireAuth>
	);
}
