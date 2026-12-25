// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient } from '@/lib/api/client';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { getStoredOperator, resetTokenStoreForTesting, setAccessToken } from '@/lib/api/tokenStore';
import { listAuditLogs, toIsoUtcDateTime } from '@/lib/audit/auditService';
import { fetchCurrentProfile, loginWithCredentials, logoutSession, restoreSessionFromCookie } from '@/lib/auth/authService';
import { createCase, getCaseById, listCases, updateCaseAnnotations, updateCaseMetadata } from '@/lib/cases/caseService';
import { requestRunExport, getRunExportMetadata, triggerBrowserBlobDownload } from '@/lib/exports/exportService';
import { verifyIntegrityByFile, verifyIntegrityByHash } from '@/lib/integrity/integrityService';
import { adjustRunFeatureGeometry, confirmAllFeaturesOfRuns, confirmAllRunFeatures, fetchRunRasterBlob, fetchRunSharpImage, fetchRunWaybackTimeline, listRunFeaturesGeoJson, reviewRunFeature } from '@/lib/runs/curationService';
import { createRun, generateIdempotencyKey, getRunById, streamRunEvents } from '@/lib/runs/runService';
import { getCountryOutline, getMunicipalityGeometry, getStateOutline, listTerritoryStates, searchMunicipalities } from '@/lib/territories/territoryService';
import { createUser, listUsers, updateUser } from '@/lib/users/userService';
import { fakeApiClient } from './helpers/fakeApiClient';

const UUID = '0b1b6d3e-5a1a-4c53-9d5b-6c5c0a3f2a10';
const BASE = 'http://api.test';
const user = { id: 'u1', role: 'analyst', fullName: 'Fulano', email: 'a@b.c' };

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

beforeEach(() => resetTokenStoreForTesting());

describe('auditoria', () => {
	it('limpa os filtros antes de consultar e limita a página a 100 itens', async () => {
		const { client, lastOptions } = fakeApiClient();

		await listAuditLogs({ cursorSeqId: 10.7, limit: 500, actorUserId: ' u ', action: 'case_created', entityType: ' analysis_case ', entityId: ' e ', correlationId: ' c ', from: ' 2026-01-01 ', to: ' 2026-02-01 ' }, client);
		expect(lastOptions().params?.query).toEqual({ cursorSeqId: 10, limit: 100, actorUserId: 'u', action: 'case_created', entityType: 'analysis_case', entityId: 'e', correlationId: 'c', from: '2026-01-01', to: '2026-02-01' });

		await listAuditLogs({ cursorSeqId: -1, limit: 0, actorUserId: '  ' }, client);
		expect(lastOptions().params).toEqual({});
		await listAuditLogs(undefined, client);
		expect(lastOptions().params).toEqual({});
	});

	it('converte data local para ISO UTC e ignora valor vazio ou inválido', () => {
		expect(toIsoUtcDateTime('2026-03-01T12:00:00Z')).toBe('2026-03-01T12:00:00.000Z');
		expect(toIsoUtcDateTime('  ')).toBeUndefined();
		expect(toIsoUtcDateTime('ontem')).toBeUndefined();
	});
});

