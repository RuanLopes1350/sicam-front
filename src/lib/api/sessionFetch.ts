import { clientEnv } from '@/config/env';
import { type CreateSicamApiClientOptions, refreshSessionSingleFlight } from '@/lib/api/client';
import { parseProblemResponse } from '@/lib/api/problemDetails';
import { getAccessToken } from '@/lib/api/tokenStore';

// Identificador que acompanha cada requisição, para achar o mesmo pedido nos logs da API
export function generateRequestId(): string {
	if (typeof globalThis.crypto?.randomUUID === 'function') {
		return globalThis.crypto.randomUUID();
	}
	return '00000000-0000-4000-8000-000000000000';
}

// Lê o corpo da resposta: JSON quando der, senão o texto puro, senão null (corpo vazio)
export async function readBodySafely(response: Response): Promise<unknown> {
	const text = await response.text();
	if (!text) {
		return null;
	}
	try {
		return JSON.parse(text) as unknown;
	} catch {
		return text;
	}
}

// GET autenticado para downloads: manda o token da sessão e, se a API responder 401,
// renova a sessão uma vez e tenta de novo. Não lança erro por status: quem chama decide.
export async function fetchWithSession(
	path: string,
	options?: CreateSicamApiClientOptions & { signal?: AbortSignal; extraHeaders?: Record<string, string> },
): Promise<Response> {
	const baseUrl = (options?.baseUrl ?? clientEnv.API_BASE_URL).replace(/\/+$/, '');
	const fetchImpl = options?.fetchImpl ?? ((input: Request) => globalThis.fetch.call(globalThis, input));
	const correlationId = generateRequestId();

	const send = (token: string | null): Promise<Response> => {
		const headers = new Headers();
		for (const [name, value] of Object.entries(options?.extraHeaders ?? {})) {
			headers.set(name, value);
		}
		headers.set('x-request-id', correlationId);
		if (token) {
			headers.set('authorization', `Bearer ${token}`);
		}
		return fetchImpl(new Request(`${baseUrl}${path}`, { method: 'GET', credentials: 'include', headers, signal: options?.signal }));
	};

	let response = await send(getAccessToken());
	if (response.status === 401 && !options?.signal?.aborted) {
		const refreshed = await refreshSessionSingleFlight({ baseUrl, fetchImpl });
		if (refreshed) {
			response = await send(refreshed);
		}
	}
	return response;
}

// Transforma uma resposta de erro da API em ApiProblemError
export async function throwProblemFrom(response: Response): Promise<never> {
	throw parseProblemResponse(response.status, await readBodySafely(response));
}

// Nome do arquivo enviado pela API no cabeçalho Content-Disposition, se houver
export function filenameFromHeader(headerValue: string | null): string | null {
	const match = /filename="?([^";]+)"?/.exec(headerValue ?? '');
	return match?.[1] ?? null;
}
