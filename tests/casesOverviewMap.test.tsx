// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CasesOverviewMap } from '@/components/cases/CasesOverviewMap';
import { loadMapLibreGl } from '@/lib/geo/loadMapLibre';
import { FakeMap } from './helpers/fakeMapLibre';

vi.mock('@/lib/geo/loadMapLibre', async () => {
	const { fakeMapLibre } = await import('./helpers/fakeMapLibre');
	return { loadMapLibreGl: vi.fn(async () => fakeMapLibre) };
});

const square = (lon: number) => ({
	type: 'Polygon' as const,
	coordinates: [[[lon, -12.7], [lon + 0.01, -12.7], [lon + 0.01, -12.69], [lon, -12.69], [lon, -12.7]]] as Array<Array<[number, number]>>,
});
const CASES = [
	{ id: 'a', protocolCode: 'CI-1', title: 'Lote A', aoiGeoJson: square(-60.2) },
	{ id: 'b', protocolCode: 'CI-2', title: 'Lote B', aoiGeoJson: square(-60.0) },
];

async function renderMap(props: Partial<React.ComponentProps<typeof CasesOverviewMap>> = {}) {
	const view = render(<CasesOverviewMap cases={CASES} {...props} />);
	await act(async () => {});
	return view;
}

beforeEach(() => {
	vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});
afterEach(() => {
	cleanup();
	FakeMap.reset();
	vi.unstubAllGlobals();
});

describe('mapa geral dos casos', () => {
	it('desenha as AOIs, marca a selecionada e enquadra todas', async () => {
		await renderMap({ selectedCaseId: 'a' });
		const map = FakeMap.last();

		act(() => map.fire('style.load'));
		const data = map.getSource('sicam-cases-overview-source')!.spec.data as { features: Array<{ properties: { selected: boolean } }> };
		expect(data.features.map((feature) => feature.properties.selected)).toEqual([true, false]);
		expect(map.lastBounds).toEqual([[-60.2, -12.7], [-59.99, -12.69]]);
		expect(map.controls).toHaveLength(2);
	});

	it('avisa qual caso foi clicado e muda o cursor ao passar o mouse', async () => {
		const onSelectCase = vi.fn();
		await renderMap({ onSelectCase });
		const map = FakeMap.last();

		map.fire('click', { features: [{ properties: { id: 'b' } }] }, 'sicam-cases-fill');
		map.fire('click', { features: [{ properties: { id: 42 } }] }, 'sicam-cases-fill');
		map.fire('click', {}, 'sicam-cases-fill');
		map.fire('mouseenter', undefined, 'sicam-cases-fill');
		expect(map.getCanvas().style.cursor).toBe('pointer');
		map.fire('mouseleave', undefined, 'sicam-cases-fill');
		expect(map.getCanvas().style.cursor).toBe('');

		expect(onSelectCase).toHaveBeenCalledTimes(1);
		expect(onSelectCase).toHaveBeenCalledWith('b');
	});

	it('enquadra o caso pedido e troca o mapa de fundo', async () => {
		const view = await renderMap();
		const map = FakeMap.last();

		view.rerender(<CasesOverviewMap cases={CASES} focusCaseId="b" focusTrigger={1} />);
		expect(map.lastBounds).toEqual([[-60, -12.7], [-59.99, -12.69]]);

		const before = map.lastStyle;
		const otherBasemap = screen.getAllByRole('button')[1]!;
		fireEvent.click(otherBasemap);
		expect(map.lastStyle).not.toBe(before);
	});

	it('não enquadra quando não há casos, quando o foco não existe ou quando a geometria é inválida', async () => {
		const view = await renderMap({ cases: [] });
		const map = FakeMap.last();
		const fit = vi.spyOn(map, 'fitBounds');
		expect(map.lastBounds).toBeNull();

		const brokenCase = { ...CASES[0]!, aoiGeoJson: { type: 'Polygon' as const, coordinates: [] } };
		view.rerender(<CasesOverviewMap cases={[brokenCase]} focusCaseId="a" focusTrigger={1} />);
		view.rerender(<CasesOverviewMap cases={[brokenCase]} focusCaseId="inexistente" focusTrigger={2} />);

		expect(fit).not.toHaveBeenCalled();
	});

	it('mostra aviso quando o mapa não pode ser criado e remove o mapa ao sair', async () => {
		vi.mocked(loadMapLibreGl).mockRejectedValueOnce(new Error('sem WebGL'));
		await renderMap();
		expect(screen.getByText(/WebGL indisponível/)).toBeTruthy();
		cleanup();

		await renderMap();
		const map = FakeMap.last();
		cleanup();
		expect(map.removed).toBe(true);
	});

	it('não cria mapa se o componente sair antes da biblioteca carregar', async () => {
		const view = render(<CasesOverviewMap cases={CASES} />);
		view.unmount();
		await act(async () => {});
		expect(FakeMap.instances).toHaveLength(0);
	});
});
