// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import RootLayout, { metadata } from '@/app/layout';
import { AoiMetricsPanel } from '@/components/cases/AoiMetricsPanel';
import { ForbiddenRoleView } from '@/components/auth/ForbiddenRoleView';
import { IntegrityResultCard } from '@/components/integrity/IntegrityResultCard';
import { AnchorNav } from '@/components/layout/AnchorNav';
import { AuthenticatedShell } from '@/components/layout/AuthenticatedShell';
import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { PageHeader } from '@/components/layout/PageHeader';
import { RunVersionSelectorBar } from '@/components/runs/RunVersionSelectorBar';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Input } from '@/components/ui/Input';
import { UsersTable } from '@/components/users/UsersTable';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { sanitizeInternalRedirect } from '@/lib/auth/rbac';
import { candidateProblem } from '@/lib/geo/geoCandidates';
import { parseCoordinateInput } from '@/lib/geo/coordinateParser';
import { navigationState, renderAs, resetNavigation } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);

beforeEach(() => resetNavigation());
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});

describe('painel de telemetria da AOI', () => {
	const evaluation = (overrides = {}) => ({
		isValid: true,
		areaHa: 120,
		perimeterM: 5400,
		distinctVertices: 8,
		utmSrid: 31982,
		utmZoneLabel: 'UTM 22S',
		bbox: null,
		issues: [],
		...overrides,
	});

	it('sem geometria mostra traços e usa os limites padrão', () => {
		render(<AoiMetricsPanel evaluation={evaluation({ areaHa: 0, perimeterM: 0, utmSrid: null, utmZoneLabel: null })} aoiCapabilities={null} hasGeometry={false} />);

		expect(screen.getByText('Aguardando delimitação')).toBeTruthy();
		expect(screen.getByText(/Calculado automaticamente/)).toBeTruthy();
		expect(screen.getByText(/Análise territorial livre/)).toBeTruthy();
	});

	it('geometria válida mostra confirmação, projeção e perímetro', () => {
		render(<AoiMetricsPanel evaluation={evaluation()} aoiCapabilities={null} hasGeometry />);

		expect(screen.getByText('Topologia e área válidas')).toBeTruthy();
		expect(screen.getByText('EPSG:31982')).toBeTruthy();
		expect(screen.getByText(/5,40 km/)).toBeTruthy();
		expect(screen.getByText(/Geometria simples sem buracos/)).toBeTruthy();
	});

	it('geometria inválida lista os problemas e destaca excesso de vértices', () => {
		const capabilities = { minAreaHa: 1, maxAreaHa: 100, maxVertices: 5, enforceLoadedUfs: true, loadedUfs: [] } as never;
		render(<AoiMetricsPanel evaluation={evaluation({ isValid: false, distinctVertices: 9, issues: ['Auto-interseção'] })} aoiCapabilities={capabilities} hasGeometry />);

		expect(screen.getByText('Ajuste necessário na geometria')).toBeTruthy();
		expect(screen.getByText('Auto-interseção')).toBeTruthy();
		expect(screen.getByText('9 / 5')).toBeTruthy();
		expect(screen.getByText(/Nenhuma UF importada/)).toBeTruthy();
	});

	it('lista as UFs habilitadas quando a base exige', () => {
		const capabilities = { minAreaHa: 1, maxAreaHa: 100, maxVertices: 50, enforceLoadedUfs: true, loadedUfs: [{ ufCode: 'RO' }, { ufCode: 'AC' }] } as never;
		render(<AoiMetricsPanel evaluation={evaluation()} aoiCapabilities={capabilities} hasGeometry />);

		expect(screen.getByText('RO, AC')).toBeTruthy();
	});
});

describe('tela de acesso negado', () => {
	it('sem nome e sem perfis exigidos usa os textos genéricos', () => {
		render(<ForbiddenRoleView userRole="auditor" requiredRoles={[]} />);

		expect(screen.getByText(/Seu operador/)).toBeTruthy();
		expect(screen.getAllByText(/Perfil autorizado/).length).toBeGreaterThan(0);
	});

	it('com nome mostra o operador e os perfis exigidos', () => {
		render(<ForbiddenRoleView userRole="auditor" requiredRoles={['admin']} userName="Ana" />);

		expect(screen.getByText('Ana')).toBeTruthy();
	});

	it('RequireAuth sem lista de perfis permitidos deixa qualquer perfil entrar', () => {
		renderAs('analyst', <RequireAuth><p>conteúdo</p></RequireAuth>);

		expect(screen.getByText('conteúdo')).toBeTruthy();
	});

	it('RequireAuth bloqueia perfil fora da lista', () => {
		renderAs('auditor', <RequireAuth allowedRoles={['admin']}><p>conteúdo</p></RequireAuth>);

		expect(screen.queryByText('conteúdo')).toBeNull();
	});
});

