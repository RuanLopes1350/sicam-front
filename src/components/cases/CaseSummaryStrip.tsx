'use client';

import { Badge } from '@/components/ui/Badge';
import { Card, CardContent } from '@/components/ui/Card';
import { formatAreaHa } from '@/lib/utils/formatters';
import type { CaseDetailResponse } from '@/types/api';

// Faixa com o resumo do caso: protocolo, título, área, município e sistema de coordenadas
export function CaseSummaryStrip({ caseData }: { caseData: CaseDetailResponse }) {
	return (
			<Card>
				<CardContent className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs">
					<div className="flex flex-wrap items-center gap-2">
						<span className="rounded bg-brand-900 px-2 py-0.5 font-mono font-bold text-white">
							{caseData.protocolCode}
						</span>
						<span className="font-semibold text-slate-900">{caseData.title}</span>
					</div>

					<div className="flex flex-wrap items-center gap-3 text-slate-600">
						<span>
							Área AOI:{' '}
							<strong className="font-mono text-slate-900">
								{formatAreaHa(caseData.aoiAreaHa)}
							</strong>
						</span>
						<span>
							Município:{' '}
							<strong className="text-slate-900">
								{caseData.primaryMunicipality
									? `${caseData.primaryMunicipality.name} - ${caseData.primaryMunicipality.ufCode}`
									: caseData.stateUf ?? '-'}
							</strong>
						</span>
						<Badge variant="info">EPSG:{caseData.utmSrid}</Badge>
					</div>
				</CardContent>
			</Card>
	);
}
