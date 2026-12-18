// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NewCasePage from '@/app/(protected)/cases/new/page';
import { GeoFileImportModal } from '@/components/cases/GeoFileImportModal';
import { apiClient } from '@/lib/api/client';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { getBranding } from '@/lib/branding/brandingService';
import { createCase } from '@/lib/cases/caseService';
import { getCountryOutline, getMunicipalityGeometry, getStateOutline, listTerritoryStates, searchMunicipalities } from '@/lib/territories/territoryService';
import { render } from '@testing-library/react';
import { renderAs, resetNavigation, routerMock } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);
vi.mock('@/lib/branding/brandingService', () => ({ getBranding: vi.fn() }));
vi.mock('@/lib/cases/caseService', async () => ({
	...(await vi.importActual<typeof import('@/lib/cases/caseService')>('@/lib/cases/caseService')),
	createCase: vi.fn(),
}));
vi.mock('@/lib/territories/territoryService', () => ({
	getCountryOutline: vi.fn(),
	getMunicipalityGeometry: vi.fn(),
	getStateOutline: vi.fn(),
	listTerritoryStates: vi.fn(),
	searchMunicipalities: vi.fn(),
}));
vi.mock('@/components/cases/AoiDrawingMap', () => ({
	AoiDrawingMap: (props: { aoi: unknown; focusSequence: number; municipalityBbox: unknown; municipalityShape: unknown; stateShape: unknown; countryShape: unknown; onChangeAoi: (aoi: unknown) => void; onOpenGeoJsonModal: () => void }) => (
		<div>
			<span>mapa aoi={props.aoi ? 'sim' : 'nao'} foco={props.focusSequence} municipio={props.municipalityShape ? 'forma' : props.municipalityBbox ? 'bbox' : 'nenhum'} uf={props.stateShape ? 'sim' : 'nao'} pais={props.countryShape ? 'sim' : 'nao'}</span>
			<button type="button" onClick={() => props.onChangeAoi({ type: 'Polygon', coordinates: [[[-60.2, -12.7], [-60.1, -12.7], [-60.1, -12.6], [-60.2, -12.6], [-60.2, -12.7]]] })}>desenhar-falso</button>
			<button type="button" onClick={props.onOpenGeoJsonModal}>abrir-importacao</button>
		</div>
	),
}));
vi.mock('@/components/cases/AoiMetricsPanel', () => ({ AoiMetricsPanel: ({ hasGeometry }: { hasGeometry: boolean }) => <span>metricas geometria={String(hasGeometry)}</span> }));
vi.mock('@/components/cases/CreateCaseForm', () => ({
	CreateCaseForm: ({ isSubmitting, onSubmitCase }: { isSubmitting: boolean; onSubmitCase: (payload: unknown) => void }) => (
		<button type="button" disabled={isSubmitting} onClick={() => onSubmitCase({ title: 'Lote' })}>protocolar-falso</button>
	),
}));
vi.mock('@/components/cases/GeoImportPanel', () => ({
	GeoImportPanel: ({ onConfirm }: { onConfirm: (rings: unknown[]) => void }) => (
		<button type="button" onClick={() => onConfirm([[[-60.2, -12.7], [-60.1, -12.7], [-60.1, -12.6], [-60.2, -12.7]]])}>arquivo-falso</button>
	),
}));

const RO = { ufCode: 'RO', name: 'Rondônia', bbox: [-66.8, -13.7, -59.7, -7.9] };
const AC = { ufCode: 'AC', name: 'Acre', bbox: [-74, -11, -66.6, -7] };
const VILHENA = { ibgeCode: '1100304', name: 'Vilhena', ufCode: 'RO', bbox: [-60.45, -12.95, -59.95, -12.45] };
const SHAPE = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [] } };
const CAPABILITIES = { aoi: { minAreaHa: 0.5, maxAreaHa: 50000, maxVertices: 500, loadedUfs: [] } };

