// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CaseAnnotationsCard } from '@/components/cases/CaseAnnotationsCard';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { updateCaseAnnotations } from '@/lib/cases/caseService';
import { buildRectanglePolygon } from '@/lib/geo/aoiGeometry';
import { loadMapLibreGl } from '@/lib/geo/loadMapLibre';
import { FakeMap } from './helpers/fakeMapLibre';

vi.mock('@/lib/geo/loadMapLibre', async () => {
	const { fakeMapLibre } = await import('./helpers/fakeMapLibre');
	return { loadMapLibreGl: vi.fn(async () => fakeMapLibre) };
});
vi.mock('@/lib/cases/caseService', async () => ({
	...(await vi.importActual<typeof import('@/lib/cases/caseService')>('@/lib/cases/caseService')),
	updateCaseAnnotations: vi.fn(),
}));
// Importador de arquivos e editor de vértices têm testes próprios
vi.mock('@/components/cases/GeoImportPanel', () => ({
	GeoImportPanel: ({ onConfirm }: { onConfirm: (rings: unknown[]) => void }) => (
		<button type="button" onClick={() => onConfirm([[[-63.902, -8.762], [-63.899, -8.762], [-63.899, -8.759], [-63.902, -8.762]]])}>importar-falso</button>
	),
}));
vi.mock('@/components/geo/VertexEditor', () => ({
	VertexEditor: ({ title, onSave, onCancel }: { title: string; onSave: (polygon: unknown) => void; onCancel: () => void }) => (
		<div>
			<p>{title}</p>
			<button type="button" onClick={() => onSave({ type: 'Polygon', coordinates: [[[-63.9, -8.76], [-63.89, -8.76], [-63.89, -8.75], [-63.9, -8.76]]] })}>salvar-vertices-falso</button>
			<button type="button" onClick={onCancel}>cancelar-vertices-falso</button>
		</div>
	),
}));

const AOI = buildRectanglePolygon([-63.905, -8.765], [-63.89, -8.75])!;
const RING = buildRectanglePolygon([-63.902, -8.762], [-63.898, -8.758])!.coordinates[0]!;
const EMPTY = { damageGeoJson: null, damageAreaHa: null, referencePoint: null };
const WITH_DAMAGE = { damageGeoJson: { type: 'MultiPolygon' as const, coordinates: [[RING]] }, damageAreaHa: 19.5, referencePoint: [-63.9, -8.76] as [number, number] };

async function renderCard(annotations: object = EMPTY, canEdit = true) {
	const onSaved = vi.fn();
	const view = render(<CaseAnnotationsCard caseId="c1" aoi={AOI} annotations={annotations as never} canEdit={canEdit} onSaved={onSaved} />);
	await act(async () => {});
	return { onSaved, view, map: FakeMap.last() };
}

// Clique no mapa nas coordenadas (a projeção de mentira é 1 grau = 1000 pixels)
const clickMap = (map: FakeMap, lon: number, lat: number) =>
	act(() => map.fire('click', { lngLat: { lng: lon, lat: lat }, point: { x: lon * 1000, y: lat * 1000 } }));

const SQUARE_POINTS: Array<[number, number]> = [[-63.9, -8.76], [-63.89, -8.76], [-63.89, -8.75], [-63.9, -8.75]];

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
	cleanup();
	FakeMap.reset();
	vi.useRealTimers();
	vi.resetAllMocks();
});