describe('cartão de resultado da verificação de integridade', () => {
	const result = (overrides = {}) => ({ verified: false, record: null, matchedArtifact: null, sha256: 'a'.repeat(64), ...overrides }) as never;

	it('copia o hash e volta o botão ao normal depois de dois segundos', async () => {
		vi.useFakeTimers({ shouldAdvanceTime: true });
		const writeText = vi.fn().mockResolvedValue(undefined);
		vi.stubGlobal('navigator', { clipboard: { writeText } });
		render(<IntegrityResultCard result={result()} />);

		fireEvent.click(screen.getByRole('button', { name: /Copiar SHA-256/ }));
		expect(await screen.findByText('Copiado')).toBeTruthy();
		expect(writeText).toHaveBeenCalledWith('a'.repeat(64));
		await act(async () => { vi.advanceTimersByTime(2100); });
		expect(screen.getByText('Copiar SHA-256')).toBeTruthy();
		vi.useRealTimers();
	});

	it('sem área de transferência ou com bloqueio do navegador nada acontece', async () => {
		vi.stubGlobal('navigator', {});
		render(<IntegrityResultCard result={result()} />);
		fireEvent.click(screen.getByRole('button', { name: /Copiar SHA-256/ }));
		expect(screen.getByText('Copiar SHA-256')).toBeTruthy();

		vi.stubGlobal('navigator', { clipboard: { writeText: vi.fn().mockRejectedValue(new Error('bloqueado')) } });
		fireEvent.click(screen.getByRole('button', { name: /Copiar SHA-256/ }));
		await waitFor(() => expect(screen.getByText('Copiar SHA-256')).toBeTruthy());
	});
});

describe('tabela de operadores', () => {
	const user = (index: number, active = true) => ({
		id: `u${index}`,
		fullName: `Operador ${index}`,
		registrationCode: `M-${index}`,
		email: `op${index}@x.com`,
		role: 'analyst',
		active,
		lastLoginAt: index % 2 === 0 ? '2026-01-02T10:00:00.000Z' : null,
		createdAt: '2026-01-01T00:00:00.000Z',
		updatedAt: '2026-01-01T00:00:00.000Z',
	}) as never;
	const table = (users: unknown[], currentUserId: string | null = null) => (
		<UsersTable users={users as never[]} totalCountBeforeSearch={users.length} currentUserId={currentUserId} isLoading={false} onEdit={vi.fn()} onToggleStatus={vi.fn()} />
	);

	it('pagina de 20 em 20 e volta para a primeira ao filtrar', () => {
		const users = Array.from({ length: 25 }, (_, index) => user(index + 1));
		const { rerender } = render(table(users));

		expect(screen.queryAllByText('Operador 21')).toHaveLength(0);
		expect(screen.getByRole('button', { name: /Anterior/ }).hasAttribute('disabled')).toBe(true);
		fireEvent.click(screen.getByRole('button', { name: /Próxima/ }));
		expect(screen.getAllByText('Operador 21').length).toBeGreaterThan(0);
		expect(screen.getByRole('button', { name: /Próxima/ }).hasAttribute('disabled')).toBe(true);
		fireEvent.click(screen.getByRole('button', { name: /Anterior/ }));
		expect(screen.getAllByText('Operador 1').length).toBeGreaterThan(0);

		fireEvent.click(screen.getByRole('button', { name: /Próxima/ }));
		rerender(table(users.slice(0, 3)));
		expect(screen.queryByRole('button', { name: /Próxima/ })).toBeNull();
		expect(screen.getAllByText('Operador 1').length).toBeGreaterThan(0);
	});

	it('contas desativadas aparecem marcadas e podem ser reativadas; a própria conta tem selo', () => {
		const onToggleStatus = vi.fn();
		const users = [user(1), user(2, false)];
		render(<UsersTable users={users as never[]} totalCountBeforeSearch={2} currentUserId="u1" isLoading={false} onEdit={vi.fn()} onToggleStatus={onToggleStatus} />);

		expect(screen.getAllByText('Desativado').length).toBeGreaterThan(0);
		expect(screen.getAllByText('Sua conta').length).toBeGreaterThan(0);
		fireEvent.click(screen.getAllByRole('button', { name: /Reativar/ })[0]!);
		expect(onToggleStatus).toHaveBeenCalledWith(users[1]);
		expect(screen.getByText(/Desativados: 1/)).toBeTruthy();
	});

	it('os botões da versão de celular editam e alternam o status', () => {
		const onEdit = vi.fn();
		const onToggleStatus = vi.fn();
		const users = [user(1)];
		render(<UsersTable users={users as never[]} totalCountBeforeSearch={1} currentUserId={null} isLoading={false} onEdit={onEdit} onToggleStatus={onToggleStatus} />);

		fireEvent.click(screen.getAllByRole('button', { name: /Editar/ }).at(-1)!);
		fireEvent.click(screen.getAllByRole('button', { name: /Desativar/ }).at(-1)!);
		expect(onEdit).toHaveBeenCalledWith(users[0]);
		expect(onToggleStatus).toHaveBeenCalledWith(users[0]);
	});

	it('sem nenhuma conta desativada o contador fica neutro', () => {
		render(table([user(1)]));

		expect(screen.getByText(/Desativados: 0/)).toBeTruthy();
	});
});

