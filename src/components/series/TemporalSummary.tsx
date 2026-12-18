import type { SeriesDetailResponse } from '@/types/api';

type Temporal = NonNullable<NonNullable<SeriesDetailResponse['planSummary']>['temporal']>;

function hectares(value: number): string {
	return `${value.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} ha`;
}

// Resultado da série "história anual": quando cada parte perdeu a mata pela primeira vez
export function TemporalSummary({ temporal }: { temporal: Temporal }) {
	return (
		<div className="rounded-lg border border-slate-200 p-3">
			<p className="font-bold">
				Perda de mata de {temporal.startYear} a {temporal.endYear}: {hectares(temporal.suppressedHa)}
			</p>
			<p className="text-slate-600">
				Desse total, {hectares(temporal.regrowthHa)} voltaram a ter vegetação na observação mais recente.
			</p>

			{temporal.intervals.length === 0 ? (
				<p className="mt-2 text-slate-600">Nenhuma supressão observada no período.</p>
			) : (
				<ul className="mt-2 list-disc pl-5">
					{temporal.intervals.map((interval) => (
						<li key={`${interval.lastForestYear}-${interval.firstClearedYear}`}>
							Entre {interval.lastForestYear} (com mata) e {interval.firstClearedYear} (sem mata):{' '}
							{hectares(interval.areaHa)}
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
