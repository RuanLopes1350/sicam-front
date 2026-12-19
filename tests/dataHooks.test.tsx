// @vitest-environment jsdom
import { cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRunRasters } from '@/hooks/useRunRasters';
import { useRunWayback } from '@/hooks/useRunWayback';
import { useScenePreview } from '@/hooks/useScenePreview';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { fetchRunRasterBlob, fetchRunWaybackTimeline } from '@/lib/runs/curationService';
import { fetchScenePreviewBlob } from '@/lib/scenes/sceneService';

vi.mock('@/lib/runs/curationService', () => ({ fetchRunRasterBlob: vi.fn(), fetchRunWaybackTimeline: vi.fn() }));
vi.mock('@/lib/scenes/sceneService', () => ({ fetchScenePreviewBlob: vi.fn() }));

const create = vi.fn(() => 'blob:fake');
const revoke = vi.fn();

beforeEach(() => {
	Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
});
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

const BOUNDS: [number, number, number, number] = [-60.2, -12.7, -60.1, -12.6];
const ASSETS = [
	{ assetType: 't0_rgb', sha256: 'a', bounds4674: BOUNDS },
	{ assetType: 'delta_ndvi_mask', sha256: 'b', bounds4674: BOUNDS },
] as never;

describe('imagens da execução', () => {
	it('não baixa nada quando desligado ou sem imagens', () => {
		const off = renderHook(() => useRunRasters('r1', ASSETS, false));
		const empty = renderHook(() => useRunRasters('r1', [], true));

		expect(fetchRunRasterBlob).not.toHaveBeenCalled();
		expect(off.result.current.isLoadingRasters).toBe(false);
		expect(empty.result.current.rasters).toEqual({});
	});

	it('baixa cada imagem (máscara em tamanho normal, as outras ampliadas) e libera os endereços ao sair', async () => {
		vi.mocked(fetchRunRasterBlob).mockResolvedValue(new Blob(['png']));
		const { result, unmount } = renderHook(() => useRunRasters('r1', ASSETS, true));

		await waitFor(() => expect(Object.keys(result.current.rasters)).toHaveLength(2));
		expect(vi.mocked(fetchRunRasterBlob).mock.calls.map((call) => [call[1], call[2]!.upscale])).toEqual([['t0_rgb', 4], ['delta_ndvi_mask', 1]]);
		expect(result.current.rasters.t0_rgb).toEqual({ objectUrl: 'blob:fake', bounds4674: BOUNDS });

		unmount();
		expect(revoke).toHaveBeenCalledWith('blob:fake');
	});

	it('mostra erro da API ou mensagem genérica', async () => {
		const apiError = new ApiProblemError({ type: 'x', title: 'Erro', status: 404, code: 'ERR_X', detail: 'Sem imagem.' } as never);
		vi.mocked(fetchRunRasterBlob).mockRejectedValueOnce(apiError);
		const first = renderHook(() => useRunRasters('r1', ASSETS, true));
		await waitFor(() => expect(first.result.current.rasterError).toBe(apiError));

		vi.mocked(fetchRunRasterBlob).mockRejectedValueOnce(new Error('rede'));
		const second = renderHook(() => useRunRasters('r2', ASSETS, true));
		await waitFor(() => expect(second.result.current.rasterError).toMatch(/Não foi possível carregar/));
	});

	it('erro que chega depois de sair da tela é ignorado', async () => {
		let fail: (error: Error) => void = () => undefined;
		vi.mocked(fetchRunRasterBlob).mockReturnValue(new Promise<Blob>((_resolve, reject) => { fail = reject; }));
		const { result, unmount } = renderHook(() => useRunRasters('r1', ASSETS, true));

		unmount();
		fail(new Error('abortado'));
		await Promise.resolve();

		expect(result.current.rasterError).toBeNull();
	});

	it('descarta o resultado quando sai antes do download terminar', async () => {
		let finish: (blob: Blob) => void = () => undefined;
		vi.mocked(fetchRunRasterBlob).mockReturnValue(new Promise<Blob>((resolve) => { finish = resolve; }));
		const { result, unmount } = renderHook(() => useRunRasters('r1', ASSETS, true));

		unmount();
		finish(new Blob(['png']));
		await Promise.resolve();

		expect(result.current.rasters).toEqual({});
	});
});

