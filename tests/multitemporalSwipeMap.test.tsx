// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MultitemporalSwipeMap, type MultitemporalSwipeMapProps } from '@/components/runs/MultitemporalSwipeMap';
import { loadMapLibreGl } from '@/lib/geo/loadMapLibre';
import { FakeMap } from './helpers/fakeMapLibre';

vi.mock('@/lib/geo/loadMapLibre', async () => {
	const { fakeMapLibre } = await import('./helpers/fakeMapLibre');
	return { loadMapLibreGl: vi.fn(async () => fakeMapLibre) };
});

const AOI = {
	type: 'Polygon' as const,
	coordinates: [[[-60.2, -12.7], [-60.1, -12.7], [-60.1, -12.6], [-60.2, -12.6], [-60.2, -12.7]]] as Array<Array<[number, number]>>,
};
const BOUNDS: [number, number, number, number] = [-60.25, -12.75, -60.05, -12.55];
const raster = (name: string) => ({ objectUrl: `blob:${name}`, bounds4674: BOUNDS });
const RASTERS = {
	t0_rgb: raster('t0rgb'),
	t1_rgb: raster('t1rgb'),
	t0_false_color: raster('t0fc'),
	t1_false_color: raster('t1fc'),
	delta_ndvi_mask: raster('mask'),
};
const vintage = (releaseNum: number, effectiveDate: string, resolutionM: number | null = 0.3) => ({
	releaseNum,
	effectiveDate,
	resolutionM,
	maxZoom: 19,
	tileUrlTemplate: `https://tiles.test/${releaseNum}/{z}/{x}/{y}`,
});
// A lista vem da mais nova para a mais antiga. Quem escolhe o lado é o servidor (ou quem revisa): a tela não adivinha.
const VINTAGES = [vintage(30, '2025-06-01'), vintage(20, '2024-06-01', null), vintage(10, '2020-06-01')] as never[];
const feature = (id: string) => ({ type: 'Feature', id, geometry: AOI, properties: { id, featureClass: 'deforestation', reviewStatus: 'auto_detected' } }) as never;

function baseProps(overrides: Partial<MultitemporalSwipeMapProps> = {}): MultitemporalSwipeMapProps {
	return {
		aoiGeoJson: AOI,
		t0AcquiredAt: '2020-06-10T12:00:00.000Z',
		t1AcquiredAt: '2025-06-10T12:00:00.000Z',
		rasters: RASTERS,
		isLoadingRasters: false,
		waybackVintages: VINTAGES,
		selectedT0ReleaseNum: 10,
		selectedT1ReleaseNum: 30,
		features: [feature('f1'), feature('f2')],
		selectedFeatureId: null,
		focusTargetBounds: null,
		focusSequence: 0,
		onSelectFeature: vi.fn(),
		onSelectT0Release: vi.fn(),
		onSelectT1Release: vi.fn(),
		...overrides,
	};
}

async function renderSwipe(overrides: Partial<MultitemporalSwipeMapProps> = {}) {
	const props = baseProps(overrides);
	const view = render(<MultitemporalSwipeMap {...props} />);
	await waitFor(() => expect(FakeMap.instances.length).toBe(2));
	await act(async () => {});
	// O mapa da data T1 é criado primeiro; o da T0 (recortado pela cortina) depois
	const [mapT1, mapT0] = FakeMap.instances as [FakeMap, FakeMap];
	return { ...view, props, mapT0, mapT1 };
}

const modeButton = (name: RegExp) => screen.getByRole('button', { name });
const visibility = (map: FakeMap, layerId: string) => (map.getLayer(layerId)?.layout as { visibility?: string } | undefined)?.visibility;

const resizeCallbacks: Array<() => void> = [];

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

