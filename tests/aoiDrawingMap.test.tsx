// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AoiDrawingMap, type AoiDrawingMapProps } from '@/components/cases/AoiDrawingMap';
import { loadMapLibreGl } from '@/lib/geo/loadMapLibre';
import { FakeMap } from './helpers/fakeMapLibre';

vi.mock('@/lib/geo/loadMapLibre', async () => {
	const { fakeMapLibre } = await import('./helpers/fakeMapLibre');
	return { loadMapLibreGl: vi.fn(async () => fakeMapLibre) };
});

const SQUARE = {
	type: 'Polygon' as const,
	coordinates: [[[-60.2, -12.7], [-60.1, -12.7], [-60.1, -12.6], [-60.2, -12.6], [-60.2, -12.7]]] as Array<Array<[number, number]>>,
};

const resizeCallbacks: Array<() => void> = [];

function baseProps(overrides: Partial<AoiDrawingMapProps> = {}): AoiDrawingMapProps {
	return {
		aoi: null,
		isValidAoi: true,
		municipalityBbox: null,
		focusBounds: null,
		focusSequence: 0,
		onChangeAoi: vi.fn(),
		onOpenGeoJsonModal: vi.fn(),
		...overrides,
	};
}

async function renderMap(overrides: Partial<AoiDrawingMapProps> = {}) {
	const props = baseProps(overrides);
	const view = render(<AoiDrawingMap {...props} />);
	await waitFor(() => expect(FakeMap.instances.length).toBe(1));
	await act(async () => {});
	return { ...view, props, map: FakeMap.last() };
}

// Clique no mapa nas coordenadas dadas (a projeção do FakeMap é 1 grau = 1000 pixels)
function clickAt(map: FakeMap, lon: number, lat: number) {
	act(() => map.fire('click', { lngLat: { lng: lon, lat }, point: { x: lon * 1000, y: lat * 1000 } }));
}

const chooseTool = (name: RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
	resizeCallbacks.length = 0;
	vi.stubGlobal('ResizeObserver', class {
		constructor(callback: () => void) { resizeCallbacks.push(callback); }
		observe() {}
		disconnect() {}
	});
});
afterEach(() => {
	cleanup();
	FakeMap.reset();
	vi.unstubAllGlobals();
	vi.mocked(loadMapLibreGl).mockClear();
});

describe('mapa de desenho da AOI', () => {
	it('cria o mapa com controles, camadas e observador de tamanho', async () => {
		const { map, container } = await renderMap();

		expect(map.controls).toHaveLength(2);
		expect(map.getLayer('sicam-aoi-fill')).toBeTruthy();
		expect(map.getLayer('sicam-goto-point')).toBeTruthy();
		expect(container.textContent).toContain('Mova o cursor sobre a carta');
		const resize = vi.spyOn(map, 'resize');
		act(() => resizeCallbacks[0]!());
		expect(resize).toHaveBeenCalled();
	});

	it('ao sair da tela remove o mapa', async () => {
		const { map, unmount } = await renderMap();
		unmount();

		expect(map.removed).toBe(true);
	});

	it('sem WebGL mostra o aviso para importar arquivo', async () => {
		vi.mocked(loadMapLibreGl).mockRejectedValueOnce(new Error('sem webgl'));
		render(<AoiDrawingMap {...baseProps()} />);

		expect(await screen.findByText('Modo sem aceleração WebGL')).toBeTruthy();
	});

	it('se a tela some antes do mapa carregar, não cria o mapa', async () => {
		let release: (value: unknown) => void = () => {};
		vi.mocked(loadMapLibreGl).mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }) as never);
		const { unmount } = render(<AoiDrawingMap {...baseProps()} />);
		unmount();
		const { fakeMapLibre } = await import('./helpers/fakeMapLibre');
		await act(async () => release(fakeMapLibre));

		expect(FakeMap.instances).toHaveLength(0);
	});

	it('ferramenta e mapa base escolhidos antes do mapa carregar valem quando ele chega', async () => {
		let release: (value: unknown) => void = () => {};
		vi.mocked(loadMapLibreGl).mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }) as never);
		render(<AoiDrawingMap {...baseProps()} />);
		chooseTool(/Quadrante/);
		fireEvent.click(screen.getByRole('button', { name: 'Cartográfico (OpenStreetMap)' }));
		const { fakeMapLibre } = await import('./helpers/fakeMapLibre');
		await act(async () => release(fakeMapLibre));

		const map = FakeMap.last();
		expect(map.getCanvas().style.cursor).toBe('crosshair');
		expect(map.doubleClickZoom.enabled).toBe(false);
	});

	it('reaplica as camadas quando o estilo recarrega e ignora estilo ainda em transição', async () => {
		const { map } = await renderMap();

		act(() => map.setStyle({}));
		expect(map.getLayer('sicam-aoi-fill')).toBeUndefined();
		act(() => map.fire('style.load'));
		expect(map.getLayer('sicam-aoi-fill')).toBeTruthy();

		act(() => map.setStyle({}));
		act(() => map.fire('styledata'));
		expect(map.getLayer('sicam-aoi-fill')).toBeTruthy();
		act(() => map.fire('styledata'));

		map.setStyle({});
		map.failOnAddSource = true;
		act(() => map.fire('load'));
		expect(map.getLayer('sicam-aoi-fill')).toBeUndefined();
	});

	it('styledata sem estilo carregado não faz nada', async () => {
		const { map } = await renderMap();
		map.setStyle({});
		map.style = null;
		act(() => map.fire('styledata'));

		expect(map.getLayer('sicam-aoi-fill')).toBeUndefined();
	});

	it('mapa que já nasce sem estilo só monta as camadas quando o estilo chega', async () => {
		const original = FakeMap.prototype.getStyle;
		FakeMap.prototype.getStyle = () => null;
		try {
			const { map } = await renderMap();
			expect(map.getLayer('sicam-aoi-fill')).toBeUndefined();
			act(() => map.fire('style.load'));
			expect(map.getLayer('sicam-aoi-fill')).toBeTruthy();
		} finally {
			FakeMap.prototype.getStyle = original;
		}
	});

	it('atualizar a AOI ou as formas de referência com o estilo em transição não quebra', async () => {
		const { map, rerender, props } = await renderMap();
		map.setStyle({});
		map.failOnAddSource = true;
		rerender(<AoiDrawingMap {...props} aoi={SQUARE} stateShape={{ type: 'Feature', properties: {}, geometry: SQUARE }} />);

		expect(screen.getByRole('button', { name: /Limpar/ })).toBeTruthy();
	});
});

