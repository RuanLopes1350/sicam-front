// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AssessmentPage from '@/app/(protected)/cases/[caseId]/runs/[runId]/assessment/page';
import AssessmentsPage from '@/app/(protected)/assessments/page';
import { AssessmentMap } from '@/components/evaluation/AssessmentMap';
import { AssessmentSummaryView } from '@/components/evaluation/AssessmentSummaryView';
import { AssessmentWorkbench } from '@/components/evaluation/AssessmentWorkbench';
import { RunPageHeader } from '@/components/runs/RunPageHeader';
import { useRunSharpImage } from '@/hooks/useRunSharpImage';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { getCaseById } from '@/lib/cases/caseService';
import { loadMapLibreGl } from '@/lib/geo/loadMapLibre';
import {
	downloadAssessmentExport,
	fetchAssessmentOverview,
	fetchAssessmentSummary,
	fetchContourComparison,
	sendAssessment,
} from '@/lib/runs/assessmentService';
import { getRunById } from '@/lib/runs/runService';
import { FakeMap, fakeMapLibre } from './helpers/fakeMapLibre';
import { navigationState, renderAs, resetNavigation } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);
vi.mock('@/lib/geo/loadMapLibre', () => ({ loadMapLibreGl: vi.fn() }));
vi.mock('@/hooks/useRunSharpImage', () => ({ useRunSharpImage: vi.fn() }));
vi.mock('@/lib/runs/assessmentService', () => ({
	downloadAssessmentExport: vi.fn(),
	fetchAssessmentOverview: vi.fn(),
	fetchAssessmentSummary: vi.fn(),
	fetchContourComparison: vi.fn(),
	sendAssessment: vi.fn(),
}));
vi.mock('@/lib/cases/caseService', async () => ({
	...(await vi.importActual<typeof import('@/lib/cases/caseService')>('@/lib/cases/caseService')),
	getCaseById: vi.fn(),
}));
vi.mock('@/lib/runs/runService', async () => ({
	...(await vi.importActual<typeof import('@/lib/runs/runService')>('@/lib/runs/runService')),
	getRunById: vi.fn(),
}));

const square = (offset: number) => [
	[
		[offset, 0],
		[offset + 1, 0],
		[offset + 1, 1],
		[offset, 0],
	],
];
const LOT = { type: 'Polygon' as const, coordinates: square(0) };
const POLYGON = { type: 'Polygon' as const, coordinates: square(2) };
const MULTI = { type: 'MultiPolygon' as const, coordinates: [square(3)] };
const SHARP = {
	acquiredAt: '2023-07-12T13:00:00Z',
	sensor: 'CBERS-4A',
	coordinates: [
		[0, 1],
		[1, 1],
		[1, 0],
		[0, 0],
	],
	imageDataUri: 'data:,',
};
const OVERVIEW = {
	partialChanges: [
		{ featureId: 'f1', areaHa: 1.5, geometry: POLYGON },
		{ featureId: 'f2', areaHa: 0.4, geometry: POLYGON },
	],
	references: [{ id: 'd1', answer: 'fire', geometry: POLYGON }],
	answers: { contour: null, partialChanges: { f1: 'fire' } },
};
const comparison = (overrides: object = {}) => ({
	comparison: {
		identical: false,
		a: { geometry: MULTI, revealed: null },
		b: { geometry: MULTI, revealed: null },
		...overrides,
	},
	unavailableReason: null,
});
const REVEALED = comparison({
	a: { geometry: MULTI, revealed: { cutoff: 0.42, areaHa: 10 } },
	b: { geometry: MULTI, revealed: { cutoff: 0.5, areaHa: 12.5 } },
});

const problem = (detail: string) =>
	new ApiProblemError({ type: 'x', title: 'Erro', status: 409, code: 'ERR_X', detail } as never);
const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;
const background = (value: unknown) => vi.mocked(useRunSharpImage).mockReturnValue(value as never);
const lines = () => (FakeMap.last().getSource('sicam-assessment')!.spec.data as GeoJSON.FeatureCollection).features;

