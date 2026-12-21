// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import LoginPage from '@/app/login/page';
import { LoginForm } from '@/components/auth/LoginForm';
import { BrandMark } from '@/components/layout/BrandMark';
import { parseDevLogins } from '@/config/devLogins';
import { useSystemCapabilities } from '@/hooks/useSystemCapabilities';
import { apiClient } from '@/lib/api/client';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { authValue, navigationState, operator, renderAs, resetNavigation, routerMock } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);

const fillForm = (email: string, password: string) => {
	fireEvent.change(screen.getByLabelText(/^E-mail/), { target: { value: email } });
	fireEvent.change(screen.getByLabelText(/^Senha/), { target: { value: password } });
};
const submit = () => fireEvent.click(screen.getByRole('button', { name: /Entrar|Acessar|Autenticar/ }));

beforeEach(() => resetNavigation());
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
});

describe('formulário de login', () => {
	it('pede e-mail e senha válidos antes de chamar a API', () => {
		const { value } = renderAs({ status: 'unauthenticated', user: null }, <LoginForm />);

		fillForm('sem-arroba', '12345678');
		submit();
		expect(screen.getByText('Informe um e-mail válido.')).toBeTruthy();

		fillForm('a@b.c', 'curta');
		submit();
		expect(screen.getByText(/ao menos 8 caracteres/)).toBeTruthy();
		expect(value.login).not.toHaveBeenCalled();
	});

	it('entra e manda para a rota pedida ou para a padrão do perfil', async () => {
		const onSuccessRedirect = vi.fn();
		const { value } = renderAs({ status: 'unauthenticated', user: null, login: vi.fn(async () => operator('admin')) }, <LoginForm nextPath="/cases/novo" onSuccessRedirect={onSuccessRedirect} />);

		fillForm('  ADMIN@x.com ', 'senha-longa');
		fireEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }));
		fireEvent.click(screen.getByRole('button', { name: 'Ocultar senha' }));
		submit();

		await waitFor(() => expect(onSuccessRedirect).toHaveBeenCalledWith('/cases/novo'));
		expect(value.login).toHaveBeenCalledWith({ email: 'admin@x.com', password: 'senha-longa' });
	});

	it('sem função de redirecionamento usa o endereço do navegador', async () => {
		const assign = vi.fn();
		vi.stubGlobal('location', { ...window.location, assign });
		renderAs({ status: 'unauthenticated', user: null, login: vi.fn(async () => operator('analyst')) }, <LoginForm nextPath="https://evil.test" />);

		fillForm('a@b.c', 'senha-longa');
		submit();

		await waitFor(() => expect(assign).toHaveBeenCalledTimes(1));
		expect(assign.mock.calls[0]![0]).not.toContain('evil.test');
		vi.unstubAllGlobals();
	});

	it('mostra o motivo da API ou uma mensagem genérica quando o login falha', async () => {
		const login = vi.fn()
			.mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Não autorizado', status: 401, code: 'ERR_INVALID_CREDENTIALS', detail: 'Credenciais inválidas.' } as never))
			.mockRejectedValueOnce(new Error('rede'));
		renderAs({ status: 'unauthenticated', user: null, login }, <LoginForm />);

		fillForm('a@b.c', 'senha-longa');
		submit();
		expect(await screen.findByText('Credenciais inválidas.')).toBeTruthy();
		submit();
		expect(await screen.findByText(/Não foi possível concluir a autenticação/)).toBeTruthy();
	});

	it('mostra o aviso de sessão expirada e some ao digitar', () => {
		const { value } = renderAs({ status: 'unauthenticated', user: null, sessionExpiredNotice: 'Sua sessão expirou.' }, <LoginForm />);

		expect(screen.getByText('Sua sessão expirou.')).toBeTruthy();
		fireEvent.change(screen.getByLabelText(/^E-mail/), { target: { value: 'a' } });
		fireEvent.change(screen.getByLabelText(/^Senha/), { target: { value: 'b' } });

		expect(value.dismissExpiredNotice).toHaveBeenCalledTimes(2);
	});
});

describe('página de login', () => {
	it('mostra o formulário para quem não está logado e a tela de espera nos outros casos', () => {
		renderAs({ status: 'unauthenticated', user: null }, <LoginPage />);
		expect(screen.getByRole('heading', { name: 'Entrar' })).toBeTruthy();
		cleanup();

		renderAs({ status: 'initializing', user: null }, <LoginPage />);
		expect(screen.queryByRole('heading', { name: 'Entrar' })).toBeNull();
	});

	it('quem já está logado vai direto para a rota pedida ou a padrão', async () => {
		navigationState.search = new URLSearchParams('next=/cases/abc');
		renderAs('analyst', <LoginPage />);
		await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith('/cases/abc'));
	});

	it('o login pela página usa o roteador', async () => {
		renderAs({ status: 'unauthenticated', user: null, login: vi.fn(async () => operator('auditor')) }, <LoginPage />);

		fillForm('a@b.c', 'senha-longa');
		submit();

		await waitFor(() => expect(routerMock.replace).toHaveBeenCalled());
	});
});

