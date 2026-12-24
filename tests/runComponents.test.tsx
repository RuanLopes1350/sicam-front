// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DismissFeatureModal } from '@/components/runs/DismissFeatureModal';
import { FeaturesCurationTable } from '@/components/runs/FeaturesCurationTable';
import { RunProgressTracker, type RunProgressTrackerProps } from '@/components/runs/RunProgressTracker';
import { RunSummaryOverview } from '@/components/runs/RunSummaryOverview';
import { SceneCandidateCard } from '@/components/scenes/SceneCandidateCard';
import { useScenePreview } from '@/hooks/useScenePreview';
import { ApiProblemError } from '@/lib/api/problemDetails';

vi.mock('@/hooks/useScenePreview', () => ({ useScenePreview: vi.fn() }));

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

const problem = (detail: string) => new ApiProblemError({ type: 'x', title: 'Erro', status: 500, code: 'ERR_X', detail, instance: '', correlationId: '' });

describe('acompanhamento da execução', () => {
	const base: RunProgressTrackerProps = {
		caseId: 'c1',
		runVersion: 2,
		seasonalityWarning: false,
		connectionState: 'streaming',
		status: 'processing_ndvi',
		progressPct: 60,
		stepText: 'Calculando',
		timeline: [],
		failureInfo: null,
		lastHeartbeatAt: null,
		streamProblem: null,
	};

	it('análise em andamento mostra as cinco etapas e o estado da conexão', () => {
		render(<RunProgressTracker {...base} lastHeartbeatAt="2026-05-01T12:00:00.000Z" seasonalityWarning />);

		expect(screen.getByText(/Pipeline Analítico em Tempo Real - Versão v2/)).toBeTruthy();
		expect(screen.getAllByText(/Etapa \d/)).toHaveLength(5);
		expect(screen.getByText('Conectado via SSE')).toBeTruthy();
		expect(screen.getByText(/Heartbeat:/)).toBeTruthy();
		expect(screen.getByText(/Alerta de sazonalidade/)).toBeTruthy();
	});

	it('análise concluída marca a última etapa como feita', () => {
		render(<RunProgressTracker {...base} status="ready_for_review" progressPct={100} connectionState="completed" />);

		expect(screen.getByText('Stream concluído')).toBeTruthy();
	});

	it('emissão em andamento mostra as etapas da emissão', () => {
		render(<RunProgressTracker {...base} status="exporting" progressPct={55} />);

		expect(screen.getByText(/Emissão Cartográfica 300 DPI em Tempo Real/)).toBeTruthy();
		expect(screen.getByText(/cartography-export/)).toBeTruthy();
	});

	it('problema no stream aparece como texto ou como erro da API', () => {
		const { rerender } = render(<RunProgressTracker {...base} streamProblem="Conexão caiu." />);
		expect(screen.getByText('Conexão caiu.')).toBeTruthy();

		rerender(<RunProgressTracker {...base} streamProblem={problem('Servidor fora.')} />);
		expect(screen.getByText('Servidor fora.')).toBeTruthy();
	});

	it('falha mostra o erro, as etapas em vermelho e o link de nova análise só para analista', () => {
		const failureInfo = { errorCode: 'ERR_NDVI', message: 'Sem bandas.' };
		const { rerender } = render(<RunProgressTracker {...base} status="failed" failureInfo={failureInfo} />);
		expect(screen.getByText('Execução encerrada com falha (ERR_NDVI)')).toBeTruthy();
		expect(screen.queryByRole('link')).toBeNull();

		rerender(<RunProgressTracker {...base} status="failed" failureInfo={failureInfo} canRetryNewRun />);
		expect(screen.getByRole('link').getAttribute('href')).toBe('/cases/c1/analysis/new');
	});

	it('linha do tempo usa a mensagem ou, sem ela, o nome da etapa', () => {
		const timeline = [
			{ key: 'a', message: 'Lendo bandas', step: 'fetching_bands', status: 'fetching_bands', progressPct: 20, at: '2026-05-01T12:00:00.000Z' },
			{ key: 'b', message: '  ', step: 'vectorizing', status: 'vectorizing', progressPct: 80, at: '2026-05-01T12:01:00.000Z' },
		] as never;
		render(<RunProgressTracker {...base} timeline={timeline} />);

		expect(screen.getByText('Lendo bandas')).toBeTruthy();
		expect(screen.getAllByText('vectorizing').length).toBeGreaterThan(0);
		expect(screen.getByText(/Eventos Recebidos nesta Sessão \(2\)/)).toBeTruthy();
	});

	it('limita o percentual entre 0 e 100', () => {
		const { container, rerender } = render(<RunProgressTracker {...base} progressPct={250} />);
		expect(container.innerHTML).toContain('100%');
		rerender(<RunProgressTracker {...base} progressPct={-5} />);
		expect(container.innerHTML).toContain('0%');
	});
});

