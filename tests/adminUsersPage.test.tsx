// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminUsersPage from '@/app/(protected)/admin/users/page';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { listUsers, updateUser } from '@/lib/users/userService';
import type { UserAccountItem } from '@/types/api';
import { navigationState, renderAs, resetNavigation, routerMock } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);
vi.mock('@/lib/users/userService', () => ({ listUsers: vi.fn(), createUser: vi.fn(), updateUser: vi.fn() }));

const person = (id: string, name: string, active = true): UserAccountItem => ({
	id,
	fullName: name,
	registrationCode: `REG-${id}`,
	email: `${id}@x.com`,
	role: 'analyst',
	active,
	lastLoginAt: null,
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-01T00:00:00.000Z',
});

beforeEach(() => resetNavigation());
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe('página de operadores', () => {
	it('manda quem não está logado para o login', async () => {
		navigationState.pathname = '/admin/users';
		renderAs({ status: 'unauthenticated', user: null }, <AdminUsersPage />);

		await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith('/login?next=%2Fadmin%2Fusers'));
	});

	it('mostra a tela de carregamento enquanto a sessão inicia', () => {
		renderAs({ status: 'initializing', user: null }, <AdminUsersPage />);
		expect(screen.queryByText('Operadores e perfis de acesso')).toBeNull();
	});

	it('bloqueia quem não é administrador', () => {
		renderAs('analyst', <AdminUsersPage />);
		expect(screen.queryByText('Operadores e perfis de acesso')).toBeNull();
	});

	it('lista, busca por texto e filtra por perfil e status', async () => {
		vi.mocked(listUsers).mockResolvedValue({ items: [person('a', 'Ana Souza'), person('b', 'Bruno Lima')] } as never);
		renderAs('admin', <AdminUsersPage />);

		expect(await screen.findAllByText('Ana Souza')).not.toHaveLength(0);
		fireEvent.change(screen.getByLabelText(/Buscar operador/), { target: { value: 'bruno' } });
		expect(screen.queryAllByText('Ana Souza')).toHaveLength(0);
		expect(screen.getAllByText('Bruno Lima')).not.toHaveLength(0);
		fireEvent.change(screen.getByLabelText(/Buscar operador/), { target: { value: '' } });

		fireEvent.change(screen.getByLabelText(/Perfil RBAC/), { target: { value: 'auditor' } });
		fireEvent.change(screen.getByLabelText(/Status da conta/), { target: { value: 'true' } });

		await waitFor(() => expect(listUsers).toHaveBeenLastCalledWith({ role: 'auditor', active: 'true' }));
	});

	it('mostra erro da API e erro genérico ao carregar', async () => {
		vi.mocked(listUsers).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Proibido', status: 403, code: 'ERR_FORBIDDEN', detail: 'Sem permissão.' } as never));
		renderAs('admin', <AdminUsersPage />);
		expect(await screen.findByText('Sem permissão.')).toBeTruthy();

		vi.mocked(listUsers).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByRole('button', { name: /Atualizar/ }));
		expect(await screen.findByText('Falha ao carregar a lista de operadores.')).toBeTruthy();
	});

	it('desativa uma conta e avisa que as sessões foram revogadas', async () => {
		vi.mocked(listUsers).mockResolvedValue({ items: [person('a', 'Ana Souza')] } as never);
		vi.mocked(updateUser).mockResolvedValue(person('a', 'Ana Souza', false));
		renderAs('admin', <AdminUsersPage />);

		await screen.findAllByText('Ana Souza');
		fireEvent.click(screen.getAllByRole('button', { name: 'Desativar' })[0]!);
		fireEvent.click(await screen.findByRole('button', { name: 'Confirmar Desativação' }));

		expect(await screen.findByText(/desativada e sessões ativas revogadas/)).toBeTruthy();
	});

	it('edita o nome de um operador e avisa que o cadastro foi atualizado', async () => {
		vi.mocked(listUsers).mockResolvedValue({ items: [person('a', 'Ana Souza')] } as never);
		vi.mocked(updateUser).mockResolvedValue(person('a', 'Ana Souza Lima'));
		renderAs('admin', <AdminUsersPage />);

		await screen.findAllByText('Ana Souza');
		fireEvent.click(screen.getAllByRole('button', { name: /Editar/ })[0]!);
		const dialog = await screen.findByRole('dialog');
		fireEvent.change(within(dialog).getByLabelText(/Nome completo/), { target: { value: 'Ana Souza Lima' } });
		fireEvent.click(within(dialog).getByRole('button', { name: 'Salvar Alterações' }));

		expect(await screen.findByText(/atualizado com sucesso/)).toBeTruthy();
	});

	it('cadastra um operador novo e mostra o aviso de sucesso', async () => {
		const { createUser } = await import('@/lib/users/userService');
		vi.mocked(listUsers).mockResolvedValue({ items: [] } as never);
		vi.mocked(createUser).mockResolvedValue(person('n', 'Novo Operador'));
		renderAs('admin', <AdminUsersPage />);

		fireEvent.click(await screen.findByRole('button', { name: /Novo Operador/ }));
		const dialog = await screen.findByRole('dialog');
		fireEvent.change(within(dialog).getByLabelText(/Nome completo/), { target: { value: 'Novo Operador' } });
		fireEvent.change(within(dialog).getByLabelText(/Matrícula funcional/), { target: { value: 'N-1' } });
		fireEvent.change(within(dialog).getByLabelText(/E-mail funcional/), { target: { value: 'n@x.com' } });
		fireEvent.change(within(dialog).getByLabelText(/Senha inicial/), { target: { value: 'senha-muito-forte' } });
		fireEvent.click(within(dialog).getByRole('button', { name: 'Cadastrar Operador' }));

		expect(await screen.findByText(/cadastrado com sucesso/)).toBeTruthy();
	});
});
