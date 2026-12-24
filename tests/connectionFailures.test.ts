import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSicamApiClient, refreshSessionSingleFlight, unwrapApiResult } from '@/lib/api/client';
import { parseProblemResponse, reachApi } from '@/lib/api/problemDetails';
import { fetchWithSession } from '@/lib/api/sessionFetch';
import * as tokenStore from '@/lib/api/tokenStore';

const BASE = 'http://api.teste';
const offline = async (): Promise<Response> => {
	throw new TypeError('NetworkError when attempting to fetch resource.');
};

afterEach(() => {
	vi.restoreAllMocks();
	vi.unstubAllEnvs();
	vi.resetModules();
});

describe('falha de conexão com a API', () => {
	it('falha de rede vira mensagem clara no cliente e nos downloads', async () => {
		const client = createSicamApiClient({ baseUrl: BASE, fetchImpl: offline });

		await expect(client.GET('/api/v1/auth/me').then(unwrapApiResult)).rejects.toMatchObject({ code: 'ERR_CONNECTION', status: 0 });
		await expect(fetchWithSession('/api/v1/x', { baseUrl: BASE, fetchImpl: offline })).rejects.toMatchObject({ code: 'ERR_CONNECTION' });
	});

	it('pedido cancelado continua sendo cancelamento', async () => {
		const aborted = new DOMException('cancelado', 'AbortError');

		await expect(reachApi(async () => Promise.reject(aborted), new Request(BASE))).rejects.toBe(aborted);
	});

	it('resposta do intermediário sem corpo de erro da API também é falta de conexão', () => {
		for (const status of [502, 503, 504]) {
			expect(parseProblemResponse(status, null)).toMatchObject({ code: 'ERR_CONNECTION', status });
		}
		expect(parseProblemResponse(500, 'Internal Server Error').code).toBe('ERR_CONNECTION');
		// Um 500 da própria API continua com o código dele
		expect(parseProblemResponse(500, null).code).toBe('ERR_HTTP_500');
		expect(parseProblemResponse(503, { detail: 'Fila cheia.' }).detail).toBe('Fila cheia.');
	});

	it('API fora do ar na renovação não encerra a sessão; 401 encerra', async () => {
		const expired = vi.spyOn(tokenStore, 'notifySessionExpired');

		await refreshSessionSingleFlight({ baseUrl: BASE, fetchImpl: async () => new Response('Internal Server Error', { status: 500 }) });
		expect(expired).not.toHaveBeenCalled();

		await refreshSessionSingleFlight({ baseUrl: BASE, fetchImpl: async () => new Response(null, { status: 401 }) });
		expect(expired).toHaveBeenCalled();
	});
});

describe('endereço da API', () => {
	it('no desenvolvimento a tela chama o próprio endereço, para o cookie da sessão valer', async () => {
		vi.stubEnv('NODE_ENV', 'development');
		vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', 'http://10.0.0.1:3333');
		vi.resetModules();

		expect((await import('@/config/env')).clientEnv.API_BASE_URL).toBe('');
	});
});
