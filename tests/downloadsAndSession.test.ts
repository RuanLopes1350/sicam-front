import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { fetchWithSession, filenameFromHeader, generateRequestId, readBodySafely, throwProblemFrom } from '@/lib/api/sessionFetch';
import { resetTokenStoreForTesting, setAccessToken } from '@/lib/api/tokenStore';
import { fetchBrandingLogo, fileToLogoBody, getBranding, MAX_LOGO_BYTES, updateBranding } from '@/lib/branding/brandingService';
import { downloadExportArtifact } from '@/lib/exports/exportService';
import { fetchScenePreviewBlob } from '@/lib/scenes/sceneService';
import { downloadSeriesCsv, downloadSeriesExportArtifact } from '@/lib/series/seriesService';

const BASE = 'http://api.test';
const EXPORT_ID = '0b1b6d3e-5a1a-4c53-9d5b-6c5c0a3f2a10';

function problem(status: number, code = 'ERR_RESOURCE_NOT_FOUND') {
	return new Response(JSON.stringify({ type: 'about:blank', title: 'Erro', status, code, detail: 'falhou', instance: '/x', correlationId: 'c' }), {
		status,
		headers: { 'content-type': 'application/problem+json' },
	});
}

// fetch falso: devolve as respostas na ordem; refresh de sessão aparece como chamada POST
function fakeFetch(responses: Response[]) {
	const calls: Request[] = [];
	const fn = vi.fn(async (input: Request) => {
		calls.push(input);
		return responses.shift() ?? new Response('sobrou', { status: 500 });
	});
	return { fn, calls };
}

describe('sessionFetch', () => {
	beforeEach(() => resetTokenStoreForTesting());

	it('gera identificador de requisição e lê corpo JSON, texto ou vazio', async () => {
		expect(generateRequestId()).toMatch(/^[0-9a-f-]{36}$/);
		expect(await readBodySafely(new Response('{"a":1}'))).toEqual({ a: 1 });
		expect(await readBodySafely(new Response('texto puro'))).toBe('texto puro');
		expect(await readBodySafely(new Response(''))).toBeNull();
	});

	it('sem randomUUID (página em HTTP) ainda gera um identificador diferente a cada vez', () => {
		vi.stubGlobal('crypto', {});
		const first = generateRequestId();
		expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
		expect(generateRequestId()).not.toBe(first);
		vi.unstubAllGlobals();
	});

	it('extrai o nome do arquivo do cabeçalho', () => {
		expect(filenameFromHeader('attachment; filename="carta.pdf"')).toBe('carta.pdf');
		expect(filenameFromHeader('attachment; filename=carta.zip')).toBe('carta.zip');
		expect(filenameFromHeader(null)).toBeNull();
	});

	it('manda o token e devolve a resposta sem lançar erro por status', async () => {
		setAccessToken('token-1', 900);
		const { fn, calls } = fakeFetch([new Response('ok')]);

		const response = await fetchWithSession('/api/v1/x', { baseUrl: `${BASE}/`, fetchImpl: fn });

		expect(await response.text()).toBe('ok');
		expect(calls[0]!.url).toBe(`${BASE}/api/v1/x`);
		expect(calls[0]!.headers.get('authorization')).toBe('Bearer token-1');
	});

	it('renova a sessão uma vez quando a API responde 401 e repete o pedido', async () => {
		setAccessToken('velho', 900);
		const { fn, calls } = fakeFetch([
			new Response('', { status: 401 }),
			new Response(JSON.stringify({ accessToken: 'novo', expiresInSeconds: 900 })),
			new Response('depois'),
		]);

		const response = await fetchWithSession('/api/v1/x', { baseUrl: BASE, fetchImpl: fn });

		expect(await response.text()).toBe('depois');
		expect(calls[1]!.url).toContain('/auth/refresh');
		expect(calls[2]!.headers.get('authorization')).toBe('Bearer novo');
	});

	it('mantém o 401 quando a renovação falha e sem token não manda Authorization', async () => {
		const { fn, calls } = fakeFetch([new Response('', { status: 401 }), new Response('', { status: 401 })]);

		const response = await fetchWithSession('/api/v1/x', { baseUrl: BASE, fetchImpl: fn });

		expect(response.status).toBe(401);
		expect(calls[0]!.headers.get('authorization')).toBeNull();
	});

	it('usa o fetch global e o endereço configurado quando nada é informado', async () => {
		const globalFetch = vi.fn(async () => new Response('global'));
		vi.stubGlobal('fetch', globalFetch);

		const response = await fetchWithSession('/api/v1/x');

		expect(await response.text()).toBe('global');
		expect(globalFetch).toHaveBeenCalledOnce();
		vi.unstubAllGlobals();
	});

	it('throwProblemFrom transforma a resposta de erro em ApiProblemError', async () => {
		await expect(throwProblemFrom(problem(404))).rejects.toBeInstanceOf(ApiProblemError);
	});
});

