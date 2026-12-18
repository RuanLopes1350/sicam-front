// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SceneSearchForm } from '@/components/scenes/SceneSearchForm';
import type { SceneSearchBody } from '@/types/api';

const INITIAL: SceneSearchBody = {
	t0Window: { from: '2025-06-01', to: '2025-06-30' },
	t1Window: { from: '2026-06-01', to: '2026-06-30' },
};

const renderForm = (initialValue: SceneSearchBody = INITIAL, isSearching = false) => {
	const onSearch = vi.fn();
	render(<SceneSearchForm initialValue={initialValue} isSearching={isSearching} onSearch={onSearch} />);
	return onSearch;
};
const search = () => fireEvent.click(screen.getByRole('button', { name: /Buscar Cenas STAC/ }));
const typeInto = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(cleanup);

describe('formulário de busca de cenas', () => {
	it('usa os valores padrão e envia a busca com datas aparadas', () => {
		const onSearch = renderForm();

		search();

		expect(onSearch).toHaveBeenCalledWith({
			t0Window: { from: '2025-06-01', to: '2025-06-30' },
			t1Window: { from: '2026-06-01', to: '2026-06-30' },
			providers: ['aws_earth_search', 'inpe_bdc'],
			maxGlobalCloudPct: 40,
			limitPerWindow: 15,
		});
	});

	it('usa os valores recebidos e deixa mudar datas, nuvem e limite', () => {
		const onSearch = renderForm({ ...INITIAL, providers: ['inpe_bdc'], maxGlobalCloudPct: 10, limitPerWindow: 5 });

		typeInto(/Data inicial \(T0\)/, '2025-06-02');
		typeInto(/Data final \(T0\)/, '2025-06-20');
		typeInto(/Data inicial \(T1\)/, '2026-06-02');
		typeInto(/Data final \(T1\)/, '2026-06-20');
		typeInto(/Nuvem global/, '25');
		typeInto(/Limite por janela/, '8');
		search();

		expect(onSearch).toHaveBeenCalledWith({
			t0Window: { from: '2025-06-02', to: '2025-06-20' },
			t1Window: { from: '2026-06-02', to: '2026-06-20' },
			providers: ['inpe_bdc'],
			maxGlobalCloudPct: 25,
			limitPerWindow: 8,
		});
	});

	it('liga e desliga provedores e exige pelo menos um', () => {
		const onSearch = renderForm();
		const boxes = screen.getAllByRole('checkbox');

		fireEvent.click(boxes[0]!);
		fireEvent.click(boxes[1]!);
		search();

		expect(onSearch).not.toHaveBeenCalled();
		expect(screen.getByText('Corrija os parâmetros da busca STAC')).toBeTruthy();

		fireEvent.click(boxes[0]!);
		expect(screen.queryByText('Corrija os parâmetros da busca STAC')).toBeNull();
	});

	it('campos de número vazios viram erro de validação e somem ao corrigir', () => {
		const onSearch = renderForm();

		typeInto(/Nuvem global/, '');
		typeInto(/Limite por janela/, '');
		search();

		expect(onSearch).not.toHaveBeenCalled();
		expect(screen.getByText('Corrija os parâmetros da busca STAC')).toBeTruthy();
		typeInto(/Nuvem global/, '30');
		expect(screen.queryByText('Corrija os parâmetros da busca STAC')).toBeNull();
	});

	it('mostra a duração das janelas e avisa em vermelho quando passa do máximo', () => {
		renderForm({ t0Window: { from: '2025-01-01', to: '2025-12-31' }, t1Window: { from: '2026-06-30', to: '2026-06-01' } });

		expect(screen.getAllByText(/Duração: 365 dia/)).toHaveLength(1);
		expect(screen.getAllByText(/Intervalo máximo permitido/)).toHaveLength(1);
		expect(screen.getByText(/Duração: 365 dia/).className).toContain('text-red-600');
	});

	it('a janela T1 acima do máximo também fica em vermelho', () => {
		renderForm({ t0Window: { from: '2025-06-01', to: '2025-06-30' }, t1Window: { from: '2026-01-01', to: '2026-12-31' } });

		expect(screen.getByText(/Duração: 365 dia/).className).toContain('text-red-600');
	});

	it('desativa os campos enquanto busca', () => {
		renderForm(INITIAL, true);
		expect((screen.getByLabelText(/Data inicial \(T0\)/) as HTMLInputElement).disabled).toBe(true);
	});
});