describe('peças pequenas da tela', () => {
	it('Input sem rótulo não cria label; com erro ou dica liga a descrição', () => {
		const { container, rerender } = render(<Input aria-label="x" />);
		expect(container.querySelector('label')).toBeNull();
		rerender(<Input label="Campo" hint="dica" />);
		expect(screen.getByLabelText('Campo').getAttribute('aria-describedby')).toMatch(/-hint$/);
		rerender(<Input label="Campo" error="erro" />);
		expect(screen.getByLabelText('Campo').getAttribute('aria-describedby')).toMatch(/-error$/);
	});

	it('AlertBanner só com título não cria texto de apoio', () => {
		const { container } = render(<AlertBanner title="Só título" />);

		expect(container.querySelectorAll('p')).toHaveLength(1);
	});

	it('PageHeader sem meta não cria a faixa de informações', () => {
		const { container, rerender } = render(<PageHeader title="Título" />);
		expect(container.querySelectorAll('.pt-0\\.5')).toHaveLength(0);
		rerender(<PageHeader title="Título" meta={<span>info</span>} />);
		expect(screen.getByText('info')).toBeTruthy();
	});

	it('AnchorNav sem itens não escolhe seção ativa', () => {
		render(<AnchorNav items={[]} />);

		expect(screen.getByRole('navigation')).toBeTruthy();
	});

	it('RunVersionSelectorBar sem execuções não mostra nada', () => {
		const { container } = render(<RunVersionSelectorBar caseId="c1" runs={[]} currentRunId="r1" isAnalyst />);

		expect(container.textContent).toBe('');
	});

	it('migalhas e menu sem caminho conhecido caem no padrão', () => {
		navigationState.pathname = null as never;
		const { container } = render(<Breadcrumbs />);
		expect(container.textContent).toBe('');
		cleanup();

		renderAs('analyst', <AuthenticatedShell><p>miolo</p></AuthenticatedShell>);
		expect(screen.getByText('miolo')).toBeTruthy();
	});

	it('iniciais do menu de uma palavra só', () => {
		const user = { id: 'u', fullName: 'Madonna', role: 'analyst', registrationCode: 'M', email: 'm@x.com' } as never;
		renderAs({ user }, <AuthenticatedShell><p>miolo</p></AuthenticatedShell>);

		expect(screen.getAllByText('M').length).toBeGreaterThan(0);
	});
});

describe('funções de apoio', () => {
	it('redirecionamento só aceita caminhos internos seguros', () => {
		expect(sanitizeInternalRedirect('/cases?x=1#a')).toBe('/cases?x=1#a');
		expect(sanitizeInternalRedirect('//evil.com')).toBe('/cases');
		expect(sanitizeInternalRedirect('/login')).toBe('/cases');
	});

	it('candidato com muitos vértices é recusado', () => {
		expect(candidateProblem({ hasHoles: false, vertexCount: 100000 } as never)).toMatch(/mais de/);
		expect(candidateProblem({ hasHoles: true, vertexCount: 1 } as never)).toMatch(/buracos/);
		expect(candidateProblem({ hasHoles: false, vertexCount: 4 } as never)).toBeNull();
	});

	it('coordenadas em graus, minutos e segundos com todas as variações', () => {
		expect(parseCoordinateInput(`12° S 60° W`)).toEqual({ lat: -12, lon: -60, format: 'dms' });
		expect(parseCoordinateInput(`12°30' 60°15'30"`)).toEqual({ lat: 12.5, lon: 60.25833333333333, format: 'dms' });
		expect(parseCoordinateInput(`-12° -60°`)).toEqual({ lat: -12, lon: -60, format: 'dms' });
		expect(parseCoordinateInput(`N 12° E 60°`)).toEqual({ lat: 12, lon: 60, format: 'dms' });
		expect(parseCoordinateInput(`60° W 12° S`)).toEqual({ lat: -12, lon: -60, format: 'dms' });
		expect(parseCoordinateInput(`12° N 13° S`)).toBeNull();
		expect(parseCoordinateInput(`12° E 13° W`)).toBeNull();
		expect(parseCoordinateInput(`12°`)).toBeNull();
		expect(parseCoordinateInput(`12° 99° 10°`)).toBeNull();
		expect(parseCoordinateInput(`12° 60' 13°`)).toBeNull();
		expect(parseCoordinateInput(`12° 30" 13°`)).toEqual({ lat: 12.008333333333333, lon: 13, format: 'dms' });
		expect(parseCoordinateInput(`O 12° L 60°`)).toBeNull();
	});
});

describe('layout raiz e iniciais', () => {
	it('o layout raiz monta a página em português com o título do sistema', () => {
		const html = renderToStaticMarkup(<RootLayout><p>conteúdo da página</p></RootLayout>);

		expect(html).toContain('lang="pt-BR"');
		expect(html).toContain('conteúdo da página');
		expect(String(metadata.title)).toContain('SICAM');
	});

	it('nome vazio não gera iniciais', () => {
		const user = { id: 'u', fullName: '   ', role: 'analyst', registrationCode: 'M', email: 'm@x.com' } as never;
		renderAs({ user }, <AuthenticatedShell><p>miolo</p></AuthenticatedShell>);

		expect(screen.getByText('miolo')).toBeTruthy();
	});
});
