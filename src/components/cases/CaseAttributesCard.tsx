import { MapPin } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { formatAreaHa, formatDateTimePtBr } from '@/lib/utils/formatters';
import type { CaseDetailResponse } from '@/types/api';

// Atributos geodésicos e territoriais do caso: área, perímetro, município, autor, responsável e interseção IBGE
export function CaseAttributesCard({ caseData }: { caseData: CaseDetailResponse }) {
	return (
		<Card>
			<CardHeader>
				<CardTitle className="flex items-center gap-2">
					<MapPin className="h-4 w-4 text-brand-600" aria-hidden="true" />
					Atributos Geodésicos e Territoriais
				</CardTitle>
				<CardDescription>
					Calculados pelo PostGIS em projeção UTM oficial no momento do protocolo.
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-4 text-xs">
				<dl className="grid grid-cols-2 gap-3">
					<div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
						<dt className="font-semibold text-slate-500">Área Oficial (AOI)</dt>
						<dd className="mt-1 font-mono text-sm font-bold text-slate-900">
							{formatAreaHa(caseData.aoiAreaHa, 4)}
						</dd>
					</div>

					<div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
						<dt className="font-semibold text-slate-500">Perímetro Oficial</dt>
						<dd className="mt-1 font-mono text-sm font-bold text-slate-900">
							{(caseData.aoiPerimeterM / 1000).toLocaleString('pt-BR', {
								minimumFractionDigits: 2,
								maximumFractionDigits: 2,
							})}{' '}
							km
						</dd>
					</div>

					<div>
						<dt className="font-semibold text-slate-500">Município Dominante</dt>
						<dd className="mt-0.5 font-medium text-slate-900">
							{caseData.primaryMunicipality
								? `${caseData.primaryMunicipality.name} - ${caseData.primaryMunicipality.ufCode} (IBGE ${caseData.primaryMunicipality.ibgeCode})`
								: caseData.stateUf ?? '-'}
						</dd>
					</div>

					<div>
						<dt className="font-semibold text-slate-500">Autor do Protocolo</dt>
						<dd className="mt-0.5 font-medium text-slate-900">
							{caseData.createdBy.fullName} ({caseData.createdBy.registrationCode})
						</dd>
					</div>

					<div>
						<dt className="font-semibold text-slate-500">Responsável</dt>
						<dd className="mt-0.5 font-medium text-slate-900">
							{caseData.responsible.name ?? 'Não informado'}
							{caseData.responsible.municipality ? ` (${caseData.responsible.municipality})` : ''}
						</dd>
					</div>

					<div>
						<dt className="font-semibold text-slate-500">CPF / CNPJ</dt>
						<dd className="mt-0.5 font-mono text-slate-900">
							{caseData.responsible.document ?? 'Não informado'}
						</dd>
					</div>

					<div className="col-span-2">
						<dt className="font-semibold text-slate-500">Data de Criação (UTC)</dt>
						<dd className="mt-0.5 font-mono text-slate-700">
							{formatDateTimePtBr(caseData.createdAt)} UTC
						</dd>
					</div>
				</dl>

				{caseData.intersectedMunicipalities.length > 0 ? (
					<div>
						<p className="mb-1.5 font-semibold text-slate-600">
							Interseção Municipal IBGE ({caseData.intersectedMunicipalities.length})
						</p>
						<ul className="divide-y divide-slate-100 rounded-lg border border-slate-200 bg-white">
							{caseData.intersectedMunicipalities.map((mun) => (
								<li
									key={mun.ibgeCode}
									className="flex items-center justify-between gap-2 px-3 py-2"
								>
									<span className="font-medium text-slate-800">
										{mun.name} - {mun.ufCode}{' '}
										<span className="font-mono text-[11px] text-slate-400">
											({mun.ibgeCode})
										</span>
									</span>
									<span className="font-mono text-slate-700">
										{formatAreaHa(mun.overlapHa)} ({mun.overlapPct.toFixed(1)}%)
									</span>
								</li>
							))}
						</ul>
					</div>
				) : null}
			</CardContent>
		</Card>
	);
}
