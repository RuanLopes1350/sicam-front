// Chamadas da conferência da marcação: o operador compara, responde e desenha; a análise não muda.
import { apiClient, type SicamApiClient, unwrapApiResult } from '@/lib/api/client';
import { triggerBrowserBlobDownload } from '@/lib/exports/exportService';
import type { AssessmentOverview, AssessmentSummary, ContourComparisonResponse, CreateAssessmentBody } from '@/types/api';

export async function fetchAssessmentOverview(runId: string, client: SicamApiClient = apiClient): Promise<AssessmentOverview> {
	return unwrapApiResult(await client.GET('/api/v1/runs/{runId}/assessment', { params: { path: { runId } } }));
}

export async function fetchContourComparison(runId: string, client: SicamApiClient = apiClient): Promise<ContourComparisonResponse> {
	return unwrapApiResult(await client.GET('/api/v1/runs/{runId}/assessment/comparison', { params: { path: { runId } } }));
}

export async function sendAssessment(runId: string, body: CreateAssessmentBody, client: SicamApiClient = apiClient): Promise<void> {
	unwrapApiResult(await client.POST('/api/v1/runs/{runId}/assessments', { params: { path: { runId } }, body }));
}

export async function fetchAssessmentSummary(client: SicamApiClient = apiClient): Promise<AssessmentSummary> {
	return unwrapApiResult(await client.GET('/api/v1/assessments/summary'));
}

export async function downloadAssessmentExport(client: SicamApiClient = apiClient): Promise<void> {
	const data = unwrapApiResult(await client.GET('/api/v1/assessments/export'));
	const blob = new Blob([JSON.stringify(data)], { type: 'application/geo+json' });
	triggerBrowserBlobDownload(blob, 'sicam-conferencias.geojson');
}
