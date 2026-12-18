// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RequestExportModal } from '@/components/runs/RequestExportModal';
import { SeriesExportPanel } from '@/components/series/SeriesExportPanel';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { EMISSION_REQUIREMENT_TEXT, requestRunExport, triggerBrowserBlobDownload } from '@/lib/exports/exportService';
import { downloadSeriesExportArtifact, listMainImageOptions, listSeriesExports, requestSeriesExport } from '@/lib/series/seriesService';
import type { SeriesExportItem } from '@/types/api';

vi.mock('@/lib/series/seriesService', () => ({
	downloadSeriesExportArtifact: vi.fn(),
	listMainImageOptions: vi.fn(),
	listSeriesExports: vi.fn(),
	requestSeriesExport: vi.fn(),
}));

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
		queuedAt: '2026-12-17T12:00:00.000Z',
		finishedAt: '2026-12-17T12:05:00.000Z',
		...changes,
	};
}

function renderPanel(canExport = true, canRequest = true) {
	return render(<SeriesExportPanel seriesId="series-1" canExport={canExport} canRequest={canRequest} />);
}

beforeEach(() => {
	vi.mocked(listSeriesExports).mockResolvedValue({ items: [] });
});

afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.resetAllMocks();
});

describe('painel de exportação da série', () => {
	it('avisa a regra do dano e pede o pacote com as opções escolhidas', async () => {
		renderPanel();
		expect(screen.getByText(EMISSION_REQUIREMENT_TEXT)).toBeTruthy();
		await screen.findByText('Nenhuma exportação gerada ainda.');

		const [resolution, framing] = screen.getAllByRole('combobox');
		fireEvent.change(resolution!, { target: { value: '2' } });
		fireEvent.change(framing!, { target: { value: 'contexto' } });
		fireEvent.click(screen.getByRole('button', { name: 'Gerar pacote' }));

		await waitFor(() => expect(requestSeriesExport).toHaveBeenCalledWith('series-1', { upscale: 2, focus: 'contexto', mainImage: 'auto' }));
	});

	it('mostra o motivo quando a API bloqueia a emissão', async () => {
		vi.mocked(requestSeriesExport).mockRejectedValue(blockedProblem);
		renderPanel();

		fireEvent.click(screen.getByRole('button', { name: 'Gerar pacote' }));

		expect(await screen.findByText(blockedProblem.detail!)).toBeTruthy();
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

	function renderModal() {
		return render(
			<RequestExportModal
				open
				runId="run-1"
				runVersion={1}
				activeFeatureCount={2}
				dismissedFeatureCount={0}
				onClose={onClose}
				onExportRequested={onExportRequested}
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
});
