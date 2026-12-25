import { apiClient, type CreateSicamApiClientOptions, type SicamApiClient, unwrapApiResult } from '@/lib/api/client';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { fetchWithSession, throwProblemFrom } from '@/lib/api/sessionFetch';
import { validateDismissalReason } from '@/lib/runs/curationLogic';
import type {
	AdjustFeatureGeometryBody,
	ReviewFeatureBody,
	ReviewFeatureResponse,
	RunFeaturesGeoJsonResponse,
	RunFeaturesQuery,
	RunRasterAssetType,
	RunSharpImage,
	RunWaybackResponse,
} from '@/types/api';

const UUID_REGEX =
	/^(?:[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}|00000000-0000-0000-0000-000000000000)$/i;

export const ALLOWED_RASTER_TYPES: ReadonlySet<RunRasterAssetType> = new Set([
	't0_rgb',
	't1_rgb',
	't0_false_color',
	't1_false_color',
	'delta_ndvi_mask',
]);

function isValidUuid(value: string): boolean {
	return UUID_REGEX.test(value.trim());
}

// Carrega polígonos vetorizados da execução em formato GeoJSON FeatureCollection para o MapLibre GL e curadoria.
export async function listRunFeaturesGeoJson(
	runId: string,
	query?: Omit<RunFeaturesQuery, 'format'>,
	client: SicamApiClient = apiClient,
): Promise<RunFeaturesGeoJsonResponse> {
	const result = await client.GET('/api/v1/runs/{runId}/features', {
		params: {
			path: { runId },
			query: {
				format: 'geojson',
				limit: query?.limit ?? 500,
				...(query?.class ? { class: query.class } : {}),
				...(query?.reviewStatus ? { reviewStatus: query.reviewStatus } : {}),
			},
		},
	});

	const data = unwrapApiResult(result);
	if (!('type' in data) || data.type !== 'FeatureCollection') {
		throw new ApiProblemError({
			type: 'about:blank',
			title: 'Resposta espacial inesperada',
			status: 500,
			code: 'ERR_INVALID_FEATURES_PAYLOAD',
			detail: 'O servidor não retornou uma FeatureCollection GeoJSON válida.',
			instance: `/api/v1/runs/${runId}/features`,
			correlationId: '',
		});
	}

	return data;
}

// Confirma ou descarta polígono como ruído (dismissed_noise >= 15 chars) com recálculo imediato no PostGIS.
export async function reviewRunFeature(
	runId: string,
	featureId: string,
	body: ReviewFeatureBody,
	client: SicamApiClient = apiClient,
): Promise<ReviewFeatureResponse> {
	let normalizedBody: ReviewFeatureBody;

	if (body.reviewStatus === 'dismissed_noise') {
		const rawReason = body.dismissalReason ?? '';
		const validationMsg = validateDismissalReason(rawReason);
		if (validationMsg) {
			throw new ApiProblemError({
				type: 'about:blank',
				title: 'Justificativa de descarte inválida',
				status: 400,
				code: 'ERR_VALIDATION_FAILED',
				detail: validationMsg,
				instance: `/api/v1/runs/${runId}/features/${featureId}/review`,
				correlationId: '',
				invalidParams: [{ field: 'dismissalReason', reason: 'MIN_LENGTH_15_REQUIRED' }],
			});
		}
		normalizedBody = {
			reviewStatus: 'dismissed_noise',
			dismissalReason: rawReason.trim(),
		};
	} else {
		normalizedBody = {
			reviewStatus: body.reviewStatus,
			dismissalReason: null,
		};
	}

	const result = await client.PATCH('/api/v1/runs/{runId}/features/{featureId}/review', {
		params: {
			path: { runId, featureId },
		},
		body: normalizedBody,
	});

	return unwrapApiResult(result);
}

