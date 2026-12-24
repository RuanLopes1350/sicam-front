function resolveApiBaseUrl(raw: string | undefined): string {
	// No desenvolvimento a chamada é sempre relativa: o Next repassa /api para o endereço configurado (next.config.mjs)
	if (process.env.NODE_ENV === 'development') {
		return '';
	}
	if (raw === undefined) {
		return 'http://localhost:3333';
	}
	const trimmed = raw.trim();
	if (trimmed === '') {
		// Permite caminho relativo sob mesmo domínio quando servido via Traefik v3 (ADR-08)
		return '';
	}
	return trimmed.replace(/\/+$/, '');
}

export const clientEnv = {
	API_BASE_URL: resolveApiBaseUrl(process.env.NEXT_PUBLIC_API_BASE_URL),
} as const;
