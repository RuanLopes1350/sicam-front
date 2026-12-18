'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { EPOCH_ROLE_LABELS, EPOCH_STATUS_LABELS } from '@/lib/series/seriesService';
import { formatPct } from '@/lib/series/seriesFormat';
import type { SeriesDetailResponse } from '@/types/api';

// Tabela com uma linha por ano da série (do mais recente para o mais antigo)
export function SeriesEpochsCard({ epochs }: { epochs: SeriesDetailResponse['epochs'] }) {
	return (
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
									<td className="px-3 py-2">{formatPct(e.forestCoverPct)}</td>
									<td className="px-3 py-2">{formatPct(e.forestInClearedPct)}</td>
									<td className="px-3 py-2">{EPOCH_STATUS_LABELS[e.status] ?? e.status}</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			</CardContent>
		</Card>
	);
}
