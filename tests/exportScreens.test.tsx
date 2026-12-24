// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RequestExportModal } from '@/components/runs/RequestExportModal';
import { SeriesExportPanel } from '@/components/series/SeriesExportPanel';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { EMISSION_REQUIREMENT_TEXT, requestRunExport, triggerBrowserBlobDownload } from '@/lib/exports/exportService';
import { confirmAllFeaturesOfRuns } from '@/lib/runs/curationService';
import { decideImageReview, downloadSeriesExportArtifact, listImageReviews, listMainImageOptions, listSeriesExports, requestSeriesExport } from '@/lib/series/seriesService';
import type { SeriesExportItem } from '@/types/api';

vi.mock('@/lib/series/seriesService', () => ({
	downloadSeriesExportArtifact: vi.fn(),
	listMainImageOptions: vi.fn(),
	listImageReviews: vi.fn().mockResolvedValue([]),
	decideImageReview: vi.fn(),
	listSeriesExports: vi.fn(),
	requestSeriesExport: vi.fn(),
}));

vi.mock('@/lib/runs/curationService', () => ({ confirmAllFeaturesOfRuns: vi.fn() }));

vi.mock('@/lib/exports/exportService', async (importOriginal) => ({
	...(await importOriginal<typeof import('@/lib/exports/exportService')>()),
	requestRunExport: vi.fn(),
	triggerBrowserBlobDownload: vi.fn(),
}));

const blockedProblem = new ApiProblemError({
	type: 'https://api.sicam.local/problems/emission-blocked',
	title: 'A carta ainda não pode ser emitida',
	status: 422,
	code: 'ERR_EMISSION_BLOCKED',
	detail: 'Antes de emitir a carta: o caso está sem município ou UF (importe a malha do IBGE e crie o caso de novo).',
});

// A API recusa a emissão assim quando ainda há marcação automática sem revisão
const notReviewedProblem = new ApiProblemError({
	type: 'https://api.sicam.local/problems/emission-blocked',
	title: 'A carta ainda não pode ser emitida',
	status: 422,
	code: 'ERR_EMISSION_BLOCKED',
	detail: 'Antes de emitir a carta: 3 marcação(ões) automática(s) ainda sem revisão.',
	invalidParams: [{ field: 'acknowledgeUnreviewed', reason: 'FEATURES_NOT_REVIEWED', meta: { unreviewedCount: 3 } }],
});

function exportItem(changes: Partial<SeriesExportItem>): SeriesExportItem {
	return {
		id: 'export-1',
		seriesId: 'series-1',
		status: 'ready',
		upscale: 4,
		focus: 'aoi',
		mainImage: 'auto',
		fileCount: 12,
		pdfSizeBytes: 1_048_576,
		pdfSha256: 'a'.repeat(64),
		zipSizeBytes: 2_097_152,
		zipSha256: 'b'.repeat(64),
		errorCode: null,
		errorDetail: null,
		progress: null,
		queuedAt: '2026-12-17T12:00:00.000Z',
		finishedAt: '2026-12-17T12:05:00.000Z',
		...changes,
	};
}

function renderPanel(canExport = true, canRequest = true, reviewableRunIds: string[] = ['run-1', 'run-2']) {
	return render(
		<SeriesExportPanel seriesId="series-1" canExport={canExport} canRequest={canRequest} reviewableRunIds={reviewableRunIds} />,
	);
}

beforeEach(() => {
	vi.mocked(listSeriesExports).mockResolvedValue({ items: [] });
	vi.mocked(listImageReviews).mockResolvedValue([]);
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.resetAllMocks();
});

