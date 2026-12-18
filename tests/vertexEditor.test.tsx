// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VertexEditor } from '@/components/geo/VertexEditor';
import { loadMapLibreGl } from '@/lib/geo/loadMapLibre';
import { FakeMap, FakeMarker } from './helpers/fakeMapLibre';

vi.mock('@/lib/geo/loadMapLibre', async () => {
	const { fakeMapLibre } = await import('./helpers/fakeMapLibre');
	return { loadMapLibreGl: vi.fn(async () => fakeMapLibre) };
});

const SQUARE = {
	type: 'Polygon' as const,
	coordinates: [
		[
			[-63.9, -8.76],
			[-63.899, -8.76],
			[-63.899, -8.759],
			[-63.9, -8.759],
			[-63.9, -8.76],
		],
	],
};

async function renderEditor(props: Partial<Parameters<typeof VertexEditor>[0]> = {}) {
	const onSave = vi.fn();
	const onCancel = vi.fn();
	const view = render(<VertexEditor title="Ajuste" polygon={SQUARE} onSave={onSave} onCancel={onCancel} {...props} />);
	await act(async () => {});
	act(() => FakeMap.last()?.fire('load'));
	return { onSave, onCancel, view };
}

const button = (name: string | RegExp) => screen.getByRole('button', { name }) as HTMLButtonElement;

afterEach(() => {
	cleanup();
	FakeMap.reset();
});

describe('editor de vértices', () => {
	it('desenha um ponto por vértice e um por aresta', async () => {
		await renderEditor();
		expect(FakeMarker.active()).toHaveLength(8);
		expect(screen.getByText('4 vértices')).toBeTruthy();
		expect(button('Salvar ajuste').disabled).toBe(true);
	});

	it('arrastar move o vértice; salvar devolve o anel fechado; desfazer volta', async () => {
		const { onSave } = await renderEditor();

		act(() => FakeMarker.active()[0]!.dragTo([-63.9005, -8.7605]));
		fireEvent.click(button('Salvar ajuste'));
		expect(onSave.mock.calls[0]![0].coordinates[0][0]).toEqual([-63.9005, -8.7605]);
		expect(onSave.mock.calls[0]![0].coordinates[0]).toHaveLength(5);

		fireEvent.click(button('Desfazer'));
		expect(button('Salvar ajuste').disabled).toBe(true);
		expect(FakeMarker.active()[0]!.getLngLat()).toEqual({ lng: -63.9, lat: -8.76 });
	});

	it('insere pelo ponto do meio e apaga o vértice selecionado', async () => {
		await renderEditor();
		expect(button('Apagar vértice').disabled).toBe(true);

		fireEvent.click(screen.getByLabelText('Inserir vértice depois do 1'));
		expect(screen.getByText('5 vértices')).toBeTruthy();

		fireEvent.click(screen.getByLabelText('Vértice 1'));
		fireEvent.click(button('Apagar vértice'));
		expect(screen.getByText('4 vértices')).toBeTruthy();
	});

	it('simplifica o contorno e permite cancelar', async () => {
		const { onCancel } = await renderEditor();

		fireEvent.click(button('Simplificar contorno'));
		expect(screen.getByText('4 vértices')).toBeTruthy();

		fireEvent.click(button('Cancelar'));
		expect(onCancel).toHaveBeenCalledOnce();
	});

	it('mostra o contorno original e oferece voltar a ele', async () => {
		const onRestoreOriginal = vi.fn();
		await renderEditor({ originalPolygon: SQUARE, onRestoreOriginal });

		const data = FakeMap.last().getSource('sicam-vertex-editor')!.spec.data as { features: unknown[] };
		expect(data.features).toHaveLength(2);
		fireEvent.click(button('Voltar ao original'));
		expect(onRestoreOriginal).toHaveBeenCalledOnce();
	});

	it('acima de 500 vértices avisa e não deixa salvar; muitos vértices escondem os pontos do meio', async () => {
		const ring = Array.from({ length: 501 }, (_, i) => {
			const angle = (i / 501) * Math.PI * 2;
			return [-63.9 + Math.cos(angle) * 0.01, -8.76 + Math.sin(angle) * 0.01];
		});
		await renderEditor({ polygon: { type: 'Polygon', coordinates: [[...ring, ring[0]!]] } });

		expect(screen.getByRole('alert').textContent).toContain('500');
		expect(FakeMarker.active()).toHaveLength(501);
	});

	it('ignora desfazer sem histórico e apagar sem seleção', async () => {
		await renderEditor();
		// Botões desabilitados não disparam; o estado continua o mesmo
		fireEvent.click(button('Desfazer'));
		fireEvent.click(button('Apagar vértice'));
		expect(screen.getByText('4 vértices')).toBeTruthy();
	});

	it('avisa quando o mapa não pode ser criado', async () => {
		vi.mocked(loadMapLibreGl).mockRejectedValueOnce(new Error('sem WebGL'));
		render(<VertexEditor title="Ajuste" polygon={SQUARE} onSave={() => {}} onCancel={() => {}} />);
		await act(async () => {});
		expect(screen.getByRole('alert').textContent).toContain('Mapa indisponível');
	});

	it('não cria o mapa se for fechado antes de carregar', async () => {
		const view = render(<VertexEditor title="Ajuste" polygon={SQUARE} onSave={() => {}} onCancel={() => {}} />);
		view.unmount();
		await act(async () => {});
		expect(FakeMap.instances).toHaveLength(0);
	});

	it('fechado antes de uma falha de carregamento, não tenta avisar', async () => {
		vi.mocked(loadMapLibreGl).mockRejectedValueOnce(new Error('sem WebGL'));
		const view = render(<VertexEditor title="Ajuste" polygon={SQUARE} onSave={() => {}} onCancel={() => {}} />);
		view.unmount();
		await act(async () => {});
		expect(screen.queryByRole('alert')).toBeNull();
	});
});
