'use client';

import { Crosshair, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { distinctUfsOf, runsCountLabel } from '@/components/cases/CasesTableRow';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CASE_STATUS_META } from '@/lib/cases/caseService';
import { formatAreaHa, formatDateTimePtBr } from '@/lib/utils/formatters';
import type { CaseListItem } from '@/types/api';

export interface CasesCardItemProps {
	item: CaseListItem;
	isSelected: boolean;
	onFocusCase?: (caseItem: CaseListItem) => void;
}

// Um caso em formato de cartão (celular e telas estreitas)
export function CasesCardItem({ item, isSelected, onFocusCase }: CasesCardItemProps) {
	const statusMeta = CASE_STATUS_META[item.latestRunStatus ?? 'no_runs'];
	const distinctUfs = distinctUfsOf(item);
	const municipalityText = item.primaryMunicipality
		? `${item.primaryMunicipality.name} - ${item.primaryMunicipality.ufCode}`
		: (item.stateUf ?? '-');

	return (
		<li className={isSelected ? 'bg-brand-50/70 p-4' : 'p-4'}>
			<div className="flex flex-wrap items-start justify-between gap-2">
				<div className="min-w-0">
					<p className="font-mono text-xs font-bold text-brand-900">{item.protocolCode}</p>
					<p className="font-mono text-[11px] text-slate-500">
						{item.externalRef ? `Ref.: ${item.externalRef}` : 'Sem ref. externa'}
					</p>
				</div>
				<Badge variant={statusMeta.badgeVariant}>{statusMeta.label}</Badge>
			</div>

			<p className="mt-2 break-words text-sm font-semibold text-slate-900">{item.title}</p>

			<dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1.5 text-xs">
				<div>
					<dt className="text-slate-500">Município</dt>
					<dd className="font-medium text-slate-800">
						{municipalityText}
						{distinctUfs.length > 1 ? ` (${distinctUfs.join(' · ')})` : ''}
					</dd>
				</div>
				<div>
					<dt className="text-slate-500">Área da AOI</dt>
					<dd className="font-mono font-semibold text-slate-800">{formatAreaHa(item.aoiAreaHa)}</dd>
				</div>
				<div>
					<dt className="text-slate-500">Execuções</dt>
					<dd className="font-mono text-slate-800">{runsCountLabel(item.runsCount)}</dd>
				</div>
				<div>
					<dt className="text-slate-500">Criado em</dt>
					<dd className="font-mono text-slate-800">{formatDateTimePtBr(item.createdAt)}</dd>
				</div>
			</dl>

			<div className="mt-3 flex gap-2">
				{onFocusCase ? (
					<Button size="sm" variant="outline" className="flex-1" onClick={() => onFocusCase(item)}>
						<Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
						Ver no mapa
					</Button>
				) : null}
				<Link
					href={`/cases/${item.id}`}
					className="inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-brand-600 px-3 text-xs font-semibold text-white hover:bg-brand-700"
				>
					Abrir caso
					<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
				</Link>
			</div>
		</li>
	);
}
