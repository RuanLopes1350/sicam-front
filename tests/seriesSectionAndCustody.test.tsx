// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FrozenExportCustodyCard } from '@/components/runs/FrozenExportCustodyCard';
import { SeriesSection } from '@/components/series/SeriesSection';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { downloadExportArtifact, getRunExportMetadata, triggerBrowserBlobDownload } from '@/lib/exports/exportService';
import { listSeries } from '@/lib/series/seriesService';
import { resetNavigation, routerMock } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);
vi.mock('@/lib/series/seriesService', async () => ({
	...(await vi.importActual<typeof import('@/lib/series/seriesService')>('@/lib/series/seriesService')),
	listSeries: vi.fn(),
}));
vi.mock('@/components/series/SeriesCreateModal', () => ({
	SeriesCreateModal: ({ open, onCreated, onClose }: { open: boolean; onCreated: (id: string) => void; onClose: () => void }) =>
		open ? (
			<div>
				<button type="button" onClick={() => onCreated('s-novo')}>criar-falso</button>
				<button type="button" onClick={onClose}>fechar-falso</button>
			</div>
		) : null,
}));
vi.mock('@/lib/exports/exportService', async () => ({
	...(await vi.importActual<typeof import('@/lib/exports/exportService')>('@/lib/exports/exportService')),
	getRunExportMetadata: vi.fn(),
	downloadExportArtifact: vi.fn(),
	triggerBrowserBlobDownload: vi.fn(),
}));

beforeEach(() => resetNavigation());
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.resetAllMocks();
});