describe('janela de descartar polígono', () => {
	const feature = { id: 'f1', geometry: null, properties: { label: 'P-1', featureClass: 'deforestation', areaHa: 2.5, pixelCount: 250 } } as never;

	function renderModal(overrides: object = {}) {
		const onClose = vi.fn();
		const onConfirmDismiss = vi.fn();
		const view = render(<DismissFeatureModal open feature={feature} isSubmitting={false} problem={null} onClose={onClose} onConfirmDismiss={onConfirmDismiss} {...overrides} />);
		return { onClose, onConfirmDismiss, ...view };
	}

	it('sem feição não mostra nada', () => {
		const { container } = renderModal({ feature: null });
		expect(container.textContent).toBe('');
	});

	it('motivo curto é recusado e o contador mostra o tamanho útil', () => {
		const { onConfirmDismiss } = renderModal();
		const textarea = screen.getByLabelText(/Justificativa técnica/);
		fireEvent.change(textarea, { target: { value: '  curto ' } });
		expect(screen.getByText(/Comprimento útil atual: 5\//)).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: /Confirmar Descarte/ }));

		expect(screen.getByText('Justificativa insuficiente')).toBeTruthy();
		expect(onConfirmDismiss).not.toHaveBeenCalled();

		fireEvent.change(textarea, { target: { value: 'curto 2' } });
		expect(screen.queryByText('Justificativa insuficiente')).toBeNull();
	});

	it('motivo suficiente é enviado sem espaços nas pontas', () => {
		const { onConfirmDismiss } = renderModal();
		fireEvent.change(screen.getByLabelText(/Justificativa técnica/), { target: { value: '  Sombra de nuvem na borda  ' } });
		fireEvent.click(screen.getByRole('button', { name: /Confirmar Descarte/ }));

		expect(onConfirmDismiss).toHaveBeenCalledWith('f1', 'Sombra de nuvem na borda');
	});

	it('mostra o erro da API, bloqueia durante o envio e fecha pelo Cancelar', () => {
		const { onClose } = renderModal({ problem: problem('Versão congelada.'), isSubmitting: true });

		expect(screen.getByText('Versão congelada.')).toBeTruthy();
		expect(screen.getByLabelText(/Justificativa técnica/)).toHaveProperty('disabled', true);
		cleanup();

		const second = renderModal();
		fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
		expect(second.onClose).toHaveBeenCalledTimes(1);
		expect(onClose).not.toHaveBeenCalled();
	});

	it('ao reabrir o texto digitado é apagado', () => {
		const { rerender, onClose, onConfirmDismiss } = renderModal();
		fireEvent.change(screen.getByLabelText(/Justificativa técnica/), { target: { value: 'um motivo qualquer longo' } });
		rerender(<DismissFeatureModal open={false} feature={feature} isSubmitting={false} problem={null} onClose={onClose} onConfirmDismiss={onConfirmDismiss} />);
		rerender(<DismissFeatureModal open feature={feature} isSubmitting={false} problem={null} onClose={onClose} onConfirmDismiss={onConfirmDismiss} />);

		expect((screen.getByLabelText(/Justificativa técnica/) as HTMLTextAreaElement).value).toBe('');
	});
});

describe('cartão de cena candidata', () => {
	const candidate = (overrides: object = {}) => ({
		candidateKey: 'k',
		provider: 'aws_earth_search',
		collection: 'sentinel-2-l2a',
		itemIds: ['item-a', 'item-b'],
		acquiredAt: '2024-06-01T12:00:00.000Z',
		aoiCloudPct: 5,
		globalCloudPct: 12,
		aoiCoveragePct: 100,
		isMultiTile: false,
		processingBaseline: null,
		boaOffsetApplied: false,
		hazy: false,
		previewUrl: '/preview',
		...overrides,
	}) as never;

	function renderCard(overrides: object = {}, props: object = {}) {
		const onSelect = vi.fn();
		render(<SceneCandidateCard candidate={candidate(overrides)} selected={false} slotLabel="T0" onSelect={onSelect} {...props} />);
		return onSelect;
	}

	it('mostra os dados da cena e seleciona', () => {
		vi.mocked(useScenePreview).mockReturnValue({ objectUrl: null, isLoading: false, error: null });
		const onSelect = renderCard();

		expect(screen.getByText('5.0% nuvem AOI')).toBeTruthy();
		expect(screen.getByText('item-a · item-b')).toBeTruthy();
		expect(screen.queryByText('Cobertura parcial')).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'Selecionar como T0' }));
		expect(onSelect).toHaveBeenCalledTimes(1);
	});

	it('cor da nuvem muda com o percentual e os avisos aparecem', () => {
		vi.mocked(useScenePreview).mockReturnValue({ objectUrl: null, isLoading: false, error: null });
		renderCard({ aoiCloudPct: 20, aoiCoveragePct: 80, isMultiTile: true, processingBaseline: '05.10', boaOffsetApplied: true });
		expect(screen.getByText('20.0% nuvem AOI').parentElement!.className).toContain('amber');
		expect(screen.getByText('Cobertura parcial')).toBeTruthy();
		expect(screen.getByText(/Mosaico multi-tile \(2 tiles\)/)).toBeTruthy();
		expect(screen.getByText('Baseline 05.10')).toBeTruthy();
		expect(screen.getByText('Offset BOA aplicado')).toBeTruthy();
		cleanup();

		renderCard({ aoiCloudPct: 60 });
		expect(screen.getByText('60.0% nuvem AOI').parentElement!.className).toContain('red');
	});

	it('cena com fumaça ganha selo próprio', () => {
		vi.mocked(useScenePreview).mockReturnValue({ objectUrl: null, isLoading: false, error: null });
		renderCard();
		expect(screen.queryByText('Fumaça ou névoa')).toBeNull();
		cleanup();

		renderCard({ hazy: true });
		expect(screen.getByText('Fumaça ou névoa')).toBeTruthy();
	});

	it('abre e fecha a miniatura: carregando, imagem, erro de texto e erro da API', () => {
		const mocked = vi.mocked(useScenePreview);
		mocked.mockReturnValue({ objectUrl: null, isLoading: true, error: null });
		renderCard();
		fireEvent.click(screen.getByRole('button', { name: /Ver miniatura/ }));
		expect(screen.getByText(/Carregando miniatura/)).toBeTruthy();
		cleanup();

		mocked.mockReturnValue({ objectUrl: 'blob:abc', isLoading: false, error: null });
		renderCard({}, { selected: true });
		expect(screen.getByRole('img').getAttribute('src')).toBe('blob:abc');
		expect(screen.getByText('Miniatura ativa na seleção')).toBeTruthy();
		expect(screen.getByRole('button', { name: /Selecionado como T0/ })).toBeTruthy();
		cleanup();

		mocked.mockReturnValue({ objectUrl: null, isLoading: false, error: 'Imagem indisponível.' });
		renderCard();
		fireEvent.click(screen.getByRole('button', { name: /Ver miniatura/ }));
		expect(screen.getByText('Imagem indisponível.')).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: /Ocultar miniatura/ }));
		expect(screen.queryByText('Imagem indisponível.')).toBeNull();
		cleanup();

		mocked.mockReturnValue({ objectUrl: null, isLoading: false, error: problem('Falha na API.') });
		renderCard();
		fireEvent.click(screen.getByRole('button', { name: /Ver miniatura/ }));
		expect(screen.getByText('Falha na API.')).toBeTruthy();
	});

	it('cena sem miniatura nem erro não mostra nada dentro do quadro', () => {
		vi.mocked(useScenePreview).mockReturnValue({ objectUrl: null, isLoading: false, error: null });
		renderCard();
		fireEvent.click(screen.getByRole('button', { name: /Ver miniatura/ }));

		expect(screen.queryByRole('img')).toBeNull();
	});

	it('desabilitado não deixa selecionar', () => {
		vi.mocked(useScenePreview).mockReturnValue({ objectUrl: null, isLoading: false, error: null });
		renderCard({}, { disabled: true });

		expect(screen.getByRole('button', { name: 'Selecionar como T0' })).toHaveProperty('disabled', true);
	});
});

