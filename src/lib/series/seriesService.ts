import { clientEnv } from '@/config/env';
import {
	apiClient,
	refreshSessionSingleFlight,
	type SicamApiClient,
	unwrapApiResult,
} from '@/lib/api/client';
import { parseProblemResponse } from '@/lib/api/problemDetails';
import { getAccessToken } from '@/lib/api/tokenStore';
import type {
	CreateSeriesBody,
	RequestSeriesExportBody,
	SeriesExportsResponse,
	SeriesDetailResponse,
	SeriesListResponse,
} from '@/types/api';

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
	return globalThis.crypto?.randomUUID?.() ?? '00000000-0000-4000-8000-000000000000';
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

async function downloadAuthenticated(
	path: string,
	fallbackName: string,
): Promise<{ blob: Blob; fileName: string; sha256: string | null }> {
	const baseUrl = clientEnv.API_BASE_URL.replace(/\/+$/, '');
	const url = `${baseUrl}${path}`;
	const send = (token: string | null) =>
		globalThis.fetch(
			new Request(url, {
				credentials: 'include',
				headers: token ? { authorization: `Bearer ${token}` } : {},
			}),
		);
	let response = await send(getAccessToken());
	if (response.status === 401) {
		const refreshed = await refreshSessionSingleFlight();
		if (refreshed) response = await send(refreshed);
	}
	if (!response.ok) {
		const text = await response.text();
		let parsed: unknown = text;
		try {
			parsed = JSON.parse(text);
		} catch {
			/* corpo não JSON */
		}
		throw parseProblemResponse(response.status, parsed);
	}
	const match = /filename="?([^";]+)"?/.exec(response.headers.get('content-disposition') ?? '');
	return {
		blob: await response.blob(),
		fileName: match?.[1] ?? fallbackName,
		sha256: response.headers.get('x-artifact-sha256') ?? response.headers.get('x-content-sha256'),
	};
}
