import { describe, expect, it, vi } from 'vitest';
import {
	createSeries,
	getSeries,
	isSeriesInProgress,
	decideImageReview,
	listImageReviews,
	listMainImageOptions,
	listSeries,
	SERIES_STATUS_META,
} from '../src/lib/series/seriesService';

function fakeClient(responses: Record<string, unknown>) {
	const call = vi.fn(async (path: string) => ({
		data: responses[path],
		response: new Response(null, { status: 200 }),
	}));
	return { GET: call, POST: call } as never;
}

describe('seriesService', () => {
	it('considera planning/running como em andamento', () => {
		expect(isSeriesInProgress('planning')).toBe(true);
		expect(isSeriesInProgress('running')).toBe(true);
		expect(isSeriesInProgress('ready_for_review')).toBe(false);
		expect(Object.keys(SERIES_STATUS_META)).toHaveLength(5);
	});

	it('cria série com Idempotency-Key UUID e lê detalhe/lista', async () => {
		const client = fakeClient({
			'/api/v1/cases/{caseId}/series': { seriesId: 's1', items: [] },
			'/api/v1/series/{seriesId}': { id: 's1' },
		});
		const created = await createSeries('c1', { strategy: 'back_to_forest', presetName: 'TECHNICAL_STANDARD' } as never, client);
		expect(created).toMatchObject({ seriesId: 's1' });
		const post = (client as unknown as { POST: ReturnType<typeof vi.fn> }).POST;
		const opts = post.mock.calls[0]![1] as { params: { header: Record<string, string> } };
		expect(opts.params.header['idempotency-key']).toMatch(/^[0-9a-f-]{36}$/);
		expect(await getSeries('s1', client)).toMatchObject({ id: 's1' });
		expect(await listSeries('c1', client)).toMatchObject({ items: [] });
	});
});

describe('imagens para o mapa principal', () => {
	it('devolve a lista de miniaturas da série', async () => {
		const client = fakeClient({ '/api/v1/series/{seriesId}/main-image-options': { items: [{ sceneId: 'a' }] } });

		expect(await listMainImageOptions('s1', client)).toEqual([{ sceneId: 'a' }]);
	});
});

describe('imagens em dúvida de nuvem', () => {
	it('lista as imagens da série e envia a resposta', async () => {
		const client = fakeClient({ '/api/v1/series/{seriesId}/image-reviews': { items: [{ id: 'r1' }] } });
		expect(await listImageReviews('s1', client)).toEqual([{ id: 'r1' }]);

		const PUT = vi.fn().mockResolvedValue({ data: { id: 'r1', decision: 'approved' }, response: new Response() });
		expect(await decideImageReview('s1', 'r1', 'approved', { PUT } as never)).toMatchObject({ decision: 'approved' });
		expect(PUT).toHaveBeenCalledWith('/api/v1/series/{seriesId}/image-reviews/{reviewId}', {
			params: { path: { seriesId: 's1', reviewId: 'r1' } },
			body: { decision: 'approved' },
		});
	});
});