describe('mesa de inspeção: criação e camadas', () => {
	it('cria os dois mapas, controles só no T1, AOI, feições e safras Wayback em cada lado', async () => {
		const { mapT0, mapT1 } = await renderSwipe();

		expect(mapT1.controls).toHaveLength(2);
		expect(mapT0.controls).toHaveLength(0);
		for (const map of [mapT0, mapT1]) {
			expect(map.getLayer('sicam-case-aoi-fill')).toBeTruthy();
			expect(map.getLayer('sicam-detected-features-fill')).toBeTruthy();
			expect(map.getLayer('sicam-wayback-hires-layer')).toBeTruthy();
		}
		expect(mapT0.getSource('sicam-wayback-hires')!.spec.tiles).toEqual(['https://tiles.test/10/{z}/{x}/{y}']);
		expect(mapT1.getSource('sicam-wayback-hires')!.spec.tiles).toEqual(['https://tiles.test/30/{z}/{x}/{y}']);
	});

	it('marca a feição selecionada nos dados do mapa', async () => {
		const { mapT1, rerender, props } = await renderSwipe();
		rerender(<MultitemporalSwipeMap {...props} selectedFeatureId="f2" />);

		const data = mapT1.getSource('sicam-detected-features')!.spec.data as { features: Array<{ properties: { selected: boolean } }> };
		expect(data.features.map((item) => item.properties.selected)).toEqual([false, true]);
	});

	it('quando o palco muda de tamanho os dois mapas são redimensionados', async () => {
		const { mapT0, mapT1 } = await renderSwipe();
		const resizeT0 = vi.spyOn(mapT0, 'resize');
		const resizeT1 = vi.spyOn(mapT1, 'resize');
		act(() => resizeCallbacks[0]!());

		expect(resizeT0).toHaveBeenCalled();
		expect(resizeT1).toHaveBeenCalled();
	});

	it('modo escolhido antes de o mapa carregar vale no primeiro enquadramento', async () => {
		let release: (value: unknown) => void = () => {};
		vi.mocked(loadMapLibreGl).mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }) as never);
		render(<MultitemporalSwipeMap {...baseProps()} />);
		fireEvent.click(modeButton(/Cor natural/));
		const { fakeMapLibre } = await import('./helpers/fakeMapLibre');
		await act(async () => release(fakeMapLibre));

		expect((FakeMap.last().lastFitOptions as { maxZoom: number }).maxZoom).toBe(14.2);
	});

	it('ao sair da tela remove os dois mapas', async () => {
		const { mapT0, mapT1, unmount } = await renderSwipe();
		unmount();

		expect(mapT0.removed).toBe(true);
		expect(mapT1.removed).toBe(true);
	});

	it('sem WebGL mostra o aviso', async () => {
		vi.mocked(loadMapLibreGl).mockRejectedValueOnce(new Error('sem webgl'));
		render(<MultitemporalSwipeMap {...baseProps()} />);

		expect(await screen.findByText('Visualizador WebGL indisponível neste dispositivo')).toBeTruthy();
	});

	it('se a tela some antes de o mapa carregar, nada é criado', async () => {
		let release: (value: unknown) => void = () => {};
		vi.mocked(loadMapLibreGl).mockImplementationOnce(() => new Promise((resolve) => { release = resolve; }) as never);
		const { unmount } = render(<MultitemporalSwipeMap {...baseProps()} />);
		unmount();
		const { fakeMapLibre } = await import('./helpers/fakeMapLibre');
		await act(async () => release(fakeMapLibre));

		expect(FakeMap.instances).toHaveLength(0);
	});

	it('mostra a espera dos rasters', async () => {
		await renderSwipe({ isLoadingRasters: true });

		expect(screen.getByText(/Carregando composições PNG/)).toBeTruthy();
	});

	it('estilo em transição ou sem estilo não derruba a mesa', async () => {
		const { mapT0, mapT1, rerender, props } = await renderSwipe();
		mapT0.setStyle({});
		mapT1.setStyle({});
		mapT0.failOnAddSource = true;
		mapT1.style = null;
		rerender(<MultitemporalSwipeMap {...props} showMaskPlaceholder={undefined as never} />);

		expect(screen.getByRole('button', { name: 'Satélite' })).toBeTruthy();
	});

	it('eventos de estilo reaplicam as camadas depois de trocar o mapa base', async () => {
		const { mapT0, mapT1 } = await renderSwipe();
		fireEvent.click(screen.getByRole('button', { name: 'Mapa' }));
		expect(mapT1.getLayer('sicam-case-aoi-fill')).toBeUndefined();

		act(() => { mapT0.fire('style.load'); mapT1.fire('styledata'); mapT1.fire('load'); });
		expect(mapT0.getLayer('sicam-case-aoi-fill')).toBeTruthy();
		expect(mapT1.getLayer('sicam-case-aoi-fill')).toBeTruthy();

		fireEvent.click(screen.getByRole('button', { name: 'Mapa' }));
	});
});

