// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EditCaseMetadataModal } from '@/components/cases/EditCaseMetadataModal';
import { MunicipalitySearchBox } from '@/components/cases/MunicipalitySearchBox';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { updateCaseMetadata } from '@/lib/cases/caseService';
import { listTerritoryStates, searchMunicipalities } from '@/lib/territories/territoryService';

vi.mock('@/lib/cases/caseService', async () => ({
	...(await vi.importActual<typeof import('@/lib/cases/caseService')>('@/lib/cases/caseService')),
	updateCaseMetadata: vi.fn(),
}));
vi.mock('@/lib/territories/territoryService', () => ({ listTerritoryStates: vi.fn(), searchMunicipalities: vi.fn() }));

const VILHENA = { ibgeCode: '1100304', name: 'Vilhena', ufCode: 'RO' } as never;

beforeEach(() => {
	vi.useFakeTimers({ shouldAdvanceTime: true });
	vi.mocked(listTerritoryStates).mockResolvedValue({ items: [{ ufCode: 'RO', name: 'Rondônia' }, { ufCode: 'AC', name: 'Acre' }] } as never);
	vi.mocked(searchMunicipalities).mockResolvedValue({ items: [VILHENA] } as never);
});
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.resetAllMocks();
});

describe('busca de município', () => {
	const renderBox = (props: Partial<React.ComponentProps<typeof MunicipalitySearchBox>> = {}) => {
		const handlers = { onSelectUf: vi.fn(), onSelectMunicipality: vi.fn(), onFocusMunicipality: vi.fn() };
		render(<MunicipalitySearchBox selectedUf="" selectedMunicipality={null} {...handlers} {...props} />);
		return handlers;
	};
	const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(300); });

	it('escolhe a primeira UF sozinha quando pedido', async () => {
		const handlers = renderBox({ autoSelectFirstUf: true });
		await settle();
		expect(handlers.onSelectUf).toHaveBeenCalledWith('RO');
	});

	it('não escolhe UF sozinho quando já existe uma ou quando não foi pedido', async () => {
		const handlers = renderBox({ autoSelectFirstUf: true, selectedUf: 'AC' });
		await settle();
		expect(handlers.onSelectUf).not.toHaveBeenCalled();
	});

	it('busca com atraso, lista os resultados e escolhe um município', async () => {
		const handlers = renderBox({ selectedUf: 'RO' });
		await settle();

		fireEvent.focus(screen.getByLabelText(/Navegação rápida/));
		fireEvent.change(screen.getByLabelText(/Navegação rápida/), { target: { value: ' Vil ' } });
		await settle();

		expect(searchMunicipalities).toHaveBeenLastCalledWith({ uf: 'RO', q: 'Vil', limit: 20 });
		fireEvent.click(await screen.findByRole('button', { name: /Vilhena - RO/ }));
		expect(handlers.onSelectMunicipality).toHaveBeenCalledWith(VILHENA);
		expect(handlers.onFocusMunicipality).toHaveBeenCalledWith(VILHENA);
		expect(screen.queryByText('Fechar lista')).toBeNull();
	});

	it('mostra "pesquisando" enquanto a busca não termina', async () => {
		vi.mocked(searchMunicipalities).mockReturnValue(new Promise(() => undefined));
		renderBox();

		fireEvent.focus(screen.getByLabelText(/Navegação rápida/));
		await settle();

		expect(screen.getByText(/Pesquisando malha/)).toBeTruthy();
	});

	it('mostra "nenhum encontrado" e limpa a busca', async () => {
		vi.mocked(searchMunicipalities).mockResolvedValue({ items: [] } as never);
		renderBox();
		await settle();

		fireEvent.change(screen.getByLabelText(/Navegação rápida/), { target: { value: 'xyz' } });
		await settle();
		expect(await screen.findByText(/Nenhum município encontrado/)).toBeTruthy();

		fireEvent.click(screen.getByRole('button', { name: 'Limpar busca de município' }));
		fireEvent.click(screen.getByRole('button', { name: 'Fechar lista' }));
		expect(screen.queryByText(/Nenhum município encontrado/)).toBeNull();
	});

	it('quando a busca falha mostra lista vazia', async () => {
		vi.mocked(searchMunicipalities).mockRejectedValue(new Error('sem rede'));
		vi.mocked(listTerritoryStates).mockRejectedValue(new Error('sem rede'));
		renderBox();
		fireEvent.focus(screen.getByLabelText(/Navegação rápida/));
		await settle();

		expect(await screen.findByText(/Nenhum município encontrado/)).toBeTruthy();
	});

	it('trocar a UF limpa o município; o município em foco pode ser enquadrado ou removido', async () => {
		const handlers = renderBox({ selectedMunicipality: VILHENA });
		await settle();

		fireEvent.change(screen.getByLabelText('UF (IBGE)'), { target: { value: 'AC' } });
		expect(handlers.onSelectUf).toHaveBeenCalledWith('AC');
		expect(handlers.onSelectMunicipality).toHaveBeenCalledWith(null);

		fireEvent.click(screen.getByRole('button', { name: /Enquadrar/ }));
		expect(handlers.onFocusMunicipality).toHaveBeenCalledWith(VILHENA);
		fireEvent.click(screen.getByRole('button', { name: 'Remover foco' }));
		expect(handlers.onSelectMunicipality).toHaveBeenCalledWith(null);
	});

	it('sem função de enquadrar o botão não aparece', async () => {
		render(<MunicipalitySearchBox selectedUf="" selectedMunicipality={VILHENA} onSelectUf={vi.fn()} onSelectMunicipality={vi.fn()} />);
		await settle();
		expect(screen.queryByRole('button', { name: /Enquadrar/ })).toBeNull();
	});
});

