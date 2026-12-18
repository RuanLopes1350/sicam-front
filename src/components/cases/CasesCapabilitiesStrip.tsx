import { Card, CardContent } from '@/components/ui/Card';
import { formatAreaHa } from '@/lib/utils/formatters';
import type { SystemCapabilitiesResponse } from '@/types/api';

// Faixa com os limites que o servidor aceita: tamanho da AOI, UFs carregadas e análises simultâneas
export function CasesCapabilitiesStrip({ capabilities }: { capabilities: SystemCapabilitiesResponse }) {
	const loadedUfs = capabilities.aoi.loadedUfs.map((uf) => uf.ufCode).join(', ') || 'Nenhuma';

	return (
		<Card id="parametros" className="anchor-target">
			<CardContent className="grid gap-3 px-4 py-3 text-xs text-slate-600 sm:grid-cols-2 lg:grid-cols-[auto_1fr_auto]">
				<span>
					Faixa operacional AOI:{' '}
					<strong className="font-mono text-slate-900">
						{formatAreaHa(capabilities.aoi.minAreaHa, 1)} a {formatAreaHa(capabilities.aoi.maxAreaHa, 0)}
					</strong>{' '}
					(máx. <strong className="font-mono">{capabilities.aoi.maxVertices}</strong> vértices)
				</span>
				<span>
					UFs IBGE ativas: <strong className="font-mono text-slate-900">{loadedUfs}</strong>
				</span>
				<span>
					Limite simultâneo:{' '}
					<strong className="font-mono text-slate-900">
						{capabilities.analysis.maxActiveRunsPerUser} análises/operador
					</strong>
				</span>
			</CardContent>
		</Card>
	);
}
