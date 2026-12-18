import { vi } from 'vitest';

// Cliente da API de mentira: guarda cada chamada e devolve sempre `data`, com status 200.
// Serve para testar o que um service manda para a API sem subir servidor.
export function fakeApiClient(data: unknown = { ok: true }) {
	const call = vi.fn(async (_path: string, _options?: unknown) => ({
		data,
		response: new Response(null, { status: 200 }),
	}));
	const client = { GET: call, POST: call, PUT: call, PATCH: call, DELETE: call } as never;
	// Opções (query, body, params) da última chamada
	const lastOptions = () => call.mock.calls.at(-1)![1] as { params?: { query?: Record<string, unknown>; path?: Record<string, string> }; body?: Record<string, unknown> };
	return { client, call, lastOptions };
}
