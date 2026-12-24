'use client';

import { Download, Package } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { ImageReviewList } from '@/components/series/ImageReviewList';
import { MainImagePicker } from '@/components/series/MainImagePicker';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { isApiProblemError, messageFromError } from '@/lib/api/problemDetails';
import {
	EMISSION_REQUIREMENT_TEXT,
	FEATURES_NOT_REVIEWED_REASON,
	triggerBrowserBlobDownload,
	GENERATE_WITHOUT_REVIEW_LABEL,
	GENERATE_WITHOUT_REVIEW_NOTICE,
	UNREVIEWED_FEATURES_TITLE,
} from '@/lib/exports/exportService';
import { confirmAllFeaturesOfRuns } from '@/lib/runs/curationService';
import {
	downloadSeriesExportArtifact,
	listSeriesExports,
	requestSeriesExport,
} from '@/lib/series/seriesService';
import { formatDateTimePtBr } from '@/lib/utils/formatters';
import type { SeriesExportItem } from '@/types/api';

const POLL_MS = 4000;

const STATUS_META: Record<SeriesExportItem['status'], { label: string; variant: 'info' | 'success' | 'danger' | 'neutral' }> = {
	queued: { label: 'Na fila', variant: 'neutral' },
	processing: { label: 'Gerando…', variant: 'info' },
	ready: { label: 'Pronto', variant: 'success' },
	failed: { label: 'Falhou', variant: 'danger' },
};

const SCALE_OPTIONS: { value: 1 | 2 | 4; label: string; hint: string }[] = [
	{ value: 1, label: 'Nativa (10 m)', hint: 'menor' },
	{ value: 2, label: 'Padrão (2×)', hint: '~30 MB' },
	{ value: 4, label: 'Alta (4×)', hint: '~60 MB' },
];

const mb = (v: number | null) => (v == null ? '-' : `${(v / 1048576).toLocaleString('pt-BR', { maximumFractionDigits: 1 })} MB`);

