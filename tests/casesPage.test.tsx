// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CasesWorkspacePage from '@/app/(protected)/cases/page';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { listCases } from '@/lib/cases/caseService';
import { listTerritoryStates, searchMunicipalities } from '@/lib/territories/territoryService';
import { apiClient } from '@/lib/api/client';
import { renderAs, resetNavigation } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);
vi.mock('@/lib/cases/caseService', async () => ({
	...(await vi.importActual<typeof import('@/lib/cases/caseService')>('@/lib/cases/caseService')),
	listCases: vi.fn(),
}));
vi.mock('@/lib/territories/territoryService', () => ({ listTerritoryStates: vi.fn(), searchMunicipalities: vi.fn() }));
// O mapa geral é testado à parte: aqui ele só avisa quando é clicado
vi.mock('@/components/cases/CasesOverviewMap', () => ({
	CasesOverviewMap: ({ onSelectCase, focusCaseId }: { onSelectCase: (id: string) => void; focusCaseId: string | null }) => (
		<button type="button" onClick={() => onSelectCase('c1')}>mapa-falso foco={focusCaseId ?? 'nenhum'}</button>
	),
}));

const CASE = {
	id: 'c1',
	protocolCode: 'CI-2026-000001',
	title: 'Lote Sul',
	description: null,
	externalRef: null,
	stateUf: 'RO',
	utmSrid: 31980,
	aoiAreaHa: 120.5,
	latestRunStatus: null,
	runsCount: 0,
	primaryMunicipality: { ibgeCode: '1100304', name: 'Vilhena', ufCode: 'RO' },
	intersectedMunicipalities: [],
	createdBy: { fullName: 'Ana', registrationCode: 'A-1' },
	createdAt: '2026-05-01T12:00:00.000Z',
	aoiGeoJson: { type: 'Polygon', coordinates: [] },
};
const PAGE = (page: number, totalPages = 3) => ({ items: [CASE], pagination: { page, limit: 15, total: 40, totalPages } }) as never;
const CAPABILITIES = { aoi: { minAreaHa: 0.5, maxAreaHa: 50000, maxVertices: 500, loadedUfs: [{ ufCode: 'RO' }] }, analysis: { maxActiveRunsPerUser: 2 } };

beforeEach(() => {
	resetNavigation();
	vi.mocked(listCases).mockResolvedValue(PAGE(1));
	vi.mocked(listTerritoryStates).mockResolvedValue({ items: [{ ufCode: 'RO', name: 'Rondônia' }] } as never);
	vi.mocked(searchMunicipalities).mockResolvedValue({ items: [{ ibgeCode: '1100304', name: 'Vilhena', ufCode: 'RO' }] } as never);
	vi.spyOn(apiClient, 'GET').mockResolvedValue({ data: CAPABILITIES, response: new Response(null, { status: 200 }) } as never);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.resetAllMocks();
});

