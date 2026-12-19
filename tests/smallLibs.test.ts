import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiProblemError, messageFromError, parseProblemResponse } from '@/lib/api/problemDetails';
import {
	buildSwipeAoiFeatureCollection,
	computeFeaturePolygonBbox,
	computeWaybackSentinelGapDays,
	filterAndSortFeatures,
} from '@/lib/runs/curationLogic';
import {
	deriveIdempotencyFingerprint,
	resolveDefaultProgressForStatus,
	resolvePipelineStepIndex,
} from '@/lib/runs/runStages';
import { createSseFrameParser, parseRunSsePayload, type ParsedRunSseEvent } from '@/lib/runs/sseParser';
import { listSeriesExports, requestSeriesExport } from '@/lib/series/seriesService';
import type { RunStatus } from '@/types/api';
import { fakeApiClient } from './helpers/fakeApiClient';

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('erro da API (problem details)', () => {
	it('a mensagem do erro usa detalhe, depois título, depois um texto padrão', () => {
		const base = { type: 'x', status: 400, code: 'ERR', instance: '', correlationId: '' };
		expect(new ApiProblemError({ ...base, title: 'Título', detail: 'Detalhe' }).message).toBe('Detalhe');
		expect(new ApiProblemError({ ...base, title: 'Título', detail: '' }).message).toBe('Título');
		expect(new ApiProblemError({ ...base, title: '', detail: '' }).message).toBe('Erro na requisição à API SICAM.');
	});

	it('corpo completo é copiado campo a campo, com parâmetros inválidos filtrados', () => {
		const error = parseProblemResponse(422, {
			type: 'https://erro',
			title: 'Inválido',
			status: 400,
			code: 'ERR_X',
			detail: 'Detalhe.',
			instance: '/caso',
			correlationId: 'abc',
			invalidParams: [{ field: 'a', reason: 'b' }, { field: 'a' }, null, 'x'],
		});
		expect(error).toMatchObject({ status: 400, code: 'ERR_X', title: 'Inválido', detail: 'Detalhe.', instance: '/caso', correlationId: 'abc' });
		expect(error.invalidParams).toEqual([{ field: 'a', reason: 'b' }]);
	});

	it('corpo vazio de campos usa os valores padrão e o status do HTTP', () => {
		const error = parseProblemResponse(503, {}, 'Sem resposta.');
		expect(error).toMatchObject({ code: 'ERR_HTTP_503', title: 'Erro de processamento na API', detail: 'Sem resposta.', status: 503, instance: '', correlationId: '' });
		expect(error.invalidParams).toBeUndefined();
	});

	it('lista de parâmetros que fica vazia depois do filtro não vira campo', () => {
		expect(parseProblemResponse(400, { invalidParams: [{ x: 1 }] }).invalidParams).toBeUndefined();
		expect(parseProblemResponse(400, { invalidParams: 'x' }).invalidParams).toBeUndefined();
	});

	it('corpo que não é objeto usa o texto, se houver, ou a mensagem padrão', () => {
		expect(parseProblemResponse(500, 'Falha do proxy').detail).toBe('Falha do proxy');
		expect(parseProblemResponse(500, '   ', 'Padrão').detail).toBe('Padrão');
		expect(parseProblemResponse(500, [1, 2]).detail).toContain('Falha inesperada');
		expect(parseProblemResponse(500, null).code).toBe('ERR_HTTP_500');
	});

	it('status que não é número finito usa o do HTTP', () => {
		expect(parseProblemResponse(502, { status: Number.NaN }).status).toBe(502);
	});
});

