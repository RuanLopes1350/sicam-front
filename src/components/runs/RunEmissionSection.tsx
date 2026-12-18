'use client';

import { FileOutput } from 'lucide-react';
import { FrozenExportCustodyCard } from '@/components/runs/FrozenExportCustodyCard';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import type { OperatorRole, RunDetailResponse } from '@/types/api';

export interface RunEmissionSectionProps {
	run: RunDetailResponse;
	userRole: OperatorRole | null;
	onRequestExport: () => void;
}

// Última etapa da análise, com três situações:
// 1. versão congelada: mostra a custódia do que foi emitido;
// 2. pronta para revisão e usuário analista: mostra o botão de emitir a carta;
// 3. qualquer outro caso: avisa que a emissão ainda depende de um analista.
export function RunEmissionSection({ run, userRole, onRequestExport }: RunEmissionSectionProps) {
	if (run.status === 'frozen') {
		return <FrozenExportCustodyCard runId={run.id} />;
	}

	if (run.status === 'ready_for_review' && userRole === 'analyst') {
		return (
			<Card className="border-brand-200 bg-brand-50/30">
				<CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
					<div className="space-y-1">
						<CardTitle className="flex items-center gap-2">
							<FileOutput className="h-4 w-4 text-brand-700" aria-hidden="true" />
							Emissão Oficial da Carta-Imagem &amp; Pacote Técnico
						</CardTitle>
						<CardDescription>
							{run.summary.activeFeatureCount} feição(ões) ativa(s) e {run.summary.dismissedFeatureCount}{' '}
							descartada(s). A emissão gera o PDF 300 DPI + pacote .zip e congela permanentemente esta versão.
						</CardDescription>
					</div>

					<Button variant="primary" className="w-full sm:w-auto" onClick={onRequestExport}>
						<FileOutput className="h-4 w-4" aria-hidden="true" />
						Emitir carta-imagem e congelar versão
					</Button>
				</CardHeader>
				<CardContent className="pt-0 text-xs text-slate-600">
					Revise todos os polígonos no comparador acima antes de emitir o pacote final com selo criptográfico SHA-256.
				</CardContent>
			</Card>
		);
	}

	return (
		<AlertBanner
			variant="info"
			title="Aguardando emissão cartográfica"
			message="Esta versão encontra-se em revisão (ready_for_review) e aguarda solicitação de emissão oficial por um operador Analista."
		/>
	);
}
