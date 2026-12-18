// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useRunEventsStream } from '@/hooks/useRunEventsStream';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { streamRunEvents } from '@/lib/runs/runService';
import type { ParsedRunSseEvent } from '@/lib/runs/sseParser';

vi.mock('@/lib/runs/runService', () => ({ streamRunEvents: vi.fn() }));

type Callbacks = { onEvent: (event: ParsedRunSseEvent) => void; onHeartbeat?: () => void };

// Faz o stream de mentira entregar estes eventos e terminar
function streamDelivers(events: ParsedRunSseEvent[], heartbeat = false) {
	vi.mocked(streamRunEvents).mockImplementationOnce(async (_runId, callbacks: Callbacks) => {
		if (heartbeat) callbacks.onHeartbeat?.();
		for (const event of events) callbacks.onEvent(event);
	});
}

const snapshot = (status: string, progressPct = 10): ParsedRunSseEvent => ({ id: '1', event: 'snapshot', data: { status, progressPct, step: `passo ${status}`, updatedAt: '2026-01-01T00:00:00Z' } } as never);
const progress = (status: string, message?: string): ParsedRunSseEvent => ({ id: '2', event: 'progress', data: { status, progressPct: 50, step: 'lendo', message, timestamp: '2026-01-01T00:01:00Z' } } as never);
const failure = (event: 'run.failed' | 'export.failed'): ParsedRunSseEvent => ({ id: '3', event, data: { status: 'failed', errorCode: 'ERR_X', message: 'Deu ruim.' } } as never);

const renderStream = (options: Partial<Parameters<typeof useRunEventsStream>[0]> = {}) =>
	renderHook((props) => useRunEventsStream(props), { initialProps: { runId: 'r1', initialStatus: 'queued' as const, enabled: true, ...options } as Parameters<typeof useRunEventsStream>[0] });

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.resetAllMocks();
});

describe('acompanhamento da execução em tempo real - saída antecipada', () => {
	it('erro do stream depois de sair da tela não muda o estado', async () => {
		let fail: (error: Error) => void = () => undefined;
		vi.mocked(streamRunEvents).mockImplementationOnce(() => new Promise<void>((_resolve, reject) => { fail = reject; }));
		const { result, unmount } = renderStream();
		await waitFor(() => expect(streamRunEvents).toHaveBeenCalled());

		unmount();
		fail(new Error('abortado'));
		await Promise.resolve();

		expect(result.current.connectionState).toBe('connecting');
	});
});