describe('resumo da execução', () => {
	const run = (overrides: object = {}) => ({
		id: 'r1',
		version: 3,
		status: 'ready_for_review',
		presetName: 'TECHNICAL_STANDARD',
		isCustomParams: false,
		seasonalityWarning: false,
		engineVersion: '1.2.3',
		executedBy: { fullName: 'Ana Fictícia', registrationCode: 'MAT-1' },
		dataQuality: null,
		summary: { deforestationHa: 3, degradationHa: 1, regrowthHa: 0.5, validAnalyzedHa: 90, cloudMaskedHa: 10, cloudObstructionPct: 10, stableHa: 80, activeFeatureCount: 4, dismissedFeatureCount: 1, visibilityCompromisedWarning: false },
		t0: { provider: 'aws_earth_search', collection: 'sentinel-2-l2a', itemIds: ['a'], isMultiTile: false, acquiredAt: '2024-06-01T12:00:00.000Z', aoiCloudPct: 3 },
		t1: { provider: 'aws_earth_search', collection: 'sentinel-2-l2a', itemIds: ['b'], isMultiTile: false, acquiredAt: '2025-06-01T12:00:00.000Z', aoiCloudPct: 4 },
		rasterAssets: [],
		...overrides,
	}) as never;

	it('execução simples mostra totais, proveniência e o aviso da próxima etapa', () => {
		render(<RunSummaryOverview run={run()} />);

		expect(screen.getByText(/Versão v3/)).toBeTruthy();
		expect(screen.getAllByText('Tile único')).toHaveLength(2);
		expect(screen.getByText(/Motor 1.2.3/)).toBeTruthy();
		expect(screen.getByText('Nenhum raster catalogado nesta execução.')).toBeTruthy();
		expect(screen.getByText(/Próxima etapa \(WEB-07\)/)).toBeTruthy();
		expect(screen.queryByText('isCustomParams')).toBeNull();
	});

	it('esconde o aviso da próxima etapa quando pedido', () => {
		render(<RunSummaryOverview run={run()} hideNextStepBanner />);

		expect(screen.queryByText(/Próxima etapa/)).toBeNull();
	});

	it('mostra todos os avisos de qualidade, o mosaico e o preset personalizado', () => {
		const rich = run({
			presetName: 'OUTRO',
			isCustomParams: true,
			seasonalityWarning: true,
			dataQuality: { degraded: true, warnings: ['Faltou dado.'], t0: { coveragePct: 80 }, t1: { coveragePct: 90 } },
			summary: { deforestationHa: 3, degradationHa: 1, regrowthHa: 0.5, validAnalyzedHa: 90, cloudMaskedHa: 10, cloudObstructionPct: null, stableHa: 80, activeFeatureCount: 4, dismissedFeatureCount: 1, visibilityCompromisedWarning: true },
			t0: { provider: 'aws_earth_search', collection: 'c', itemIds: ['a', 'b'], isMultiTile: true, acquiredAt: '2024-06-01T12:00:00.000Z', aoiCloudPct: 3 },
			t1: { provider: 'aws_earth_search', collection: 'c', itemIds: ['x', 'y', 'z'], isMultiTile: true, acquiredAt: '2025-06-01T12:00:00.000Z', aoiCloudPct: 4 },
			rasterAssets: [
				{ id: 'a1', assetType: 't0_rgb', widthPx: 100, heightPx: 50, sizeBytes: 2048, sha256: 'a'.repeat(64) },
				{ id: 'a2', assetType: 'tipo_novo', widthPx: 10, heightPx: 10, sizeBytes: 10, sha256: 'b'.repeat(64) },
			],
		});
		render(<RunSummaryOverview run={rich} />);

		expect(screen.getByText(/Visibilidade parcialmente comprometida/)).toBeTruthy();
		expect(screen.getByText(/Obstrução estimada em -%/)).toBeTruthy();
		expect(screen.getByText('Problemas nos dados das imagens')).toBeTruthy();
		expect(screen.getByText(/defasagem sazonal superior a 60 dias/)).toBeTruthy();
		expect(screen.getByText('Mosaico (2 tiles)')).toBeTruthy();
		expect(screen.getByText('Mosaico (3 tiles)')).toBeTruthy();
		expect(screen.getByText('isCustomParams')).toBeTruthy();
		expect(screen.getByText('OUTRO')).toBeTruthy();
		expect(screen.getByText('tipo_novo')).toBeTruthy();
		expect(screen.getByText('Composição RGB Natural - T0 (Base)')).toBeTruthy();
	});

	it('com obstrução informada mostra o percentual', () => {
		render(<RunSummaryOverview run={run({ summary: { ...(run() as { summary: object }).summary, visibilityCompromisedWarning: true, cloudObstructionPct: 42.5 } })} />);

		expect(screen.getByText(/Obstrução estimada em 42.5%/)).toBeTruthy();
	});
});

