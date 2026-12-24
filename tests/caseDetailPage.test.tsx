// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CaseDetailPage from '@/app/(protected)/cases/[caseId]/page';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { getCaseById, updateCaseMetadata } from '@/lib/cases/caseService';
import { navigationState, renderAs, resetNavigation, routerMock } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);
vi.mock('@/lib/cases/caseService', async () => ({
	...(await vi.importActual<typeof import('@/lib/cases/caseService')>('@/lib/cases/caseService')),
	getCaseById: vi.fn(),
	updateCaseMetadata: vi.fn(),
}));
// Mapa, anotações e séries têm testes próprios: aqui só mostram que foram desenhados
vi.mock('@/components/cases/CasesOverviewMap', () => ({ CasesOverviewMap: () => <div>mapa-falso</div> }));
vi.mock('@/components/series/SeriesSection', () => ({ SeriesSection: ({ canCreate }: { canCreate: boolean }) => <div>series-falsas criar={String(canCreate)}</div> }));
vi.mock('@/components/series/SeriesCreateModal', () => ({
	SeriesCreateModal: ({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (id: string) => void }) =>
		open ? (
			<div>
				<button type="button" onClick={onClose}>fechar-falso</button>
				<button type="button" onClick={() => onCreated('s-novo')}>criar-falso</button>
			</div>
		) : null,
}));
vi.mock('@/components/cases/CaseAnnotationsCard', () => ({
	CaseAnnotationsCard: ({ canEdit, onSaved }: { canEdit: boolean; onSaved: (value: unknown) => void }) => (
		<button type="button" onClick={() => onSaved({ damageGeoJson: null, damageAreaHa: null, referencePoint: null })}>anotacoes-falsas editar={String(canEdit)}</button>
	),
}));

const RUN = {
	id: 'r1',
	version: 1,
	status: 'ready_for_review',
	presetName: 'TECHNICAL_STANDARD',
	t0AcquiredAt: '2025-06-01T12:00:00.000Z',
	t1AcquiredAt: '2026-06-01T12:00:00.000Z',
	deforestationHa: 3.2,
	regrowthHa: 0.4,
};
const CASE = {
	id: 'c1',
	protocolCode: 'CI-2026-000001',
	title: 'Lote Sul',
	description: 'Descrição do lote.',
	externalRef: 'SEI-1',
	utmSrid: 31980,
	stateUf: 'RO',
	aoiAreaHa: 120.5,
	aoiPerimeterM: 5200,
	aoiGeoJson: { type: 'Polygon', coordinates: [] },
	annotations: { damageGeoJson: null, damageAreaHa: null, referencePoint: null },
	primaryMunicipality: { ibgeCode: '1100304', name: 'Vilhena', ufCode: 'RO' },
	intersectedMunicipalities: [{ ibgeCode: '1100304', name: 'Vilhena', ufCode: 'RO', overlapHa: 120.5, overlapPct: 100 }],
	createdBy: { fullName: 'Ana', registrationCode: 'A-1' },
	responsible: { name: 'Fulano', document: '123', municipality: 'Vilhena' },
	createdAt: '2026-05-01T12:00:00.000Z',
	updatedAt: '2026-05-01T12:00:00.000Z',
	runs: [RUN],
};

beforeEach(() => {
	resetNavigation();
	navigationState.params = { caseId: 'c1' };
	vi.mocked(getCaseById).mockResolvedValue(CASE as never);
});
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

// As seções do caso são abas: só a aberta fica na tela
const openTab = (name: RegExp) => fireEvent.click(screen.getByRole('tab', { name }));

