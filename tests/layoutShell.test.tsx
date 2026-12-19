// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/page';
import ProtectedLayout from '@/app/(protected)/layout';
import { AuthenticatedShell } from '@/components/layout/AuthenticatedShell';
import { authValue, navigationState, renderAs, resetNavigation, routerMock } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);

beforeEach(() => resetNavigation());
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('moldura das telas internas', () => {
	it('mostra nome, perfil e só o menu permitido ao perfil', () => {
		navigationState.pathname = '/cases/abc';
		renderAs('analyst', <AuthenticatedShell><p>conteúdo</p></AuthenticatedShell>);

		expect(screen.getByText('conteúdo')).toBeTruthy();
		expect(screen.getAllByText('Operador analyst').length).toBeGreaterThan(0);
		const menu = screen.getByRole('navigation', { name: 'Navegação principal' });
		expect(within(menu).getByRole('link', { name: /Casos/ }).getAttribute('aria-current')).toBe('page');
		expect(within(menu).queryByText('Operadores e perfis')).toBeNull();
	});

	it('administrador vê a administração; sem usuário não mostra nada', () => {
		renderAs('admin', <AuthenticatedShell>x</AuthenticatedShell>);
		expect(screen.getAllByText('Usuários').length).toBeGreaterThan(0);
		cleanup();

		const { container } = renderAs({ user: null }, <AuthenticatedShell>x</AuthenticatedShell>);
		expect(container.textContent).toBe('');
	});

	it('abre e fecha o menu do celular por botão, tecla Esc e clique em um item', () => {
		renderAs('analyst', <AuthenticatedShell>x</AuthenticatedShell>);
		const open = () => fireEvent.click(screen.getByRole('button', { name: 'Abrir menu de navegação' }));

		open();
		expect(screen.getByRole('dialog', { name: 'Menu de navegação' })).toBeTruthy();
		expect(document.body.style.overflow).toBe('hidden');
		fireEvent.keyDown(window, { key: 'Enter' });
		expect(screen.getByRole('dialog')).toBeTruthy();
		fireEvent.keyDown(window, { key: 'Escape' });
		expect(screen.queryByRole('dialog')).toBeNull();
		expect(document.body.style.overflow).not.toBe('hidden');

		open();
		fireEvent.click(screen.getAllByRole('button', { name: 'Fechar menu' })[0]!);
		expect(screen.queryByRole('dialog')).toBeNull();

		open();
		fireEvent.click(screen.getAllByRole('button', { name: 'Fechar menu' })[1]!);
		open();
		fireEvent.click(within(screen.getByRole('navigation', { name: 'Navegação principal (móvel)' })).getByRole('link', { name: /Casos/ }));
		expect(screen.queryByRole('dialog')).toBeNull();
	});

	it('sai do sistema e volta para o login', async () => {
		const { value } = renderAs('analyst', <AuthenticatedShell>x</AuthenticatedShell>);

		fireEvent.click(screen.getByRole('button', { name: 'Sair' }));

		await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith('/login'));
		expect(value.logout).toHaveBeenCalled();
	});

	it('o layout protegido exige sessão e a moldura aparece para quem está logado', () => {
		renderAs('analyst', <ProtectedLayout><p>filho</p></ProtectedLayout>);
		expect(screen.getByText('filho')).toBeTruthy();
	});

	it('iniciais do nome aparecem para nomes de uma palavra só', () => {
		renderAs({ user: { ...authValue().user!, fullName: 'Madonna' } }, <AuthenticatedShell>x</AuthenticatedShell>);
		expect(screen.getAllByText('M').length).toBeGreaterThan(0);
	});
});

describe('página inicial', () => {
	it('manda para a tela inicial do perfil ou para o login', async () => {
		renderAs('analyst', <HomePage />);
		await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith('/cases'));
		cleanup();
		routerMock.replace.mockReset();

		renderAs({ status: 'unauthenticated', user: null }, <HomePage />);
		await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith('/login'));
		cleanup();
		routerMock.replace.mockReset();

		renderAs({ status: 'initializing', user: null }, <HomePage />);
		expect(routerMock.replace).not.toHaveBeenCalled();
	});
});