describe('eventos em tempo real (SSE)', () => {
	it('descarta nome desconhecido, JSON quebrado e dados que não são objeto', () => {
		expect(parseRunSsePayload('outro', '{}', null)).toBeNull();
		expect(parseRunSsePayload('progress', '{', null)).toBeNull();
		expect(parseRunSsePayload('progress', 'null', null)).toBeNull();
		expect(parseRunSsePayload('progress', '[1]', null)).toBeNull();
		expect(parseRunSsePayload('progress', '3', null)).toBeNull();
	});

	it('reconhece os seis eventos', () => {
		for (const name of ['snapshot', 'progress', 'run.ready_for_review', 'export.frozen', 'run.failed', 'export.failed']) {
			expect(parseRunSsePayload(name, '{"a":1}', '7')).toMatchObject({ event: name, id: '7', data: { a: 1 } });
		}
	});

	it('analisador por pedaços: comentários, campos sem dois-pontos, quadros vazios e final sem linha em branco', () => {
		const events: ParsedRunSseEvent[] = [];
		const comments: string[] = [];
		const parser = createSseFrameParser({ onEvent: (event) => events.push(event), onComment: (text) => comments.push(text) });

		parser.feed('');
		parser.feed(': keepalive\n\n');
		parser.feed('\n\n\n\n');
		parser.feed('id: 1\nevent: progress\ndata: {"a"');
		parser.feed(':1}\n\r\n');
		parser.feed('event\ndata:{"b":2}\n\nevent: export.frozen\ndata: {"c":3}');
		parser.flush();
		parser.flush();

		expect(comments).toEqual(['keepalive']);
		expect(events.map((event) => event.event)).toEqual(['progress', 'export.frozen']);
		expect(events[0]).toMatchObject({ id: '1', data: { a: 1 } });
	});

	it('quadro sem dados e sem função de comentário é ignorado', () => {
		const events: ParsedRunSseEvent[] = [];
		const parser = createSseFrameParser({ onEvent: (event) => events.push(event) });
		parser.feed(': só comentário\n\nevent: progress\n\n');
		parser.flush();

		expect(events).toEqual([]);
	});
});

describe('etapas da execução', () => {
	const ALL: RunStatus[] = ['queued', 'fetching_bands', 'processing_ndvi', 'vectorizing', 'ready_for_review', 'exporting', 'frozen', 'failed'];

	it('cada estado tem etapa e texto de progresso', () => {
		expect(ALL.map(resolvePipelineStepIndex)).toEqual([0, 1, 2, 3, 4, 4, 4, -1]);
		const defaults = ALL.map((status) => resolveDefaultProgressForStatus(status));
		expect(defaults.map((item) => item.progressPct)).toEqual([0, 25, 60, 85, 100, 90, 100, 100]);
		expect(defaults.every((item) => item.stepText.length > 0)).toBe(true);
	});

	it('a impressão digital muda com os parâmetros personalizados e ignora-os nos presets', () => {
		const run = (presetName: 'CUSTOM' | 'TECHNICAL_STANDARD', kernel: number) => ({
			t0: { provider: 'aws_earth_search', collection: 'c', itemIds: ['a'] },
			t1: { provider: 'aws_earth_search', collection: 'c', itemIds: ['b'] },
			presetName,
			customParams: { ndviForestMin: 0.5, ndviClearedMax: 0.3, deforestationDeltaMax: -0.2, degradationDeltaMax: -0.1, regrowthStartMax: 0.3, regrowthEndMin: 0.5, regrowthDeltaMin: 0.2, morphologicalKernel: kernel, minMappingUnitHa: 0.5 },
		}) as never;

		expect(deriveIdempotencyFingerprint('c1', null)).toBe('c1::incomplete');
		expect(deriveIdempotencyFingerprint('c1', run('CUSTOM', 3))).not.toBe(deriveIdempotencyFingerprint('c1', run('CUSTOM', 0)));
		expect(deriveIdempotencyFingerprint('c1', run('TECHNICAL_STANDARD', 3))).toBe(deriveIdempotencyFingerprint('c1', run('TECHNICAL_STANDARD', 0)));
		expect(deriveIdempotencyFingerprint('c1', { ...(run('CUSTOM', 3) as object), customParams: null } as never)).toContain('"customParams":null');
	});
});