describe('séries do caso', () => {
	const SERIES = { id: 's1', seriesNumber: 1, referenceYear: 2022, years: [2016, 2022], status: 'running', progress: { completed: 1, totalComparisons: 3 }, queuedAt: '2026-05-01T12:00:00.000Z' };

	it('lista as séries e leva ao detalhe; mostra "em definição" quando não há anos', async () => {
		vi.mocked(listSeries).mockResolvedValue({ items: [SERIES, { ...SERIES, id: 's2', seriesNumber: 2, years: [] }] } as never);
		render(<SeriesSection caseId="c1" canCreate={false} />);

		expect(await screen.findByText(/Série #1/)).toBeTruthy();
		expect(screen.getByText(/2016, 2022/)).toBeTruthy();
		expect(screen.getByText(/anos em definição/)).toBeTruthy();
		expect(screen.getAllByRole('link', { name: 'Abrir' })[0]!.getAttribute('href')).toBe('/cases/c1/series/s1');
		expect(screen.queryByRole('button', { name: 'Nova linha do tempo' })).toBeNull();
	});

	it('mostra mensagem de vazio quando não há séries ou a consulta falha', async () => {
		vi.mocked(listSeries).mockRejectedValue(new Error('rede'));
		render(<SeriesSection caseId="c1" canCreate />);

		expect(await screen.findByText('Nenhuma série criada para este caso.')).toBeTruthy();
	});

	it('fechar a janela de nova série não cria nada', async () => {
		vi.mocked(listSeries).mockResolvedValue({ items: [] } as never);
		render(<SeriesSection caseId="c1" canCreate />);

		fireEvent.click(await screen.findByRole('button', { name: 'Nova linha do tempo' }));
		fireEvent.click(screen.getByRole('button', { name: 'fechar-falso' }));

		expect(screen.queryByRole('button', { name: 'criar-falso' })).toBeNull();
		expect(routerMock.push).not.toHaveBeenCalled();
	});

	it('analista cria série e vai para a página dela', async () => {
		vi.mocked(listSeries).mockResolvedValue({ items: [] } as never);
		render(<SeriesSection caseId="c1" canCreate />);

		fireEvent.click(await screen.findByRole('button', { name: 'Nova linha do tempo' }));
		fireEvent.click(screen.getByRole('button', { name: 'criar-falso' }));

		expect(routerMock.push).toHaveBeenCalledWith('/cases/c1/series/s-novo');
	});
});

describe('custódia da carta emitida', () => {
	const META = {
		exportId: '0b1b6d3e-5a1a-4c53-9d5b-6c5c0a3f2a10',
		protocolCode: 'CI-2026-000001',
		runVersion: 1,
		generatedAt: '2026-05-01T12:00:00.000Z',
		issuer: { fullName: 'Ana', registrationCode: 'A-1' },
		cartographicScale: 25000,
		paperFormat: 'A3',
		observations: 'Observação do analista.',
		pdfSha256: 'a'.repeat(64),
		zipSha256: 'b'.repeat(64),
		pdfSizeBytes: 2048,
		zipSizeBytes: 4096,
		auditManifest: { versao: 1 },
	} as never;

	it('carrega os metadados sozinho e mostra hashes e observações', async () => {
		vi.mocked(getRunExportMetadata).mockResolvedValue(META);
		render(<FrozenExportCustodyCard runId="r1" />);

		expect(screen.getByText(/Carregando selo FROZEN/)).toBeTruthy();
		expect(await screen.findByText('a'.repeat(64))).toBeTruthy();
		expect(screen.getByText('Observação do analista.')).toBeTruthy();
	});

	it('usa os metadados recebidos sem consultar a API e abre o manifesto', () => {
		render(<FrozenExportCustodyCard runId="r1" initialMetadata={{ ...(META as object), observations: null } as never} />);

		expect(getRunExportMetadata).not.toHaveBeenCalled();
		expect(screen.queryByText(/Observações registradas/)).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: /Inspecionar Manifesto/ }));
		expect(screen.getByText(/"versao": 1/)).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: /Inspecionar Manifesto/ }));
		expect(screen.queryByText(/"versao": 1/)).toBeNull();
	});

	it('mostra erro ao carregar (da API e genérico) e permite tentar de novo', async () => {
		vi.mocked(getRunExportMetadata).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 500, code: 'ERR_X', detail: 'Sem metadados.' } as never));
		render(<FrozenExportCustodyCard runId="r1" />);
		expect(await screen.findByText('Sem metadados.')).toBeTruthy();

		vi.mocked(getRunExportMetadata).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }));
		expect(await screen.findByText(/Não foi possível consultar os metadados/)).toBeTruthy();

		vi.mocked(getRunExportMetadata).mockResolvedValueOnce(META);
		fireEvent.click(screen.getByRole('button', { name: /Tentar novamente/ }));
		expect(await screen.findByText('a'.repeat(64))).toBeTruthy();
	});

	it('baixa PDF e ZIP e mostra erros do download', async () => {
		vi.mocked(downloadExportArtifact).mockResolvedValue({ blob: new Blob(['x']), fileName: 'carta.pdf', sha256Header: null });
		render(<FrozenExportCustodyCard runId="r1" initialMetadata={META} />);

		fireEvent.click(screen.getByRole('button', { name: /Baixar Carta-Imagem/ }));
		await waitFor(() => expect(triggerBrowserBlobDownload).toHaveBeenCalledWith(expect.any(Blob), 'carta.pdf'));
		expect(downloadExportArtifact).toHaveBeenCalledWith(META.exportId, 'pdf', { protocolCode: 'CI-2026-000001', runVersion: 1 });

		vi.mocked(downloadExportArtifact).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 410, code: 'ERR_X', detail: 'Arquivo expirou.' } as never));
		fireEvent.click(screen.getByRole('button', { name: /Baixar Pacote Técnico/ }));
		expect(await screen.findByText('Arquivo expirou.')).toBeTruthy();

		vi.mocked(downloadExportArtifact).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByRole('button', { name: /Baixar Pacote Técnico/ }));
		expect(await screen.findByText(/Não foi possível concluir o download/)).toBeTruthy();
	});

	it('copia o hash e volta o botão ao normal depois de 2 segundos; sem área de transferência não faz nada', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const writeText = vi.fn(async () => undefined);
		vi.stubGlobal('navigator', { clipboard: { writeText } });
		render(<FrozenExportCustodyCard runId="r1" initialMetadata={META} />);

		fireEvent.click(screen.getAllByRole('button', { name: /Copiar SHA-256/ })[0]!);
		expect(await screen.findAllByText('Copiado')).toHaveLength(1);
		expect(writeText).toHaveBeenCalledWith('a'.repeat(64));
		await act(async () => { await vi.advanceTimersByTimeAsync(2100); });
		expect(screen.queryByText('Copiado')).toBeNull();

		fireEvent.click(screen.getAllByRole('button', { name: /Copiar SHA-256/ })[1]!);
		expect(await screen.findAllByText('Copiado')).toHaveLength(1);

		vi.stubGlobal('navigator', {});
		fireEvent.click(screen.getAllByRole('button', { name: /Copiar SHA-256/ })[0]!);
		writeText.mockRejectedValueOnce(new Error('negado'));
		vi.stubGlobal('navigator', { clipboard: { writeText } });
		fireEvent.click(screen.getAllByRole('button', { name: /Copiar SHA-256/ })[0]!);
		vi.unstubAllGlobals();
	});
});
