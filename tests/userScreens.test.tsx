// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmUserStatusModal } from '@/components/users/ConfirmUserStatusModal';
import { CreateUserModal } from '@/components/users/CreateUserModal';
import { EditUserModal } from '@/components/users/EditUserModal';
import { UsersFilterBar } from '@/components/users/UsersFilterBar';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { createUser, updateUser } from '@/lib/users/userService';
import type { UserAccountItem } from '@/types/api';

vi.mock('@/lib/users/userService', () => ({ createUser: vi.fn(), updateUser: vi.fn() }));

const ANA: UserAccountItem = {
	id: 'u1',
	fullName: 'Ana Analista',
	registrationCode: 'ANA-1',
	email: 'ana@x.com',
	role: 'analyst',
	active: true,
	lastLoginAt: null,
	createdAt: '2026-01-01T00:00:00.000Z',
	updatedAt: '2026-01-01T00:00:00.000Z',
};

const apiProblem = () => new ApiProblemError({ type: 'x', title: 'Conflito', status: 409, code: 'ERR_CONFLICT', detail: 'Matrícula já existe.' } as never);
const typeInto = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe('barra de filtros de usuários', () => {
	it('repassa buscas, filtros e botões', () => {
		const handlers = { onSearchTermChange: vi.fn(), onRoleFilterChange: vi.fn(), onActiveFilterChange: vi.fn(), onRefresh: vi.fn(), onOpenCreate: vi.fn() };
		render(<UsersFilterBar searchTerm="" roleFilter="" activeFilter="" isLoading={false} {...handlers} />);

		typeInto(/Buscar operador/, 'ana');
		typeInto(/Perfil RBAC/, 'admin');
		typeInto(/Status da conta/, 'false');
		fireEvent.click(screen.getByRole('button', { name: /Atualizar/ }));
		fireEvent.click(screen.getByRole('button', { name: /Novo Operador/ }));

		expect(handlers.onSearchTermChange).toHaveBeenCalledWith('ana');
		expect(handlers.onRoleFilterChange).toHaveBeenCalledWith('admin');
		expect(handlers.onActiveFilterChange).toHaveBeenCalledWith('false');
		expect(handlers.onRefresh).toHaveBeenCalled();
		expect(handlers.onOpenCreate).toHaveBeenCalled();
	});

	it('desativa o botão de atualizar enquanto carrega', () => {
		render(<UsersFilterBar searchTerm="" roleFilter="" activeFilter="" isLoading onSearchTermChange={vi.fn()} onRoleFilterChange={vi.fn()} onActiveFilterChange={vi.fn()} onRefresh={vi.fn()} onOpenCreate={vi.fn()} />);
		expect((screen.getByRole('button', { name: /Atualizar/ }) as HTMLButtonElement).disabled).toBe(true);
	});
});

describe('cadastro de operador', () => {
	const renderModal = () => {
		const onCreated = vi.fn();
		const onClose = vi.fn();
		render(<CreateUserModal open onClose={onClose} onCreated={onCreated} />);
		return { onCreated, onClose };
	};
	const fillAll = () => {
		typeInto(/Nome completo/, '  Maria Clara  ');
		typeInto(/Matrícula funcional/, 'ANA-2048');
		typeInto(/E-mail funcional/, ' MARIA@ORGAO.GOV.BR ');
		typeInto(/Senha inicial/, 'senha-muito-forte');
	};
	const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Cadastrar Operador' }));

	it('mostra uma mensagem para cada campo inválido', () => {
		renderModal();

		submit();
		expect(screen.getByText(/nome completo com pelo menos 3/)).toBeTruthy();
		typeInto(/Nome completo/, 'Maria');
		submit();
		expect(screen.getByText(/matrícula funcional com pelo menos 2/)).toBeTruthy();
		typeInto(/Matrícula funcional/, 'A1');
		submit();
		expect(screen.getByText(/e-mail institucional válido/)).toBeTruthy();
		typeInto(/E-mail funcional/, 'a@b.co');
		submit();
		expect(screen.getByText(/no mínimo 12 caracteres/)).toBeTruthy();
		expect(createUser).not.toHaveBeenCalled();
	});

	it('cadastra com dados limpos, fecha e avisa a lista; mostra e esconde a senha', async () => {
		vi.mocked(createUser).mockResolvedValue(ANA);
		const { onCreated, onClose } = renderModal();
		fillAll();
		fireEvent.change(screen.getByLabelText(/Perfil RBAC/), { target: { value: 'auditor' } });

		fireEvent.click(screen.getByRole('button', { name: 'Mostrar senha' }));
		expect((screen.getByLabelText(/Senha inicial/) as HTMLInputElement).type).toBe('text');
		fireEvent.click(screen.getByRole('button', { name: 'Ocultar senha' }));
		submit();

		await waitFor(() => expect(onCreated).toHaveBeenCalledWith(ANA));
		expect(createUser).toHaveBeenCalledWith({ fullName: 'Maria Clara', registrationCode: 'ANA-2048', email: 'maria@orgao.gov.br', password: 'senha-muito-forte', role: 'auditor' });
		expect(onClose).toHaveBeenCalled();
	});

	it('mostra o motivo da API ou uma mensagem genérica', async () => {
		renderModal();
		fillAll();

		vi.mocked(createUser).mockRejectedValue(apiProblem());
		submit();
		expect(await screen.findByText('Matrícula já existe.')).toBeTruthy();

		vi.mocked(createUser).mockRejectedValue(new Error('rede'));
		submit();
		expect(await screen.findByText(/Não foi possível cadastrar o operador/)).toBeTruthy();
	});
});