beforeEach(() => {
	resetNavigation();
	vi.mocked(loadMapLibreGl).mockResolvedValue(fakeMapLibre as never);
	vi.mocked(fetchAssessmentOverview).mockResolvedValue(OVERVIEW as never);
	vi.mocked(fetchContourComparison).mockResolvedValue(comparison() as never);
	vi.mocked(sendAssessment).mockResolvedValue(undefined);
	background({ status: 'ready', image: SHARP });
});

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	FakeMap.reset();
});

// Abre a tela e deixa o mapa carregar
async function renderWorkbench(canAnswer = true) {
	const view = render(<AssessmentWorkbench runId="r1" lot={LOT} canAnswer={canAnswer} />);
	await act(async () => {});
	await act(async () => {});
	act(() => FakeMap.last().fire('load'));
	return view;
}

describe('mapa da conferência', () => {
	it('desenha lote e contornos, põe a imagem de 2 m por baixo e permite escondê-la', async () => {
		const background2m = { status: 'ready' as const, image: SHARP as never };
		const view = render(
			<AssessmentMap lot={LOT} shapes={[{ color: '#fff', geometry: MULTI }]} background={background2m} showSharp focus={null} />,
		);
		await act(async () => {});
		act(() => FakeMap.last().fire('load'));
		const map = FakeMap.last();

		expect(lines()).toHaveLength(2);
		expect(lines()[1]!.properties).toMatchObject({ width: 2.5 });
		expect(map.layers[0]!.id).toBe('sicam-assessment-sharp');
		// Sem desenho em andamento o clique não faz nada
		act(() => map.fire('click', { lngLat: { lng: 1, lat: 2 } }));

		// Sem área para aproximar, enquadra o lote
		expect(map.lastBounds).toEqual([0, 0, 1, 1]);

		view.rerender(<AssessmentMap lot={LOT} shapes={[]} background={background2m} showSharp={false} focus={[3, 0, 4, 1]} />);
		expect(map.lastBounds).toEqual([3, 0, 4, 1]);
		expect(lines()).toHaveLength(1);
		expect(map.getLayer('sicam-assessment-sharp')!.layout).toEqual({ visibility: 'none' });

		view.unmount();
		expect(map.removed).toBe(true);
	});

	it('avisa quando o mapa não abre e ignora o que chega depois de fechar', async () => {
		vi.mocked(loadMapLibreGl).mockRejectedValueOnce(new Error('sem WebGL'));
		render(<AssessmentMap lot={LOT} shapes={[]} background={{ status: 'loading' }} showSharp focus={null} />);
		expect(await screen.findByRole('alert')).toBeTruthy();
		cleanup();

		render(<AssessmentMap lot={LOT} shapes={[]} background={{ status: 'loading' }} showSharp focus={null} />).unmount();
		await act(async () => {});
		expect(FakeMap.instances).toHaveLength(0);

		vi.mocked(loadMapLibreGl).mockRejectedValueOnce(new Error('tarde demais'));
		render(<AssessmentMap lot={LOT} shapes={[]} background={{ status: 'loading' }} showSharp focus={null} />).unmount();
		await act(async () => {});
		expect(screen.queryByRole('alert')).toBeNull();
	});
});

