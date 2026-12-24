'use client';

import { TemporalSummary } from '@/components/series/TemporalSummary';
import { SeriesWorkingIndicator } from '@/components/series/SeriesWorkingIndicator';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { PLAN_OUTCOME_LABELS } from '@/lib/series/seriesService';
import { formatHa } from '@/lib/series/seriesFormat';
import { formatDateTimePtBr } from '@/lib/utils/formatters';
import type { SeriesDetailResponse } from '@/types/api';

// Frase do topo do quadro. Série de anos escolhidos à mão não tem resumo de plano, mesmo depois de pronta.
function planHeadline(series: SeriesDetailResponse, inProgress: boolean): string {
	if (series.planSummary) {
		return PLAN_OUTCOME_LABELS[series.planSummary.outcome]!;
	}
	if (inProgress) {
		return 'Escolhendo a cena de cada ano...';
	}
	return series.status === 'failed' ? 'O plano não foi concluído.' : 'Comparações entre os anos escolhidos.';
}

// Quadro "Plano e andamento": o que o sistema decidiu, progresso das comparações e a âncora legal
export function SeriesPlanCard({ series, inProgress }: { series: SeriesDetailResponse; inProgress: boolean }) {
	const { progress } = series;
	return (
		<Card>
			<CardHeader>
				<CardTitle>Plano e andamento</CardTitle>
				<CardDescription>
					{planHeadline(series, inProgress)}
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-3 text-xs text-slate-700">
				{inProgress ? <SeriesWorkingIndicator /> : null}
				{series.planSummary ? (
					<ul className="list-disc space-y-1 pl-5">
						{series.planSummary.notes.map((n) => (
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
				{series.planSummary?.anchor ? (
					<div className="rounded-lg border border-brand-100 bg-brand-50 p-3">
						<p className="font-bold text-brand-900">
							Âncora legal {series.planSummary.anchor.year} · {series.planSummary.anchor.sensor} ·{' '}
							{series.planSummary.anchor.acquiredAt}
						</p>
						<dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-5">
							<div>
								<dt className="text-slate-600">Hoje sem mata</dt>
								<dd className="font-bold">{formatHa(series.planSummary.anchor.clearedNowHa)} ha</dd>
							</div>
							<div>
								<dt className="text-slate-600">Já sem mata em {series.planSummary.anchor.year}</dt>
								<dd className="font-bold">{formatHa(series.planSummary.anchor.consolidatedHa)} ha</dd>
							</div>
							<div>
								<dt className="text-slate-600">Desmatado depois</dt>
								<dd className="font-bold">{formatHa(series.planSummary.anchor.afterCutoffHa)} ha</dd>
							</div>
							<div>
								<dt className="text-slate-600">Ambíguo (sensores discordam)</dt>
								<dd className="font-bold">{formatHa(series.planSummary.anchor.ambiguousHa)} ha</dd>
							</div>
							<div>
								<dt className="text-slate-600">Indeterminado (nuvem)</dt>
								<dd className="font-bold">{formatHa(series.planSummary.anchor.undeterminedHa)} ha</dd>
							</div>
						</dl>
						<p className="mt-2 text-slate-600">
							{series.planSummary.anchor.paired
								? 'Comparação Landsat × Landsat (2008 × ano de referência), que neutraliza o viés de sensor. '
								: 'Sem Landsat de controle: comparação Landsat × Sentinel‑2, sujeita a viés de sensor. '}
							Classificação binária em 30 m; indicativa, confirme por curadoria antes de uso pericial.
						</p>
					</div>
				) : null}
				{series.planSummary?.temporal ? <TemporalSummary temporal={series.planSummary.temporal} /> : null}
				{series.planSummary?.historicalAnchors?.map((historical) => (
					<p key={historical.year} className="text-slate-600">
						Referência histórica {historical.year}: {historical.sensor}, {historical.acquiredAt}, {formatHa(historical.forestCoverPct)}%
						da área com mata.
					</p>
				))}
				<p className="text-slate-500">Criada em {formatDateTimePtBr(series.queuedAt)}</p>
			</CardContent>
		</Card>
	);
}