describe('regras da curadoria', () => {
	it('diferença em dias entre safra Wayback e cena, com data só ou com hora', () => {
		expect(computeWaybackSentinelGapDays('2024-01-10', '2024-01-20T12:00:00Z')).toBe(10);
		expect(computeWaybackSentinelGapDays('2024-01-10T12:00:00Z', '2024-01-20T12:00:00Z')).toBe(10);
		expect(computeWaybackSentinelGapDays(null, '2024-01-20T12:00:00Z')).toBeNull();
		expect(computeWaybackSentinelGapDays('2024-01-10', undefined)).toBeNull();
		expect(computeWaybackSentinelGapDays('lixo', '2024-01-20T12:00:00Z')).toBeNull();
		expect(computeWaybackSentinelGapDays('2024-01-10', 'lixo')).toBeNull();
	});

	it('caixa do polígono detectado, com casos sem anel ou com coordenada inválida', () => {
		expect(computeFeaturePolygonBbox({ type: 'Polygon', coordinates: [[[1, 2], [3, 4], [1, 2]]] })).toEqual([1, 2, 3, 4]);
		expect(computeFeaturePolygonBbox({ type: 'Polygon', coordinates: [] })).toBeNull();
		expect(computeFeaturePolygonBbox({ type: 'Polygon', coordinates: [[]] })).toBeNull();
		expect(computeFeaturePolygonBbox(undefined as never)).toBeNull();
		expect(computeFeaturePolygonBbox({ type: 'Polygon', coordinates: [[[Number.NaN, 2], [3, 4]]] })).toBeNull();
	});

	it('filtra por classe e por estado de revisão e ordena por área e sequência', () => {
		const item = (id: string, areaHa: number, featureSequence: number, featureClass: string, reviewStatus: string) =>
			({ id, geometry: null, properties: { areaHa, featureSequence, featureClass, reviewStatus } }) as never;
		const list = [item('a', 1, 2, 'deforestation', 'confirmed'), item('b', 5, 1, 'deforestation', 'auto_detected'), item('c', 1, 1, 'regrowth', 'confirmed')];
		const ids = (result: Array<{ id: string }>) => result.map((feature) => feature.id);

		expect(ids(filterAndSortFeatures(list, { featureClass: 'all', reviewStatus: 'all' }))).toEqual(['b', 'c', 'a']);
		expect(ids(filterAndSortFeatures(list, { featureClass: 'deforestation', reviewStatus: 'all' }))).toEqual(['b', 'a']);
		expect(ids(filterAndSortFeatures(list, { featureClass: 'all', reviewStatus: 'confirmed' }))).toEqual(['c', 'a']);
	});

	it('camadas da AOI no comparador: vazio, anel fechado, anel aberto e sem anel', () => {
		expect(buildSwipeAoiFeatureCollection(null).features).toEqual([]);

		const closed = buildSwipeAoiFeatureCollection({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] });
		expect(closed.features.filter((item) => item.properties?.kind === 'aoi_vertex')).toHaveLength(3);

		const open = buildSwipeAoiFeatureCollection({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1]]] });
		expect(open.features.filter((item) => item.properties?.kind === 'aoi_vertex')).toHaveLength(3);

		const noRing = buildSwipeAoiFeatureCollection({ type: 'Polygon', coordinates: [] });
		expect(noRing.features).toHaveLength(1);
		const noCoordinates = buildSwipeAoiFeatureCollection({ type: 'Polygon' } as never);
		expect(noCoordinates.features).toHaveLength(1);
	});
});

describe('serviços da série', () => {
	it('pedir exportação manda a chave de idempotência; sem crypto ela continua válida e diferente a cada pedido', async () => {
		const { client, lastOptions } = fakeApiClient({ exportId: 'e1' });
		await requestSeriesExport('s1', { paperFormat: 'A4' } as never, client);
		expect((lastOptions().params as { header: Record<string, string> }).header['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);

		const keyOf = () => (lastOptions().params as { header: Record<string, string> }).header['idempotency-key']!;
		const withCrypto = keyOf();

		// Página em HTTP (rede interna): sem crypto, a chave NÃO pode ser fixa, ou o segundo pedido com outros parâmetros é recusado
		vi.stubGlobal('crypto', undefined);
		await requestSeriesExport('s1', { paperFormat: 'A4' } as never, client);
		const first = keyOf();
		await requestSeriesExport('s1', { paperFormat: 'A3' } as never, client);
		expect(first).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
		expect(keyOf()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
		expect(keyOf()).not.toBe(first);
		expect(first).not.toBe(withCrypto);
	});

	it('lista as exportações da série', async () => {
		const { client, lastOptions } = fakeApiClient({ items: [] });
		expect(await listSeriesExports('s1', client)).toEqual({ items: [] });
		expect(lastOptions().params?.path).toEqual({ seriesId: 's1' });
	});
});

describe('mensagem de erro para o operador', () => {
	it('usa o texto da API quando o erro veio dela e o padrão nos demais casos', () => {
		const apiError = new ApiProblemError({ type: 'x', title: 'Título', status: 409, code: 'ERR_X', detail: 'Detalhe da API.' } as never);

		expect(messageFromError(apiError, 'Padrão')).toBe('Detalhe da API.');
		expect(messageFromError(new Error('rede'), 'Padrão')).toBe('Padrão');
		expect(messageFromError('texto solto', 'Padrão')).toBe('Padrão');
	});
});