describe('tela de conferência', () => {
	it('compara os contornos sem dizer qual é qual e revela os números depois da resposta', async () => {
		vi.mocked(fetchContourComparison).mockResolvedValueOnce(comparison() as never).mockResolvedValueOnce(REVEALED as never);
		vi.mocked(fetchAssessmentOverview)
			.mockResolvedValueOnce(OVERVIEW as never)
			.mockResolvedValueOnce({ ...OVERVIEW, answers: { contour: 'b', partialChanges: {} } } as never);
		await renderWorkbench();

		expect(screen.getByText(/aparecem depois que você responder/)).toBeTruthy();
		expect(screen.getByText(/CBERS-4A, de 12\/07\/2023/)).toBeTruthy();
		const colors = () => lines().map((feature) => feature.properties!.color);
		expect(colors().filter((color) => color === '#22d3ee')).toHaveLength(1);
		fireEvent.click(button('Só B (rosa)'));
		expect(colors()).not.toContain('#22d3ee');
		expect(colors()).toContain('#e879f9');
		fireEvent.click(button('Só A (azul)'));
		expect(colors()).not.toContain('#e879f9');

		fireEvent.change(screen.getByRole('textbox'), { target: { value: 'canto norte' } });
		await act(async () => {
			fireEvent.click(button('B está melhor'));
		});

		expect(sendAssessment).toHaveBeenCalledWith('r1', { kind: 'contour', answer: 'b', note: 'canto norte' });
		expect(screen.getByText(/corte 0,42, 10,00 ha\. B: corte 0,50, 12,50 ha/)).toBeTruthy();
		expect(button('B está melhor').getAttribute('aria-pressed')).toBe('true');
	});

	it('quando os dois cortes marcam igual, pergunta só se o contorno está certo', async () => {
		vi.mocked(fetchContourComparison).mockResolvedValue(comparison({ identical: true }) as never);
		await renderWorkbench();

		expect(screen.getByText(/exatamente a mesma área/)).toBeTruthy();
		expect(button('O contorno está certo')).toBeTruthy();
		expect(screen.queryByRole('button', { name: 'A está melhor' })).toBeNull();
	});

	it('explica quando não há o que comparar e deixa tentar de novo quando o cálculo falha', async () => {
		vi.mocked(fetchContourComparison)
			.mockRejectedValueOnce(new Error('INPE fora'))
			.mockResolvedValueOnce({ comparison: null, unavailableReason: 'Não há o que comparar.' } as never);
		await renderWorkbench();

		expect(screen.getByText('Não foi possível calcular os contornos agora.')).toBeTruthy();
		await act(async () => {
			fireEvent.click(button('Tentar de novo'));
		});
		expect(screen.getByText('Não há o que comparar.')).toBeTruthy();
	});

	it('registra o que é cada área de alteração parcial e destaca a escolhida no mapa', async () => {
		await renderWorkbench();
		const widths = () => lines().filter((feature) => feature.properties!.color === '#FF9100').map((feature) => feature.properties!.width);

		// Aproxima nos contornos comparados, depois na área escolhida, e volta
		expect(FakeMap.last().lastBounds).toEqual([3, 0, 4, 1]);
		fireEvent.click(button('Ver área 1'));
		expect(widths()).toEqual([3.5, 1]);
		expect(FakeMap.last().lastBounds).toEqual([2, 0, 3, 1]);
		fireEvent.click(button('Ver área 1'));
		expect(widths()).toEqual([1, 1]);
		expect(FakeMap.last().lastBounds).toEqual([3, 0, 4, 1]);

		await act(async () => {
			fireEvent.change(screen.getByLabelText('O que é a área 2'), { target: { value: 'no_change' } });
		});
		expect(sendAssessment).toHaveBeenCalledWith('r1', { kind: 'partial_change', featureId: 'f2', answer: 'no_change' });
		expect((screen.getByLabelText('O que é a área 1') as HTMLSelectElement).value).toBe('fire');
		expect(fetchContourComparison).toHaveBeenCalledTimes(1);
	});

	it('desenha a área certa clicando no mapa, com desfazer e cancelar', async () => {
		await renderWorkbench();
		const click = (lng: number, lat: number) => act(() => FakeMap.last().fire('click', { lngLat: { lng, lat } }));
		const types = () => lines().map((feature) => feature.geometry.type);

		fireEvent.click(button('Começar desenho'));
		fireEvent.click(button('Cancelar'));
		fireEvent.click(button('Começar desenho'));
		expect(button('Desfazer ponto').disabled).toBe(true);
		click(5, 5);
		expect(types()).toContain('MultiPoint');
		expect(types()).not.toContain('LineString');
		click(6, 5);
		expect(types()).toContain('LineString');
		click(6, 6);
		click(9, 9);
		fireEvent.click(button('Desfazer ponto'));
		expect(screen.getByText(/3 ponto\(s\)/)).toBeTruthy();

		fireEvent.change(screen.getByLabelText('O que você vai desenhar'), { target: { value: 'selective_logging' } });
		await act(async () => {
			fireEvent.click(button('Salvar desenho'));
		});

		expect(sendAssessment).toHaveBeenCalledWith('r1', {
			kind: 'reference',
			answer: 'selective_logging',
			geometry: {
				type: 'Polygon',
				coordinates: [
					[
						[5, 5],
						[6, 5],
						[6, 6],
						[5, 5],
					],
				],
			},
		});
		expect(button('Começar desenho')).toBeTruthy();
		expect(screen.getByText('1 desenho(s) seu(s) nesta análise.')).toBeTruthy();
	});

	it('mostra o erro de quem não conseguiu salvar, da API ou da rede', async () => {
		await renderWorkbench();
		vi.mocked(sendAssessment).mockRejectedValueOnce(problem('A área está fora do lote.'));
		await act(async () => {
			fireEvent.click(button('Os dois servem'));
		});
		expect(screen.getByText('A área está fora do lote.')).toBeTruthy();

		vi.mocked(sendAssessment).mockRejectedValueOnce(new Error('rede'));
		await act(async () => {
			fireEvent.click(button('Os dois servem'));
		});
		expect(screen.getByText('Não foi possível salvar a resposta. Tente de novo.')).toBeTruthy();
	});

	it('troca entre a imagem de 2 m e o mapa atual e diz quando não há imagem', async () => {
		vi.mocked(fetchAssessmentOverview).mockResolvedValue({
			partialChanges: [],
			references: [],
			answers: { contour: null, partialChanges: {} },
		} as never);
		await renderWorkbench();
		expect(screen.getByText('Esta análise não tem áreas de alteração parcial.')).toBeTruthy();

		fireEvent.click(button('Ver mapa atual'));
		expect(button('Ver imagem de 2 m')).toBeTruthy();
		cleanup();

		for (const [status, text] of [
			['loading', /Buscando a imagem de 2 m/],
			['none', /Sem imagem de 2 m/],
			['error', /Sem imagem de 2 m/],
		] as const) {
			background({ status });
			await renderWorkbench();
			expect(screen.getByText(text)).toBeTruthy();
			cleanup();
		}
	});

	it('quem não é analista só vê', async () => {
		await renderWorkbench(false);

		expect(screen.getByText('Só o perfil de analista responde a conferência.')).toBeTruthy();
		expect(button('A está melhor').disabled).toBe(true);
		expect(button('Começar desenho').disabled).toBe(true);
		expect((screen.getByLabelText('O que é a área 1') as HTMLSelectElement).disabled).toBe(true);
	});

	it('diz quando a conferência não carrega, com o motivo da API quando houver', async () => {
		vi.mocked(fetchAssessmentOverview).mockRejectedValueOnce(problem('Análise ainda calculando.'));
		render(<AssessmentWorkbench runId="r1" lot={LOT} canAnswer />);
		expect(await screen.findByText('Análise ainda calculando.')).toBeTruthy();
		cleanup();

		vi.mocked(fetchAssessmentOverview).mockRejectedValueOnce(new Error('rede'));
		render(<AssessmentWorkbench runId="r1" lot={LOT} canAnswer />);
		expect(await screen.findByText('Não foi possível carregar a conferência desta análise.')).toBeTruthy();
	});
});

