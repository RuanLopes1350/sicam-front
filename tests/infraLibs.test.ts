import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSicamApiClient, refreshSessionSingleFlight, unwrapApiResult } from '@/lib/api/client';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { clearAccessToken, getAccessToken, resetTokenStoreForTesting } from '@/lib/api/tokenStore';
import { buildFallbackExportFilename, parseContentDispositionFilename } from '@/lib/exports/exportService';

beforeEach(() => resetTokenStoreForTesting());
afterEach(() => {
	vi.unstubAllGlobals();
	vi.unstubAllEnvs();
	vi.resetModules();
	vi.doUnmock('maplibre-gl');
});

const jsonResponse = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('renovação de sessão: casos de borda', () => {
	it('resposta sem token limpa a sessão e devolve nulo', async () => {
		const result = await refreshSessionSingleFlight({ baseUrl: 'http://api.teste', fetchImpl: async () => jsonResponse({ expiresInSeconds: 60 }) });

		expect(result).toBeNull();
		expect(getAccessToken()).toBeNull();
	});

	it('falha de rede devolve nulo sem lançar erro', async () => {
		const result = await refreshSessionSingleFlight({ baseUrl: 'http://api.teste', fetchImpl: async () => { throw new Error('rede'); } });

		expect(result).toBeNull();
	});

	it('sem crypto no ambiente usa um identificador fixo de requisição', async () => {
		vi.stubGlobal('crypto', undefined);
		const seen: string[] = [];
		await refreshSessionSingleFlight({
			baseUrl: 'http://api.teste/',
			fetchImpl: async (request) => {
				seen.push(request.headers.get('x-request-id') ?? '');
				return jsonResponse({ accessToken: 'abc' });
			},
		});

		expect(seen[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
		expect(seen).toHaveLength(1);
		expect(getAccessToken()).toBe('abc');
		clearAccessToken();
	});

	it('cliente sem função de rede própria usa o fetch global', async () => {
		const fetchSpy = vi.fn(async () => jsonResponse({ accessToken: 'global' }));
		vi.stubGlobal('fetch', fetchSpy);
		expect(await refreshSessionSingleFlight({ baseUrl: 'http://api.teste' })).toBe('global');
		expect(fetchSpy).toHaveBeenCalledTimes(1);
		expect(createSicamApiClient({ baseUrl: 'http://api.teste' })).toBeTruthy();
	});
});

describe('desembrulhar o resultado da API', () => {
	it('devolve os dados quando deu certo', () => {
		expect(unwrapApiResult({ data: { a: 1 }, response: new Response(null, { status: 200 }) })).toEqual({ a: 1 });
	});

	it('erro da API vira ApiProblemError com o corpo', () => {
		expect(() => unwrapApiResult({ error: { detail: 'Ruim.' }, response: new Response(null, { status: 400 }) })).toThrow(ApiProblemError);
	});

	it('resposta sem dados ou com status ruim vira erro genérico do HTTP', () => {
		expect(() => unwrapApiResult({ response: new Response(null, { status: 200 }) })).toThrow(ApiProblemError);
		expect(() => unwrapApiResult({ data: {}, response: new Response(null, { status: 500 }) })).toThrow(ApiProblemError);
	});
});

describe('endereço da API (config/env)', () => {
	async function loadBaseUrl(value: string | undefined) {
		vi.resetModules();
		if (value === undefined) vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', undefined as never);
		else vi.stubEnv('NEXT_PUBLIC_API_BASE_URL', value);
		return (await import('@/config/env')).clientEnv.API_BASE_URL;
	}

	it('sem variável usa o endereço local; vazio usa caminho relativo; barras finais saem', async () => {
		delete process.env.NEXT_PUBLIC_API_BASE_URL;
		expect(await loadBaseUrl(undefined)).toBe('http://localhost:3333');
		expect(await loadBaseUrl('  ')).toBe('');
		expect(await loadBaseUrl('https://api.exemplo.test///')).toBe('https://api.exemplo.test');
	});
});

describe('carregamento do MapLibre', () => {
	it('aponta o worker quando a função existe e funciona sem ela', async () => {
		const setWorkerUrl = vi.fn();
		vi.doMock('maplibre-gl', () => ({ default: {}, setWorkerUrl }));
		vi.stubGlobal('window', {});
		const { loadMapLibreGl } = await import('@/lib/geo/loadMapLibre');
		await loadMapLibreGl();
		expect(setWorkerUrl).toHaveBeenCalledWith('/maplibre-gl-worker.mjs');

		vi.resetModules();
		vi.doMock('maplibre-gl', () => ({ default: {}, setWorkerUrl: undefined }));
		const again = await import('@/lib/geo/loadMapLibre');
		await expect(again.loadMapLibreGl()).resolves.toBeTruthy();
	});

	it('fora do navegador não mexe no worker', async () => {
		const setWorkerUrl = vi.fn();
		vi.doMock('maplibre-gl', () => ({ default: {}, setWorkerUrl }));
		vi.stubGlobal('window', undefined);
		const { loadMapLibreGl } = await import('@/lib/geo/loadMapLibre');
		await loadMapLibreGl();

		expect(setWorkerUrl).not.toHaveBeenCalled();
	});
});

describe('nome de arquivo das exportações', () => {
	it('lê o nome do cabeçalho com ou sem aspas e recusa vazio', () => {
		expect(parseContentDispositionFilename('attachment; filename="carta.pdf"')).toBe('carta.pdf');
		expect(parseContentDispositionFilename('attachment; filename=carta.zip; size=3')).toBe('carta.zip');
		expect(parseContentDispositionFilename('attachment; filename="../../etc/passwd"')).toBe('passwd');
		expect(parseContentDispositionFilename('attachment')).toBeNull();
		expect(parseContentDispositionFilename(null)).toBeNull();
		expect(parseContentDispositionFilename('attachment; filename=" "')).toBeNull();
		expect(parseContentDispositionFilename('attachment; filename="pasta/"')).toBeNull();
	});

	it('nome padrão para PDF e pacote', () => {
		expect(buildFallbackExportFilename('CI-1', 2, 'pdf')).toBe('CARTA_IMAGEM_CI-1_v2.pdf');
		expect(buildFallbackExportFilename('CI-1', 2, 'zip')).toBe('PACOTE_CI-1_v2.zip');
	});
});
