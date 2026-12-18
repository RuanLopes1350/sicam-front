'use client';

import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { RUN_STATUS_LABELS } from '@/lib/series/seriesService';
import { formatHa } from '@/lib/series/seriesFormat';
import type { SeriesDetailResponse } from '@/types/api';

export interface SeriesComparisonsCardProps {
	caseId: string;
	comparisons: SeriesDetailResponse['comparisons'];
}

// Tabela com uma linha por comparação entre dois anos; cada uma abre a análise completa
export function SeriesComparisonsCard({ caseId, comparisons }: SeriesComparisonsCardProps) {
	return (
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
										<td className="px-3 py-2">{formatHa(c.deforestationHa)}</td>
										<td className="px-3 py-2">{formatHa(c.degradationHa)}</td>
										<td className="px-3 py-2">{formatHa(c.regrowthHa)}</td>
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
	);
}