describe('página de conferir uma análise', () => {
	beforeEach(() => {
		navigationState.params = { caseId: 'c1', runId: 'r1' };
	});

	it('abre com o lote do caso e o caminho de volta', async () => {
		vi.mocked(getCaseById).mockResolvedValue({ id: 'c1', title: 'Lote Sul', aoiGeoJson: LOT } as never);
		vi.mocked(getRunById).mockResolvedValue({ id: 'r1', version: 2 } as never);
		renderAs('analyst', <AssessmentPage />);

		expect(await screen.findByText(/não mudam a análise nem a carta/)).toBeTruthy();
		expect(screen.getByRole('link', { name: 'Execução v2' }).getAttribute('href')).toBe('/cases/c1/runs/r1');
	});

	it('avisa quando a análise não abre', async () => {
		vi.mocked(getCaseById).mockRejectedValueOnce(problem('Caso não existe.'));
		renderAs('auditor', <AssessmentPage />);
		expect(await screen.findByText('Caso não existe.')).toBeTruthy();
		cleanup();

		vi.mocked(getCaseById).mockRejectedValueOnce(new Error('rede'));
		renderAs('auditor', <AssessmentPage />);
		expect(await screen.findByText('Não foi possível carregar os dados da execução.')).toBeTruthy();
		cleanup();

		navigationState.params = {};
		renderAs('auditor', <AssessmentPage />);
		expect(await screen.findByText('Volte para a lista de casos e abra a análise de novo.')).toBeTruthy();
	});

	it('o título da análise pronta leva à conferência', () => {
		const props = {
			caseData: { id: 'c1', title: 'Lote Sul', protocolCode: 'CI-1' },
			runData: { id: 'r1', version: 1 },
			isRefreshing: false,
			onRefresh: vi.fn(),
		} as never as Parameters<typeof RunPageHeader>[0];
		const view = render(<RunPageHeader {...props} effectiveStatus="frozen" />);
		expect(screen.getByRole('link', { name: 'Conferir marcação' }).getAttribute('href')).toBe('/cases/c1/runs/r1/assessment');

		view.rerender(<RunPageHeader {...props} effectiveStatus="queued" />);
		expect(screen.queryByRole('link', { name: 'Conferir marcação' })).toBeNull();
	});
});