describe('lista de casos', () => {
	it('analista vê o botão de novo caso e os parâmetros do sistema', async () => {
		renderAs('analyst', <CasesWorkspacePage />);

		expect(await screen.findByText('Novo caso e desenhar AOI')).toBeTruthy();
		expect(await screen.findByText(/analises\/operador|análises\/operador/)).toBeTruthy();
		expect(await screen.findAllByText('Lote Sul')).not.toHaveLength(0);
		expect(listCases).toHaveBeenCalledWith({ page: 1, limit: 15 });
	});

	it('auditor vê só a etiqueta de consulta', async () => {
		renderAs('auditor', <CasesWorkspacePage />);

		expect(await screen.findByText(/Consulta: .*REG-1/)).toBeTruthy();
		expect(screen.queryByText('Novo caso e desenhar AOI')).toBeNull();
	});

	it('filtra, volta à página 1 e limpa os filtros', async () => {
		renderAs('analyst', <CasesWorkspacePage />);
		await screen.findAllByText('Lote Sul');

		fireEvent.change(screen.getByLabelText(/Protocolo, título/), { target: { value: ' Sul ' } });
		fireEvent.change(screen.getByLabelText('UF'), { target: { value: 'RO' } });
		await waitFor(() => expect(searchMunicipalities).toHaveBeenLastCalledWith({ uf: 'RO', limit: 100 }));
		fireEvent.change(await screen.findByLabelText(/Município IBGE/), { target: { value: '1100304' } });
		fireEvent.change(screen.getByLabelText(/Status da última/), { target: { value: 'no_runs' } });
		fireEvent.click(screen.getByRole('button', { name: /Filtrar/ }));

		await waitFor(() => expect(listCases).toHaveBeenLastCalledWith({ q: 'Sul', stateUf: 'RO', municipalityIbge: '1100304', status: 'no_runs', page: 1, limit: 15 }));

		fireEvent.click(screen.getByRole('button', { name: /Limpar/ }));
		await waitFor(() => expect(listCases).toHaveBeenLastCalledWith({ page: 1, limit: 15 }));
	});

	it('o filtro continua funcionando quando os territórios não carregam', async () => {
		vi.mocked(listTerritoryStates).mockRejectedValue(new Error('sem rede'));
		vi.mocked(searchMunicipalities).mockRejectedValue(new Error('sem rede'));
		renderAs('analyst', <CasesWorkspacePage />);

		await screen.findAllByText('Lote Sul');
		fireEvent.click(screen.getByRole('button', { name: /Filtrar/ }));
		await waitFor(() => expect(listCases).toHaveBeenCalledTimes(2));
	});

	it('o botão Mapa da versão de celular também foca o caso', async () => {
		renderAs('analyst', <CasesWorkspacePage />);
		await screen.findByRole('button', { name: /mapa-falso/ });

		fireEvent.click(screen.getByRole('button', { name: /Ver no mapa/ }));
		expect(await screen.findByRole('button', { name: /mapa-falso foco=c1/ })).toBeTruthy();
	});

	it('trocar de página pede a listagem da página escolhida', async () => {
		renderAs('analyst', <CasesWorkspacePage />);
		await screen.findByRole('button', { name: /mapa-falso/ });
		vi.mocked(listCases).mockResolvedValue(PAGE(2));
		fireEvent.click(screen.getByRole('button', { name: /Próxima/ }));

		await waitFor(() => expect(vi.mocked(listCases).mock.calls.at(-1)![0]).toMatchObject({ page: 2 }));
	});

	it('o botão Mapa da linha abre o mapa geral e foca o caso', async () => {
		renderAs('analyst', <CasesWorkspacePage />);
		fireEvent.click(await screen.findByRole('button', { name: /Ocultar mapa|Exibir mapa/ }));
		expect(screen.queryByRole('button', { name: /mapa-falso/ })).toBeNull();

		fireEvent.click(screen.getAllByRole('button', { name: 'Mapa' })[0]!);
		expect(await screen.findByRole('button', { name: /mapa-falso foco=c1/ })).toBeTruthy();
	});

	it('mostra e esconde o mapa geral e liga o mapa à tabela', async () => {
		renderAs('analyst', <CasesWorkspacePage />);
		const toggle = () => screen.getByRole('button', { name: /Ocultar mapa|Exibir mapa/ });

		fireEvent.click(await screen.findByRole('button', { name: /mapa-falso/ }));
		fireEvent.click(toggle());
		expect(screen.queryByRole('button', { name: /mapa-falso/ })).toBeNull();
		fireEvent.click(toggle());
		expect(screen.getByRole('button', { name: /mapa-falso/ })).toBeTruthy();
	});

	it('mostra erro da API e erro genérico na listagem e nos parâmetros', async () => {
		vi.mocked(listCases).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 500, code: 'ERR_X', detail: 'Banco indisponível.' } as never));
		vi.spyOn(apiClient, 'GET').mockRejectedValue(new Error('sem capacidades'));
		renderAs('analyst', <CasesWorkspacePage />);
		expect(await screen.findByText('Banco indisponível.')).toBeTruthy();

		vi.mocked(listCases).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByRole('button', { name: /Filtrar/ }));
		expect(await screen.findByText('Falha ao carregar o acervo de casos.')).toBeTruthy();
	});

	it('mostra "Nenhuma" quando não há UF carregada', async () => {
		vi.spyOn(apiClient, 'GET').mockResolvedValue({ data: { ...CAPABILITIES, aoi: { ...CAPABILITIES.aoi, loadedUfs: [] } }, response: new Response(null, { status: 200 }) } as never);
		renderAs('analyst', <CasesWorkspacePage />);

		expect(await screen.findByText('Nenhuma')).toBeTruthy();
	});
});

describe('tabela de casos', () => {
	const baseProps = { pagination: { page: 2, limit: 15, total: 40, totalPages: 3 }, selectedCaseId: null, isLoading: false, onPageChange: vi.fn() };
	const multiCase = {
		...CASE,
		id: 'c2',
		title: 'Lote entre estados',
		description: 'Cruza a divisa.',
		externalRef: 'SEI-1',
		latestRunStatus: 'ready_for_review',
		runsCount: 2,
		intersectedMunicipalities: [
			{ ibgeCode: '1100304', name: 'Vilhena', ufCode: 'RO' },
			{ ibgeCode: '5100001', name: 'Comodoro', ufCode: 'MT' },
		],
	};

	it('mostra carregando, vazio e as linhas com cruzamento de estados', async () => {
		const { CasesListTable } = await import('@/components/cases/CasesListTable');
		const { rerender } = renderAs('analyst', <CasesListTable items={[]} {...baseProps} isLoading />);
		expect(screen.getByText(/Carregando casos/)).toBeTruthy();

		rerender(<CasesListTable items={[]} {...baseProps} />);
		expect(screen.getByText(/Nenhum caso de análise encontrado/)).toBeTruthy();

		rerender(<CasesListTable items={[multiCase, CASE] as never} {...baseProps} selectedCaseId="c2" />);
		expect(screen.getAllByText('Lote entre estados').length).toBeGreaterThan(0);
		expect(screen.getAllByText('Ref.: SEI-1').length).toBeGreaterThan(0);
	});

	it('pagina e foca o caso no mapa', async () => {
		const { CasesListTable } = await import('@/components/cases/CasesListTable');
		const onFocusCase = vi.fn();
		renderAs('analyst', <CasesListTable items={[CASE] as never} {...baseProps} onFocusCase={onFocusCase} />);

		fireEvent.click(screen.getByRole('button', { name: /Anterior/ }));
		fireEvent.click(screen.getByRole('button', { name: /Próxima/ }));
		expect(baseProps.onPageChange).toHaveBeenCalledWith(1);
		expect(baseProps.onPageChange).toHaveBeenCalledWith(3);

		fireEvent.click(screen.getAllByRole('button', { name: /mapa/i })[0]!);
		expect(onFocusCase).toHaveBeenCalledWith(CASE);
	});
});