describe('conferência de nuvem', () => {
	const review = (changes: Record<string, unknown> = {}) => ({
		id: 'rev-1',
		year: 2022,
		acquiredAt: '2022-08-05',
		cloudPct: 12.6,
		thumbnailDataUri: 'data:image/png;base64,AA==',
		decision: null as 'approved' | 'rejected' | null,
		...changes,
	});
	const second = review({ id: 'rev-2', year: 2021, acquiredAt: '2021-07-29' });

	beforeEach(() => {
		vi.mocked(listMainImageOptions).mockResolvedValue([]);
		vi.mocked(requestSeriesExport).mockResolvedValue({} as never);
		vi.mocked(decideImageReview).mockImplementation(async (_series, id, decision) =>
			review({ ...(id === 'rev-2' ? second : {}), decision }),
		);
	});

	it('mostra cada imagem em dúvida e só gera de novo quando todas têm resposta', async () => {
		vi.mocked(listImageReviews).mockResolvedValue([review(), second]);
		renderPanel();
		expect(await screen.findByText('Há nuvem sobre o lote? 2 imagem(ns) para conferir')).toBeTruthy();
		expect(screen.getByAltText('Lote em 05/08/2022')).toBeTruthy();

		fireEvent.click(screen.getAllByRole('button', { name: 'Recusar' })[0]!);
		expect(await screen.findByText('Recusada')).toBeTruthy();
		expect(requestSeriesExport).not.toHaveBeenCalled();
		await waitFor(() => expect(screen.getAllByRole('button', { name: 'Aprovar' })[1]).toHaveProperty('disabled', false));

		fireEvent.click(screen.getAllByRole('button', { name: 'Aprovar' })[1]!);
		await waitFor(() => expect(requestSeriesExport).toHaveBeenCalledTimes(1));
		expect(screen.getByText('Imagens conferidas')).toBeTruthy();
		expect(decideImageReview).toHaveBeenLastCalledWith('series-1', 'rev-2', 'approved');
	});

	it('trocar uma resposta já dada não gera outro pacote', async () => {
		vi.mocked(listImageReviews).mockResolvedValue([review({ decision: 'rejected' })]);
		renderPanel();

		fireEvent.click(await screen.findByRole('button', { name: 'Aprovar' }));

		expect(await screen.findByText('Aprovada')).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Recusar' })).toBeTruthy();
		expect(requestSeriesExport).not.toHaveBeenCalled();
	});

	it('quem só consulta vê as respostas sem poder mudar', async () => {
		vi.mocked(listImageReviews).mockResolvedValue([review()]);
		renderPanel(true, false);

		expect(await screen.findByAltText('Lote em 05/08/2022')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Aprovar' })).toBeNull();
	});

	it('avisa quando não dá para carregar a lista nem registrar a resposta', async () => {
		vi.mocked(listImageReviews).mockRejectedValue(new Error('rede'));
		renderPanel();
		expect(await screen.findByText('Não foi possível carregar as imagens para conferir.')).toBeTruthy();
		cleanup();

		vi.mocked(listImageReviews).mockResolvedValue([review()]);
		vi.mocked(decideImageReview).mockRejectedValue(new Error('rede'));
		renderPanel();
		fireEvent.click(await screen.findByRole('button', { name: 'Aprovar' }));
		expect(await screen.findByText('Não foi possível registrar a resposta.')).toBeTruthy();
		expect(requestSeriesExport).not.toHaveBeenCalled();
	});
});

describe('painel de exportação da série', () => {
	it('enquanto gera, mostra o passo em que o pacote está', async () => {
		vi.mocked(listMainImageOptions).mockResolvedValue([]);
		vi.mocked(listSeriesExports).mockResolvedValue({ items: [exportItem({ status: 'processing', progress: { pct: 45, step: 'Baixando a imagem de 2021 (2 de 6)' } })] });
		render(<SeriesExportPanel seriesId="series-1" canExport canRequest />);

		expect(await screen.findByText('Baixando a imagem de 2021 (2 de 6)')).toBeTruthy();
		expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('45');
	});

	it('avisa a regra do dano e pede o pacote com as opções escolhidas', async () => {
		renderPanel();
		expect(screen.getByText(EMISSION_REQUIREMENT_TEXT)).toBeTruthy();
		await screen.findByText('Nenhuma exportação gerada ainda.');

		const [resolution, framing] = screen.getAllByRole('combobox');
		fireEvent.change(resolution!, { target: { value: '2' } });
		fireEvent.change(framing!, { target: { value: 'contexto' } });
		fireEvent.click(screen.getByRole('button', { name: 'Gerar pacote' }));

		await waitFor(() => expect(requestSeriesExport).toHaveBeenCalledWith('series-1', { upscale: 2, focus: 'contexto', mainImage: 'auto', acknowledgeUnreviewed: false }));
	});

	it('mostra o motivo quando a API bloqueia a emissão', async () => {
		vi.mocked(requestSeriesExport).mockRejectedValue(blockedProblem);
		renderPanel();

		fireEvent.click(screen.getByRole('button', { name: 'Gerar pacote' }));

		expect(await screen.findByText(blockedProblem.detail!)).toBeTruthy();
	});

	it('quando há marcação sem revisão, "Confirmar todas e gerar o pacote" confirma e já pede o pacote, sem segundo clique', async () => {
		vi.mocked(requestSeriesExport).mockRejectedValueOnce(notReviewedProblem);
		vi.mocked(confirmAllFeaturesOfRuns).mockResolvedValue(5);
		renderPanel();

		fireEvent.click(screen.getByRole('button', { name: 'Gerar pacote' }));
		expect(await screen.findByText(notReviewedProblem.detail!)).toBeTruthy();
		expect(screen.getByText('Detecção automática não revisada')).toBeTruthy();

		fireEvent.click(screen.getByRole('button', { name: 'Confirmar todas e gerar o pacote' }));
		await waitFor(() => expect(confirmAllFeaturesOfRuns).toHaveBeenCalledWith(['run-1', 'run-2']));
		await waitFor(() => expect(requestSeriesExport).toHaveBeenCalledTimes(2));
		expect(vi.mocked(requestSeriesExport).mock.calls[1]![1]).toMatchObject({ acknowledgeUnreviewed: false });
		await waitFor(() => expect(screen.queryByText('Detecção automática não revisada')).toBeNull());
	});

	it('"Gerar sem revisão humana" já pede o pacote com o aceite no mesmo clique e some com o aviso', async () => {
		vi.mocked(requestSeriesExport).mockRejectedValueOnce(notReviewedProblem);
		renderPanel();

		fireEvent.click(screen.getByRole('button', { name: 'Gerar pacote' }));
		await screen.findByText('Detecção automática não revisada');
		expect(screen.queryByRole('checkbox')).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'Gerar sem revisão humana' }));

		await waitFor(() => expect(requestSeriesExport).toHaveBeenCalledTimes(2));
		expect(vi.mocked(requestSeriesExport).mock.calls[1]![1]).toMatchObject({ acknowledgeUnreviewed: true });
		await waitFor(() => expect(screen.queryByText('Detecção automática não revisada')).toBeNull());
	});

	it('sem comparação aberta para revisar, confirmar fica desligado e gerar sem revisão continua possível; falha ao confirmar não pede o pacote', async () => {
		vi.mocked(requestSeriesExport).mockRejectedValue(notReviewedProblem);
		const { unmount } = renderPanel(true, true, []);
		fireEvent.click(screen.getByRole('button', { name: 'Gerar pacote' }));
		await screen.findByText('Detecção automática não revisada');
		expect((screen.getByRole('button', { name: 'Confirmar todas e gerar o pacote' }) as HTMLButtonElement).disabled).toBe(true);
		expect((screen.getByRole('button', { name: 'Gerar sem revisão humana' }) as HTMLButtonElement).disabled).toBe(false);
		unmount();

		vi.mocked(requestSeriesExport).mockClear();
		vi.mocked(confirmAllFeaturesOfRuns).mockRejectedValue(new Error('rede'));
		renderPanel();
		fireEvent.click(screen.getByRole('button', { name: 'Gerar pacote' }));
		await screen.findByText('Detecção automática não revisada');
		fireEvent.click(screen.getByRole('button', { name: 'Confirmar todas e gerar o pacote' }));

		expect(await screen.findByText('Falha ao confirmar as marcações.')).toBeTruthy();
		// Só o primeiro pedido (o que foi recusado): a falha ao confirmar não gera o pacote
		expect(requestSeriesExport).toHaveBeenCalledTimes(1);
	});

	it('usa mensagens próprias quando o erro não vem da API', async () => {
		vi.mocked(listSeriesExports).mockRejectedValueOnce(new Error('rede'));
		renderPanel();
		expect(await screen.findByText('Não foi possível listar as exportações.')).toBeTruthy();

		vi.mocked(requestSeriesExport).mockRejectedValue(new Error('rede'));
		fireEvent.click(screen.getByRole('button', { name: 'Gerar pacote' }));
		expect(await screen.findByText('Falha ao solicitar a exportação.')).toBeTruthy();
	});

	it('mostra o erro da API na listagem', async () => {
		vi.mocked(listSeriesExports).mockRejectedValue(blockedProblem);
		renderPanel();

		expect(await screen.findByText(blockedProblem.detail!)).toBeTruthy();
	});

	it('baixa PDF e ZIP de um pacote pronto e avisa quando o download falha', async () => {
		vi.mocked(listSeriesExports).mockResolvedValue({ items: [exportItem({})] });
		vi.mocked(downloadSeriesExportArtifact).mockResolvedValue({ blob: new Blob(['x']), fileName: 'carta.pdf' });
		renderPanel();

		fireEvent.click(await screen.findByRole('button', { name: 'PDF' }));
		await waitFor(() => expect(triggerBrowserBlobDownload).toHaveBeenCalled());

		vi.mocked(downloadSeriesExportArtifact).mockRejectedValue(new Error('rede'));
		fireEvent.click(screen.getByRole('button', { name: 'ZIP (PNGs)' }));
		expect(await screen.findByText('Falha ao baixar o arquivo.')).toBeTruthy();

		vi.mocked(downloadSeriesExportArtifact).mockRejectedValue(blockedProblem);
		fireEvent.click(screen.getByRole('button', { name: 'ZIP (PNGs)' }));
		expect(await screen.findByText(blockedProblem.detail!)).toBeTruthy();
	});

	it('atualiza sozinho enquanto há pacote na fila e mostra a falha', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		vi.mocked(listSeriesExports)
			.mockResolvedValueOnce({ items: [exportItem({ status: 'queued', focus: 'contexto', fileCount: null })] })
			.mockResolvedValue({
				items: [exportItem({ status: 'failed', errorDetail: 'Sem imagem', zipSha256: null, pdfSizeBytes: null })],
			});
		renderPanel(false, true);

		expect(await screen.findByText('Na fila')).toBeTruthy();
		await vi.advanceTimersByTimeAsync(4100);
		expect(await screen.findByText(/Sem imagem/)).toBeTruthy();
		expect(screen.getByText(/TODAS as comparações/)).toBeTruthy();
	});

	it('não oferece gerar pacote para quem só consulta', async () => {
		vi.mocked(listSeriesExports).mockResolvedValue({ items: [exportItem({ pdfSizeBytes: null })] });
		renderPanel(false, false);

		expect(await screen.findByText(/PDF - /)).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'Gerar pacote' })).toBeNull();
		expect(screen.queryByText(EMISSION_REQUIREMENT_TEXT)).toBeNull();
	});
});

