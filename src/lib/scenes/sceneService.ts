import { apiClient, type CreateSicamApiClientOptions, type SicamApiClient, unwrapApiResult } from '@/lib/api/client';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { fetchWithSession, throwProblemFrom } from '@/lib/api/sessionFetch';
import type { SceneSearchBody, SceneSearchResponse } from '@/types/api';

// Busca cenas STAC, agrupa mosaicos MGRS e mede % de nuvem real na AOI (analista apenas).
export async function searchScenes(
	caseId: string,
	body: SceneSearchBody,
	client: SicamApiClient = apiClient,
): Promise<SceneSearchResponse> {
	const result = await client.POST('/api/v1/cases/{caseId}/scenes/search', {
		params: { path: { caseId } },
		body,
	});
	return unwrapApiResult(result);
}

export function isSafeScenePreviewPath(previewUrl: string): boolean {
	return (
		previewUrl.startsWith('/api/v1/cases/') &&
		!previewUrl.startsWith('//') &&
		!previewUrl.includes('\\') &&
		previewUrl.includes('/scenes/preview?token=')
	);
}

// Baixa a miniatura da cena via proxy autenticado (Bearer) do servidor, nunca via <img src> direto.
export async function fetchScenePreviewBlob(
	previewUrl: string,
	options?: CreateSicamApiClientOptions,
): Promise<Blob> {
	if (!isSafeScenePreviewPath(previewUrl)) {
		throw new ApiProblemError({
			type: 'about:blank',
			title: 'URL de miniatura inválida',
			status: 400,
			code: 'ERR_VALIDATION_FAILED',
			detail: 'A URL de miniatura deve ser um caminho relativo do proxy de cenas da API SICAM.',
			instance: '/api/v1/cases/scenes/preview',
			correlationId: '',
			invalidParams: [{ field: 'previewUrl', reason: 'UNSAFE_PREVIEW_PATH' }],
		});
	}

	const response = await fetchWithSession(previewUrl, options);
	if (!response.ok) {
		return throwProblemFrom(response);
	}

	return response.blob();
}
