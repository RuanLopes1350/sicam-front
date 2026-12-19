// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import SeriesPage from '@/app/(protected)/cases/[caseId]/series/[seriesId]/page';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { triggerBrowserBlobDownload } from '@/lib/exports/exportService';
import { downloadSeriesCsv, getSeries } from '@/lib/series/seriesService';
import { navigationState, renderAs, resetNavigation } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);
vi.mock('@/lib/series/seriesService', async () => ({
	...(await vi.importActual<typeof import('@/lib/series/seriesService')>('@/lib/series/seriesService')),
	getSeries: vi.fn(),
	downloadSeriesCsv: vi.fn(),
}));
vi.mock('@/lib/exports/exportService', async () => ({
	...(await vi.importActual<typeof import('@/lib/exports/exportService')>('@/lib/exports/exportService')),
	triggerBrowserBlobDownload: vi.fn(),
}));
vi.mock('@/components/series/SeriesExportPanel', () => ({
	SeriesExportPanel: ({ canRequest, canExport }: { canRequest: boolean; canExport: boolean }) => <span>exportacao pedir={String(canRequest)} liberada={String(canExport)}</span>,
}));
vi.mock('@/components/series/TemporalSummary', () => ({ TemporalSummary: () => <span>resumo-temporal-falso</span> }));

const comparison = (overrides: object = {}) => ({ runId: 'r1', fromYear: 2020, toYear: 2022, deforestationHa: 3.5, degradationHa: null, regrowthHa: 0.2, status: 'ready_for_review', ...overrides });
const SERIES = {
	id: 's1',
	seriesNumber: 3,
	referenceYear: 2022,
	strategy: 'back_to_forest',
	status: 'ready_for_review',
	queuedAt: '2026-05-01T12:00:00.000Z',
	errorDetail: null,
	progress: { totalComparisons: 2, completed: 1, running: 1, failed: 0 },
	planSummary: { outcome: 'ok', notes: ['Nota do plano.'], anchor: null, temporal: null, historicalAnchors: [] },
	epochs: [
		{ id: 'e1', year: 2020, role: 'base', acquiredAt: '2020-06-01T00:00:00.000Z', provider: 'aws_earth_search', forestCoverPct: 80, forestInClearedPct: 60, status: 'ready' },
		{ id: 'e2', year: 2022, role: null, acquiredAt: null, provider: null, forestCoverPct: null, forestInClearedPct: null, status: 'desconhecido' },
	],
	comparisons: [comparison({ fromYear: 2021 }), comparison({ runId: 'r2', status: 'processing_ndvi', deforestationHa: null })],
};
const ANCHOR = { year: 2008, sensor: 'Landsat 5', acquiredAt: '2008-07-01', clearedNowHa: 10, consolidatedHa: 4, afterCutoffHa: 6, ambiguousHa: 0, undeterminedHa: null, paired: true };

beforeEach(() => {
	resetNavigation();
	navigationState.params = { caseId: 'c1', seriesId: 's1' };
	vi.mocked(getSeries).mockResolvedValue(SERIES as never);
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.resetAllMocks();
});

// As seções da série são abas: só a aberta fica na tela
const openTab = (name: RegExp) => fireEvent.click(screen.getByRole('tab', { name }));