describe('tabela de curadoria', () => {
	const feature = (id: string, label: string, overrides: object = {}) => ({
		id,
		geometry: null,
		properties: {
			label,
			featureClass: 'deforestation',
			reviewStatus: 'auto_detected',
			areaHa: 2,
			pixelCount: 2000,
			meanNdviT0: 0.8,
			meanNdviT1: 0.2,
			meanDeltaNdvi: -0.6,
			featureSequence: 1,
			isAdjusted: false,
			originalAreaHa: null,
			reviewedBy: null,
			dismissalReason: null,
			...overrides,
		},
	}) as never;

	function renderTable(features: unknown[], overrides: object = {}) {
		const handlers = { onSelectAndZoom: vi.fn(), onConfirmFeature: vi.fn(), onOpenDismissModal: vi.fn(), onAdjustVertices: vi.fn() };
		render(<FeaturesCurationTable features={features as never[]} selectedFeatureId={null} canCurate busyFeatureId={null} {...handlers} {...overrides} />);
		return handlers;
	}

	it('lista as feições e dispara cada ação', () => {
		const handlers = renderTable([feature('f1', 'P1')]);

		fireEvent.click(screen.getByRole('button', { name: /Zoom/ }));
		fireEvent.click(screen.getByRole('button', { name: /^Ajustar$/ }));
		fireEvent.click(screen.getByRole('button', { name: /Confirmar/ }));
		fireEvent.click(screen.getByRole('button', { name: /Descartar/ }));

		expect(handlers.onSelectAndZoom).toHaveBeenCalledTimes(1);
		expect(handlers.onAdjustVertices).toHaveBeenCalledTimes(1);
		expect(handlers.onConfirmFeature).toHaveBeenCalledTimes(1);
		expect(handlers.onOpenDismissModal).toHaveBeenCalledTimes(1);
	});

	it('sem permissão de curar mostra o motivo e só o botão de zoom', () => {
		renderTable([feature('f1', 'P1')], { canCurate: false, readOnlyReason: 'Versão congelada.' });

		expect(screen.getByText('Versão congelada.')).toBeTruthy();
		expect(screen.queryByRole('button', { name: /Confirmar/ })).toBeNull();
	});

	it('feição descartada mostra o motivo, permite restaurar e bloqueia ajustar e descartar', () => {
		const handlers = renderTable([feature('f1', 'P1', { reviewStatus: 'dismissed_noise', dismissalReason: 'Sombra', reviewedBy: { fullName: 'Ana', registrationCode: 'M1' } })]);

		expect(screen.getByText(/Sombra/)).toBeTruthy();
		expect(screen.getByText(/Por Ana/)).toBeTruthy();
		expect(screen.getByRole('button', { name: /^Ajustar$/ })).toHaveProperty('disabled', true);
		fireEvent.click(screen.getByRole('button', { name: /Restaurar/ }));
		expect(handlers.onConfirmFeature).toHaveBeenCalledTimes(1);
	});

	it('feição confirmada não pode ser confirmada de novo e a ajustada mostra a área detectada', () => {
		renderTable([feature('f1', 'P1', { reviewStatus: 'confirmed', isAdjusted: true, originalAreaHa: 3.5 })], { selectedFeatureId: 'f1' });

		expect(screen.getByRole('button', { name: /Confirmar/ })).toHaveProperty('disabled', true);
		expect(screen.getByText(/Ajustado \(detectado:/)).toBeTruthy();
	});

	it('feição em andamento de salvamento fica com botões desligados', () => {
		renderTable([feature('f1', 'P1')], { busyFeatureId: 'f1' });

		expect(screen.getByRole('button', { name: /Descartar/ })).toHaveProperty('disabled', true);
	});

	it('filtra por classe e por status e avisa quando nada sobra', () => {
		renderTable([feature('f1', 'P1'), feature('f2', 'P2', { featureClass: 'regrowth', reviewStatus: 'confirmed', areaHa: 1 })]);
		expect(screen.getByText('Polígonos (2)')).toBeTruthy();

		fireEvent.change(screen.getByLabelText('Classe'), { target: { value: 'regrowth' } });
		expect(screen.getByText('Polígonos (1 de 2)')).toBeTruthy();

		fireEvent.change(screen.getByLabelText('Situação'), { target: { value: 'dismissed_noise' } });
		expect(screen.getByText(/Nenhum polígono encontrado/)).toBeTruthy();
	});
});