beforeEach(() => {
	resetNavigation();
	vi.mocked(getBranding).mockResolvedValue({ defaultUf: 'RO' } as never);
	vi.mocked(listTerritoryStates).mockResolvedValue({ items: [AC, RO] } as never);
	vi.mocked(searchMunicipalities).mockResolvedValue({ items: [VILHENA] } as never);
	vi.mocked(getStateOutline).mockResolvedValue(SHAPE as never);
	vi.mocked(getCountryOutline).mockResolvedValue(SHAPE as never);
	vi.mocked(getMunicipalityGeometry).mockResolvedValue(SHAPE as never);
	vi.spyOn(apiClient, 'GET').mockResolvedValue({ data: CAPABILITIES, response: new Response(null, { status: 200 }) } as never);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.resetAllMocks();
});

describe('página de novo caso - casos de borda', () => {
	it('sair da tela antes de as consultas iniciais terminarem não muda nada', async () => {
		let release: (value: unknown) => void = () => undefined;
		vi.mocked(getBranding).mockReturnValue(new Promise((resolve) => { release = resolve; }) as never);
		const { unmount } = renderAs('analyst', <NewCasePage />);
		unmount();
		release({ defaultUf: 'RO' });
		await Promise.resolve();

		expect(getStateOutline).not.toHaveBeenCalled();
	});

	it('contorno que falha depois de sair da tela é ignorado', async () => {
		let fail: (error: Error) => void = () => undefined;
		vi.mocked(getStateOutline).mockReturnValue(new Promise((_resolve, reject) => { fail = reject; }) as never);
		const { unmount } = renderAs('analyst', <NewCasePage />);
		await waitFor(() => expect(getStateOutline).toHaveBeenCalled());
		unmount();
		fail(new Error('sem rede'));
		await Promise.resolve();

		expect(getStateOutline).toHaveBeenCalledTimes(1);
	});

	it('contorno do estado que falha ao carregar deixa o mapa sem contorno', async () => {
		vi.mocked(getStateOutline).mockRejectedValue(new Error('sem rede'));
		renderAs('analyst', <NewCasePage />);
		await waitFor(() => expect(getStateOutline).toHaveBeenCalled());
		await act(async () => {});

		expect(screen.getByText(/uf=nao/)).toBeTruthy();
	});
});

