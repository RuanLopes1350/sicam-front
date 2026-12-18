// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AuditLogsPage from '@/app/(protected)/audit-logs/page';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { listAuditLogs } from '@/lib/audit/auditService';
import { renderAs, resetNavigation } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);
vi.mock('@/lib/audit/auditService', async () => ({
	...(await vi.importActual<typeof import('@/lib/audit/auditService')>('@/lib/audit/auditService')),
	listAuditLogs: vi.fn(),
}));

const UUID = '0b1b6d3e-5a1a-4c53-9d5b-6c5c0a3f2a10';

const row = (seqId: number) => ({
	seqId,
	id: `00000000-0000-4000-8000-${String(seqId).padStart(12, '0')}`,
	occurredAt: '2026-05-01T12:00:00.000Z',
	action: 'case_created',
	entityType: 'analysis_case',
	entityId: UUID,
	actorUserId: UUID,
	actor: { fullName: 'Ana', registrationCode: 'A-1', role: 'analyst' },
	ipAddress: '10.0.0.1',
	userAgent: 'teste',
	correlationId: UUID,
	metadata: {},
});

const apply = () => fireEvent.click(screen.getByRole('button', { name: /Aplicar/ }));
const typeInto = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

beforeEach(() => resetNavigation());
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe('página da trilha de auditoria', () => {
	it('bloqueia analista e carrega os 50 eventos mais recentes para auditor', async () => {
		renderAs('analyst', <AuditLogsPage />);
		expect(screen.queryByText('Trilha de auditoria')).toBeNull();
		cleanup();

		vi.mocked(listAuditLogs).mockResolvedValue({ items: [row(2), row(1)], nextCursorSeqId: null } as never);
		renderAs('auditor', <AuditLogsPage />);

		expect(await screen.findByText('Trilha de auditoria')).toBeTruthy();
		await waitFor(() => expect(listAuditLogs).toHaveBeenCalledWith({ limit: 50 }));
	});

	it('envia os filtros preenchidos já convertidos', async () => {
		vi.mocked(listAuditLogs).mockResolvedValue({ items: [], nextCursorSeqId: null } as never);
		renderAs('admin', <AuditLogsPage />);
		await screen.findByText('Trilha de auditoria');

		typeInto(/Ação auditada/, 'case_created');
		typeInto(/Tipo de entidade/, 'case');
		typeInto(/Registros por página/, '25');
		typeInto(/ID do Operador/, UUID);
		typeInto(/ID da Entidade/, UUID);
		typeInto(/Correlation ID/, UUID);
		typeInto(/De \(data/, '2026-01-01T00:00');
		typeInto(/Até \(data/, '2026-02-01T00:00');
		apply();

		await waitFor(() => expect(listAuditLogs).toHaveBeenCalledTimes(2));
		expect(vi.mocked(listAuditLogs).mock.calls[1]![0]).toMatchObject({ limit: 25, action: 'case_created', entityType: 'case', entityId: UUID, actorUserId: UUID, correlationId: UUID });
		expect(vi.mocked(listAuditLogs).mock.calls[1]![0]).toHaveProperty('from');
		expect(vi.mocked(listAuditLogs).mock.calls[1]![0]).toHaveProperty('to');
	});

	it('explica cada filtro inválido sem consultar a API', async () => {
		vi.mocked(listAuditLogs).mockResolvedValue({ items: [], nextCursorSeqId: null } as never);
		renderAs('admin', <AuditLogsPage />);
		await screen.findByText('Trilha de auditoria');

		typeInto(/ID do Operador/, 'x');
		apply();
		expect(screen.getByText(/ID do Operador" deve estar no formato UUID/)).toBeTruthy();
		typeInto(/ID do Operador/, '');

		typeInto(/ID da Entidade/, 'x');
		apply();
		expect(screen.getByText(/ID da Entidade" deve estar no formato UUID/)).toBeTruthy();
		typeInto(/ID da Entidade/, '');

		typeInto(/Correlation ID/, 'x');
		apply();
		expect(screen.getByText(/Correlation ID" deve estar no formato UUID/)).toBeTruthy();
		typeInto(/Correlation ID/, '');

		typeInto(/De \(data/, '2026-02-01T00:00');
		typeInto(/Até \(data/, '2026-01-01T00:00');
		apply();
		expect(screen.getByText(/inicial deve ser anterior/)).toBeTruthy();

		expect(listAuditLogs).toHaveBeenCalledTimes(1);
	});

	it('limpa os filtros e volta à consulta padrão', async () => {
		vi.mocked(listAuditLogs).mockResolvedValue({ items: [], nextCursorSeqId: null } as never);
		renderAs('admin', <AuditLogsPage />);
		await screen.findByText('Trilha de auditoria');

		typeInto(/ID do Operador/, 'x');
		apply();
		fireEvent.click(screen.getByRole('button', { name: /Limpar/ }));

		await waitFor(() => expect(listAuditLogs).toHaveBeenCalledTimes(2));
		expect(vi.mocked(listAuditLogs).mock.calls[1]![0]).toEqual({ limit: 50 });
		expect(screen.queryByText(/deve estar no formato UUID/)).toBeNull();
	});

	it('carrega registros anteriores sem repetir linhas e volta aos mais recentes', async () => {
		vi.mocked(listAuditLogs)
			.mockResolvedValueOnce({ items: [row(3), row(2)], nextCursorSeqId: 2 } as never)
			.mockResolvedValueOnce({ items: [row(2), row(1)], nextCursorSeqId: null } as never)
			.mockResolvedValueOnce({ items: [row(3), row(2)], nextCursorSeqId: 2 } as never);
		renderAs('admin', <AuditLogsPage />);

		fireEvent.click(await screen.findByRole('button', { name: /Carregar anteriores/ }));
		await waitFor(() => expect(listAuditLogs).toHaveBeenLastCalledWith({ limit: 50, cursorSeqId: 2 }));

		fireEvent.click(await screen.findByRole('button', { name: /Voltar aos mais recentes/ }));
		await waitFor(() => expect(listAuditLogs).toHaveBeenLastCalledWith({ limit: 50 }));
	});

	it('mostra erro da API e erro genérico', async () => {
		vi.mocked(listAuditLogs).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Proibido', status: 403, code: 'ERR_FORBIDDEN', detail: 'Sem acesso.' } as never));
		renderAs('admin', <AuditLogsPage />);
		expect(await screen.findByText('Sem acesso.')).toBeTruthy();

		vi.mocked(listAuditLogs).mockRejectedValueOnce(new Error('rede'));
		apply();
		expect(await screen.findByText(/Não foi possível consultar os registros/)).toBeTruthy();
	});
});
