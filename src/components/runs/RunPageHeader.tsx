import { ClipboardCheck, RefreshCw } from 'lucide-react';
import Link from 'next/link';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { CASE_STATUS_META } from '@/lib/cases/caseService';
import { formatAreaHa } from '@/lib/utils/formatters';
import type { CaseDetailResponse, RunDetailResponse } from '@/types/api';

// Título da página da execução: protocolo, versão, situação e os botões de voltar e atualizar
export function RunPageHeader(props: {
	caseData: CaseDetailResponse;
	runData: RunDetailResponse;
	effectiveStatus: keyof typeof CASE_STATUS_META;
	isRefreshing: boolean;
	onRefresh: () => void;
}) {
	const { caseData, runData } = props;
	const statusMeta = CASE_STATUS_META[props.effectiveStatus];
	// Só há o que conferir depois que a análise terminou de calcular
	const canAssess = ['ready_for_review', 'exporting', 'frozen'].includes(props.effectiveStatus);

	return (
		<PageHeader
			parents={[
				{ label: 'Casos', href: '/cases' },
				{ label: caseData.title, href: `/cases/${caseData.id}` },
			]}
			title={`Execução v${runData.version}`}
			meta={
				<>
					<span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
						{caseData.protocolCode}
					</span>
					<Badge variant={statusMeta.badgeVariant}>{statusMeta.label}</Badge>
				</>
			}
			actions={
				<>
					{canAssess ? (
						<Link
							href={`/cases/${caseData.id}/runs/${runData.id}/assessment`}
							className="inline-flex min-h-9 items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-xs font-semibold text-white shadow-sm hover:bg-brand-700 sm:min-h-8"
						>
							<ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
							Conferir marcação
						</Link>
					) : null}
					<Button size="sm" variant="outline" isLoading={props.isRefreshing} onClick={props.onRefresh}>
						<RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
						Atualizar
					</Button>
				</>
			}
		/>
	);
}

// Dados fixos da execução: área da AOI, município e identificador
export function RunFactsStrip(props: { caseData: CaseDetailResponse; runId: string }) {
	const { caseData } = props;
	const municipalityText = caseData.primaryMunicipality
		? `${caseData.primaryMunicipality.name} - ${caseData.primaryMunicipality.ufCode}`
		: (caseData.stateUf ?? '-');

	return (
		<Card className="bg-slate-50/70">
			<CardContent className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5 text-xs text-slate-600">
				<span>
					Área da AOI: <strong className="font-mono text-slate-900">{formatAreaHa(caseData.aoiAreaHa)}</strong>
				</span>
				<span>
					Município: <strong className="text-slate-900">{municipalityText}</strong>
				</span>
				<span className="max-w-full break-all font-mono text-slate-500">Run ID: {props.runId}</span>
			</CardContent>
		</Card>
	);
}