describe('mesa de inspeção: modos de imagem', () => {
	it('RGB mostra as composições Sentinel e esconde as safras Wayback', async () => {
		const { mapT0, mapT1 } = await renderSwipe();
		fireEvent.click(modeButton(/Cor natural/));

		expect(mapT0.getSource('sicam-scene-raster')!.spec.url).toBe('blob:t0rgb');
		expect(mapT1.getSource('sicam-scene-raster')!.spec.url).toBe('blob:t1rgb');
		expect(visibility(mapT0, 'sicam-wayback-hires-layer')).toBe('none');
		expect(visibility(mapT1, 'sicam-scene-raster-layer')).toBe('visible');
	});

	it('falsa-cor troca os arquivos e atualiza a imagem já existente', async () => {
		const { mapT0, mapT1 } = await renderSwipe();
		fireEvent.click(modeButton(/Cor natural/));
		fireEvent.click(modeButton(/Infravermelho/));

		expect(mapT0.getSource('sicam-scene-raster')!.spec.url).toBe('blob:t0fc');
		expect(mapT1.getSource('sicam-scene-raster')!.spec.url).toBe('blob:t1fc');
	});

	it('imagem ausente esconde a camada que já existia', async () => {
		const { mapT0, rerender, props } = await renderSwipe();
		fireEvent.click(modeButton(/Cor natural/));
		rerender(<MultitemporalSwipeMap {...props} rasters={{}} />);

		expect(visibility(mapT0, 'sicam-scene-raster-layer')).toBe('none');
	});

	it('voltar para alta resolução esconde a imagem e mostra a safra de novo', async () => {
		const { mapT1 } = await renderSwipe();
		fireEvent.click(modeButton(/Cor natural/));
		fireEvent.click(modeButton(/Alta resolução/));

		expect(visibility(mapT1, 'sicam-wayback-hires-layer')).toBe('visible');
	});

	it('amostragem: super-resolução ou pixel nativo e rótulos do selo', async () => {
		const { mapT1 } = await renderSwipe();
		expect(screen.queryByRole('group', { name: /Modo de exibição do pixel/ })).toBeNull();
		fireEvent.click(modeButton(/Cor natural/));

		expect(screen.getByText(/Super-resolução 4×/)).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Pixel 10 m' }));
		expect(screen.getByText(/\(Pixel Nativo\)/)).toBeTruthy();
		expect((mapT1.getLayer('sicam-scene-raster-layer')!.paint as Record<string, unknown>)['raster-resampling']).toBe('nearest');
		fireEvent.click(screen.getByRole('button', { name: 'Suavizado' }));
		expect((mapT1.getLayer('sicam-scene-raster-layer')!.paint as Record<string, unknown>)['raster-resampling']).toBe('linear');
	});

	it('máscara de mudanças aparece só no lado T1, com legenda e opacidade', async () => {
		const { mapT0, mapT1 } = await renderSwipe();
		fireEvent.click(modeButton(/Cor natural/));
		fireEvent.click(screen.getByLabelText(/Mudanças/));

		expect(screen.getByText(/Cores no lado direito/)).toBeTruthy();
		expect(visibility(mapT1, 'sicam-delta-mask-layer')).toBe('visible');
		expect(mapT0.getLayer('sicam-delta-mask-layer')).toBeUndefined();
		fireEvent.change(screen.getByLabelText('Opacidade da máscara Delta NDVI'), { target: { value: '80' } });
		expect(screen.getByText('80%')).toBeTruthy();
		expect((mapT1.getLayer('sicam-delta-mask-layer')!.paint as Record<string, unknown>)['raster-opacity']).toBe(0.8);
	});

	it('AOI e polígonos podem ser escondidos', async () => {
		const { mapT1 } = await renderSwipe();
		fireEvent.click(screen.getByLabelText('Limite da área'));
		fireEvent.click(screen.getByLabelText('Polígonos'));

		expect(visibility(mapT1, 'sicam-case-aoi-fill')).toBe('none');
		expect(visibility(mapT1, 'sicam-detected-features-fill')).toBe('none');
		expect(visibility(mapT1, 'sicam-detected-features-line')).toBe('none');
	});
});