describe('edição de operador', () => {
	const renderModal = (currentUserId: string | null = 'outro', user: UserAccountItem | null = ANA) => {
		const onUpdated = vi.fn();
		const onClose = vi.fn();
		render(<EditUserModal open user={user} currentUserId={currentUserId} onClose={onClose} onUpdated={onUpdated} />);
		return { onUpdated, onClose };
	};
	const save = () => fireEvent.click(screen.getByRole('button', { name: 'Salvar Alterações' }));

	it('não mostra nada sem operador', () => {
		renderModal('outro', null);
		expect(screen.queryByText('Editar Dados do Operador')).toBeNull();
	});

	it('valida o nome, fecha sem chamar a API quando nada mudou e envia só o que mudou', async () => {
		vi.mocked(updateUser).mockResolvedValue({ ...ANA, role: 'auditor' });
		const { onUpdated, onClose } = renderModal();

		typeInto(/Nome completo/, 'Al');
		save();
		expect(screen.getByText(/pelo menos 3 caracteres/)).toBeTruthy();

		typeInto(/Nome completo/, 'Ana Analista');
		save();
		expect(updateUser).not.toHaveBeenCalled();
		expect(onClose).toHaveBeenCalledTimes(1);

		fireEvent.change(screen.getByLabelText(/Perfil RBAC/), { target: { value: 'auditor' } });
		typeInto(/Nome completo/, ' Ana Nova ');
		save();

		await waitFor(() => expect(onUpdated).toHaveBeenCalled());
		expect(updateUser).toHaveBeenCalledWith('u1', { fullName: 'Ana Nova', role: 'auditor' });
	});

	it('não deixa a pessoa trocar o próprio perfil', async () => {
		vi.mocked(updateUser).mockResolvedValue(ANA);
		renderModal('u1');

		expect((screen.getByLabelText(/Perfil RBAC/) as HTMLSelectElement).disabled).toBe(true);
		typeInto(/Nome completo/, 'Ana Renomeada');
		save();

		await waitFor(() => expect(updateUser).toHaveBeenCalledWith('u1', { fullName: 'Ana Renomeada' }));
	});

	it('mostra o motivo da API ou uma mensagem genérica', async () => {
		renderModal();
		typeInto(/Nome completo/, 'Outro Nome');

		vi.mocked(updateUser).mockRejectedValue(apiProblem());
		save();
		expect(await screen.findByText('Matrícula já existe.')).toBeTruthy();

		vi.mocked(updateUser).mockRejectedValue(new Error('rede'));
		save();
		expect(await screen.findByText(/Falha ao atualizar/)).toBeTruthy();
	});
});

describe('ativar e desativar operador', () => {
	const renderModal = (user: UserAccountItem | null) => {
		const onUpdated = vi.fn();
		const onClose = vi.fn();
		render(<ConfirmUserStatusModal open user={user} onClose={onClose} onUpdated={onUpdated} />);
		return { onUpdated, onClose };
	};

	it('não mostra nada sem operador', () => {
		renderModal(null);
		expect(screen.queryByRole('button', { name: /Confirmar/ })).toBeNull();
	});

	it('desativa conta ativa e avisa sobre a revogação das sessões', async () => {
		vi.mocked(updateUser).mockResolvedValue({ ...ANA, active: false });
		const { onUpdated, onClose } = renderModal(ANA);

		expect(screen.getByText(/serão revogados imediatamente/)).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Confirmar Desativação' }));

		await waitFor(() => expect(onUpdated).toHaveBeenCalled());
		expect(updateUser).toHaveBeenCalledWith('u1', { active: false });
		expect(onClose).toHaveBeenCalled();
	});

	it('reativa conta desativada', async () => {
		vi.mocked(updateUser).mockResolvedValue(ANA);
		renderModal({ ...ANA, active: false });

		expect(screen.getByText(/voltará a poder autenticar/)).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: 'Confirmar Reativação' }));

		await waitFor(() => expect(updateUser).toHaveBeenCalledWith('u1', { active: true }));
	});

	it('mostra o motivo da API ou uma mensagem genérica', async () => {
		renderModal(ANA);

		vi.mocked(updateUser).mockRejectedValue(apiProblem());
		fireEvent.click(screen.getByRole('button', { name: 'Confirmar Desativação' }));
		expect(await screen.findByText('Matrícula já existe.')).toBeTruthy();

		vi.mocked(updateUser).mockRejectedValue(new Error('rede'));
		fireEvent.click(screen.getByRole('button', { name: 'Confirmar Desativação' }));
		expect(await screen.findByText(/Não foi possível alterar o status/)).toBeTruthy();
	});
});