describe('acompanhamento da execução em tempo real', () => {
	it('não conecta quando está desligado ou a execução já terminou', () => {
		renderStream({ enabled: false });
		const finished = renderStream({ initialStatus: 'frozen' });
		const failed = renderStream({ initialStatus: 'failed' });

		expect(streamRunEvents).not.toHaveBeenCalled();
		expect(finished.result.current.connectionState).toBe('completed');
		expect(failed.result.current.connectionState).toBe('error');
	});

	it('mostra progresso, batimentos e linha do tempo', async () => {
		vi.mocked(streamRunEvents).mockImplementationOnce(async (_runId, callbacks: Callbacks) => {
			callbacks.onHeartbeat?.();
			callbacks.onEvent(snapshot('fetching_bands', 25));
			callbacks.onEvent(progress('processing_ndvi', 'Calculando'));
			callbacks.onEvent(progress('estado-desconhecido'));
			await new Promise(() => undefined);
		});
		const { result } = renderStream();

		await waitFor(() => expect(result.current.timeline).toHaveLength(3));
		expect(result.current.status).toBe('processing_ndvi');
		expect(result.current.stepText).toBe('lendo');
		expect(result.current.connectionState).toBe('streaming');
		expect(result.current.lastHeartbeatAt).not.toBeNull();
	});

	it('termina quando o primeiro retrato já é final, avisando quem chamou', async () => {
		const onTerminalStatus = vi.fn();
		streamDelivers([snapshot('ready_for_review', 100)]);
		const { result } = renderStream({ onTerminalStatus });

		await waitFor(() => expect(onTerminalStatus).toHaveBeenCalledWith('ready_for_review'));
		expect(result.current.connectionState).toBe('completed');

		streamDelivers([snapshot('failed', 100)]);
		const failed = renderStream({ onTerminalStatus });
		await waitFor(() => expect(failed.result.current.connectionState).toBe('error'));
	});

	it('termina com análise pronta para revisão', async () => {
		const onTerminalStatus = vi.fn();
		streamDelivers([{ id: '4', event: 'run.ready_for_review', data: {} } as never]);
		const { result } = renderStream({ onTerminalStatus });

		await waitFor(() => expect(result.current.status).toBe('ready_for_review'));
		expect(result.current.progressPct).toBe(100);
		expect(onTerminalStatus).toHaveBeenCalledWith('ready_for_review');
	});

	it('termina com carta emitida', async () => {
		const onTerminalStatus = vi.fn();
		streamDelivers([{ id: '5', event: 'export.frozen', data: {} } as never]);
		const { result } = renderStream({ onTerminalStatus });

		await waitFor(() => expect(result.current.status).toBe('frozen'));
		expect(onTerminalStatus).toHaveBeenCalledWith('frozen');
	});

	it('guarda o motivo da falha da análise e da emissão', async () => {
		const onTerminalStatus = vi.fn();
		streamDelivers([failure('run.failed')]);
		const { result } = renderStream({ onTerminalStatus });

		await waitFor(() => expect(result.current.failureInfo).toEqual({ errorCode: 'ERR_X', message: 'Deu ruim.' }));
		expect(onTerminalStatus).toHaveBeenCalledWith('failed', { errorCode: 'ERR_X', message: 'Deu ruim.' });

		streamDelivers([failure('export.failed')]);
		const exportFailed = renderStream();
		await waitFor(() => expect(exportFailed.result.current.connectionState).toBe('error'));
	});

	it('reconecta quando o stream cai e desiste depois de três tentativas', async () => {
		vi.mocked(streamRunEvents).mockResolvedValue(undefined);
		const { result } = renderStream();

		await waitFor(() => expect(result.current.connectionState).toBe('reconnecting'));
		for (let i = 0; i < 3; i += 1) {
			await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
		}

		await waitFor(() => expect(result.current.connectionState).toBe('error'));
		expect(streamRunEvents).toHaveBeenCalledTimes(4);
		expect(result.current.streamProblem).toMatch(/encerrada antes do término/);
	});

	it('erro de rede também reconecta e depois mostra o problema', async () => {
		vi.mocked(streamRunEvents).mockRejectedValue(new Error('rede'));
		const { result } = renderStream();

		for (let i = 0; i < 4; i += 1) {
			await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
		}

		await waitFor(() => expect(result.current.connectionState).toBe('error'));
		expect(result.current.streamProblem).toMatch(/Falha ao acompanhar/);
	});

	it('erro da API (5xx) depois das tentativas é mostrado como erro da API', async () => {
		const serverError = new ApiProblemError({ type: 'x', title: 'Erro', status: 503, code: 'ERR_X', detail: 'Indisponível.' } as never);
		vi.mocked(streamRunEvents).mockRejectedValue(serverError);
		const { result } = renderStream();

		for (let i = 0; i < 4; i += 1) {
			await act(async () => { await vi.advanceTimersByTimeAsync(1600); });
		}

		await waitFor(() => expect(result.current.streamProblem).toBe(serverError));
	});

	it('erro 4xx não tenta de novo', async () => {
		const forbidden = new ApiProblemError({ type: 'x', title: 'Proibido', status: 403, code: 'ERR_FORBIDDEN', detail: 'Sem acesso.' } as never);
		vi.mocked(streamRunEvents).mockRejectedValue(forbidden);
		const { result } = renderStream();

		await waitFor(() => expect(result.current.connectionState).toBe('error'));
		expect(streamRunEvents).toHaveBeenCalledTimes(1);
		expect(result.current.streamProblem).toBe(forbidden);
	});

	it('acompanha a troca do estado inicial e ignora eventos depois de desmontar', async () => {
		vi.mocked(streamRunEvents).mockImplementation(async (_runId, callbacks: Callbacks) => {
			await new Promise((resolve) => setTimeout(resolve, 50));
			callbacks.onHeartbeat?.();
			callbacks.onEvent(progress('vectorizing'));
		});
		const { result, rerender, unmount } = renderStream();

		rerender({ runId: 'r1', initialStatus: 'vectorizing', enabled: true });
		await waitFor(() => expect(result.current.status).toBe('vectorizing'));

		unmount();
		await act(async () => { await vi.advanceTimersByTimeAsync(200); });
	});
});