describe('mesa de inspeção: safras Wayback', () => {
	it('escolher safra T0 e T1 avisa a tela', async () => {
		const { props } = await renderSwipe();
		fireEvent.change(screen.getByLabelText('Selecionar safra histórica T0'), { target: { value: '20' } });
		fireEvent.change(screen.getByLabelText('Selecionar safra histórica T1'), { target: { value: '10' } });

		expect(props.onSelectT0Release).toHaveBeenCalledWith(20);
		expect(props.onSelectT1Release).toHaveBeenCalledWith(10);
		expect(screen.getAllByText(/0,30 m/, { selector: 'option' }).length).toBeGreaterThan(0);
	});

	it('trocar a safra escolhida recria a fonte do mapa; manter a mesma só mostra a camada', async () => {
		const { mapT1, rerender, props } = await renderSwipe();
		rerender(<MultitemporalSwipeMap {...props} selectedT1ReleaseNum={20} />);
		expect(mapT1.getSource('sicam-wayback-hires')!.spec.tiles).toEqual(['https://tiles.test/20/{z}/{x}/{y}']);

		rerender(<MultitemporalSwipeMap {...props} selectedT1ReleaseNum={20} />);
		expect(mapT1.getLayer('sicam-wayback-hires-layer')).toBeTruthy();
	});

	it('safra sem a camada criada ainda não quebra ao reaparecer', async () => {
		const { mapT1, rerender, props } = await renderSwipe();
		mapT1.removeLayer('sicam-wayback-hires-layer');
		rerender(<MultitemporalSwipeMap {...props} />);

		expect(mapT1.getLayer('sicam-wayback-hires-layer')).toBeUndefined();
	});

	it('sem safras mostra a espera da consulta ou nada', async () => {
		const { unmount } = await renderSwipe({ waybackVintages: [], isLoadingWayback: true });
		expect(screen.getByText(/Consultando safras históricas/)).toBeTruthy();
		unmount();
		FakeMap.reset();

		await renderSwipe({ waybackVintages: [] });
		expect(screen.queryByText(/Consultando safras históricas/)).toBeNull();
		expect(screen.queryByLabelText('Selecionar safra histórica T0')).toBeNull();
	});

	it('safra muito distante da cena analisada gera aviso de defasagem', async () => {
		await renderSwipe({ waybackVintages: [vintage(30, '2023-01-01'), vintage(10, '2018-01-01')] as never[] });
		expect(screen.getByText(/Defasagem temporal entre Wayback e Sentinel-2/)).toBeTruthy();
		cleanup();
		FakeMap.reset();

		await renderSwipe({ waybackVintages: [vintage(30, '2025-06-12'), vintage(10, '2020-06-12')] as never[] });
		expect(screen.queryByText(/Defasagem temporal/)).toBeNull();
	});

	it('só a safra T1 distante também gera aviso', async () => {
		await renderSwipe({ waybackVintages: [vintage(30, '2024-01-01'), vintage(10, '2020-06-12')] as never[] });

		expect(screen.getByText(/Defasagem temporal/)).toBeTruthy();
	});

	it('selos de data e resolução mostram safra e cena', async () => {
		await renderSwipe();
		expect(screen.getByText(/T0 Base · 2020-06-01/)).toBeTruthy();
		expect(screen.getByText(/T1 Alvo · 2025-06-01/)).toBeTruthy();
		expect(screen.getByText(/Alta Resolução Wayback · 0,30 m\/px/)).toBeTruthy();
		cleanup();
		FakeMap.reset();

		await renderSwipe({ waybackVintages: [vintage(30, '2025-06-01', null)] as never[], selectedT0ReleaseNum: 30 });
		expect(screen.getByText(/Alta Resolução Esri World Imagery/)).toBeTruthy();
		cleanup();
		FakeMap.reset();

		await renderSwipe({ waybackVintages: [] });
		expect(screen.getByText(/T0 Base · 10\/06\/2020/)).toBeTruthy();
	});
});

