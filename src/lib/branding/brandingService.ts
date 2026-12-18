import { apiClient, type SicamApiClient, unwrapApiResult } from '@/lib/api/client';
import { fetchWithSession, throwProblemFrom } from '@/lib/api/sessionFetch';
import type { BrandingResponse, UpdateBrandingBody } from '@/types/api';

export const MAX_LOGO_BYTES = 1_048_576;

export async function getBranding(client: SicamApiClient = apiClient): Promise<BrandingResponse> {
	return unwrapApiResult(await client.GET('/api/v1/branding'));
}

export async function updateBranding(body: UpdateBrandingBody, client: SicamApiClient = apiClient) {
	return unwrapApiResult(await client.PUT('/api/v1/admin/branding', { body }));
}

// Lê o arquivo escolhido e devolve o corpo `logo` aceito pela API (PNG/JPEG até 1 MB)
export async function fileToLogoBody(file: File): Promise<{ contentType: 'image/png' | 'image/jpeg'; dataBase64: string }> {
	if (file.type !== 'image/png' && file.type !== 'image/jpeg') {
		throw new Error('Use uma imagem PNG ou JPEG.');
	}
	if (file.size > MAX_LOGO_BYTES) {
		throw new Error('O logo deve ter no máximo 1 MB.');
	}
	const bytes = new Uint8Array(await file.arrayBuffer());
	let bin = '';
	for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
	return { contentType: file.type, dataBase64: btoa(bin) };
}

// Baixa o logo atual (requer autenticação) como Blob para pré-visualização
export async function fetchBrandingLogo(): Promise<Blob | null> {
	const response = await fetchWithSession('/api/v1/branding/logo');
	if (response.status === 404) return null;
	if (!response.ok) {
		return throwProblemFrom(response);
	}
	return response.blob();
}