const SUMMARY = {
	runs: 2,
	operators: 1,
	contour: { current: 3, candidate: 1, both: 0, neither: 0, unsure: 0 },
	partialChange: {
		near: { selective_logging: 0, fire: 0, clearing_residue: 4, no_change: 0, unsure: 0 },
		far: { selective_logging: 2, fire: 1, clearing_residue: 0, no_change: 0, unsure: 0 },
	},
	reference: { count: 3, agreementCount: 2, meanAgreementCurrent: 0.714, meanAgreementCandidate: 0.8 },
};

describe('página de conferências', () => {
	it('mostra os totais e a coincidência dos desenhos', async () => {
		vi.mocked(fetchAssessmentSummary).mockResolvedValue(SUMMARY as never);
		renderAs('analyst', <AssessmentsPage />);

		expect(await screen.findByText(/2 análise\(s\) conferida\(s\) por 1 operador\(es\)/)).toBeTruthy();
		expect(screen.getByText('71%')).toBeTruthy();
		expect(screen.getByText('80%')).toBeTruthy();
	});

	it('sem desenhos a coincidência fica em branco', () => {
		render(
			<AssessmentSummaryView
				summary={{ ...SUMMARY, reference: { count: 0, agreementCount: 0, meanAgreementCurrent: null, meanAgreementCandidate: null } }}
			/>,
		);
		expect(screen.getAllByText('-')).toHaveLength(2);
	});

	it('baixa os dados e mostra o erro quando falha; o auditor não baixa', async () => {
		vi.mocked(fetchAssessmentSummary).mockResolvedValue(SUMMARY as never);
		vi.mocked(downloadAssessmentExport)
			.mockResolvedValueOnce(undefined)
			.mockRejectedValueOnce(problem('Sem permissão.'))
			.mockRejectedValueOnce(new Error('rede'));
		renderAs('admin', <AssessmentsPage />);
		await screen.findByText('71%');
		const download = () =>
			act(async () => {
				fireEvent.click(button('Baixar dados (GeoJSON)'));
			});

		await download();
		expect(screen.queryByRole('alert')).toBeNull();
		await download();
		expect(screen.getByText('Sem permissão.')).toBeTruthy();
		await download();
		expect(screen.getByText('Não foi possível baixar os dados.')).toBeTruthy();
		cleanup();

		renderAs('auditor', <AssessmentsPage />);
		await waitFor(() => expect(screen.getByText('71%')).toBeTruthy());
		expect(screen.queryByRole('button', { name: 'Baixar dados (GeoJSON)' })).toBeNull();
	});

	it('avisa quando os totais não carregam', async () => {
		vi.mocked(fetchAssessmentSummary).mockRejectedValueOnce(problem('Fora do ar.'));
		renderAs('analyst', <AssessmentsPage />);
		expect(await screen.findByText('Fora do ar.')).toBeTruthy();
		cleanup();

		vi.mocked(fetchAssessmentSummary).mockRejectedValueOnce(new Error('rede'));
		renderAs('analyst', <AssessmentsPage />);
		expect(await screen.findByText('Não foi possível carregar as conferências.')).toBeTruthy();
	});
});