describe('edição de metadados do caso', () => {
	const CASE = {
		id: 'c1',
		protocolCode: 'CI-2026-000001',
		title: 'Lote Sul',
		externalRef: 'SEI-1',
		description: 'Texto',
		responsible: { name: 'Fulano', document: '123', municipality: 'Vilhena' },
	} as never;

	const renderModal = (caseData = CASE) => {
		const onUpdated = vi.fn();
		const onClose = vi.fn();
		render(<EditCaseMetadataModal open caseData={caseData} onClose={onClose} onUpdated={onUpdated} />);
		return { onUpdated, onClose };
	};
	const save = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar Metadados' }));

	it('não mostra nada sem caso', () => {
		const { container } = render(<EditCaseMetadataModal open caseData={null} onClose={vi.fn()} onUpdated={vi.fn()} />);
		expect(container.textContent).toBe('');
	});

	it('exige título e fecha sem chamar a API quando nada mudou', () => {
		const { onClose } = renderModal();

		fireEvent.change(screen.getByLabelText(/Título do caso/), { target: { value: 'ab' } });
		save();
		expect(screen.getByText(/pelo menos 3 caracteres/)).toBeTruthy();

		fireEvent.change(screen.getByLabelText(/Título do caso/), { target: { value: 'Lote Sul' } });
		save();
		expect(updateCaseMetadata).not.toHaveBeenCalled();
		expect(onClose).toHaveBeenCalled();
	});

	it('envia só o que mudou e apaga campos esvaziados', async () => {
		vi.mocked(updateCaseMetadata).mockResolvedValue({ id: 'c1' } as never);
		const { onUpdated } = renderModal();

		fireEvent.change(screen.getByLabelText(/Título do caso/), { target: { value: ' Lote Norte ' } });
		fireEvent.change(screen.getByLabelText(/Referência externa/), { target: { value: ' ' } });
		fireEvent.change(screen.getByLabelText(/Descrição/), { target: { value: '' } });
		fireEvent.change(screen.getByLabelText(/Nome do responsável|Nome/), { target: { value: '' } });
		save();

		await waitFor(() => expect(onUpdated).toHaveBeenCalled());
		expect(updateCaseMetadata).toHaveBeenCalledWith('c1', { title: 'Lote Norte', externalRef: null, description: null, responsibleName: null });
	});

	it('mostra o motivo da API ou uma mensagem genérica', async () => {
		renderModal();
		fireEvent.change(screen.getByLabelText(/Título do caso/), { target: { value: 'Outro título' } });

		vi.mocked(updateCaseMetadata).mockRejectedValue(new ApiProblemError({ type: 'x', title: 'Erro', status: 422, code: 'ERR_X', detail: 'Título repetido.' } as never));
		save();
		expect(await screen.findByText('Título repetido.')).toBeTruthy();

		vi.mocked(updateCaseMetadata).mockRejectedValue(new Error('rede'));
		save();
		expect(await screen.findByText(/Não foi possível salvar os metadados/)).toBeTruthy();
	});

	it('trata responsável vazio no caso', async () => {
		vi.mocked(updateCaseMetadata).mockResolvedValue({ id: 'c1' } as never);
		renderModal({ ...CASE, responsible: { name: null, document: null, municipality: null } });

		fireEvent.change(screen.getByLabelText(/Município do responsável|Município/), { target: { value: 'Cacoal' } });
		save();

		await waitFor(() => expect(updateCaseMetadata).toHaveBeenCalledWith('c1', { responsibleMunicipality: 'Cacoal' }));
	});
});