describe('página da série - casos de borda', () => {
	it('comparações do mesmo ano inicial são ordenadas pelo ano final', async () => {
		vi.mocked(getSeries).mockResolvedValue({ ...SERIES, comparisons: [comparison({ runId: 'ra', fromYear: 2020, toYear: 2023 }), comparison({ runId: 'rb', fromYear: 2020, toYear: 2021 })] } as never);
		renderAs('analyst', <SeriesPage />);

		await screen.findByText(/Série #3/);
		openTab(/Comparações/);
		const first = screen.getByText(/2020 → 2021/);
		const second = screen.getByText(/2020 → 2023/);
		expect(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
	});

	it('erro genérico ao carregar e ao baixar o CSV mostra a mensagem padrão', async () => {
		vi.mocked(getSeries).mockRejectedValueOnce(new Error('rede'));
		renderAs('analyst', <SeriesPage />);
		expect(await screen.findByText('Não foi possível carregar a série.')).toBeTruthy();
		cleanup();

		renderAs('analyst', <SeriesPage />);
		await screen.findByText(/Série #3/);
		vi.mocked(downloadSeriesCsv).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByRole('button', { name: /CSV/ }));
		expect(await screen.findByText('Falha ao baixar o CSV.')).toBeTruthy();
	});
});

describe('página da série', () => {
	it('mostra plano, épocas, comparações e libera exportar só quando tudo está pronto', async () => {
		vi.mocked(getSeries).mockResolvedValue({ ...SERIES, comparisons: [comparison()] } as never);
		renderAs('analyst', <SeriesPage />);

		expect(await screen.findByText(/Série #3/)).toBeTruthy();
		expect(screen.getByText('Nota do plano.')).toBeTruthy();
		expect(screen.getByRole('progressbar')).toBeTruthy();
		openTab(/Épocas/);
		expect(screen.getByText('sem cena utilizável')).toBeTruthy();
		openTab(/Comparações/);
		expect(screen.getByText(/2020 → 2022/)).toBeTruthy();
		openTab(/Exportação/);
		expect(screen.getByText(/pedir=true liberada=true/)).toBeTruthy();
	});

	it('com comparação ainda em andamento não libera a exportação; auditor não pede', async () => {
		renderAs('auditor', <SeriesPage />);

		await screen.findByText(/Série #3/);
		openTab(/Comparações/);
		// Situação que a tela não conhece aparece com o próprio código
		expect(screen.getByText('processing_ndvi')).toBeTruthy();
		openTab(/Exportação/);
		expect(screen.getByText(/pedir=false liberada=false/)).toBeTruthy();
	});

	it('série em andamento mostra o indicador e atualiza sozinha', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		vi.mocked(getSeries).mockResolvedValue({ ...SERIES, status: 'running', planSummary: null } as never);
		renderAs('analyst', <SeriesPage />);

		expect(await screen.findByText(/Análise em andamento/)).toBeTruthy();
		expect(screen.getByText('Escolhendo a cena de cada ano...')).toBeTruthy();
		await act(async () => { await vi.advanceTimersByTimeAsync(4100); });
		await waitFor(() => expect(getSeries.mock.calls.length).toBeGreaterThan(1));
		await act(async () => { await vi.advanceTimersByTimeAsync(2000); });
		expect(screen.getByText(/^00:0\d$/)).toBeTruthy();
	});

	it('mostra a âncora legal pareada ou com viés de sensor, resumo temporal e referências históricas', async () => {
		vi.mocked(getSeries).mockResolvedValue({
			...SERIES,
			strategy: 'annual_history',
			comparisons: [],
			progress: { totalComparisons: 0, completed: 0, running: 0, failed: 0 },
			planSummary: { outcome: 'ok', notes: [], anchor: ANCHOR, temporal: { x: 1 }, historicalAnchors: [{ year: 1998, sensor: 'Landsat 5', acquiredAt: '1998-07-01', forestCoverPct: 91.2 }] },
		} as never);
		renderAs('analyst', <SeriesPage />);

		expect(await screen.findByText(/Âncora legal 2008/)).toBeTruthy();
		expect(screen.getByText(/neutraliza o viés de sensor/)).toBeTruthy();
		expect(screen.getByText('resumo-temporal-falso')).toBeTruthy();
		expect(screen.getByText(/Referência histórica 1998/)).toBeTruthy();
		expect(screen.getByText(/História anual/)).toBeTruthy();
		expect(screen.queryByRole('progressbar')).toBeNull();
		openTab(/Comparações/);
		expect(screen.getByText('Ainda não há comparações.')).toBeTruthy();
		cleanup();

		vi.mocked(getSeries).mockResolvedValue({ ...SERIES, strategy: 'fixed_years', planSummary: { outcome: 'ok', notes: [], anchor: { ...ANCHOR, paired: false } } } as never);
		renderAs('analyst', <SeriesPage />);
		expect(await screen.findByText(/sujeita a viés de sensor/)).toBeTruthy();
		expect(screen.getByText('Anos definidos pelo operador.')).toBeTruthy();
	});

	it('mostra o motivo da falha da série', async () => {
		vi.mocked(getSeries).mockResolvedValue({ ...SERIES, status: 'failed', errorDetail: 'Sem cena utilizável.' } as never);
		renderAs('analyst', <SeriesPage />);

		expect(await screen.findByText('Sem cena utilizável.')).toBeTruthy();
	});

	it('baixa o CSV consolidado e mostra erro quando falha', async () => {
		vi.mocked(downloadSeriesCsv).mockResolvedValueOnce({ blob: new Blob(['a']), fileName: 'serie.csv', sha256: null });
		renderAs('analyst', <SeriesPage />);

		fireEvent.click(await screen.findByRole('button', { name: /Baixar CSV/ }));
		await waitFor(() => expect(triggerBrowserBlobDownload).toHaveBeenCalledWith(expect.any(Blob), 'serie.csv'));

		vi.mocked(downloadSeriesCsv).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 500, code: 'ERR_X', detail: 'CSV indisponível.' } as never));
		fireEvent.click(screen.getByRole('button', { name: /Baixar CSV/ }));
		expect(await screen.findByText('CSV indisponível.')).toBeTruthy();

		vi.mocked(downloadSeriesCsv).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByRole('button', { name: /Baixar CSV/ }));
		expect(await screen.findByText('Falha ao baixar o CSV.')).toBeTruthy();
	});

	it('mostra erro ao carregar (da API e genérico)', async () => {
		vi.mocked(getSeries).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 404, code: 'ERR_X', detail: 'Série não existe.' } as never));
		renderAs('analyst', <SeriesPage />);
		expect(await screen.findByText('Série não existe.')).toBeTruthy();
		cleanup();

		vi.mocked(getSeries).mockRejectedValueOnce(new Error('rede'));
		renderAs('analyst', <SeriesPage />);
		expect(await screen.findByText('Não foi possível carregar a série.')).toBeTruthy();
	});

	it('sem identificadores na rota usa texto vazio', async () => {
		navigationState.params = {};
		vi.mocked(getSeries).mockRejectedValue(new Error('rede'));
		renderAs('analyst', <SeriesPage />);

		expect(await screen.findByText('Não foi possível carregar a série.')).toBeTruthy();
	});
});
