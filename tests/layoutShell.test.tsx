// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import HomePage from '@/app/page';
import ProtectedLayout from '@/app/(protected)/layout';
import { AnchorNav } from '@/components/layout/AnchorNav';
import { AuthenticatedShell } from '@/components/layout/AuthenticatedShell';
import { Breadcrumbs, buildBreadcrumbs } from '@/components/layout/Breadcrumbs';
import { authValue, navigationState, renderAs, resetNavigation, routerMock } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);

const CASE_ID = '0b1b6d3e-5a1a-4c53-9d5b-6c5c0a3f2a10';

beforeEach(() => resetNavigation());
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('migalhas de pão', () => {
	it('traduz os nomes das pastas e dos identificadores', () => {
		expect(buildBreadcrumbs('/')).toEqual([]);
		expect(buildBreadcrumbs(`/cases/${CASE_ID}/runs/${CASE_ID}`).map((crumb) => crumb.label)).toEqual(['Casos', 'Detalhe do caso', 'Execução', 'Detalhe da execução']);
		expect(buildBreadcrumbs(`/cases/${CASE_ID}/series/${CASE_ID}`).map((crumb) => crumb.label)).toContain('Detalhe da série');
		expect(buildBreadcrumbs('/outra-pasta').map((crumb) => crumb.label)).toEqual(['outra-pasta']);
	});

	it('mostra o caminho com links e sem mostrar etapas sem página', () => {
		navigationState.pathname = `/cases/${CASE_ID}/runs/${CASE_ID}`;
		render(<Breadcrumbs />);

		expect(screen.getByRole('link', { name: 'Casos' })).toBeTruthy();
		expect(screen.queryByText('Execução')).toBeNull();
		expect(screen.getByText('Detalhe da execução').getAttribute('aria-current')).toBe('page');
	});

	it('na raiz não mostra nada', () => {
		navigationState.pathname = '/';
		const { container } = render(<Breadcrumbs />);
		expect(container.textContent).toBe('');
	});
});

describe('índice da página (AnchorNav)', () => {
	let callback: (entries: Array<Partial<IntersectionObserverEntry>>) => void = () => undefined;
	const disconnect = vi.fn();

	beforeEach(() => {
		vi.stubGlobal('IntersectionObserver', class {
			constructor(cb: typeof callback) { callback = cb; }
			observe() {}
			disconnect = disconnect;
		});
	});

	it('destaca a seção visível mais alta, esquece a que saiu e marca o item clicado', () => {
		document.body.innerHTML = '<div id="a"></div><div id="b"></div>';
		render(<AnchorNav items={[{ id: 'a', label: 'Seção A' }, { id: 'b', label: 'Seção B' }, { id: 'sem-elemento', label: 'Fantasma' }]} />, { container: document.body.appendChild(document.createElement('div')) });
		const current = () => screen.getAllByRole('link').filter((link) => link.getAttribute('aria-current') === 'location').map((link) => link.textContent);

		expect(current()).toEqual(['Seção A']);
		callback([{ target: document.getElementById('b')!, isIntersecting: true, boundingClientRect: { top: 10 } as DOMRect }, { target: document.getElementById('a')!, isIntersecting: true, boundingClientRect: { top: 90 } as DOMRect }]);
		return waitFor(() => expect(current()).toEqual(['Seção B'])).then(() => {
			callback([{ target: document.getElementById('b')!, isIntersecting: false, boundingClientRect: { top: 0 } as DOMRect }, { target: document.getElementById('a')!, isIntersecting: false, boundingClientRect: { top: 0 } as DOMRect }]);
			fireEvent.click(screen.getByRole('link', { name: 'Seção A' }));
			expect(current()).toEqual(['Seção A']);
		});
	});

	it('não observa nada sem elementos ou sem IntersectionObserver', () => {
		document.body.innerHTML = '';
		render(<AnchorNav items={[{ id: 'nada', label: 'Nada' }]} label="Índice" />);
		expect(screen.getByRole('navigation', { name: 'Índice' })).toBeTruthy();
		cleanup();

		document.body.innerHTML = '<div id="x"></div>';
		vi.stubGlobal('IntersectionObserver', undefined);
		render(<AnchorNav items={[{ id: 'x', label: 'X' }]} />);
		expect(screen.getByRole('link', { name: 'X' })).toBeTruthy();
	});
});

describe('moldura das telas internas', () => {
	it('mostra nome, matrícula, perfil e só o menu permitido ao perfil', () => {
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
		expect(screen.getAllByText(/Operadores/).length).toBeGreaterThan(0);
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

		fireEvent.click(screen.getByRole('button', { name: 'Sair do sistema' }));

		await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith('/login'));
		expect(value.logout).toHaveBeenCalled();
	});

	it('o layout protegido exige sessão e a moldura aparece para quem está logado', () => {
		renderAs('analyst', <ProtectedLayout><p>filho</p></ProtectedLayout>);
		expect(screen.getByText('filho')).toBeTruthy();
	});

	it('iniciais do nome aparecem para nomes de uma palavra só', () => {
		renderAs({ user: { ...authValue().user!, fullName: 'Madonna' } }, <AuthenticatedShell>x</AuthenticatedShell>);
		expect(screen.getByText('M')).toBeTruthy();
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