describe('escolha da imagem do mapa principal', () => {
	const option = { sceneId: 'CBERS_A', acquiredAt: '2025-07-10', coveragePct: 100, thumbnailDataUri: 'data:image/png;base64,AA==' };

	it('mostra as miniaturas do lote e envia a cena escolhida', async () => {
		vi.mocked(listMainImageOptions).mockResolvedValue([option, { ...option, sceneId: 'CBERS_B', coveragePct: 60 }]);
		renderPanel();

		fireEvent.click(screen.getByRole('button', { name: 'Ver imagens do lote' }));
		expect(await screen.findByText('Cobre 60% do mapa')).toBeTruthy();
		fireEvent.click(screen.getAllByRole('radio')[2]!);
		fireEvent.click(screen.getByRole('button', { name: 'Gerar pacote' }));

		await waitFor(() => expect(requestSeriesExport).toHaveBeenCalled());
		expect(vi.mocked(requestSeriesExport).mock.calls[0]![1]).toMatchObject({ mainImage: 'CBERS_A' });
	});

	it('permite voltar para a escolha automática ou pedir Sentinel', async () => {
		renderPanel();
		const [automatic, sentinel] = screen.getAllByRole('radio') as HTMLInputElement[];

		fireEvent.click(sentinel!);
		expect(sentinel!.checked).toBe(true);
		fireEvent.click(automatic!);
		expect(automatic!.checked).toBe(true);
	});

	it('avisa quando não há imagem ou quando a consulta falha', async () => {
		vi.mocked(listMainImageOptions).mockResolvedValueOnce([]).mockRejectedValueOnce(blockedProblem).mockRejectedValue(new Error('rede'));
		renderPanel();
		const load = () => fireEvent.click(screen.getByRole('button', { name: 'Ver imagens do lote' }));

		load();
		expect(await screen.findByText(/Nenhuma imagem CBERS/)).toBeTruthy();
		load();
		expect(await screen.findByText(blockedProblem.detail!)).toBeTruthy();
		load();
		expect(await screen.findByText('Não foi possível carregar as imagens.')).toBeTruthy();
	});
});