describe('página de novo caso', () => {
	it('só analista entra; abre já no estado padrão da organização com contornos', async () => {
		renderAs('auditor', <NewCasePage />);
		expect(screen.queryByText(/Novo caso de análise/)).toBeNull();
		cleanup();

		renderAs('analyst', <NewCasePage />);
		expect(await screen.findByText(/uf=sim pais=sim/)).toBeTruthy();
		expect(screen.getByLabelText('UF (IBGE)')).toHaveProperty('value', 'RO');
		expect(getStateOutline).toHaveBeenCalledWith('RO');
	});

	it('sem estado padrão válido usa o primeiro; se as consultas falham o operador escolhe', async () => {
		vi.mocked(getBranding).mockResolvedValue({ defaultUf: 'XX' } as never);
		renderAs('analyst', <NewCasePage />);
		await waitFor(() => expect(screen.getByLabelText('UF (IBGE)')).toHaveProperty('value', 'AC'));
		cleanup();

		vi.mocked(getBranding).mockRejectedValue(new Error('sem rede'));
		vi.mocked(getCountryOutline).mockRejectedValue(new Error('sem rede'));
		vi.mocked(getStateOutline).mockRejectedValue(new Error('sem rede'));
		renderAs('analyst', <NewCasePage />);
		expect(await screen.findByText(/pais=nao/)).toBeTruthy();
	});

	it('lista de estados vazia não escolhe nenhum', async () => {
		vi.mocked(listTerritoryStates).mockResolvedValue({ items: [] } as never);
		renderAs('analyst', <NewCasePage />);

		expect(await screen.findByText(/uf=nao/)).toBeTruthy();
		expect(screen.getByLabelText('UF (IBGE)')).toHaveProperty('value', '');
	});

	it('trocar de UF enquadra o novo estado e esquece o município', async () => {
		renderAs('analyst', <NewCasePage />);
		await screen.findByText(/uf=sim/);
		const focusBefore = screen.getByText(/foco=/).textContent;

		fireEvent.change(screen.getByLabelText('UF (IBGE)'), { target: { value: 'AC' } });

		await waitFor(() => expect(getStateOutline).toHaveBeenLastCalledWith('AC'));
		expect(screen.getByText(/foco=/).textContent).not.toBe(focusBefore);
		fireEvent.change(screen.getByLabelText('UF (IBGE)'), { target: { value: '' } });
		await screen.findByText(/uf=nao/);
	});

	it('escolhe município, mostra o contorno e cai para a caixa quando o contorno falha', async () => {
		renderAs('analyst', <NewCasePage />);
		await screen.findByText(/uf=sim/);

		fireEvent.change(screen.getByLabelText(/Navegação rápida/), { target: { value: 'Vil' } });
		fireEvent.click(await screen.findByRole('button', { name: /Vilhena - RO/ }));
		expect(await screen.findByText(/municipio=forma/)).toBeTruthy();

		vi.mocked(getMunicipalityGeometry).mockRejectedValue(new Error('sem rede'));
		fireEvent.click(screen.getByRole('button', { name: 'Remover foco' }));
		await screen.findByText(/municipio=nenhum/);
		fireEvent.change(screen.getByLabelText(/Navegação rápida/), { target: { value: 'Vil' } });
		fireEvent.click(await screen.findByRole('button', { name: /Vilhena - RO/ }));
		expect(await screen.findByText(/municipio=bbox/)).toBeTruthy();
	});

	it('desenha a AOI e protocola o caso indo para a página dele', async () => {
		vi.mocked(createCase).mockResolvedValue({ id: 'novo-1' } as never);
		renderAs('analyst', <NewCasePage />);

		fireEvent.click(await screen.findByText('desenhar-falso'));
		expect(screen.getByText(/aoi=sim/)).toBeTruthy();
		fireEvent.click(screen.getByText('protocolar-falso'));

		await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith('/cases/novo-1'));
	});

	it('mostra erro ao protocolar (da API e genérico)', async () => {
		renderAs('analyst', <NewCasePage />);
		await screen.findByText('protocolar-falso');

		vi.mocked(createCase).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 422, code: 'ERR_X', detail: 'Área grande demais.' } as never));
		fireEvent.click(screen.getByText('protocolar-falso'));
		expect(await screen.findByText('Área grande demais.')).toBeTruthy();

		vi.mocked(createCase).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByText('protocolar-falso'));
		expect(await screen.findByText(/Falha inesperada ao protocolar/)).toBeTruthy();
	});

	it('importa o limite de um arquivo e enquadra o mapa nele', async () => {
		renderAs('analyst', <NewCasePage />);
		await screen.findByText(/uf=sim/);
		const focusBefore = screen.getByText(/foco=/).textContent;

		fireEvent.click(screen.getByText('abrir-importacao'));
		fireEvent.click(await screen.findByText('arquivo-falso'));

		await waitFor(() => expect(screen.getByText(/aoi=sim/)).toBeTruthy());
		expect(screen.getByText(/foco=/).textContent).not.toBe(focusBefore);
	});
});

describe('janela de importação de arquivo', () => {
	it('aplica o primeiro anel como polígono e fecha; cancelar só fecha', () => {
		const onImport = vi.fn();
		const onClose = vi.fn();
		render(<GeoFileImportModal open onClose={onClose} onImport={onImport} />);

		fireEvent.click(screen.getByText('arquivo-falso'));
		expect(onImport).toHaveBeenCalledWith({ type: 'Polygon', coordinates: [[[-60.2, -12.7], [-60.1, -12.7], [-60.1, -12.6], [-60.2, -12.7]]] });
		expect(onClose).toHaveBeenCalledTimes(1);

		fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
		expect(onClose).toHaveBeenCalledTimes(2);
	});
});
