'use client';

import { Crosshair, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { CASE_STATUS_META } from '@/lib/cases/caseService';
import { formatAreaHa, formatDateTimePtBr } from '@/lib/utils/formatters';
import type { CaseListItem } from '@/types/api';

// Siglas distintas dos estados tocados pela AOI (mais de uma = caso que cruza a divisa)
export function distinctUfsOf(item: CaseListItem): string[] {
	return Array.from(new Set(item.intersectedMunicipalities.map((municipality) => municipality.ufCode)));
}

// "1 versão" ou "3 versões"
export function runsCountLabel(runsCount: number): string {
	return `${runsCount} ${runsCount === 1 ? 'versão' : 'versões'}`;
}

export interface CasesTableRowProps {
	item: CaseListItem;
	isSelected: boolean;
	onFocusCase?: (caseItem: CaseListItem) => void;
}

// Uma linha da tabela de casos (telas largas)
export function CasesTableRow({ item, isSelected, onFocusCase }: CasesTableRowProps) {
	const statusMeta = CASE_STATUS_META[item.latestRunStatus ?? 'no_runs'];
	const extraMunicipalities = Math.max(0, item.intersectedMunicipalities.length - 1);
	const distinctUfs = distinctUfsOf(item);

	return (
		<tr className={isSelected ? 'bg-brand-50/70' : 'hover:bg-slate-50/70'}>
			<td className="whitespace-nowrap px-4 py-3">
				<p className="font-mono text-xs font-bold text-brand-900">{item.protocolCode}</p>
				<p className="font-mono text-[11px] text-slate-500">
					{item.externalRef ? `Ref.: ${item.externalRef}` : 'Sem ref. externa'}
				</p>
			</td>

			<td className="max-w-xs px-4 py-3">
				<p className="truncate font-medium text-slate-900" title={item.title}>
					{item.title}
				</p>
				{item.description ? (
					<p className="truncate text-xs text-slate-500" title={item.description}>
						{item.description}
					</p>
				) : null}
			</td>

			<td className="whitespace-nowrap px-4 py-3 text-xs">
				{item.primaryMunicipality ? (
					<div className="flex flex-wrap items-center gap-1.5">
						<span className="font-medium text-slate-800">
							{item.primaryMunicipality.name} - {item.primaryMunicipality.ufCode}
						</span>
						{extraMunicipalities > 0 ? <Badge variant="neutral">+{extraMunicipalities}</Badge> : null}
						{distinctUfs.length > 1 ? <Badge variant="info">{distinctUfs.join(' · ')}</Badge> : null}
					</div>
				) : (
					<span className="text-slate-500">{item.stateUf ?? 'Território livre (SIRGAS 2000)'}</span>
				)}
				<p className="font-mono text-[11px] text-slate-400">EPSG:{item.utmSrid}</p>
			</td>

			<td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-800">
				{formatAreaHa(item.aoiAreaHa)}
			</td>

			<td className="whitespace-nowrap px-4 py-3 text-xs">
				<div className="flex flex-col items-start gap-1">
					<Badge variant={statusMeta.badgeVariant}>{statusMeta.label}</Badge>
					<span className="font-mono text-[11px] text-slate-500">{runsCountLabel(item.runsCount)}</span>
				</div>
			</td>

			<td className="whitespace-nowrap px-4 py-3 text-xs">
				<p className="font-medium text-slate-800">{item.createdBy.fullName}</p>
				<p className="font-mono text-[11px] text-slate-500">
					{item.createdBy.registrationCode} • {formatDateTimePtBr(item.createdAt)}
				</p>
			</td>

			<td className="whitespace-nowrap px-4 py-3 text-right">
				<div className="inline-flex items-center gap-1.5">
					{onFocusCase ? (
						<Button
							size="sm"
							variant="ghost"
							title="Enquadrar AOI no mapa lateral"
							onClick={() => onFocusCase(item)}
						>
							<Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
							Mapa
						</Button>
					) : null}

					<Link
						href={`/cases/${item.id}`}
						className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-brand-600 bg-white px-3 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-50"
					>
						Abrir
						<ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
					</Link>
				</div>
			</td>
		</tr>
	);
}
