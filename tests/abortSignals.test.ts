import { describe, expect, it, vi } from 'vitest';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { fetchRunRasterBlob } from '@/lib/runs/curationService';
import { streamRunEvents } from '@/lib/runs/runService';

// Estes testes usam AbortController: precisam do ambiente node, onde o Request aceita o sinal

const UUID = '0b1b6d3e-5a1a-4c53-9d5b-6c5c0a3f2a10';
const BASE = 'http://api.test';

function fetchSequence(responses: Response[]) {
	const calls: Request[] = [];
	const fn = vi.fn(async (input: Request) => {
		calls.push(input);
		return responses.shift() ?? new Response('', { status: 500 });
	});
	return { fn, calls };
}

function problemResponse(status: number) {
	return new Response(JSON.stringify({ type: 'about:blank', title: 'Erro', status, code: 'ERR_X', detail: 'd', instance: '/x', correlationId: 'c' }), { status });
}

function sseResponse(chunks: string[]) {
	const encoder = new TextEncoder();
	return new Response(new ReadableStream({
		start(controller) {
			for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
			controller.close();
		},
	}));
}

describe('pedidos cancelados', () => {
	it('não renova sessão quando o pedido foi cancelado', async () => {
		const controller = new AbortController();
		controller.abort();
		const unauthorized = fetchSequence([new Response('', { status: 401 }), problemResponse(401)]);

		await expect(fetchRunRasterBlob(UUID, 't0_rgb', { baseUrl: BASE, fetchImpl: unauthorized.fn, signal: controller.signal })).rejects.toBeInstanceOf(ApiProblemError);
		expect(unauthorized.calls).toHaveLength(1);
	});

	it('para de ler quando o pedido é cancelado e repassa outros erros de leitura', async () => {
		const controller = new AbortController();
		controller.abort();
		const aborted = fetchSequence([sseResponse(['data: {}\n\n'])]);
		await streamRunEvents(UUID, { onEvent: vi.fn() }, { baseUrl: BASE, fetchImpl: aborted.fn, signal: controller.signal });

		const abortError = new Response(new ReadableStream({ pull(c) { c.error(new DOMException('abortado', 'AbortError')); } }));
		await streamRunEvents(UUID, { onEvent: vi.fn() }, { baseUrl: BASE, fetchImpl: fetchSequence([abortError]).fn });

		const lateAbort = new AbortController();
		const abortedDuringRead = new Response(new ReadableStream({ pull(c) { lateAbort.abort(); c.error(new Error('cortado')); } }, { highWaterMark: 0 }));
		await streamRunEvents(UUID, { onEvent: vi.fn() }, { baseUrl: BASE, fetchImpl: fetchSequence([abortedDuringRead]).fn, signal: lateAbort.signal });

		const broken = new Response(new ReadableStream({ pull(c) { c.error(new Error('rede caiu')); } }));
		await expect(streamRunEvents(UUID, { onEvent: vi.fn() }, { baseUrl: BASE, fetchImpl: fetchSequence([broken]).fn })).rejects.toThrow('rede caiu');
	});
});