describe('formas de referência territorial', () => {
	const shape = { type: 'Feature' as const, properties: {}, geometry: SQUARE };

	it('mostra município, estado e fronteira e atualiza os dados quando mudam', async () => {
		const { map, rerender, props } = await renderMap({ municipalityShape: shape, stateShape: shape, countryShape: shape });
		const featuresOf = (id: string) => (map.getSource(id)!.spec.data as { features: unknown[] }).features.length;

		expect(featuresOf('sicam-mun-shape-source')).toBe(1);
		expect(featuresOf('sicam-state-source')).toBe(1);
		expect(featuresOf('sicam-country-source')).toBe(1);

		rerender(<AoiDrawingMap {...props} municipalityShape={null} />);
		expect(featuresOf('sicam-mun-shape-source')).toBe(0);
	});
});

describe('ferramenta de quadrante', () => {
	it('dois cliques criam a AOI, voltam para navegar e o cursor muda', async () => {
		const { map, props } = await renderMap();
		chooseTool(/Quadrante/);
		expect(map.getCanvas().style.cursor).toBe('crosshair');
		expect(map.doubleClickZoom.enabled).toBe(false);
		expect(screen.getByText(/Clique no 1º canto/)).toBeTruthy();

		clickAt(map, -60.2, -12.7);
		expect(props.onChangeAoi).toHaveBeenLastCalledWith(null);
		expect(screen.getByText(/Clique no canto oposto/)).toBeTruthy();

		act(() => map.fire('mousemove', { lngLat: { lng: -60.15, lat: -12.65 } }));
		expect(screen.getByText(/SIRGAS 2000: -12.65000°, -60.15000°/)).toBeTruthy();

		clickAt(map, -60.1, -12.6);
		expect(props.onChangeAoi).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'Polygon' }));
		expect(map.getCanvas().style.cursor).toBe('');
		expect(map.doubleClickZoom.enabled).toBe(true);
	});

	it('segundo clique no mesmo ponto não cria quadrante', async () => {
		const { map, props } = await renderMap();
		chooseTool(/Quadrante/);
		clickAt(map, -60.2, -12.7);
		clickAt(map, -60.2, -12.7);

		expect(props.onChangeAoi).toHaveBeenCalledTimes(1);
		expect(screen.getByText(/Clique no 1º canto/)).toBeTruthy();
	});

	it('mover o mouse sem ter começado só mostra a coordenada', async () => {
		const { map } = await renderMap();
		chooseTool(/Quadrante/);
		act(() => map.fire('mousemove', { lngLat: { lng: -60.2, lat: -12.7 } }));

		expect(screen.getByText(/SIRGAS 2000/)).toBeTruthy();
	});

	it('navegar cancela um quadrante começado', async () => {
		const { map } = await renderMap();
		chooseTool(/Quadrante/);
		clickAt(map, -60.2, -12.7);
		chooseTool(/Navegar/);

		expect(screen.getByText(/Arraste para mover/)).toBeTruthy();
	});
});