describe('login e sessão', () => {
	it('entra com e-mail normalizado e guarda a sessão em memória', async () => {
		const { client, lastOptions } = fakeApiClient({ accessToken: 'tk', expiresInSeconds: 900, user });

		await loginWithCredentials({ email: '  A@B.C ', password: 'segredo' }, client);

		expect(lastOptions().body).toEqual({ email: 'a@b.c', password: 'segredo' });
		expect(getStoredOperator()).toMatchObject({ id: 'u1' });
	});

	it('lê o perfil atual e encerra a sessão mesmo quando a API falha', async () => {
		const profile = fakeApiClient(user);
		expect(await fetchCurrentProfile(profile.client)).toMatchObject({ id: 'u1' });

		setAccessToken('tk', 900);
		const failing = { POST: vi.fn(async () => { throw new Error('rede'); }) } as never;
		await logoutSession(failing);
		await logoutSession(fakeApiClient().client);
	});

	it('restaura a sessão pelo cookie: sem cookie, com operador salvo, buscando o perfil ou falhando', async () => {
		const noCookie = fetchSequence([new Response('', { status: 401 })]);
		expect(await restoreSessionFromCookie({ baseUrl: BASE, fetchImpl: noCookie.fn })).toBeNull();

		const withProfile = fetchSequence([
			new Response(JSON.stringify({ accessToken: 'tk' })),
			new Response(JSON.stringify(user)),
		]);
		expect(await restoreSessionFromCookie({ baseUrl: BASE, fetchImpl: withProfile.fn })).toMatchObject({ accessToken: 'tk', user: { id: 'u1' } });

		const stored = fetchSequence([new Response(JSON.stringify({ accessToken: 'tk2', user }))]);
		expect(await restoreSessionFromCookie({ baseUrl: BASE, fetchImpl: stored.fn })).toMatchObject({ accessToken: 'tk2' });

		resetTokenStoreForTesting();
		const profileFails = fetchSequence([new Response(JSON.stringify({ accessToken: 'tk3' })), problemResponse(500)]);
		expect(await restoreSessionFromCookie({ baseUrl: BASE, fetchImpl: profileFails.fn })).toBeNull();
	});

	it('usa o cliente padrão da API quando não recebe opções', async () => {
		const globalFetch = vi.fn()
			.mockResolvedValueOnce(new Response(JSON.stringify({ accessToken: 'tk' })))
			.mockResolvedValueOnce(new Response(JSON.stringify(user), { headers: { 'content-type': 'application/json' } }));
		vi.stubGlobal('fetch', globalFetch);

		expect(await restoreSessionFromCookie()).toMatchObject({ accessToken: 'tk' });
		vi.unstubAllGlobals();
	});
});

describe('casos', () => {
	it('limpa os filtros da listagem', async () => {
		const { client, lastOptions } = fakeApiClient();

		await listCases({ q: ' lote ', stateUf: ' ro ', municipalityIbge: ' 1100304 ', bbox: ' 1,2,3,4 ', status: 'no_runs', createdBy: ' u ', from: ' a ', to: ' b ', page: 2.9, limit: 999 }, client);
		expect(lastOptions().params?.query).toEqual({ q: 'lote', stateUf: 'RO', municipalityIbge: '1100304', bbox: '1,2,3,4', status: 'no_runs', createdBy: 'u', from: 'a', to: 'b', page: 2, limit: 100 });

		await listCases({ page: 0, limit: 0 }, client);
		expect(lastOptions().params).toEqual({});
		await listCases(undefined, client);
		expect(lastOptions().params).toEqual({});
	});

	it('cria, consulta e atualiza caso com textos aparados e vazios virando null', async () => {
		const { client, lastOptions } = fakeApiClient({ id: 'c1' });
		const aoi = { type: 'Polygon', coordinates: [] } as never;

		await createCase({ title: '  Lote  ', externalRef: ' ', description: ' texto ', aoiGeoJson: aoi }, client);
		expect(lastOptions().body).toMatchObject({ title: 'Lote', externalRef: null, description: 'texto' });
		await createCase({ title: 'Lote', aoiGeoJson: aoi }, client);
		expect(lastOptions().body).toMatchObject({ externalRef: null, description: null });
		await createCase({ title: 'Lote', externalRef: ' REF-9 ', aoiGeoJson: aoi }, client);
		expect(lastOptions().body).toMatchObject({ externalRef: 'REF-9' });

		await getCaseById('c1', client);
		expect(lastOptions().params?.path).toEqual({ caseId: 'c1' });
		await updateCaseAnnotations('c1', { damageGeoJson: null, referencePoint: null }, client);
		expect(lastOptions().body).toEqual({ damageGeoJson: null, referencePoint: null });

		await updateCaseMetadata('c1', { title: ' Novo ', externalRef: ' ref ', description: ' ' }, client);
		expect(lastOptions().body).toEqual({ title: 'Novo', externalRef: 'ref', description: null });
		await updateCaseMetadata('c1', { externalRef: null, description: ' d ' }, client);
		expect(lastOptions().body).toMatchObject({ externalRef: null, description: 'd' });
	});
});

