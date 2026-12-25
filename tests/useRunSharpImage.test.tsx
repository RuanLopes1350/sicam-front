// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useRunSharpImage } from '@/hooks/useRunSharpImage';
import { fetchRunSharpImage } from '@/lib/runs/curationService';

vi.mock('@/lib/runs/curationService', () => ({ fetchRunSharpImage: vi.fn() }));

const fetchMock = vi.mocked(fetchRunSharpImage);
const image = { acquiredAt: '2023-07-12', sensor: 'CBERS', coordinates: [], imageDataUri: 'data:,' };

afterEach(() => {
	cleanup();
	fetchMock.mockReset();
});

describe('busca da imagem de 2 m', () => {
	it('só busca depois que o ajuste é aberto', async () => {
		fetchMock.mockResolvedValue(image);
		const { result, rerender } = renderHook(({ enabled }) => useRunSharpImage('run', enabled), { initialProps: { enabled: false } });
		expect(fetchMock).not.toHaveBeenCalled();

		rerender({ enabled: true });

		await waitFor(() => expect(result.current).toEqual({ status: 'ready', image }));
		expect(fetchMock).toHaveBeenCalledWith('run', { signal: expect.any(AbortSignal) });
	});

	it('distingue a data sem imagem da falha na busca', async () => {
		fetchMock.mockResolvedValueOnce(null);
		const none = renderHook(() => useRunSharpImage('run', true));
		await waitFor(() => expect(none.result.current.status).toBe('none'));

		fetchMock.mockRejectedValueOnce(new Error('rede'));
		const failed = renderHook(() => useRunSharpImage('run', true));
		await waitFor(() => expect(failed.result.current.status).toBe('error'));
	});

	it('fechar o ajuste cancela a busca, e a resposta atrasada é ignorada', async () => {
		let answer: (value: typeof image) => void = () => {};
		let fail: (reason: Error) => void = () => {};
		fetchMock.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
		fetchMock.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }));
		const first = renderHook(() => useRunSharpImage('run', true));
		const second = renderHook(() => useRunSharpImage('run', true));
		first.unmount();
		second.unmount();

		await act(async () => {
			answer(image);
			fail(new Error('cancelada'));
		});

		expect(fetchMock.mock.calls[0]![1]!.signal!.aborted).toBe(true);
		expect(first.result.current.status).toBe('loading');
		expect(second.result.current.status).toBe('loading');
	});
});