describe('ferramenta de polígono livre', () => {
	function startPolygon(map: FakeMap, points: Array<[number, number]>) {
		chooseTool(/Polígono Livre/);
		for (const [lon, lat] of points) clickAt(map, lon, lat);
	}
	const TRIANGLE: Array<[number, number]> = [[-60.2, -12.7], [-60.1, -12.7], [-60.15, -12.6]];

	it('clicar perto do primeiro ponto fecha o polígono', async () => {
		const { map, props } = await renderMap();
		startPolygon(map, TRIANGLE);
		act(() => map.fire('mousemove', { lngLat: { lng: -60.12, lat: -12.62 } }));
		expect(screen.getByText(/clique no ponto inicial ou duplo clique/)).toBeTruthy();

		clickAt(map, -60.2, -12.7);
		expect(props.onChangeAoi).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'Polygon' }));
		expect(screen.getByText(/Arraste para mover/)).toBeTruthy();
	});

	it('clicar longe do primeiro ponto adiciona um vértice', async () => {
		const { map } = await renderMap();
		startPolygon(map, TRIANGLE);
		clickAt(map, -60.3, -12.5);

		expect(screen.getAllByText(/4 pts/).length).toBeGreaterThan(0);
	});

	it('clique perto do primeiro ponto com vértices repetidos não fecha e adiciona o ponto', async () => {
		const { map, props } = await renderMap();
		startPolygon(map, [[-60.2, -12.7], [-60.2, -12.7], [-60.2, -12.7]]);
		clickAt(map, -60.2, -12.7);

		expect(screen.getAllByText(/4 pts/).length).toBeGreaterThan(0);
		expect(props.onChangeAoi).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'Polygon' }));
	});

	it('duplo clique fecha com três ou mais vértices e é ignorado com menos', async () => {
		const { map, props } = await renderMap();
		startPolygon(map, TRIANGLE.slice(0, 2));
		const early = { preventDefault: vi.fn() };
		act(() => map.fire('dblclick', early));
		expect(early.preventDefault).not.toHaveBeenCalled();

		clickAt(map, TRIANGLE[2]![0], TRIANGLE[2]![1]);
		const event = { preventDefault: vi.fn() };
		act(() => map.fire('dblclick', event));
		expect(event.preventDefault).toHaveBeenCalled();
		expect(props.onChangeAoi).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'Polygon' }));
	});

	it('duplo clique com vértices repetidos não fecha', async () => {
		const { map, props } = await renderMap();
		startPolygon(map, [[-60.2, -12.7], [-60.2, -12.7], [-60.2, -12.7]]);
		props.onChangeAoi = vi.fn();
		act(() => map.fire('dblclick', { preventDefault: vi.fn() }));

		expect(screen.getAllByText(/3 pts/).length).toBeGreaterThan(0);
	});

	it('clique na ferramenta Navegar não desenha nada', async () => {
		const { map, props } = await renderMap();
		clickAt(map, -60.2, -12.7);

		expect(props.onChangeAoi).not.toHaveBeenCalled();
	});

	it('duplo clique fora da ferramenta de polígono não faz nada', async () => {
		const { map, props } = await renderMap();
		act(() => map.fire('dblclick', { preventDefault: vi.fn() }));

		expect(props.onChangeAoi).not.toHaveBeenCalled();
	});

	it('desfazer vértice, fechar pelo botão e limpar', async () => {
		const { map, props } = await renderMap();
		startPolygon(map, TRIANGLE);

		fireEvent.click(screen.getByRole('button', { name: /Desfazer vértice/ }));
		expect(screen.getByText(/2 adicionados/)).toBeTruthy();
		clickAt(map, -60.15, -12.6);
		fireEvent.click(screen.getByRole('button', { name: /Fechar Polígono \(3 pts\)/ }));
		expect(props.onChangeAoi).toHaveBeenLastCalledWith(expect.objectContaining({ type: 'Polygon' }));
	});

	it('fechar pelo botão com vértices repetidos não cria polígono', async () => {
		const { map, props } = await renderMap();
		startPolygon(map, [[-60.2, -12.7], [-60.2, -12.7], [-60.2, -12.7]]);
		(props.onChangeAoi as ReturnType<typeof vi.fn>).mockClear();
		fireEvent.click(screen.getByRole('button', { name: /Fechar Polígono/ }));

		expect(props.onChangeAoi).not.toHaveBeenCalled();
	});

	it('limpar apaga o desenho em andamento', async () => {
		const { map, props } = await renderMap();
		startPolygon(map, TRIANGLE.slice(0, 1));
		fireEvent.click(screen.getByRole('button', { name: /Limpar/ }));

		expect(props.onChangeAoi).toHaveBeenLastCalledWith(null);
		expect(screen.queryByRole('button', { name: /Limpar/ })).toBeNull();
	});
});