describe('janela de emissão da carta', () => {
	const onClose = vi.fn();
	const onExportRequested = vi.fn();

	function renderModal(extra: { unreviewedFeatureCount?: number; onConfirmAllFeatures?: () => Promise<void> } = {}) {
		return render(
			<RequestExportModal
				open
				runId="run-1"
				runVersion={1}
				activeFeatureCount={2}
				dismissedFeatureCount={0}
				onClose={onClose}
				onExportRequested={onExportRequested}
				{...extra}
			/>,
		);
	}

	const submit = () => fireEvent.submit(document.getElementById('request-export-form')!);

	it('avisa a regra do dano, envia o formato e as observações e fecha', async () => {
		renderModal();
		expect(screen.getByText(EMISSION_REQUIREMENT_TEXT)).toBeTruthy();

		fireEvent.click(screen.getAllByRole('radio')[1]!);
		fireEvent.change(screen.getByRole('textbox'), { target: { value: '  vistoria  ' } });
		submit();

		await waitFor(() => expect(onExportRequested).toHaveBeenCalled());
		expect(onClose).toHaveBeenCalled();
		expect(vi.mocked(requestRunExport).mock.calls[0]![1]).toMatchObject({ paperFormat: 'A4', observations: 'vistoria' });
	});

	it('mostra o motivo do bloqueio e mantém a janela aberta', async () => {
		onClose.mockClear();
		vi.mocked(requestRunExport).mockRejectedValue(blockedProblem);
		renderModal();
		submit();

		expect(await screen.findByText(blockedProblem.detail!)).toBeTruthy();
		expect(onClose).not.toHaveBeenCalled();
	});

	it('mostra mensagem própria para erro desconhecido', async () => {
		vi.mocked(requestRunExport).mockRejectedValue(new Error('rede'));
		renderModal();
		submit();

		expect(await screen.findByText('Não foi possível iniciar a geração do pacote cartográfico.')).toBeTruthy();
	});

	it('recusa observações longas demais sem chamar a API', async () => {
		renderModal();
		fireEvent.change(screen.getByRole('textbox'), { target: { value: 'x'.repeat(5000) } });
		submit();

		expect(await screen.findByText(/não podem exceder/)).toBeTruthy();
		expect(requestRunExport).not.toHaveBeenCalled();
	});

	describe('marcações sem revisão', () => {
		const submitButton = () => screen.getByRole('button', { name: /Emitir Carta-Imagem/ }) as HTMLButtonElement;

		it('sem marcação pendente não mostra o aviso e o botão de emitir fica livre', () => {
			renderModal();

			expect(screen.queryByText('Detecção automática não revisada')).toBeNull();
			expect(submitButton().disabled).toBe(false);
		});

		it('com marcação pendente trava o botão até confirmar tudo ou aceitar emitir sem revisar', () => {
			renderModal({ unreviewedFeatureCount: 4, onConfirmAllFeatures: vi.fn() });

			expect(screen.getByText('Detecção automática não revisada')).toBeTruthy();
			expect(submitButton().disabled).toBe(true);
			fireEvent.click(screen.getByRole('checkbox'));
			expect(submitButton().disabled).toBe(false);
		});

		it('emitir sem revisar envia o aceite para a API', async () => {
			renderModal({ unreviewedFeatureCount: 4 });
			fireEvent.click(screen.getByRole('checkbox'));
			submit();

			await waitFor(() => expect(onExportRequested).toHaveBeenCalled());
			expect(vi.mocked(requestRunExport).mock.calls[0]![1]).toMatchObject({ acknowledgeUnreviewed: true });
		});

		it('sem marcação pendente o aceite nunca é enviado', async () => {
			renderModal();
			submit();

			await waitFor(() => expect(requestRunExport).toHaveBeenCalled());
			expect(vi.mocked(requestRunExport).mock.calls[0]![1]).toMatchObject({ acknowledgeUnreviewed: false });
		});

		it('o botão confirmar todas chama quem abriu a janela, e mostra o motivo se falhar', async () => {
			const confirmAll = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(blockedProblem).mockRejectedValue(new Error('rede'));
			renderModal({ unreviewedFeatureCount: 2, onConfirmAllFeatures: confirmAll });
			const confirmButton = () => screen.getByRole('button', { name: 'Confirmar todas (2)' });

			fireEvent.click(confirmButton());
			await waitFor(() => expect(confirmAll).toHaveBeenCalledTimes(1));

			fireEvent.click(confirmButton());
			expect(await screen.findByText(blockedProblem.detail!)).toBeTruthy();

			fireEvent.click(confirmButton());
			expect(await screen.findByText('Não foi possível confirmar as marcações automáticas.')).toBeTruthy();
		});

		it('sem quem confirme, o botão confirmar todas nem aparece', () => {
			renderModal({ unreviewedFeatureCount: 2 });

			expect(screen.queryByRole('button', { name: /Confirmar todas/ })).toBeNull();
		});
	});
});