describe('downloads autenticados', () => {
	beforeEach(() => {
		resetTokenStoreForTesting();
		setAccessToken('token', 900);
	});

	it('série: baixa CSV e pacote usando nome e hash dos cabeçalhos ou nome padrão', async () => {
		const fetchMock = vi.fn()
			.mockResolvedValueOnce(new Response('a,b', { headers: { 'content-disposition': 'attachment; filename="serie.csv"', 'x-content-sha256': 'abc' } }))
			.mockResolvedValueOnce(new Response('pdf', { headers: { 'x-artifact-sha256': 'def' } }))
			.mockResolvedValueOnce(problem(500));
		vi.stubGlobal('fetch', fetchMock);

		const csv = await downloadSeriesCsv('s1');
		const pdf = await downloadSeriesExportArtifact('e1', 'pdf');

		expect(csv).toMatchObject({ fileName: 'serie.csv', sha256: 'abc' });
		expect(pdf).toMatchObject({ fileName: 'serie-e1.pdf', sha256: 'def' });
		await expect(downloadSeriesExportArtifact('e1', 'zip')).rejects.toBeInstanceOf(ApiProblemError);
		vi.unstubAllGlobals();
	});

	it('exportação: recusa identificador inválido, usa nome do cabeçalho ou nome padrão e propaga erro da API', async () => {
		const meta = { protocolCode: 'CI-2026-000001', runVersion: 2 };
		await expect(downloadExportArtifact('nao-e-uuid', 'pdf', meta)).rejects.toBeInstanceOf(ApiProblemError);
		await expect(downloadExportArtifact(EXPORT_ID, 'txt' as never, meta)).rejects.toBeInstanceOf(ApiProblemError);

		const named = fakeFetch([new Response('x', { headers: { 'content-disposition': 'attachment; filename="../../carta.pdf"', 'x-artifact-sha256': 'h' } })]);
		expect(await downloadExportArtifact(EXPORT_ID, 'pdf', meta, { baseUrl: BASE, fetchImpl: named.fn })).toMatchObject({ fileName: 'carta.pdf', sha256Header: 'h' });

		const unnamed = fakeFetch([new Response('x')]);
		expect((await downloadExportArtifact(EXPORT_ID, 'zip', meta, { baseUrl: BASE, fetchImpl: unnamed.fn })).fileName).toBe('PACOTE_CI-2026-000001_v2.zip');

		const failing = fakeFetch([problem(403, 'ERR_FORBIDDEN')]);
		await expect(downloadExportArtifact(EXPORT_ID, 'pdf', meta, { baseUrl: BASE, fetchImpl: failing.fn })).rejects.toBeInstanceOf(ApiProblemError);
	});

	it('cenas: aceita só caminho seguro do proxy e propaga erro da API', async () => {
		const path = '/api/v1/cases/c1/scenes/preview?token=abc';
		await expect(fetchScenePreviewBlob('https://evil.test/x')).rejects.toBeInstanceOf(ApiProblemError);

		const ok = fakeFetch([new Response('png')]);
		expect(await (await fetchScenePreviewBlob(path, { baseUrl: BASE, fetchImpl: ok.fn })).text()).toBe('png');

		const failing = fakeFetch([problem(404)]);
		await expect(fetchScenePreviewBlob(path, { baseUrl: BASE, fetchImpl: failing.fn })).rejects.toBeInstanceOf(ApiProblemError);
	});
});

describe('marca (logo e cabeçalho da carta)', () => {
	beforeEach(() => {
		resetTokenStoreForTesting();
		setAccessToken('token', 900);
	});

	it('baixa o logo, devolve null quando não existe e propaga outros erros', async () => {
		vi.stubGlobal('fetch', vi.fn()
			.mockResolvedValueOnce(new Response('png'))
			.mockResolvedValueOnce(new Response('', { status: 404 }))
			.mockResolvedValueOnce(problem(500)));

		expect(await (await fetchBrandingLogo())!.text()).toBe('png');
		expect(await fetchBrandingLogo()).toBeNull();
		await expect(fetchBrandingLogo()).rejects.toBeInstanceOf(ApiProblemError);
		vi.unstubAllGlobals();
	});

	it('converte o arquivo de logo para base64 e recusa tipo ou tamanho inválidos', async () => {
		const png = new File([new Uint8Array([1, 2, 3])], 'logo.png', { type: 'image/png' });
		expect(await fileToLogoBody(png)).toEqual({ contentType: 'image/png', dataBase64: btoa('\u0001\u0002\u0003') });

		await expect(fileToLogoBody(new File(['x'], 'logo.gif', { type: 'image/gif' }))).rejects.toThrow('PNG ou JPEG');
		const big = new File([new Uint8Array(MAX_LOGO_BYTES + 1)], 'logo.png', { type: 'image/png' });
		await expect(fileToLogoBody(big)).rejects.toThrow('1 MB');
	});

	it('lê e grava a marca pelo cliente da API', async () => {
		const call = vi.fn(async () => ({ data: { organizationName: 'Batalhão' }, response: new Response(null, { status: 200 }) }));
		const client = { GET: call, PUT: call, PATCH: call, POST: call } as never;

		expect(await getBranding(client)).toMatchObject({ organizationName: 'Batalhão' });
		expect(await updateBranding({ organizationName: 'Batalhão' } as never, client)).toMatchObject({ organizationName: 'Batalhão' });
	});
});