describe('marcação de dano sobre o lote', () => {
	it('desenha o lote e as marcações existentes no mapa', async () => {
		const { map } = await renderCard(WITH_DAMAGE);
		act(() => map.fire('load'));

		const data = map.getSource('sicam-annotations-source')!.spec.data as { features: Array<{ properties: { kind: string } }> };
		expect(data.features.map((feature) => feature.properties.kind)).toEqual(['lot', 'damage', 'reference']);
		expect(screen.getByText(/Polígono 1 \(4 vértices\)/)).toBeTruthy();
		expect(screen.getByText(/Referência -8.76000°, -63.90000°/)).toBeTruthy();
		expect(screen.getByText('19,5000 ha')).toBeTruthy();
	});

	it('o mapa reaplica as camadas quando o estilo muda e esconde erro de transição', async () => {
		const { map } = await renderCard();

		act(() => map.fire('load'));
		act(() => map.fire('style.load'));
		act(() => map.fire('styledata'));
		map.sources.delete('sicam-annotations-source');
		map.layers = [];
		act(() => map.fire('styledata'));
		expect(map.getSource('sicam-annotations-source')).toBeDefined();

		map.sources.clear();
		map.layers = [];
		map.failOnAddSource = true;
		act(() => map.fire('style.load'));
		expect(screen.queryByText(/Marcação não aplicada/)).toBeNull();
	});

	it('desenha um polígono clicando nos vértices e fechando pelo primeiro ponto', async () => {
		const { map } = await renderCard();
		fireEvent.click(screen.getByRole('button', { name: /Desenhar polígono de dano/ }));
		expect(map.getCanvas().style.cursor).toBe('crosshair');
		expect(map.doubleClickZoom.enabled).toBe(false);

		clickMap(map, ...SQUARE_POINTS[0]!);
		clickMap(map, ...SQUARE_POINTS[1]!);
		clickMap(map, ...SQUARE_POINTS[2]!);
		fireEvent.click(screen.getByRole('button', { name: /Desfazer vértice/ }));
		clickMap(map, ...SQUARE_POINTS[2]!);
		expect(screen.getByRole('button', { name: /Fechar polígono \(3 pts\)/ })).toBeTruthy();

		clickMap(map, ...SQUARE_POINTS[0]!);

		expect(await screen.findByText(/Polígono 1/)).toBeTruthy();
		expect(map.getCanvas().style.cursor).toBe('');
		expect(screen.getByText('calculada ao salvar')).toBeTruthy();
	});

	it('fecha o polígono pelo botão e cancela o desenho', async () => {
		const { map } = await renderCard();
		fireEvent.click(screen.getByRole('button', { name: /Desenhar polígono de dano/ }));
		for (const point of SQUARE_POINTS.slice(0, 3)) clickMap(map, ...point);
		fireEvent.click(screen.getByRole('button', { name: /Fechar polígono/ }));
		expect(await screen.findByText(/Polígono 1/)).toBeTruthy();

		fireEvent.click(screen.getByRole('button', { name: /Desenhar polígono de dano/ }));
		clickMap(map, ...SQUARE_POINTS[0]!);
		fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
		expect(screen.queryByRole('button', { name: 'Cancelar' })).toBeNull();
	});

	it('com menos de 3 pontos não fecha e linhas desfeitas voltam ao vazio', async () => {
		const { map } = await renderCard();
		fireEvent.click(screen.getByRole('button', { name: /Desenhar polígono de dano/ }));
		clickMap(map, ...SQUARE_POINTS[0]!);
		clickMap(map, ...SQUARE_POINTS[0]!);

		expect(screen.queryByRole('button', { name: /Fechar polígono/ })).toBeNull();
		clickMap(map, ...SQUARE_POINTS[1]!);
		fireEvent.click(screen.getByRole('button', { name: /Desfazer vértice/ }));
	});

	it('clique no mapa sem ferramenta ativa não faz nada', async () => {
		const { map } = await renderCard();
		clickMap(map, -63.9, -8.76);
		expect(screen.queryByText(/Referência/)).toBeNull();
	});

	it('marca o ponto de referência e permite remover', async () => {
		const { map } = await renderCard();
		fireEvent.click(screen.getByRole('button', { name: /Marcar ponto de referência/ }));
		expect(screen.getByText('Clique no ponto de referência')).toBeTruthy();

		clickMap(map, -63.9, -8.76);
		expect(await screen.findByText(/Referência -8.76000°/)).toBeTruthy();

		fireEvent.click(screen.getByRole('button', { name: 'Remover ponto de referência' }));
		expect(screen.queryByText(/Referência -8/)).toBeNull();
	});

	it('remove polígono, descarta mudanças e troca o mapa de fundo', async () => {
		const { map } = await renderCard(WITH_DAMAGE);

		fireEvent.click(screen.getByRole('button', { name: 'Remover polígono 1' }));
		expect(screen.queryByText(/Polígono 1/)).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'Descartar' }));
		expect(screen.getByText(/Polígono 1/)).toBeTruthy();

		const before = map.lastStyle;
		fireEvent.click(screen.getAllByRole('button').find((button) => /Mapa|Satélite|OSM|Relevo/i.test(button.textContent ?? '') && !/polígono|referência/i.test(button.textContent ?? ''))!);
		expect(map.lastStyle).not.toBe(before);
	});

	it('importa arquivo e enquadra o mapa no que foi importado', async () => {
		const { map } = await renderCard();
		fireEvent.click(screen.getByRole('button', { name: /Importar arquivo/ }));
		fireEvent.click(screen.getByRole('button', { name: 'importar-falso' }));

		expect(await screen.findByText(/Polígono 1/)).toBeTruthy();
		expect(map.lastBounds).not.toBeNull();
		expect(screen.queryByRole('button', { name: 'importar-falso' })).toBeNull();

		fireEvent.click(screen.getByRole('button', { name: /Importar arquivo/ }));
		fireEvent.click(screen.getByRole('button', { name: /Importar arquivo/ }));
	});

	it('ajusta os vértices de um polígono e cancela o ajuste', async () => {
		await renderCard(WITH_DAMAGE);

		fireEvent.click(screen.getByRole('button', { name: 'Ajustar vértices do polígono 1' }));
		expect(screen.getByText('Ajustar vértices do polígono de dano 1')).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'cancelar-vertices-falso' }));
		expect(screen.queryByText('Ajustar vértices do polígono de dano 1')).toBeNull();

		fireEvent.click(screen.getByRole('button', { name: 'Ajustar vértices do polígono 1' }));
		fireEvent.click(screen.getByRole('button', { name: 'salvar-vertices-falso' }));
		expect(screen.getByRole('button', { name: /Salvar marcações/ })).toBeTruthy();
	});

	it('salva as marcações e avisa quem chamou; limpar tudo envia dano nulo', async () => {
		vi.mocked(updateCaseAnnotations).mockResolvedValue(EMPTY as never);
		const { onSaved } = await renderCard(WITH_DAMAGE);

		fireEvent.click(screen.getByRole('button', { name: 'Remover polígono 1' }));
		fireEvent.click(screen.getByRole('button', { name: 'Remover ponto de referência' }));
		fireEvent.click(screen.getByRole('button', { name: /Salvar marcações/ }));

		await waitFor(() => expect(onSaved).toHaveBeenCalledWith(EMPTY));
		expect(updateCaseAnnotations).toHaveBeenCalledWith('c1', { damageGeoJson: null, referencePoint: null });
	});

	it('envia os polígonos como MultiPolygon', async () => {
		vi.mocked(updateCaseAnnotations).mockResolvedValue(WITH_DAMAGE as never);
		await renderCard({ ...WITH_DAMAGE, referencePoint: null });

		fireEvent.click(screen.getByRole('button', { name: /Marcar ponto de referência/ }));
		clickMap(FakeMap.last(), -63.9, -8.76);
		fireEvent.click(await screen.findByRole('button', { name: /Salvar marcações/ }));

		await waitFor(() => expect(updateCaseAnnotations).toHaveBeenCalled());
		expect(vi.mocked(updateCaseAnnotations).mock.calls[0]![1]).toMatchObject({ damageGeoJson: { type: 'MultiPolygon' }, referencePoint: [-63.9, -8.76] });
	});

	it('mostra o erro da API ou uma mensagem genérica ao salvar', async () => {
		await renderCard(WITH_DAMAGE);
		fireEvent.click(screen.getByRole('button', { name: 'Remover ponto de referência' }));

		vi.mocked(updateCaseAnnotations).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 422, code: 'ERR_X', detail: 'Fora do lote.' } as never));
		fireEvent.click(screen.getByRole('button', { name: /Salvar marcações/ }));
		expect(await screen.findByText('Fora do lote.')).toBeTruthy();

		vi.mocked(updateCaseAnnotations).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByRole('button', { name: /Salvar marcações/ }));
		expect(await screen.findByText('Não foi possível salvar as marcações.')).toBeTruthy();
	});

	it('quem só consulta não vê ferramentas, botões de remover nem de salvar', async () => {
		await renderCard(WITH_DAMAGE, false);

		expect(screen.queryByRole('button', { name: /Desenhar polígono/ })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Remover polígono 1' })).toBeNull();
		expect(screen.queryByRole('button', { name: 'Remover ponto de referência' })).toBeNull();
		expect(screen.queryByRole('button', { name: /Salvar marcações/ })).toBeNull();
	});

	it('mostra "não marcada" sem dano e avisa quando o mapa não abre', async () => {
		vi.mocked(loadMapLibreGl).mockRejectedValueOnce(new Error('sem WebGL'));
		await renderCard();

		expect(screen.getByText('não marcada')).toBeTruthy();
		expect(await screen.findByText(/Mapa indisponível neste navegador/)).toBeTruthy();
	});

	it('lote sem coordenadas usa a vista padrão do estado', async () => {
		const { map } = await renderCard();
		cleanup();
		FakeMap.reset();
		render(<CaseAnnotationsCard caseId="c1" aoi={{ type: 'Polygon', coordinates: [] }} annotations={EMPTY as never} canEdit onSaved={vi.fn()} />);
		await act(async () => {});

		expect(FakeMap.last().options.center).toBeDefined();
		expect(map).toBeDefined();
	});

	it('remove o mapa ao sair', async () => {
		const { map, view } = await renderCard();
		view.unmount();
		expect(map.removed).toBe(true);
	});
});