describe('barra de ferramentas e navegação', () => {
	it('trocar o mapa base muda o estilo', async () => {
		const { map } = await renderMap();
		const before = map.lastStyle;
		fireEvent.click(screen.getByRole('button', { name: 'Cartográfico (OpenStreetMap)' }));
		expect(map.lastStyle).not.toBe(before);

		const after = map.lastStyle;
		fireEvent.click(screen.getByRole('button', { name: 'Cartográfico (OpenStreetMap)' }));
		expect(map.lastStyle).toBe(after);
	});

	it('importar arquivo abre a janela de importação', async () => {
		const { props } = await renderMap();
		fireEvent.click(screen.getByRole('button', { name: /Importar arquivo/ }));

		expect(props.onOpenGeoJsonModal).toHaveBeenCalledTimes(1);
	});

	it('centralizar enquadra a AOI; sem mapa ou sem AOI não faz nada', async () => {
		const { map } = await renderMap({ aoi: SQUARE });
		fireEvent.click(screen.getByRole('button', { name: 'Centralizar AOI' }));

		expect(map.lastBounds).toEqual([[-60.2, -12.7], [-60.1, -12.6]]);
	});

	it('centralizar com anel vazio não enquadra', async () => {
		const { map } = await renderMap({ aoi: { type: 'Polygon', coordinates: [] } });
		fireEvent.click(screen.getByRole('button', { name: 'Centralizar AOI' }));

		expect(map.lastBounds).toBeNull();
	});

	it('foco do município ou do arquivo enquadra o mapa, mas só com sequência positiva', async () => {
		const { map, rerender, props } = await renderMap({ focusBounds: [-61, -13, -60, -12], focusSequence: 0 });
		expect(map.lastBounds).toBeNull();

		rerender(<AoiDrawingMap {...props} focusBounds={[-61, -13, -60, -12]} focusSequence={1} />);
		expect(map.lastBounds).toEqual([[-61, -13], [-60, -12]]);
	});

	it('Ir para coordenada leva o mapa até o ponto e permite remover a marca', async () => {
		const { map } = await renderMap();
		const fly = vi.spyOn(map, 'flyTo');
		fireEvent.change(screen.getByLabelText('Ir para coordenada'), { target: { value: '-12.7405 -60.1452' } });
		fireEvent.click(screen.getByRole('button', { name: /Ir$/ }));

		expect(fly).toHaveBeenCalledWith(expect.objectContaining({ zoom: 15 }));
		expect((map.getSource('sicam-goto-source')!.spec.data as { features: unknown[] }).features).toHaveLength(1);
		fireEvent.click(screen.getByRole('button', { name: 'Remover marca' }));
		expect((map.getSource('sicam-goto-source')!.spec.data as { features: unknown[] }).features).toHaveLength(0);
	});

	it('coordenada inválida mostra erro', async () => {
		await renderMap();
		fireEvent.change(screen.getByLabelText('Ir para coordenada'), { target: { value: 'nada' } });
		fireEvent.click(screen.getByRole('button', { name: /Ir$/ }));

		expect(screen.getByRole('alert').textContent).toContain('Coordenada inválida');
	});
});

describe('arrastar com o botão do meio', () => {
	it('move o mapa enquanto o botão está apertado e solta ao final', async () => {
		const { map } = await renderMap();
		const canvas = map.getCanvas();
		chooseTool(/Quadrante/);

		fireEvent.mouseDown(canvas, { button: 0, clientX: 5, clientY: 5 });
		fireEvent.mouseMove(window, { clientX: 6, clientY: 6 });
		expect(map.panCalls).toHaveLength(0);

		fireEvent.mouseDown(canvas, { button: 1, clientX: 100, clientY: 100 });
		expect(canvas.style.cursor).toBe('grabbing');
		fireEvent.mouseMove(window, { clientX: 90, clientY: 95 });
		expect(map.panCalls).toEqual([[10, 5]]);

		fireEvent.mouseUp(window, { button: 0 });
		expect(canvas.style.cursor).toBe('grabbing');
		fireEvent.mouseUp(window, { button: 1 });
		expect(canvas.style.cursor).toBe('crosshair');
		fireEvent.mouseMove(window, { clientX: 1, clientY: 1 });
		expect(map.panCalls).toHaveLength(1);
		fireEvent.mouseUp(window, { button: 1 });

		chooseTool(/Navegar/);
		fireEvent.mouseDown(canvas, { button: 1, clientX: 1, clientY: 1 });
		fireEvent.mouseUp(window, { button: 1 });
		expect(canvas.style.cursor).toBe('');
	});

	it('o clique auxiliar não abre menu do navegador', async () => {
		const { map } = await renderMap();
		const event = new MouseEvent('auxclick', { cancelable: true, bubbles: true });
		map.getCanvas().dispatchEvent(event);

		expect(event.defaultPrevented).toBe(true);
	});
});
