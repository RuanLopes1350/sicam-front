import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import { AuthContext, type AuthContextValue } from '@/contexts/AuthContext';
import type { AuthenticatedOperator, OperatorRole } from '@/types/api';

// Peças comuns para testar páginas: roteador de mentira e sessão de mentira.
// Uso em cada arquivo de teste:
//   vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);

export const routerMock = {
	push: vi.fn(),
	replace: vi.fn(),
	back: vi.fn(),
	refresh: vi.fn(),
	prefetch: vi.fn(),
};

// Valores que os testes podem trocar antes de renderizar
export const navigationState = {
	pathname: '/cases',
	params: {} as Record<string, string>,
	search: new URLSearchParams(),
};

export const navigationModule = {
	useRouter: () => routerMock,
	usePathname: () => navigationState.pathname,
	useParams: () => navigationState.params,
	useSearchParams: () => navigationState.search,
};

export function operator(role: OperatorRole = 'analyst'): AuthenticatedOperator {
	return { id: `user-${role}`, fullName: `Operador ${role}`, registrationCode: 'REG-1', email: `${role}@x.com`, role } as AuthenticatedOperator;
}

export function authValue(overrides: Partial<AuthContextValue> = {}): AuthContextValue {
	return {
		status: 'authenticated',
		user: operator(),
		sessionExpiredNotice: null,
		login: vi.fn(),
		logout: vi.fn(async () => undefined),
		refreshProfile: vi.fn(),
		dismissExpiredNotice: vi.fn(),
		...overrides,
	};
}

// Desenha a tela já "logada" com o papel pedido (ou com uma sessão sob medida)
export function renderAs(role: OperatorRole | Partial<AuthContextValue>, ui: ReactElement) {
	const value = typeof role === 'string' ? authValue({ user: operator(role) }) : authValue(role);
	return { value, ...render(<AuthContext.Provider value={value}>{ui}</AuthContext.Provider>) };
}

export function resetNavigation(): void {
	for (const fn of Object.values(routerMock)) fn.mockReset();
	navigationState.pathname = '/cases';
	navigationState.params = {};
	navigationState.search = new URLSearchParams();
}