describe('territórios e usuários', () => {
	it('consulta divisão territorial', async () => {
		const { client, lastOptions } = fakeApiClient();

		await listTerritoryStates(client);
		await searchMunicipalities({ uf: ' ro ', q: ' vil ', limit: 500 }, client);
		expect(lastOptions().params?.query).toEqual({ uf: 'RO', q: 'vil', limit: 100 });
		await searchMunicipalities({ limit: 0 }, client);
		expect(lastOptions().params).toEqual({});
		await searchMunicipalities(undefined, client);
		await getMunicipalityGeometry('1100304', client);
		expect(lastOptions().params?.path).toEqual({ ibgeCode: '1100304' });
		await getStateOutline('RO', client);
		await getCountryOutline(client);
	});

	it('lista, cria e atualiza usuários com dados limpos', async () => {
		const { client, lastOptions } = fakeApiClient();

		await listUsers({ role: 'analyst', active: 'true' }, client);
		expect(lastOptions().params?.query).toEqual({ role: 'analyst', active: 'true' });
		await listUsers({ active: 'talvez' as never }, client);
		expect(lastOptions().params).toEqual({});
		await listUsers(undefined, client);

		await createUser({ fullName: ' Ana ', registrationCode: ' 123 ', email: ' ANA@X.COM ', password: 'senha-forte-12', role: 'analyst' }, client);
		expect(lastOptions().body).toEqual({ fullName: 'Ana', registrationCode: '123', email: 'ana@x.com', password: 'senha-forte-12', role: 'analyst' });

		await updateUser('u1', { fullName: ' Ana B ', role: 'auditor', active: false }, client);
		expect(lastOptions().body).toEqual({ fullName: 'Ana B', role: 'auditor', active: false });
		await updateUser('u1', {}, client);
		expect(lastOptions().body).toEqual({});
	});
});

describe('exportação', () => {
	it('valida chave e observações, normaliza o corpo e consulta metadados', async () => {
		const { client, lastOptions } = fakeApiClient();

		await expect(requestRunExport('r1', {}, 'invalida', client)).rejects.toBeInstanceOf(ApiProblemError);
		await expect(requestRunExport('r1', { observations: 'x'.repeat(601) }, UUID, client)).rejects.toBeInstanceOf(ApiProblemError);

		await requestRunExport('r1', { observations: '  ', t0WaybackReleaseNum: 5, t1WaybackReleaseNum: 6 }, UUID, client);
		expect(lastOptions().body).toEqual({ paperFormat: 'A3', observations: null, t0WaybackReleaseNum: 5, t1WaybackReleaseNum: 6 });
		await requestRunExport('r1', { paperFormat: 'A4', observations: ' texto ' }, UUID, client);
		expect(lastOptions().body).toEqual({ paperFormat: 'A4', observations: 'texto' });

		await getRunExportMetadata('r1', client);
	});

	it('dispara o download no navegador e limpa o endereço temporário', () => {
		vi.useFakeTimers();
		const create = vi.fn(() => 'blob:x');
		const revoke = vi.fn();
		Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke });
		const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);

		triggerBrowserBlobDownload(new Blob(['x']), 'carta.pdf');
		vi.advanceTimersByTime(2000);

		expect(click).toHaveBeenCalledOnce();
		expect(revoke).toHaveBeenCalledWith('blob:x');
		vi.useRealTimers();
		click.mockRestore();
	});

	it('não faz nada fora do navegador', () => {
		const original = URL.createObjectURL;
		Object.assign(URL, { createObjectURL: undefined });
		expect(() => triggerBrowserBlobDownload(new Blob(['x']), 'carta.pdf')).not.toThrow();
		Object.assign(URL, { createObjectURL: original });
	});
});