describe('mesa de inspeção: nunca mostra outro ano no lugar do pedido', () => {
	it('sem foto do ano de um lado, abre na cena Sentinel-2, avisa o ano que falta e mostra a data analisada', async () => {
		await renderSwipe({ selectedT0ReleaseNum: null });

		expect(screen.getByText(/Sem foto de alta resolução de 2020 para esta área/)).toBeTruthy();
		expect(screen.getByText(/A revisão mostra a cena Sentinel-2 da data analisada/)).toBeTruthy();
		// Nada de safra de outro ano no lugar: a data mostrada é a da cena analisada
		expect(screen.getByText(/T0 Base · 10\/06\/2020/)).toBeTruthy();
		expect(screen.queryByText(/T0 Base · 2020-06-01/)).toBeNull();
	});

	it('quem revisa pode voltar ao modo de alta resolução: o aviso muda e a lista mostra "Sem foto"', async () => {
		await renderSwipe({ selectedT0ReleaseNum: null });

		fireEvent.click(modeButton(/Alta resolução/));

		expect(screen.getByText(/O lado sem foto fica vazio/)).toBeTruthy();
		const t0Select = screen.getByLabelText('Selecionar safra histórica T0') as HTMLSelectElement;
		expect(t0Select.value).toBe('');
		expect(screen.getByRole('option', { name: 'Sem foto de 2020' })).toBeTruthy();
	});

	it('sem foto só do lado T1, o aviso cita o ano do T1', async () => {
		await renderSwipe({ selectedT1ReleaseNum: null });

		expect(screen.getByText(/Sem foto de alta resolução de 2025 para esta área/)).toBeTruthy();
	});

	it('o aviso junta os anos quando os dois lados não têm foto, e escolher uma safra continua possível', async () => {
		const { props } = await renderSwipe({ selectedT0ReleaseNum: null, selectedT1ReleaseNum: null });

		expect(screen.getByText(/Sem foto de alta resolução de 2020 e 2025 para esta área/)).toBeTruthy();
		fireEvent.click(modeButton(/Alta resolução/));
		fireEvent.change(screen.getByLabelText('Selecionar safra histórica T1'), { target: { value: '20' } });
		expect(props.onSelectT1Release).toHaveBeenCalledWith(20);
	});

	it('com o mesmo ano nos dois lados, o aviso não repete o ano', async () => {
		await renderSwipe({
			selectedT0ReleaseNum: null,
			selectedT1ReleaseNum: null,
			t0AcquiredAt: '2024-02-10T12:00:00.000Z',
			t1AcquiredAt: '2024-09-10T12:00:00.000Z',
		});

		expect(screen.getByText(/Sem foto de alta resolução de 2024 para esta área/)).toBeTruthy();
	});

	it('com as duas safras do ano certo, abre em alta resolução e não mostra aviso de ano', async () => {
		await renderSwipe();

		expect(screen.queryByText(/Sem foto de alta resolução/)).toBeNull();
		expect(screen.getByText(/T0 Base · 2020-06-01/)).toBeTruthy();
	});

	it('quem escolheu o modo antes do aviso não é trocado pelo sistema', async () => {
		const { rerender, props } = await renderSwipe();
		fireEvent.click(modeButton(/Cor natural/));
		fireEvent.click(modeButton(/Alta resolução/));

		rerender(<MultitemporalSwipeMap {...props} selectedT0ReleaseNum={null} />);

		expect(screen.getByText(/O lado sem foto fica vazio/)).toBeTruthy();
	});
});

