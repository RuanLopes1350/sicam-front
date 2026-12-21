// Contas de teste oferecidas na tela de login, só no modo de desenvolvimento.
// Elas vêm da variável NEXT_PUBLIC_DEV_LOGINS do .env.local, que não vai para o git.

export interface DevLogin {
	label: string;
	email: string;
	password: string;
}

function isDevLogin(item: unknown): item is DevLogin {
	const login = item as Partial<DevLogin> | null;
	return typeof login?.label === 'string' && typeof login.email === 'string' && typeof login.password === 'string';
}

// O valor é uma lista em JSON. Um valor mal escrito só esconde o card, sem derrubar a tela de login.
export function parseDevLogins(raw: string | undefined): DevLogin[] {
	if (!raw) {
		return [];
	}
	try {
		const list: unknown = JSON.parse(raw);
		return Array.isArray(list) ? list.filter(isDevLogin) : [];
	} catch {
		console.warn('NEXT_PUBLIC_DEV_LOGINS não é um JSON válido: as contas de teste não serão mostradas.');
		return [];
	}
}

export function readDevLogins(): DevLogin[] {
	// O Next resolve esta condição na compilação: no build de produção o valor some e as senhas não entram no pacote
	const raw = process.env.NODE_ENV === 'development' ? process.env.NEXT_PUBLIC_DEV_LOGINS : undefined;
	return parseDevLogins(raw);
}