describe('verificação de integridade', () => {
	const HASH = 'a'.repeat(64);

	it('verifica por hash e recusa hash malformado', async () => {
		const { client, lastOptions } = fakeApiClient({ authentic: true });

		await expect(verifyIntegrityByHash('curto', client)).rejects.toBeInstanceOf(ApiProblemError);
		await verifyIntegrityByHash(` ${HASH.toUpperCase()} `, client);
		expect(lastOptions().body).toEqual({ sha256: HASH });
	});

	it('verifica por arquivo e recusa extensão, tamanho zero e tamanho excessivo', async () => {
		await expect(verifyIntegrityByFile(new File(['x'], 'a.txt'))).rejects.toMatchObject({ status: 400 });
		await expect(verifyIntegrityByFile(new File([], 'a.pdf'))).rejects.toMatchObject({ status: 400 });
		const huge = { size: 101 * 1024 * 1024, name: 'a.pdf' } as unknown as File;
		await expect(verifyIntegrityByFile(huge)).rejects.toMatchObject({ status: 413 });
	});

	it('envia o arquivo, renova a sessão no 401 e propaga erro da API', async () => {
		setAccessToken('velho', 900);
		const ok = fetchSequence([
			new Response('', { status: 401 }),
			new Response(JSON.stringify({ accessToken: 'novo' })),
			new Response(JSON.stringify({ authentic: true })),
		]);
		const result = await verifyIntegrityByFile(new File(['pdf'], 'carta.pdf'), { baseUrl: BASE, fetchImpl: ok.fn });

		expect(result).toEqual({ authentic: true });
		expect(ok.calls[2]!.headers.get('authorization')).toBe('Bearer novo');

		const named = fetchSequence([new Response(JSON.stringify({ authentic: false }))]);
		await verifyIntegrityByFile(new Blob(['x']), { baseUrl: BASE, fetchImpl: named.fn, fileName: ' pacote.zip ' });

		resetTokenStoreForTesting();
		const failing = fetchSequence([problemResponse(422)]);
		await expect(verifyIntegrityByFile(new File(['pdf'], 'carta.pdf'), { baseUrl: BASE, fetchImpl: failing.fn })).rejects.toBeInstanceOf(ApiProblemError);
	});

	it('sem opções usa o endereço da configuração e o fetch global', async () => {
		const globalFetch = vi.fn(async () => new Response(JSON.stringify({ authentic: true })));
		vi.stubGlobal('fetch', globalFetch);
		resetTokenStoreForTesting();

		await expect(verifyIntegrityByFile(new File(['pdf'], 'carta.pdf'))).resolves.toEqual({ authentic: true });
		expect(globalFetch).toHaveBeenCalledTimes(1);
		vi.unstubAllGlobals();
	});

	it('usa nome padrão quando o Blob não tem nome', async () => {
		const sent = fetchSequence([new Response(JSON.stringify({ authentic: true }))]);
		await verifyIntegrityByFile(new Blob(['x']), { baseUrl: BASE, fetchImpl: sent.fn });
		expect(sent.calls).toHaveLength(1);
	});
});