// Confirma de uma vez todas as marcações automáticas ainda sem revisão de uma execução. Devolve quantas foram confirmadas.
export async function confirmAllRunFeatures(
	runId: string,
	client: SicamApiClient = apiClient,
): Promise<number> {
	const result = await client.POST('/api/v1/runs/{runId}/features/confirm-all', {
		params: { path: { runId } },
	});
	return unwrapApiResult(result).confirmedCount;
}

// Mesma confirmação para várias execuções (as comparações de uma série). Devolve o total confirmado.
export async function confirmAllFeaturesOfRuns(
	runIds: readonly string[],
	client: SicamApiClient = apiClient,
): Promise<number> {
	let total = 0;
	for (const runId of runIds) {
		total += await confirmAllRunFeatures(runId, client);
	}
	return total;
}

// Troca os vértices de um polígono detectado. null volta ao contorno que o sistema detectou.
export async function adjustRunFeatureGeometry(
	runId: string,
	featureId: string,
	geomGeoJson: AdjustFeatureGeometryBody['geomGeoJson'],
	client: SicamApiClient = apiClient,
): Promise<ReviewFeatureResponse> {
	const result = await client.PUT('/api/v1/runs/{runId}/features/{featureId}/geometry', {
		params: { path: { runId, featureId } },
		body: { geomGeoJson },
	});

	return unwrapApiResult(result);
}

// Faz download autenticado em streaming (Bearer) da evidência PNG armazenada no bucket S3 privado.
export async function fetchRunRasterBlob(
	runId: string,
	assetType: RunRasterAssetType,
	options?: CreateSicamApiClientOptions & { signal?: AbortSignal; upscale?: 1 | 2 | 4 },
): Promise<Blob> {
	if (!isValidUuid(runId) || !ALLOWED_RASTER_TYPES.has(assetType)) {
		throw new ApiProblemError({
			type: 'about:blank',
			title: 'Parâmetros de raster inválidos',
			status: 400,
			code: 'ERR_VALIDATION_FAILED',
			detail: 'runId ou tipo de raster inválido para consulta autenticada.',
			instance: '/api/v1/runs/rasters',
			correlationId: '',
			invalidParams: [{ field: 'assetType', reason: 'INVALID_RASTER_REQUEST' }],
		});
	}

	const safeUpscale =
		options?.upscale && options.upscale > 1 ? Math.min(4, Math.round(options.upscale)) : 1;
	const querySuffix = safeUpscale > 1 ? `?upscale=${safeUpscale}` : '';
	const response = await fetchWithSession(`/api/v1/runs/${runId.trim()}/rasters/${assetType}${querySuffix}`, options);
	if (!response.ok) {
		return throwProblemFrom(response);
	}

	return response.blob();
}

// Consulta as safras históricas locais Esri Wayback para comparação visual em alta resolução no slider.
export async function fetchRunWaybackTimeline(
	runId: string,
	client: SicamApiClient = apiClient,
): Promise<RunWaybackResponse> {
	if (!isValidUuid(runId)) {
		throw new ApiProblemError({
			type: 'about:blank',
			title: 'Parâmetro de execução inválido',
			status: 400,
			code: 'ERR_VALIDATION_FAILED',
			detail: 'runId inválido para consulta do histórico em alta resolução.',
			instance: '/api/v1/runs/wayback',
			correlationId: '',
			invalidParams: [{ field: 'runId', reason: 'INVALID_UUID' }],
		});
	}

	const result = await client.GET('/api/v1/runs/{runId}/wayback', {
		params: {
			path: { runId: runId.trim() },
		},
	});

	return unwrapApiResult(result);
}

// Imagem de 2 m da data mais recente da análise. null quando não há imagem limpa daquela data.
export async function fetchRunSharpImage(
	runId: string,
	options: { signal?: AbortSignal; client?: SicamApiClient } = {},
): Promise<RunSharpImage | null> {
	const result = await (options.client ?? apiClient).GET('/api/v1/runs/{runId}/sharp-image', {
		params: { path: { runId } },
		signal: options.signal,
	});

	return unwrapApiResult(result).image;
}