describe('marca do sistema', () => {
	it('mostra a marca como texto ou como link para a página inicial', () => {
		const { rerender } = render(<BrandMark />);
		expect(screen.getByText('SICAM')).toBeTruthy();
		expect(screen.queryByRole('link')).toBeNull();

		rerender(<BrandMark href="/cases" />);
		expect(screen.getByRole('link', { name: /página inicial/ }).getAttribute('href')).toBe('/cases');
	});
});

describe('capacidades do sistema', () => {
	it('carrega, trata erro da API, erro genérico e quando está desligado', async () => {
		const get = vi.spyOn(apiClient, 'GET');
		get.mockResolvedValueOnce({ data: { ok: true }, response: new Response(null, { status: 200 }) } as never);

		const { result } = renderHook(() => useSystemCapabilities());
		await waitFor(() => expect(result.current.capabilities).toEqual({ ok: true }));

		get.mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 500, code: 'ERR_X', detail: 'Falhou.' } as never));
		await act(async () => { await result.current.reload(); });
		expect(result.current.error?.detail).toBe('Falhou.');

		get.mockRejectedValueOnce(new Error('rede'));
		await act(async () => { await result.current.reload(); });
		expect(result.current.error?.status).toBe(500);

		get.mockRejectedValueOnce('texto solto');
		await act(async () => { await result.current.reload(); });
		expect(result.current.error).not.toBeNull();

		const off = renderHook(() => useSystemCapabilities(false));
		expect(off.result.current.isLoading).toBe(false);
		expect(authValue().status).toBe('authenticated');
	});
});

describe('contas de teste na tela de login', () => {
	const LOGINS = [
		{ label: 'Analista', email: 'analista@exemplo.org', password: 'senha-do-analista' },
		{ label: 'Administrador', email: 'admin@exemplo.org', password: 'senha-do-admin' },
	];
	afterEach(() => vi.unstubAllEnvs());

	it('no modo de desenvolvimento, um clique preenche e-mail e senha sem entrar sozinho', () => {
		vi.stubEnv('NODE_ENV', 'development');
		vi.stubEnv('NEXT_PUBLIC_DEV_LOGINS', JSON.stringify(LOGINS));
		const { value } = renderAs({ status: 'unauthenticated', user: null }, <LoginForm />);

		fillForm('sem-arroba', '12345678');
		submit();
		fireEvent.click(screen.getByRole('button', { name: /Administrador/ }));

		expect((screen.getByLabelText(/^E-mail/) as HTMLInputElement).value).toBe('admin@exemplo.org');
		expect((screen.getByLabelText(/^Senha/) as HTMLInputElement).value).toBe('senha-do-admin');
		// O erro da tentativa anterior some ao escolher uma conta
		expect(screen.queryByText('Informe um e-mail válido.')).toBeNull();
		expect(value.login).not.toHaveBeenCalled();
	});

	it('escolher uma conta também fecha o aviso de sessão expirada', () => {
		vi.stubEnv('NODE_ENV', 'development');
		vi.stubEnv('NEXT_PUBLIC_DEV_LOGINS', JSON.stringify(LOGINS));
		const { value } = renderAs({ status: 'unauthenticated', user: null, sessionExpiredNotice: 'Sua sessão expirou.' }, <LoginForm />);

		fireEvent.click(screen.getByRole('button', { name: /Analista/ }));

		expect(value.dismissExpiredNotice).toHaveBeenCalledTimes(1);
	});

	it('fora do modo de desenvolvimento o card não aparece, mesmo com a variável preenchida', () => {
		vi.stubEnv('NODE_ENV', 'production');
		vi.stubEnv('NEXT_PUBLIC_DEV_LOGINS', JSON.stringify(LOGINS));
		renderAs({ status: 'unauthenticated', user: null }, <LoginForm />);

		expect(screen.queryByText('Contas de teste')).toBeNull();
	});

	it('variável vazia, mal escrita ou com itens incompletos não quebra a tela', () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

		expect(parseDevLogins(undefined)).toEqual([]);
		expect(parseDevLogins('{"label":"x"}')).toEqual([]);
		expect(parseDevLogins('isto não é json')).toEqual([]);
		expect(parseDevLogins(JSON.stringify([null, { label: 'x' }, { label: 'x', email: 'a@b.c' }, LOGINS[0]]))).toEqual([LOGINS[0]]);
		expect(warn).toHaveBeenCalledTimes(1);
	});
});