describe('página do caso', () => {
	it('analista vê dossiê completo, ações e histórico de execuções', async () => {
		renderAs('analyst', <CaseDetailPage />);

		expect(await screen.findByText('Lote Sul')).toBeTruthy();
		expect(screen.getByText('Ref.: SEI-1')).toBeTruthy();
		expect(screen.getAllByText(/Vilhena - RO/).length).toBeGreaterThan(0);
		expect(screen.getByRole('link', { name: 'Comparar duas datas' }).getAttribute('href')).toBe('/cases/c1/analysis/new');
		openTab(/Séries/);
		expect(screen.getByText(/series-falsas criar=true/)).toBeTruthy();
		openTab(/Execuções/);
		expect(screen.getAllByRole('link', { name: /Abrir/ })[0]!.getAttribute('href')).toBe('/cases/c1/runs/r1');
	});

	it('o botão principal cria uma linha do tempo e leva à página dela', async () => {
		renderAs('analyst', <CaseDetailPage />);

		fireEvent.click(await screen.findByRole('button', { name: 'Nova linha do tempo' }));
		fireEvent.click(screen.getByRole('button', { name: 'fechar-falso' }));
		expect(routerMock.push).not.toHaveBeenCalled();

		fireEvent.click(screen.getByRole('button', { name: 'Nova linha do tempo' }));
		fireEvent.click(screen.getByRole('button', { name: 'criar-falso' }));
		expect(routerMock.push).toHaveBeenCalledWith('/cases/c1/series/s-novo');
		expect(screen.queryByRole('button', { name: 'criar-falso' })).toBeNull();
	});

	it('auditor só consulta: sem botões de edição', async () => {
		renderAs('auditor', <CaseDetailPage />);

		await screen.findByText('Lote Sul');
		expect(screen.queryByRole('button', { name: 'Editar' })).toBeNull();
		openTab(/Dano e referência/);
		expect(screen.getByText(/anotacoes-falsas editar=false/)).toBeTruthy();
	});

	it('mostra dados em branco do responsável, município e execução em andamento', async () => {
		vi.mocked(getCaseById).mockResolvedValue({
			...CASE,
			externalRef: null,
			primaryMunicipality: null,
			stateUf: null,
			intersectedMunicipalities: [],
			responsible: { name: null, document: null, municipality: null },
			runs: [{ ...RUN, status: 'processing_ndvi' }],
		} as never);
		renderAs('analyst', <CaseDetailPage />);

		expect(await screen.findAllByText('Não informado')).toHaveLength(2);
		expect(screen.queryByText(/Municípios atravessados/)).toBeNull();
		openTab(/Execuções/);
		expect(screen.getAllByRole('link', { name: /Acompanhar/ })).not.toHaveLength(0);
	});

	it('sem execuções mostra a orientação para iniciar uma', async () => {
		vi.mocked(getCaseById).mockResolvedValue({ ...CASE, runs: [] } as never);
		renderAs('analyst', <CaseDetailPage />);

		await screen.findByText('Lote Sul');
		openTab(/Execuções/);
		expect(screen.getByText(/Nenhuma execução iniciada/)).toBeTruthy();
	});

	it('edita os metadados e atualiza a tela; atualiza as anotações', async () => {
		vi.mocked(updateCaseMetadata).mockResolvedValue({ title: 'Lote Norte', externalRef: 'SEI-2', description: 'Nova', responsible: CASE.responsible, updatedAt: '2026-06-01T00:00:00.000Z' } as never);
		renderAs('analyst', <CaseDetailPage />);

		fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
		fireEvent.change(await screen.findByLabelText(/^Título/), { target: { value: 'Lote Norte' } });
		fireEvent.click(screen.getByRole('button', { name: 'Salvar Metadados' }));
		expect(await screen.findByRole('heading', { name: 'Lote Norte' })).toBeTruthy();

		openTab(/Dano e referência/);
		fireEvent.click(screen.getByText(/anotacoes-falsas/));
	});

	it('mostra erro da API ou genérico e o link de volta', async () => {
		vi.mocked(getCaseById).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 404, code: 'ERR_X', detail: 'Caso não existe.' } as never));
		renderAs('analyst', <CaseDetailPage />);
		expect(await screen.findByText('Caso não existe.')).toBeTruthy();
		expect(screen.getByRole('link', { name: /Voltar aos casos/ }).getAttribute('href')).toBe('/cases');
		cleanup();

		vi.mocked(getCaseById).mockRejectedValueOnce(new Error('rede'));
		renderAs('analyst', <CaseDetailPage />);
		expect(await screen.findByText('Não foi possível carregar os detalhes do caso.')).toBeTruthy();
	});

	it('sem identificador na rota não consulta a API', async () => {
		navigationState.params = {};
		renderAs('analyst', <CaseDetailPage />);

		await waitFor(() => expect(screen.getByRole('link', { name: /Voltar aos casos/ })).toBeTruthy());
		expect(getCaseById).not.toHaveBeenCalled();
	});
});
