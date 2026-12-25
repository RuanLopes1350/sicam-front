import { describe, expect, it, vi } from 'vitest';
import { triggerBrowserBlobDownload } from '@/lib/exports/exportService';
import {
	downloadAssessmentExport,
	fetchAssessmentOverview,
	fetchAssessmentSummary,
	fetchContourComparison,
	sendAssessment,
} from '@/lib/runs/assessmentService';

vi.mock('@/lib/exports/exportService', () => ({ triggerBrowserBlobDownload: vi.fn() }));

const answer = (data: unknown) => Promise.resolve({ data, response: new Response(null, { status: 200 }) });

describe('chamadas da conferência', () => {
	it('lê o resumo da análise, a comparação e os totais', async () => {
		const client = { GET: vi.fn(() => answer({ ok: true })) };

		await expect(fetchAssessmentOverview('r1', client as never)).resolves.toEqual({ ok: true });
		await expect(fetchContourComparison('r1', client as never)).resolves.toEqual({ ok: true });
		await expect(fetchAssessmentSummary(client as never)).resolves.toEqual({ ok: true });

		expect(client.GET).toHaveBeenCalledWith('/api/v1/runs/{runId}/assessment', { params: { path: { runId: 'r1' } } });
		expect(client.GET).toHaveBeenCalledWith('/api/v1/runs/{runId}/assessment/comparison', { params: { path: { runId: 'r1' } } });
		expect(client.GET).toHaveBeenCalledWith('/api/v1/assessments/summary');
	});

	it('envia a resposta do operador', async () => {
		const client = { POST: vi.fn(() => answer({ id: 'a1' })) };
		const body = { kind: 'contour', answer: 'a' } as const;

		await sendAssessment('r1', body, client as never);

		expect(client.POST).toHaveBeenCalledWith('/api/v1/runs/{runId}/assessments', { params: { path: { runId: 'r1' } }, body });
	});

	it('baixa os dados como arquivo GeoJSON', async () => {
		const client = { GET: vi.fn(() => answer({ type: 'FeatureCollection', features: [] })) };

		await downloadAssessmentExport(client as never);

		const [blob, fileName] = vi.mocked(triggerBrowserBlobDownload).mock.calls[0]!;
		expect(fileName).toBe('sicam-conferencias.geojson');
		expect(await blob.text()).toBe('{"type":"FeatureCollection","features":[]}');
	});
});