export function SeriesExportPanel({
	seriesId,
	canExport,
	canRequest,
	reviewableRunIds = [],
}: {
	seriesId: string;
	canExport: boolean;
	canRequest: boolean;
	// Comparações ainda abertas para revisão (as já emitidas ficam congeladas e não aceitam confirmação)
	reviewableRunIds?: readonly string[];
}) {
	const [items, setItems] = useState<SeriesExportItem[]>([]);
	const [upscale, setUpscale] = useState<1 | 2 | 4>(4);
	const [focus, setFocus] = useState<'aoi' | 'contexto'>('aoi');
	const [mainImage, setMainImage] = useState('auto');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	// Texto do servidor quando ele recusa por haver marcação sem revisão; vazio enquanto não houve recusa
	const [unreviewedMessage, setUnreviewedMessage] = useState<string | null>(null);

	const load = useCallback(async () => {
		try {
			setItems((await listSeriesExports(seriesId)).items);
		} catch (err) {
			setError(messageFromError(err, 'Não foi possível listar as exportações.'));
		}
	}, [seriesId]);

	useEffect(() => {
		void load();
	}, [load]);

	const active = items.some((i) => i.status === 'queued' || i.status === 'processing');
	useEffect(() => {
		if (!active) return;
		const t = setInterval(() => void load(), POLL_MS);
		return () => clearInterval(t);
	}, [active, load]);

	// Pede o pacote. acknowledgeUnreviewed vale só para este pedido: é o clique em "Gerar sem revisão humana".
	async function requestPackage(acknowledgeUnreviewed: boolean): Promise<void> {
		setBusy(true);
		setError(null);
		try {
			const body: RequestSeriesExportBodyLocal = { upscale, focus, mainImage, acknowledgeUnreviewed };
			await requestSeriesExport(seriesId, body);
			setUnreviewedMessage(null);
			await load();
		} catch (err) {
			if (isApiProblemError(err) && err.invalidParams?.some((item) => item.reason === FEATURES_NOT_REVIEWED_REASON)) {
				setUnreviewedMessage(err.message);
			} else {
				setError(messageFromError(err, 'Falha ao solicitar a exportação.'));
			}
		} finally {
			setBusy(false);
		}
	}

	// Confirma as marcações de todas as comparações abertas e já pede o pacote, sem exigir outro clique
	async function handleConfirmAllAndRequest() {
		setBusy(true);
		setError(null);
		try {
			await confirmAllFeaturesOfRuns(reviewableRunIds);
		} catch (err) {
			setError(messageFromError(err, 'Falha ao confirmar as marcações.'));
			setBusy(false);
			return;
		}
		// requestPackage liga e desliga o estado de ocupado por conta própria
		await requestPackage(false);
	}

	// Muda a cada pacote encerrado, para buscar as imagens que ficaram em dúvida
	const finished = items.filter((i) => i.status === 'ready' || i.status === 'failed').map((i) => i.id).join();

	async function handleDownload(id: string, artifact: 'pdf' | 'zip') {
		try {
			const { blob, fileName } = await downloadSeriesExportArtifact(id, artifact);
			triggerBrowserBlobDownload(blob, fileName);
		} catch (err) {
			setError(messageFromError(err, 'Falha ao baixar o arquivo.'));
		}
	}

	return (
		<Card>
			<CardHeader>
				<CardTitle>Exportação (PDF + imagens PNG)</CardTitle>
				<CardDescription>
					O pacote traz o relatório em PDF e, fora dele, PNGs georreferenciados por ano: cena limpa, cena com a máscara da
					AOI, marcações do NDVI sobre a cena, camada transparente das marcações e prancha de verificação (mapa do estado,
					município, grade UTM).
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-3 text-xs text-slate-700">
				{error ? <AlertBanner variant="error" message={error} /> : null}
				{canRequest ? (
					<div className="flex flex-wrap items-end gap-3">
						<label className="space-y-1">
							<span className="block font-medium">Resolução das imagens</span>
							<select
								className="rounded-md border border-slate-300 bg-white px-2 py-1.5"
								value={upscale}
								onChange={(e) => setUpscale(Number(e.target.value) as 1 | 2 | 4)}
							>
								{SCALE_OPTIONS.map((o) => (
									<option key={o.value} value={o.value}>
										{o.label} - {o.hint}
									</option>
								))}
							</select>
						</label>
						<label className="space-y-1">
							<span className="block font-medium">Enquadramento</span>
							<select
								className="rounded-md border border-slate-300 bg-white px-2 py-1.5"
								value={focus}
								onChange={(e) => setFocus(e.target.value as 'aoi' | 'contexto')}
							>
								<option value="aoi">Recorte na AOI (leve)</option>
								<option value="contexto">Cena inteira (contexto, pesado)</option>
							</select>
						</label>
						<Button size="sm" onClick={() => void requestPackage(false)} isLoading={busy} disabled={!canExport || active}>
							<Package className="h-3.5 w-3.5" aria-hidden="true" />
							Gerar pacote
						</Button>
					</div>
				) : null}
				{canRequest ? <MainImagePicker seriesId={seriesId} value={mainImage} onChange={setMainImage} /> : null}
				{canRequest ? <p className="text-slate-500">{EMISSION_REQUIREMENT_TEXT}</p> : null}
				{canRequest && unreviewedMessage ? (
					<div className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-amber-900">
						<p className="font-semibold">{UNREVIEWED_FEATURES_TITLE}</p>
						<p>{unreviewedMessage}</p>
						<p>{GENERATE_WITHOUT_REVIEW_NOTICE}</p>
						<div className="flex flex-wrap gap-2">
							<Button
								type="button"
								size="sm"
								onClick={() => void handleConfirmAllAndRequest()}
								isLoading={busy}
								disabled={reviewableRunIds.length === 0}
							>
								Confirmar todas e gerar o pacote
							</Button>
							<Button
								type="button"
								size="sm"
								variant="outline"
								onClick={() => void requestPackage(true)}
								disabled={busy}
							>
								{GENERATE_WITHOUT_REVIEW_LABEL}
							</Button>
						</div>
					</div>
				) : null}
				{canRequest && !canExport ? (
					<p className="text-slate-500">O pacote só pode ser gerado quando TODAS as comparações da série estiverem concluídas. Aguarde a análise terminar.</p>
				) : null}
				<ImageReviewList
					seriesId={seriesId}
					canDecide={canRequest}
					refreshKey={finished}
					onAllAnswered={() => void requestPackage(false)}
				/>
				{items.length === 0 ? (
					<p className="text-slate-500">Nenhuma exportação gerada ainda.</p>
				) : (
					<ul className="divide-y divide-slate-100">
						{items.map((i) => {
							const m = STATUS_META[i.status];
							return (
								<li key={i.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
									<div className="space-y-0.5">
										<div className="flex items-center gap-2">
											<Badge variant={m.variant}>{m.label}</Badge>
											<span>
												{i.upscale}× · {i.focus === 'aoi' ? 'recorte na AOI' : 'cena inteira'}
												{i.fileCount ? ` · ${i.fileCount} arquivos` : ''}
											</span>
										</div>
										<div className="text-slate-500">
											{formatDateTimePtBr(i.queuedAt)}
											{i.status === 'ready' ? ` · PDF ${mb(i.pdfSizeBytes)} · ZIP ${mb(i.zipSizeBytes)}` : ''}
											{i.status === 'failed' && i.errorDetail ? ` · ${i.errorDetail}` : ''}
										</div>
										{i.progress ? <ExportProgress pct={i.progress.pct} step={i.progress.step} /> : null}
										{i.status === 'ready' && i.zipSha256 ? (
											<div className="font-mono text-[10px] text-slate-400">SHA-256 ZIP {i.zipSha256.slice(0, 16)}…</div>
										) : null}
									</div>
									{i.status === 'ready' ? (
										<div className="flex gap-2">
											<Button size="sm" variant="outline" onClick={() => void handleDownload(i.id, 'pdf')}>
												<Download className="h-3.5 w-3.5" aria-hidden="true" />
												PDF
											</Button>
											<Button size="sm" variant="outline" onClick={() => void handleDownload(i.id, 'zip')}>
												<Download className="h-3.5 w-3.5" aria-hidden="true" />
												ZIP (PNGs)
											</Button>
										</div>
									) : null}
								</li>
							);
						})}
					</ul>
				)}
			</CardContent>
		</Card>
	);
}

// Barra e texto do passo em que o pacote está (o ano sendo baixado, por exemplo)
function ExportProgress({ pct, step }: { pct: number; step: string }) {
	return (
		<div className="space-y-1">
			<div className="h-1.5 w-56 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label={step} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
				<div className="h-full bg-brand-600 transition-all" style={{ width: `${pct}%` }} />
			</div>
			<p className="text-slate-600">{step}</p>
		</div>
	);
}

type RequestSeriesExportBodyLocal = {
	upscale: 1 | 2 | 4;
	focus: 'aoi' | 'contexto';
	mainImage: string;
	acknowledgeUnreviewed: boolean;
};