describe('execuções e curadoria', () => {
	it('cria execução com chave de idempotência válida e consulta detalhe', async () => {
		const { client, lastOptions } = fakeApiClient();

		await expect(createRun('c1', {} as never, 'invalida', client)).rejects.toBeInstanceOf(ApiProblemError);
		await createRun('c1', {} as never, ` ${UUID} `, client);
		expect(lastOptions()).toMatchObject({ params: { header: { 'idempotency-key': UUID } } });
		await getRunById('r1', client);
		expect(generateIdempotencyKey()).toMatch(/^[0-9a-f-]{36}$/);
	});

	it('gera chave de idempotência sem randomUUID', () => {
		vi.stubGlobal('crypto', {});
		expect(generateIdempotencyKey()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
		vi.unstubAllGlobals();
	});

	it('lista polígonos com filtros e recusa resposta que não é FeatureCollection', async () => {
		const good = fakeApiClient({ type: 'FeatureCollection', features: [] });
		await listRunFeaturesGeoJson('r1', { class: 'deforestation', reviewStatus: 'pending', limit: 10 } as never, good.client);
		expect(good.lastOptions().params?.query).toMatchObject({ format: 'geojson', limit: 10, class: 'deforestation', reviewStatus: 'pending' });
		await listRunFeaturesGeoJson('r1', undefined, good.client);
		expect(good.lastOptions().params?.query).toEqual({ format: 'geojson', limit: 500 });

		const bad = fakeApiClient({ items: [] });
		await expect(listRunFeaturesGeoJson('r1', undefined, bad.client)).rejects.toBeInstanceOf(ApiProblemError);
	});

	it('revisa polígono: descarte exige justificativa, confirmação limpa o motivo', async () => {
		const { client, lastOptions } = fakeApiClient();

		await expect(reviewRunFeature('r1', 'f1', { reviewStatus: 'dismissed_noise', dismissalReason: 'curto' }, client)).rejects.toBeInstanceOf(ApiProblemError);
		await expect(reviewRunFeature('r1', 'f1', { reviewStatus: 'dismissed_noise' }, client)).rejects.toBeInstanceOf(ApiProblemError);
		await reviewRunFeature('r1', 'f1', { reviewStatus: 'dismissed_noise', dismissalReason: '  sombra de nuvem sobre a mata  ' }, client);
		expect(lastOptions().body).toEqual({ reviewStatus: 'dismissed_noise', dismissalReason: 'sombra de nuvem sobre a mata' });
		await reviewRunFeature('r1', 'f1', { reviewStatus: 'confirmed', dismissalReason: 'ignorado' }, client);
		expect(lastOptions().body).toEqual({ reviewStatus: 'confirmed', dismissalReason: null });

		await adjustRunFeatureGeometry('r1', 'f1', null, client);
		expect(lastOptions().body).toEqual({ geomGeoJson: null });
	});

	it('confirma todas as marcações de uma execução e soma as de várias', async () => {
		const { client, lastOptions } = fakeApiClient({ runId: 'r1', confirmedCount: 3 });

		expect(await confirmAllRunFeatures('r1', client)).toBe(3);
		expect(lastOptions().params?.path).toEqual({ runId: 'r1' });
		expect(await confirmAllFeaturesOfRuns(['r1', 'r2'], client)).toBe(6);
		expect(await confirmAllFeaturesOfRuns([], client)).toBe(0);
	});

	it('baixa evidência PNG com ampliação limitada, renova sessão e propaga erro', async () => {
		await expect(fetchRunRasterBlob('x', 't0_rgb')).rejects.toBeInstanceOf(ApiProblemError);
		await expect(fetchRunRasterBlob(UUID, 'outro' as never)).rejects.toBeInstanceOf(ApiProblemError);

		const ok = fetchSequence([new Response('png'), new Response('png'), new Response('png')]);
		await fetchRunRasterBlob(UUID, 't0_rgb', { baseUrl: BASE, fetchImpl: ok.fn, upscale: 9 as never });
		await fetchRunRasterBlob(UUID, 't1_rgb', { baseUrl: BASE, fetchImpl: ok.fn, upscale: 1 });
		await fetchRunRasterBlob(UUID, 't1_rgb', { baseUrl: BASE, fetchImpl: ok.fn });
		expect(ok.calls.map((call) => new URL(call.url).search)).toEqual(['?upscale=4', '', '']);

		const failing = fetchSequence([problemResponse(404)]);
		await expect(fetchRunRasterBlob(UUID, 't0_rgb', { baseUrl: BASE, fetchImpl: failing.fn })).rejects.toBeInstanceOf(ApiProblemError);
	});

	it('pede a imagem de 2 m da execução e devolve só a imagem', async () => {
		const image = { acquiredAt: '2023-07-12', sensor: 'CBERS', coordinates: [], imageDataUri: 'data:,' };
		const { client, lastOptions } = fakeApiClient({ image });

		await expect(fetchRunSharpImage(UUID, { client })).resolves.toEqual(image);
		expect(lastOptions().params?.path).toEqual({ runId: UUID });

		// Sem cliente informado, usa o da aplicação
		const appClient = vi.spyOn(apiClient, 'GET').mockResolvedValue({ data: { image: null }, response: new Response() } as never);
		await expect(fetchRunSharpImage(UUID)).resolves.toBeNull();
		appClient.mockRestore();
	});

	it('consulta o histórico em alta resolução só com identificador válido', async () => {
		const { client, lastOptions } = fakeApiClient();

		await expect(fetchRunWaybackTimeline('x', client)).rejects.toBeInstanceOf(ApiProblemError);
		await fetchRunWaybackTimeline(` ${UUID} `, client);
		expect(lastOptions().params?.path).toEqual({ runId: UUID });
	});
});

describe('stream de eventos da execução', () => {
	function sseResponse(chunks: string[]) {
		const encoder = new TextEncoder();
		return new Response(new ReadableStream({
			start(controller) {
				for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
				controller.close();
			},
		}));
	}

	it('entrega eventos e batimentos do stream', async () => {
		const events: unknown[] = [];
		let beats = 0;
		const sse = fetchSequence([sseResponse([': ping\n\n', 'event: progress\ndata: {"step":"x"}\n\n'])]);

		await streamRunEvents(UUID, { onEvent: (event) => events.push(event), onHeartbeat: () => { beats += 1; } }, { baseUrl: BASE, fetchImpl: sse.fn });

		expect(events).toHaveLength(1);
		expect(beats).toBe(1);
		expect(sse.calls[0]!.headers.get('accept')).toBe('text/event-stream');
	});

	it('recusa identificador inválido, propaga erro da API e aceita resposta sem corpo', async () => {
		await expect(streamRunEvents('x', { onEvent: vi.fn() })).rejects.toBeInstanceOf(ApiProblemError);

		const failing = fetchSequence([problemResponse(403)]);
		await expect(streamRunEvents(UUID, { onEvent: vi.fn() }, { baseUrl: BASE, fetchImpl: failing.fn })).rejects.toBeInstanceOf(ApiProblemError);

		const noBody = fetchSequence([new Response(null, { status: 204 })]);
		await streamRunEvents(UUID, { onEvent: vi.fn() }, { baseUrl: BASE, fetchImpl: noBody.fn });
	});

});
