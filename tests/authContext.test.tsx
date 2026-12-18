// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '@/contexts/AuthContext';
import { useAuth } from '@/hooks/useAuth';
import { refreshSessionSingleFlight } from '@/lib/api/client';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { notifySessionExpired, resetTokenStoreForTesting, setAuthSession } from '@/lib/api/tokenStore';
import { fetchCurrentProfile, loginWithCredentials, logoutSession, restoreSessionFromCookie } from '@/lib/auth/authService';
import { operator } from './helpers/pageTestKit';

vi.mock('@/lib/auth/authService', () => ({
	loginWithCredentials: vi.fn(),
	logoutSession: vi.fn(),
	fetchCurrentProfile: vi.fn(),
	restoreSessionFromCookie: vi.fn(),
}));
vi.mock('@/lib/api/client', async () => ({
	...(await vi.importActual<typeof import('@/lib/api/client')>('@/lib/api/client')),
	refreshSessionSingleFlight: vi.fn(),
}));

const wrapper = ({ children }: { children: ReactNode }) => <AuthProvider>{children}</AuthProvider>;
const ANA = operator('analyst');

beforeEach(() => resetTokenStoreForTesting());
afterEach(() => {
	cleanup();
	vi.useRealTimers();
	vi.resetAllMocks();
});

describe('useAuth', () => {
	it('exige estar dentro do provedor de sessão', () => {
		vi.spyOn(console, 'error').mockImplementation(() => undefined);
		expect(() => renderHook(() => useAuth())).toThrow(/AuthProvider/);
	});
});

