import { apiClient, type SicamApiClient, unwrapApiResult } from '@/lib/api/client';
import { fetchWithSession, filenameFromHeader, throwProblemFrom } from '@/lib/api/sessionFetch';
import type {
	CreateSeriesBody,
	RequestSeriesExportBody,
	SeriesExportsResponse,
	SeriesDetailResponse,
	SeriesListResponse,
} from '@/types/api';
import { generateUuidV4 } from '@/lib/utils/uuid';

export const SERIES_STATUS_META: Record<
	SeriesDetailResponse['status'],
	{ label: string; variant: 'neutral' | 'info' | 'success' | 'warning' | 'danger' }
> = {
	planning: { label: 'Planejando anos', variant: 'info' },
	running: { label: 'Processando comparações', variant: 'info' },
	ready_for_review: { label: 'Pronta para revisão', variant: 'success' },
	partial: { label: 'Parcial', variant: 'warning' },
	failed: { label: 'Falhou', variant: 'danger' },
};

export const EPOCH_ROLE_LABELS: Record<string, string> = {
	reference: 'Referência (atual)',
	clearing: 'Período do desmate',
	forest: 'Último ano com mata',
	pre_clearing: 'Anterior ao desmate',
	floor: 'Ano mais antigo examinado',
};

export const EPOCH_STATUS_LABELS: Record<string, string> = {
	pending: 'Pendente',
	selected: 'Cena escolhida',
	unusable: 'Cena inutilizável',
	no_scene: 'Sem cena',
	error: 'Erro na consulta',
};

export const RUN_STATUS_LABELS: Record<string, string> = {
	queued: 'Na fila',
	processing: 'Processando',
	ready_for_review: 'Pronta para revisão',
	exporting: 'Exportando',
	frozen: 'Congelada',
	failed: 'Falhou',
};

export const PLAN_OUTCOME_LABELS: Record<string, string> = {
	forest_found: 'Mata encontrada: desmate localizado no período',
	forest_present_now: 'Sem desmatamento relevante detectado no ano de referência',
	forest_not_found: 'Sem mata recuperável nos anos examinados',
	insufficient_epochs: 'Cenas insuficientes para decidir',
};

export function isSeriesInProgress(status: SeriesDetailResponse['status']): boolean {
	return status === 'planning' || status === 'running';
}

function newKey(): string {
	return generateUuidV4();
}

export async function createSeries(
	caseId: string,
	body: CreateSeriesBody,
	client: SicamApiClient = apiClient,
) {
	const result = await client.POST('/api/v1/cases/{caseId}/series', {
		params: { path: { caseId }, header: { 'idempotency-key': newKey() } },
		body,
	});
	return unwrapApiResult(result);
}

export async function getSeries(
	seriesId: string,
	client: SicamApiClient = apiClient,
): Promise<SeriesDetailResponse> {
	const result = await client.GET('/api/v1/series/{seriesId}', {
		params: { path: { seriesId } },
	});
	return unwrapApiResult(result);
}

export async function listSeries(
	caseId: string,
	client: SicamApiClient = apiClient,
): Promise<SeriesListResponse> {
	const result = await client.GET('/api/v1/cases/{caseId}/series', {
		params: { path: { caseId } },
	});
	return unwrapApiResult(result);
}

// Download autenticado do consolidado CSV (com SHA-256 no cabeçalho)
export async function downloadSeriesCsv(
	seriesId: string,
): Promise<{ blob: Blob; fileName: string; sha256: string | null }> {
	return downloadAuthenticated(`/api/v1/series/${seriesId}/export.csv`, `serie-${seriesId}.csv`);
}

// Pacote da série: 'pdf' (relatório) ou 'zip' (PDF + PNGs avulsos + world files + manifesto)
export async function downloadSeriesExportArtifact(exportId: string, artifact: 'pdf' | 'zip') {
	return downloadAuthenticated(
		`/api/v1/series-exports/${exportId}/download?artifact=${artifact}`,
		`serie-${exportId}.${artifact}`,
	);
}

export async function requestSeriesExport(
	seriesId: string,
	body: RequestSeriesExportBody,
	client: SicamApiClient = apiClient,
) {
	const result = await client.POST('/api/v1/series/{seriesId}/exports', {
		params: { path: { seriesId }, header: { 'idempotency-key': newKey() } },
		body,
	});
	return unwrapApiResult(result);
}

export async function listSeriesExports(
	seriesId: string,
	client: SicamApiClient = apiClient,
): Promise<SeriesExportsResponse> {
	const result = await client.GET('/api/v1/series/{seriesId}/exports', {
		params: { path: { seriesId } },
	});
	return unwrapApiResult(result);
}

// Miniaturas CBERS do lote no ano de referência
export async function listMainImageOptions(seriesId: string, client: SicamApiClient = apiClient) {
	const result = await client.GET('/api/v1/series/{seriesId}/main-image-options', {
		params: { path: { seriesId } },
	});
	return unwrapApiResult(result).items;
}

// Imagens em dúvida de nuvem sobre o lote e a resposta de cada uma
export async function listImageReviews(seriesId: string, client: SicamApiClient = apiClient) {
	const result = await client.GET('/api/v1/series/{seriesId}/image-reviews', {
		params: { path: { seriesId } },
	});
	return unwrapApiResult(result).items;
}

export async function decideImageReview(
	seriesId: string,
	reviewId: string,
	decision: 'approved' | 'rejected',
	client: SicamApiClient = apiClient,
) {
	const result = await client.PUT('/api/v1/series/{seriesId}/image-reviews/{reviewId}', {
		params: { path: { seriesId, reviewId } },
		body: { decision },
	});
	return unwrapApiResult(result);
}

async function downloadAuthenticated(
	path: string,
	fallbackName: string,
): Promise<{ blob: Blob; fileName: string; sha256: string | null }> {
	const response = await fetchWithSession(path);
	if (!response.ok) {
		return throwProblemFrom(response);
	}
	return {
		blob: await response.blob(),
		fileName: filenameFromHeader(response.headers.get('content-disposition')) ?? fallbackName,
		sha256: response.headers.get('x-artifact-sha256') ?? response.headers.get('x-content-sha256'),
	};
}