describe('mesa de inspeção: enquadramento e câmera', () => {
	it('enquadra a AOI ao abrir e pelo botão, com limite de zoom conforme o modo', async () => {
		const { mapT0, mapT1 } = await renderSwipe();
		expect(mapT1.lastBounds).toEqual([[-60.2, -12.7], [-60.1, -12.6]]);
		expect((mapT1.lastFitOptions as { maxZoom: number }).maxZoom).toBe(16);

		fireEvent.click(screen.getByRole('button', { name: 'Enquadrar' }));
		expect((mapT0.lastFitOptions as { maxZoom: number }).maxZoom).toBe(16);

		fireEvent.click(modeButton(/Cor natural/));
		fireEvent.click(screen.getByRole('button', { name: 'Enquadrar' }));
		expect((mapT0.lastFitOptions as { maxZoom: number }).maxZoom).toBe(14.2);
	});

	it('sem AOI usa os limites do primeiro raster; sem nada não mostra o botão', async () => {
		const { mapT1 } = await renderSwipe({ aoiGeoJson: null });
		expect(mapT1.lastBounds).toEqual([[-60.25, -12.75], [-60.05, -12.55]]);
		cleanup();
		FakeMap.reset();

		await renderSwipe({ aoiGeoJson: null, rasters: {} });
		expect(screen.queryByRole('button', { name: 'Enquadrar' })).toBeNull();
	});

	it('foco em uma feição enquadra o mapa só com sequência positiva', async () => {
		const { mapT1, rerender, props } = await renderSwipe();
		mapT1.lastBounds = null;
		rerender(<MultitemporalSwipeMap {...props} focusTargetBounds={[-60.18, -12.68, -60.17, -12.67]} focusSequence={0} />);
		expect(mapT1.lastBounds).toBeNull();

		rerender(<MultitemporalSwipeMap {...props} focusTargetBounds={[-60.18, -12.68, -60.17, -12.67]} focusSequence={1} />);
		expect(mapT1.lastBounds).toEqual([[-60.18, -12.68], [-60.17, -12.67]]);
		expect((mapT1.lastFitOptions as { maxZoom: number }).maxZoom).toBe(16);

		fireEvent.click(modeButton(/Cor natural/));
		rerender(<MultitemporalSwipeMap {...props} focusTargetBounds={[-60.18, -12.68, -60.17, -12.67]} focusSequence={2} />);
		expect((mapT1.lastFitOptions as { maxZoom: number }).maxZoom).toBe(15.2);
	});

	it('limita o recuo do mapa e reaplica quando a janela muda de tamanho', async () => {
		const { mapT0, mapT1 } = await renderSwipe();
		expect(mapT1.minZoom).toBe(9);
		expect(mapT0.maxBounds).toBeTruthy();

		mapT1.minZoom = null;
		mapT0.cameraForBoundsResult = null;
		mapT0.minZoom = null;
		mapT1.cameraForBoundsResult = {};
		act(() => { window.dispatchEvent(new Event('resize')); });
		expect(mapT1.minZoom).toBeNull();
		expect(mapT0.minZoom).toBeNull();
	});

	it('AOI minúscula ainda ganha folga mínima ao redor', async () => {
		const tiny = { type: 'Polygon' as const, coordinates: [[[-60.2, -12.7], [-60.2, -12.7], [-60.2, -12.7], [-60.2, -12.7]]] as Array<Array<[number, number]>> };
		const { mapT1 } = await renderSwipe({ aoiGeoJson: tiny });

		const [[minLon], [maxLon]] = mapT1.maxBounds as [[number, number], [number, number]];
		expect(maxLon - minLon).toBeGreaterThanOrEqual(0.006);
	});

	it('mover um mapa move o outro e evita laço infinito', async () => {
		const { mapT0, mapT1 } = await renderSwipe();
		act(() => mapT0.jumpTo({ zoom: 13, center: { lng: -60.1, lat: -12.6 } }));
		expect(mapT1.getZoom()).toBe(13);

		act(() => mapT1.jumpTo({ zoom: 11 }));
		expect(mapT0.getZoom()).toBe(11);
	});

	it('zoom além do detalhe do Sentinel mostra aviso só fora do modo de alta resolução', async () => {
		const { mapT1 } = await renderSwipe();
		act(() => { mapT1.camera.zoom = 15.6; mapT1.fire('zoom'); });
		expect(screen.queryByText(/Zoom acima do detalhamento/)).toBeNull();

		fireEvent.click(modeButton(/Cor natural/));
		expect(screen.getByText(/Zoom acima do detalhamento/)).toBeTruthy();
		act(() => { mapT1.fire('zoom'); });
	});

	it('o botão dentro do aviso de zoom enquadra a AOI', async () => {
		const { mapT1 } = await renderSwipe();
		fireEvent.click(modeButton(/Cor natural/));
		act(() => { mapT1.camera.zoom = 15.6; mapT1.fire('zoom'); });
		mapT1.lastBounds = null;
		fireEvent.click(screen.getByRole('button', { name: 'Enquadrar AOI' }));

		expect(mapT1.lastBounds).toBeTruthy();
		act(() => { mapT1.camera.zoom = 10; mapT1.fire('zoom'); });
		expect(screen.queryByText(/Zoom acima do detalhamento/)).toBeNull();
	});

	it('clique em uma feição seleciona; id que não é texto é ignorado; cursor muda', async () => {
		const { mapT0, mapT1, props } = await renderSwipe();
		for (const map of [mapT0, mapT1]) {
			map.fire('click', { features: [{ properties: { id: 'f1' } }] }, 'sicam-detected-features-fill');
			map.fire('click', { features: [{ properties: { id: 7 } }] }, 'sicam-detected-features-fill');
			map.fire('click', {}, 'sicam-detected-features-fill');
			map.fire('mouseenter', undefined, 'sicam-detected-features-fill');
			expect(map.getCanvas().style.cursor).toBe('pointer');
			map.fire('mouseleave', undefined, 'sicam-detected-features-fill');
			expect(map.getCanvas().style.cursor).toBe('');
		}
		expect(props.onSelectFeature).toHaveBeenCalledTimes(2);
	});
});