describe('provedor de sessão', () => {
	it('sem sessão em memória tenta restaurar pelo cookie e fica autenticado', async () => {
		vi.mocked(restoreSessionFromCookie).mockResolvedValue({ accessToken: 'tk', user: ANA });
		const { result } = renderHook(() => useAuth(), { wrapper });

		expect(result.current.status).toBe('initializing');
		await waitFor(() => expect(result.current.status).toBe('authenticated'));
		expect(result.current.user).toEqual(ANA);
	});

	it('sem cookie válido fica deslogado', async () => {
		vi.mocked(restoreSessionFromCookie).mockResolvedValue(null);
		const { result } = renderHook(() => useAuth(), { wrapper });

		await waitFor(() => expect(result.current.status).toBe('unauthenticated'));
	});

	it('com sessão já em memória nem consulta o cookie', () => {
		setAuthSession({ accessToken: 'tk', expiresInSeconds: 900, user: ANA });
		const { result } = renderHook(() => useAuth(), { wrapper });

		expect(result.current.status).toBe('authenticated');
		expect(restoreSessionFromCookie).not.toHaveBeenCalled();
	});

	it('entra, mostra o operador e avisa quando a sessão expira', async () => {
		vi.mocked(restoreSessionFromCookie).mockResolvedValue(null);
		vi.mocked(loginWithCredentials).mockResolvedValue({ accessToken: 'tk', expiresInSeconds: 900, user: ANA } as never);
		const { result } = renderHook(() => useAuth(), { wrapper });
		await waitFor(() => expect(result.current.status).toBe('unauthenticated'));

		await act(async () => { await result.current.login({ email: 'a@b.c', password: 'senha-longa' }); });
		expect(result.current.user).toEqual(ANA);

		act(() => notifySessionExpired());
		expect(result.current.status).toBe('unauthenticated');
		expect(result.current.sessionExpiredNotice).toMatch(/sessão expirou/);
		act(() => result.current.dismissExpiredNotice());
		expect(result.current.sessionExpiredNotice).toBeNull();
	});

	it('repassa o erro da API no login e converte erro desconhecido em erro de API', async () => {
		vi.mocked(restoreSessionFromCookie).mockResolvedValue(null);
		const { result } = renderHook(() => useAuth(), { wrapper });
		await waitFor(() => expect(result.current.status).toBe('unauthenticated'));

		const apiError = new ApiProblemError({ type: 'x', title: 'Erro', status: 401, code: 'ERR_INVALID_CREDENTIALS', detail: 'Inválido.' } as never);
		vi.mocked(loginWithCredentials).mockRejectedValueOnce(apiError);
		await expect(result.current.login({ email: 'a@b.c', password: 'x' })).rejects.toBe(apiError);

		vi.mocked(loginWithCredentials).mockRejectedValueOnce(new Error('rede caiu'));
		await expect(result.current.login({ email: 'a@b.c', password: 'x' })).rejects.toMatchObject({ status: 500 });

		vi.mocked(loginWithCredentials).mockRejectedValueOnce('texto');
		await expect(result.current.login({ email: 'a@b.c', password: 'x' })).rejects.toBeInstanceOf(ApiProblemError);
	});

	it('sai do sistema e atualiza o perfil', async () => {
		setAuthSession({ accessToken: 'tk', expiresInSeconds: 900, user: ANA });
		vi.mocked(logoutSession).mockResolvedValue();
		vi.mocked(fetchCurrentProfile).mockResolvedValue({ ...ANA, fullName: 'Novo Nome' });
		const { result } = renderHook(() => useAuth(), { wrapper });

		await act(async () => { await result.current.refreshProfile(); });
		expect(result.current.user?.fullName).toBe('Novo Nome');

		await act(async () => { await result.current.logout(); });
		expect(result.current.status).toBe('unauthenticated');
		expect(result.current.user).toBeNull();
	});

	it('quando o login é feito por fora (renovação de sessão) o provedor acompanha', async () => {
		vi.mocked(restoreSessionFromCookie).mockResolvedValue(null);
		const { result } = renderHook(() => useAuth(), { wrapper });
		await waitFor(() => expect(result.current.status).toBe('unauthenticated'));

		act(() => setAuthSession({ accessToken: 'tk', expiresInSeconds: 900, user: ANA }));

		expect(result.current.status).toBe('authenticated');
	});

	it('renova o token em segundo plano um pouco antes de vencer', async () => {
		vi.useFakeTimers();
		setAuthSession({ accessToken: 'tk', expiresInSeconds: 600, user: ANA });
		vi.mocked(refreshSessionSingleFlight).mockImplementation(async () => {
			setAuthSession({ accessToken: 'tk2', expiresInSeconds: 600, user: { ...ANA, fullName: 'Renovado' } });
			return 'tk2';
		});
		const { result } = renderHook(() => useAuth(), { wrapper });

		await act(async () => { await vi.advanceTimersByTimeAsync(560_000); });

		expect(refreshSessionSingleFlight).toHaveBeenCalled();
		expect(result.current.user?.fullName).toBe('Renovado');
	});

	it('a renovação em segundo plano que falha não derruba a tela', async () => {
		vi.useFakeTimers();
		setAuthSession({ accessToken: 'tk', expiresInSeconds: 600, user: ANA });
		vi.mocked(refreshSessionSingleFlight).mockResolvedValue(null);
		const { result } = renderHook(() => useAuth(), { wrapper });

		await act(async () => { await vi.advanceTimersByTimeAsync(560_000); });

		expect(result.current.user).toEqual(ANA);
	});

	it('sem horário de vencimento conhecido não agenda renovação', () => {
		setAuthSession({ accessToken: 'tk', user: ANA } as never);
		const setTimeoutSpy = vi.spyOn(window, 'setTimeout');
		renderHook(() => useAuth(), { wrapper });

		expect(setTimeoutSpy).not.toHaveBeenCalled();
	});

	it('mostra os filhos', () => {
		setAuthSession({ accessToken: 'tk', expiresInSeconds: 900, user: ANA });
		render(<AuthProvider><p>dentro</p></AuthProvider>);
		expect(screen.getByText('dentro')).toBeTruthy();
	});
});
