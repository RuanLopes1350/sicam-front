'use client';

import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { DEFAULT_AOI_LIMITS, type AoiEvaluationResult } from '@/lib/geo/aoiGeometry';
import { formatAreaHa } from '@/lib/utils/formatters';
import type { SystemCapabilitiesResponse } from '@/types/api';

export interface AoiMetricsPanelProps {
	evaluation: AoiEvaluationResult;
	aoiCapabilities: SystemCapabilitiesResponse['aoi'] | null;
	hasGeometry: boolean;
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint: string; tone?: 'ok' | 'bad' }) {
	return (
		<div className="min-w-0 rounded-lg border border-surface-border bg-white p-2.5">
			<p className="text-[11px] font-medium text-slate-500">{label}</p>
			<p className={`mt-0.5 truncate font-mono text-sm font-bold ${tone === 'ok' ? 'text-emerald-700' : tone === 'bad' ? 'text-red-700' : 'text-slate-900'}`}>
				{value}
			</p>
			<p className="truncate text-[11px] text-slate-400">{hint}</p>
		</div>
	);
}

// Números da área desenhada (tamanho, vértices e projeção) e o que falta para ela ser aceita
export function AoiMetricsPanel({ evaluation, aoiCapabilities, hasGeometry }: AoiMetricsPanelProps) {
	const minAreaHa = aoiCapabilities?.minAreaHa ?? DEFAULT_AOI_LIMITS.minAreaHa;
	const maxAreaHa = aoiCapabilities?.maxAreaHa ?? DEFAULT_AOI_LIMITS.maxAreaHa;
	const maxVertices = aoiCapabilities?.maxVertices ?? DEFAULT_AOI_LIMITS.maxVertices;
	const areaIsInRange = evaluation.areaHa >= minAreaHa && evaluation.areaHa <= maxAreaHa;
	const perimeterKm =
		evaluation.perimeterM > 0
			? `${(evaluation.perimeterM / 1000).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} km`
			: '-';

	return (
		<div className="space-y-3">
			<div className="flex items-center justify-between gap-2">
				<p className="text-sm font-semibold text-slate-800">Área desenhada</p>
				{!hasGeometry ? (
					<Badge variant="neutral">Nada desenhado</Badge>
				) : evaluation.isValid ? (
					<Badge variant="success">Válida</Badge>
				) : (
					<Badge variant="danger">Precisa de ajuste</Badge>
				)}
			</div>

			<div className="grid grid-cols-3 gap-2">
				<Stat
					label="Área"
					value={hasGeometry ? formatAreaHa(evaluation.areaHa, 2) : '-'}
					hint={`${formatAreaHa(minAreaHa, 1)} a ${formatAreaHa(maxAreaHa, 0)}`}
					tone={hasGeometry ? (areaIsInRange ? 'ok' : 'bad') : undefined}
				/>
				<Stat
					label="Vértices"
					value={`${hasGeometry ? evaluation.distinctVertices : 0} / ${maxVertices}`}
					hint={`Perímetro ${perimeterKm}`}
					tone={evaluation.distinctVertices > maxVertices ? 'bad' : undefined}
				/>
				<Stat
					label="Projeção"
					value={evaluation.utmSrid ? `EPSG:${evaluation.utmSrid}` : '-'}
					hint={evaluation.utmZoneLabel ?? 'Automática'}
				/>
			</div>

			{hasGeometry && evaluation.isValid ? (
				<div className="flex items-start gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-900">
					<CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-700" aria-hidden="true" />
					<span>Geometria válida. A área exata é recalculada pelo servidor ao criar o caso.</span>
				</div>
			) : null}

			{evaluation.issues.length > 0 ? (
				<div className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-950">
					<AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
					<ul className="list-disc space-y-0.5 pl-4">
						{evaluation.issues.map((issue, idx) => (
							<li key={idx}>{issue}</li>
						))}
					</ul>
				</div>
			) : null}

			{!hasGeometry && evaluation.issues.length === 0 ? (
				<p className="text-xs text-slate-500">
					Use as ferramentas no mapa para desenhar um quadrante ou um polígono, ou importe um arquivo.
				</p>
			) : null}
		</div>
	);
}
