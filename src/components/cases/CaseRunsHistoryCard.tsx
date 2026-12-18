import { CalendarClock, ExternalLink, Layers } from 'lucide-react';
import Link from 'next/link';
import { Badge } from '@/components/ui/Badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { CASE_STATUS_META } from '@/lib/cases/caseService';
import { isTerminalAnalysisStatus } from '@/lib/runs/runStages';
import { formatAreaHa, formatDateTimePtBr } from '@/lib/utils/formatters';
import type { CaseDetailResponse } from '@/types/api';

type Run = CaseDetailResponse['runs'][number];

// Tabela de execuções (telas largas)
function RunsTable({ caseId, runs }: { caseId: string; runs: Run[] }) {
	return (
		<div className="scroll-x hidden md:block">
			<table className="min-w-full divide-y divide-slate-200 text-left text-xs">
				<thead className="bg-surface-subtle text-[11px] font-bold uppercase tracking-wider text-slate-600">
					<tr>
						<th className="px-3 py-2.5">Versão</th>
						<th className="px-3 py-2.5">Status</th>
						<th className="px-3 py-2.5">Preset</th>
						<th className="px-3 py-2.5">Janela T0 → T1</th>
						<th className="px-3 py-2.5">Supressão / Regeneração</th>
						<th className="px-3 py-2.5 text-right">Ação</th>
					</tr>
				</thead>
				<tbody className="divide-y divide-slate-100 bg-white">
					{runs.map((run) => {
						const statusMeta = CASE_STATUS_META[run.status];
						const isRunning = !isTerminalAnalysisStatus(run.status);
						return (
							<tr key={run.id}>
								<td className="whitespace-nowrap px-3 py-2.5 font-mono font-bold text-slate-900">
									v{run.version}
								</td>
								<td className="whitespace-nowrap px-3 py-2.5">
									<Badge variant={statusMeta.badgeVariant}>{statusMeta.label}</Badge>
								</td>
								<td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-700">
									{run.presetName}
								</td>
								<td className="whitespace-nowrap px-3 py-2.5 font-mono text-slate-600">
									{formatDateTimePtBr(run.t0AcquiredAt)} →{' '}
									{formatDateTimePtBr(run.t1AcquiredAt)}
								</td>
								<td className="whitespace-nowrap px-3 py-2.5 font-mono">
									<span className="text-red-700">
										{formatAreaHa(run.deforestationHa)}
									</span>{' '}
									/{' '}
									<span className="text-emerald-700">
										{formatAreaHa(run.regrowthHa)}
									</span>
								</td>
								<td className="whitespace-nowrap px-3 py-2.5 text-right">
									<Link
										href={`/cases/${caseId}/runs/${run.id}`}
										className="inline-flex h-7 items-center justify-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-50"
									>
										{isRunning ? 'Acompanhar' : 'Abrir'}
										<ExternalLink className="h-3 w-3" aria-hidden="true" />
									</Link>
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
		</div>
	);
}

// Lista de cartões de execuções (celular)
function RunsCardList({ caseId, runs }: { caseId: string; runs: Run[] }) {
	return (
		<ul className="space-y-3 md:hidden">
			{runs.map((run) => {
				const statusMeta = CASE_STATUS_META[run.status];
				const isRunning = !isTerminalAnalysisStatus(run.status);
				return (
					<li key={run.id} className="rounded-xl border border-surface-border bg-white p-3">
						<div className="flex items-center justify-between gap-2">
							<span className="font-mono text-sm font-bold text-brand-900">v{run.version}</span>
							<Badge variant={statusMeta.badgeVariant}>{statusMeta.label}</Badge>
						</div>
						<dl className="mt-2 space-y-1 text-xs">
							<div className="flex justify-between gap-3">
								<dt className="text-slate-500">Janela</dt>
								<dd className="text-right font-mono text-slate-700">
									{formatDateTimePtBr(run.t0AcquiredAt)} → {formatDateTimePtBr(run.t1AcquiredAt)}
								</dd>
							</div>
							<div className="flex justify-between gap-3">
								<dt className="text-slate-500">Supressão / Regeneração</dt>
								<dd className="font-mono">
									<span className="text-red-700">{formatAreaHa(run.deforestationHa)}</span> /{' '}
									<span className="text-emerald-700">{formatAreaHa(run.regrowthHa)}</span>
								</dd>
							</div>
						</dl>
						<Link
							href={`/cases/${caseId}/runs/${run.id}`}
							className="mt-3 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-lg border border-brand-600 text-xs font-semibold text-brand-700 hover:bg-brand-50"
						>
							{isRunning ? 'Acompanhar' : 'Abrir execução'}
							<ExternalLink className="h-3 w-3" aria-hidden="true" />
						</Link>
					</li>
				);
			})}
		</ul>
	);
}

// Histórico de execuções do caso: tabela em telas largas e lista de cartões no celular
export function CaseRunsHistoryCard({ caseData }: { caseData: CaseDetailResponse }) {
	return (
		<Card id="execucoes" className="anchor-target">
			<CardHeader className="flex-row flex-wrap items-center justify-between gap-2 space-y-0">
				<div className="space-y-1">
					<CardTitle className="flex items-center gap-2">
						<Layers className="h-4 w-4 text-brand-600" aria-hidden="true" />
						Histórico de Execuções Multitemporais ({caseData.runs.length})
					</CardTitle>
					<CardDescription>
						Versões imutáveis processadas pelo motor científico Sentinel-2 L2A sobre esta AOI.
					</CardDescription>
				</div>
			</CardHeader>

			<CardContent className="space-y-4">
				{caseData.runs.length === 0 ? (
					<div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-5 text-xs text-slate-600">
						<CalendarClock className="h-4 w-4 shrink-0 text-slate-500" aria-hidden="true" />
						<span>
							Nenhuma execução iniciada para este caso. Utilize &apos;Nova Análise Multitemporal&apos; para descobrir cenas Sentinel-2 (T0/T1) e configurar o preset espectral.
						</span>
					</div>
				) : (
					<>
						<RunsTable caseId={caseData.id} runs={caseData.runs} />
						<RunsCardList caseId={caseData.id} runs={caseData.runs} />
					</>
				)}
			</CardContent>
		</Card>
	);
}