describe('mesa de inspeção: cortina', () => {
	// O jsdom não traz PointerEvent; MouseEvent carrega as coordenadas do clique
	beforeEach(() => vi.stubGlobal('PointerEvent', MouseEvent));

	function stageOf(container: HTMLElement) {
		const stage = container.querySelector('.select-none') as HTMLDivElement;
		stage.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 100, right: 500, bottom: 100, x: 100, y: 0, toJSON: () => ({}) });
		return stage;
	}

	it('a barra deslizante ajusta a posição', async () => {
		await renderSwipe();
		fireEvent.change(screen.getByLabelText('Posição da cortina comparativa T0 versus T1'), { target: { value: '30' } });

		expect(screen.getByText('30% T0')).toBeTruthy();
	});

	it('arrastar a alça move a cortina entre 2% e 98% e solta ao final', async () => {
		const { container } = await renderSwipe();
		stageOf(container);
		const handle = screen.getByRole('button', { name: /Arrastar cortina/ });

		fireEvent.pointerDown(handle, { clientX: 200 });
		expect(screen.getByText('25% T0')).toBeTruthy();
		fireEvent.pointerMove(window, { clientX: 300 });
		expect(screen.getByText('50% T0')).toBeTruthy();
		fireEvent.pointerMove(window, { clientX: 0 });
		expect(screen.getByText('2% T0')).toBeTruthy();
		fireEvent.pointerMove(window, { clientX: 900 });
		expect(screen.getByText('98% T0')).toBeTruthy();

		fireEvent.pointerUp(window);
		fireEvent.pointerMove(window, { clientX: 300 });
		expect(screen.getByText('98% T0')).toBeTruthy();
	});

	it('palco sem largura não move a cortina', async () => {
		const { container } = await renderSwipe();
		const stage = container.querySelector('.select-none') as HTMLDivElement;
		stage.getBoundingClientRect = () => ({ left: 0, width: 0, top: 0, height: 0, right: 0, bottom: 0, x: 0, y: 0, toJSON: () => ({}) });
		fireEvent.pointerDown(screen.getByRole('button', { name: /Arrastar cortina/ }), { clientX: 10 });

		expect(screen.getByText('50% T0')).toBeTruthy();
	});
});
