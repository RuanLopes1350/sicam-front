'use client';

import { GitCompareArrows } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { SeriesCreateModal } from '@/components/series/SeriesCreateModal';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { listSeries, SERIES_STATUS_META } from '@/lib/series/seriesService';
import { formatDateTimePtBr } from '@/lib/utils/formatters';
import type { SeriesListItem } from '@/types/api';

export function SeriesSection({ caseId, canCreate }: { caseId: string; canCreate: boolean }) {
	const router = useRouter();
	const [items, setItems] = useState<SeriesListItem[] | null>(null);
	const [open, setOpen] = useState(false);

	const load = useCallback(async () => {
		try {
			setItems((await listSeries(caseId)).items);
		} catch {
			setItems([]);
		}
	}, [caseId]);

	useEffect(() => {
		void load();
	}, [load]);

	return (
		<Card id="series" className="anchor-target">
			<CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
				<div className="space-y-1">
					<CardTitle className="flex items-center gap-2">
						<GitCompareArrows className="h-4 w-4 text-brand-600" aria-hidden="true" />
						Séries multitemporais ({items?.length ?? 0})
					</CardTitle>
					<CardDescription>
						Uma cena por ano comparada em sequência; a estratégia automática encontra o ano em que a área ainda tinha mata.
					</CardDescription>
				</div>
				{canCreate ? (
					<Button size="sm" onClick={() => setOpen(true)}>
						Nova série
					</Button>
				) : null}
			</CardHeader>
			<CardContent>
				{items && items.length === 0 ? (
					<p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-4 text-xs text-slate-600">
						Nenhuma série criada para este caso.
					</p>
				) : (
					<ul className="divide-y divide-slate-200">
						{(items ?? []).map((s) => {
							const meta = SERIES_STATUS_META[s.status];
							return (
								<li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3 text-xs">
									<div className="min-w-0 space-y-1">
										<p className="font-semibold text-slate-900">
											Série #{s.seriesNumber} · referência {s.referenceYear}
										</p>
										<p className="text-slate-600">
											{s.years.length > 0 ? s.years.join(', ') : 'anos em definição'} ·{' '}
											{s.progress.completed}/{s.progress.totalComparisons} comparações ·{' '}
											{formatDateTimePtBr(s.queuedAt)}
										</p>
									</div>
									<div className="flex items-center gap-2">
										<Badge variant={meta.variant}>{meta.label}</Badge>
										<Link
											href={`/cases/${caseId}/series/${s.id}`}
											className="font-semibold text-brand-700 hover:underline"
										>
											Abrir
										</Link>
									</div>
								</li>
							);
						})}
					</ul>
				)}
			</CardContent>
			<SeriesCreateModal
				open={open}
				caseId={caseId}
				onClose={() => setOpen(false)}
				onCreated={(id) => {
					setOpen(false);
					router.push(`/cases/${caseId}/series/${id}`);
				}}
			/>
		</Card>
	);
}