describe('histórico em alta resolução (Wayback)', () => {
	const TIMELINE = {
		vintages: [{ releaseNum: 30, label: 'A' }, { releaseNum: 10, label: 'B' }],
		maxZoom: 18,
		selectedT0: null,
		selectedT1: null,
	} as never;

	it('não consulta quando desligado', () => {
		renderHook(() => useRunWayback('r1', false));
		expect(fetchRunWaybackTimeline).not.toHaveBeenCalled();
	});

	it('quando a API não indica safra, nenhuma é escolhida: não troca por a mais antiga nem a mais nova', async () => {
		vi.mocked(fetchRunWaybackTimeline).mockResolvedValue(TIMELINE);
		const { result } = renderHook(() => useRunWayback('r1'));

		await waitFor(() => expect(result.current.vintages).toHaveLength(2));
		expect(result.current.maxZoom).toBe(18);
		expect(result.current.selectedT0ReleaseNum).toBeNull();
		expect(result.current.selectedT1ReleaseNum).toBeNull();
		expect(result.current.selectedT0Vintage).toBeUndefined();
	});

	it('usa as safras indicadas pela API e deixa trocar', async () => {
		vi.mocked(fetchRunWaybackTimeline).mockResolvedValue({ ...(TIMELINE as object), selectedT0: { releaseNum: 30 }, selectedT1: { releaseNum: 10 } } as never);
		const { result } = renderHook(() => useRunWayback('r1'));

		await waitFor(() => expect(result.current.selectedT0ReleaseNum).toBe(30));
		expect(result.current.selectedT1ReleaseNum).toBe(10);
		result.current.setSelectedT1ReleaseNum(30);
		await waitFor(() => expect(result.current.selectedT1Vintage?.releaseNum).toBe(30));
	});

	it('sem safras nenhuma é escolhida', async () => {
		vi.mocked(fetchRunWaybackTimeline).mockResolvedValue({ vintages: [], maxZoom: 17, selectedT0: null, selectedT1: null } as never);
		const { result } = renderHook(() => useRunWayback('r1'));

		await waitFor(() => expect(result.current.isLoadingWayback).toBe(false));
		expect(result.current.selectedT0ReleaseNum).toBeNull();
		expect(result.current.selectedT1ReleaseNum).toBeNull();
	});

	it('mostra mensagem quando a consulta falha e ignora resposta depois de sair', async () => {
		vi.mocked(fetchRunWaybackTimeline).mockRejectedValueOnce(new Error('rede'));
		const failing = renderHook(() => useRunWayback('r1'));
		await waitFor(() => expect(failing.result.current.waybackError).toMatch(/Não foi possível consultar/));

		let finish: (value: never) => void = () => undefined;
		vi.mocked(fetchRunWaybackTimeline).mockReturnValue(new Promise((resolve) => { finish = resolve as never; }));
		const late = renderHook(() => useRunWayback('r2'));
		late.unmount();
		finish(TIMELINE);
		await Promise.resolve();
		expect(late.result.current.vintages).toEqual([]);
	});

	it('resposta com erro depois de sair também é ignorada', async () => {
		let fail: (error: Error) => void = () => undefined;
		vi.mocked(fetchRunWaybackTimeline).mockReturnValue(new Promise((_resolve, reject) => { fail = reject; }));
		const late = renderHook(() => useRunWayback('r2'));
		late.unmount();
		fail(new Error('tarde'));
		await Promise.resolve();
		expect(late.result.current.waybackError).toBeNull();
	});
});

describe('miniatura da cena', () => {
	it('não baixa sem endereço ou desligado', () => {
		renderHook(() => useScenePreview(null, true));
		renderHook(() => useScenePreview('/x', false));
		expect(fetchScenePreviewBlob).not.toHaveBeenCalled();
	});

	it('baixa a miniatura e libera o endereço ao sair', async () => {
		vi.mocked(fetchScenePreviewBlob).mockResolvedValue(new Blob(['png']));
		const { result, unmount } = renderHook(() => useScenePreview('/api/v1/cases/c/scenes/preview?token=t', true));

		await waitFor(() => expect(result.current.objectUrl).toBe('blob:fake'));
		unmount();
		expect(revoke).toHaveBeenCalledWith('blob:fake');
	});

	it('mostra erro da API ou mensagem genérica', async () => {
		const apiError = new ApiProblemError({ type: 'x', title: 'Erro', status: 404, code: 'ERR_X', detail: 'Sem cena.' } as never);
		vi.mocked(fetchScenePreviewBlob).mockRejectedValueOnce(apiError);
		const first = renderHook(() => useScenePreview('/a', true));
		await waitFor(() => expect(first.result.current.error).toBe(apiError));

		vi.mocked(fetchScenePreviewBlob).mockRejectedValueOnce(new Error('rede'));
		const second = renderHook(() => useScenePreview('/b', true));
		await waitFor(() => expect(second.result.current.error).toMatch(/Não foi possível carregar a miniatura/));
	});

	it('ignora o resultado quando sai antes do fim (sucesso ou erro)', async () => {
		let finish: (blob: Blob) => void = () => undefined;
		vi.mocked(fetchScenePreviewBlob).mockReturnValueOnce(new Promise<Blob>((resolve) => { finish = resolve; }));
		const ok = renderHook(() => useScenePreview('/a', true));
		ok.unmount();
		finish(new Blob(['x']));

		let fail: (error: Error) => void = () => undefined;
		vi.mocked(fetchScenePreviewBlob).mockReturnValueOnce(new Promise<Blob>((_resolve, reject) => { fail = reject; }));
		const bad = renderHook(() => useScenePreview('/b', true));
		bad.unmount();
		fail(new Error('tarde'));
		await Promise.resolve();

		expect(ok.result.current.objectUrl).toBeNull();
		expect(bad.result.current.error).toBeNull();
	});
});
