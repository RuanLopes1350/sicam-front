// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuditFiltersBar } from '@/components/audit/AuditFiltersBar';
import { EditCaseMetadataModal } from '@/components/cases/EditCaseMetadataModal';
import { RequestExportModal } from '@/components/runs/RequestExportModal';
import { RunVersionSelectorBar } from '@/components/runs/RunVersionSelectorBar';
import { SceneCandidateList } from '@/components/scenes/SceneCandidateList';
import { SeasonalityAlert } from '@/components/scenes/SeasonalityAlert';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { updateCaseMetadata } from '@/lib/cases/caseService';
import { requestRunExport } from '@/lib/exports/exportService';
import { formatDateTimePtBr, truncateSha256 } from '@/lib/utils/formatters';

vi.mock('@/lib/cases/caseService', async () => ({
	...(await vi.importActual<typeof import('@/lib/cases/caseService')>('@/lib/cases/caseService')),
	updateCaseMetadata: vi.fn(),
}));
vi.mock('@/lib/exports/exportService', async () => ({
	...(await vi.importActual<typeof import('@/lib/exports/exportService')>('@/lib/exports/exportService')),
	requestRunExport: vi.fn(),
}));
vi.mock('@/hooks/useScenePreview', () => ({ useScenePreview: () => ({ objectUrl: null, isLoading: false, error: null }) }));

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe('aviso (AlertBanner)', () => {
	it('mostra parâmetros inválidos e o identificador de correlação do erro', () => {
		const problem = new ApiProblemError({
			type: 'x',
			title: 'Validação',
			status: 422,
			code: 'ERR_X',
			detail: 'Dados inválidos.',
			instance: '',
			correlationId: 'corr-1',
			invalidParams: [{ field: 'title', reason: 'curto demais' }],
		});
		render(<AlertBanner problem={problem} />);

		expect(screen.getByText('title')).toBeTruthy();
		expect(screen.getByText(/curto demais/)).toBeTruthy();
		expect(screen.getByText('ID de correlação: corr-1')).toBeTruthy();
	});
});

describe('janela (Modal)', () => {
	it('Escape e clique no fundo fecham; descrição e rodapé aparecem', () => {
		const onClose = vi.fn();
		render(<Modal open onClose={onClose} title="Título" description="Explicação" footer={<span>rodapé</span>}>conteúdo</Modal>);

		expect(screen.getByText('Explicação')).toBeTruthy();
		expect(screen.getByText('rodapé')).toBeTruthy();
		fireEvent.keyDown(window, { key: 'a' });
		expect(onClose).not.toHaveBeenCalled();
		fireEvent.keyDown(window, { key: 'Escape' });
		expect(onClose).toHaveBeenCalledTimes(1);

		fireEvent.click(screen.getByRole('dialog'));
		expect(onClose).toHaveBeenCalledTimes(1);
		fireEvent.click(screen.getByRole('dialog').parentElement!);
		expect(onClose).toHaveBeenCalledTimes(2);
	});

	it('com fechamento bloqueado nada fecha a janela', () => {
		const onClose = vi.fn();
		render(<Modal open disableClose onClose={onClose} title="Título">conteúdo</Modal>);

		fireEvent.keyDown(window, { key: 'Escape' });
		fireEvent.click(screen.getByRole('dialog').parentElement!);
		expect(onClose).not.toHaveBeenCalled();
		expect(screen.getByRole('button', { name: 'Fechar janela' })).toHaveProperty('disabled', true);
	});

	it('fechada não mostra nada', () => {
		const { container } = render(<Modal open={false} onClose={vi.fn()} title="Título">conteúdo</Modal>);
		expect(container.textContent).toBe('');
	});
});

describe('lista suspensa (Select)', () => {
	it('mostra erro ou dica ligados ao campo', () => {
		const { rerender } = render(<Select label="Campo" error="Escolha um valor"><option>a</option></Select>);
		expect(screen.getByText('Escolha um valor')).toBeTruthy();
		expect(screen.getByLabelText('Campo').getAttribute('aria-invalid')).toBe('true');

		rerender(<Select label="Campo" hint="Dica útil"><option>a</option></Select>);
		expect(screen.getByLabelText('Campo').getAttribute('aria-describedby')).toContain('-hint');
		rerender(<Select><option>a</option></Select>);
		expect(screen.getByRole('combobox').getAttribute('aria-describedby')).toBeNull();
	});
});

describe('alerta de sazonalidade', () => {
	const scene = (acquiredAt: string) => ({ acquiredAt }) as never;

	it('sem as duas cenas não mostra nada', () => {
		const { container } = render(<SeasonalityAlert t0={null} t1={scene('2025-01-01T00:00:00Z')} />);
		expect(container.textContent).toBe('');
	});

	it('pareamento dentro da janela mostra confirmação; fora dela mostra alerta', () => {
		const { rerender } = render(<SeasonalityAlert t0={scene('2024-06-10T00:00:00Z')} t1={scene('2025-06-20T00:00:00Z')} />);
		expect(screen.getByText(/Pareamento sazonal adequado/)).toBeTruthy();

		rerender(<SeasonalityAlert t0={scene('2024-01-10T00:00:00Z')} t1={scene('2025-06-20T00:00:00Z')} />);
		expect(screen.getByText(/Alerta de sazonalidade/)).toBeTruthy();
	});
});

describe('barra de versões', () => {
	const run = (id: string, version: number, status: string, deforestationHa: number | null) => ({ id, version, status, deforestationHa }) as never;

	it('sem execuções não mostra nada', () => {
		const { container } = render(<RunVersionSelectorBar caseId="c1" runs={[]} currentRunId="r1" isAnalyst />);
		expect(container.textContent).toBe('');
	});

	it('lista as versões em ordem, marca a atual e oferece a próxima ao analista', () => {
		render(<RunVersionSelectorBar caseId="c1" runs={[run('r2', 2, 'frozen', null), run('r1', 1, 'ready_for_review', 3.5)]} currentRunId="r2" isAnalyst />);

		const links = screen.getAllByRole('link');
		expect(links[0]!.textContent).toContain('v1');
		expect(links[1]!.getAttribute('aria-current')).toBe('page');
		expect(screen.getByRole('link', { name: /Nova Versão \(v3\)/ })).toBeTruthy();
	});

	it('quem não é analista não vê o botão de nova versão', () => {
		render(<RunVersionSelectorBar caseId="c1" runs={[run('r1', 1, 'ready_for_review', 3.5)]} currentRunId="r1" isAnalyst={false} />);

		expect(screen.queryByRole('link', { name: /Nova Versão/ })).toBeNull();
	});
});

describe('lista de cenas candidatas', () => {
	const scene = (key: string, cloud: number) => ({ candidateKey: key, provider: 'aws_earth_search', collection: 'c', itemIds: [key], acquiredAt: '2024-06-01T00:00:00.000Z', aoiCloudPct: cloud, globalCloudPct: 1, aoiCoveragePct: 100, isMultiTile: false, previewUrl: '/p' }) as never;

	it('sem cenas mostra a mensagem de vazio e o singular quando há uma', () => {
		const { rerender } = render(<SceneCandidateList slot="T0" title="T0" candidates={[]} selectedKey={null} onSelect={vi.fn()} />);
		expect(screen.getByText(/Nenhuma cena encontrada/)).toBeTruthy();
		expect(screen.getByText('0 cenas')).toBeTruthy();

		rerender(<SceneCandidateList slot="T0" title="T0" subtitle="Legenda" candidates={[scene('a', 5)]} selectedKey="a" onSelect={vi.fn()} />);
		expect(screen.getByText('1 cena')).toBeTruthy();
		expect(screen.getByText('Legenda')).toBeTruthy();
	});

	it('troca a ordenação e seleciona uma cena', () => {
		const onSelect = vi.fn();
		render(<SceneCandidateList slot="T1" title="T1" candidates={[scene('a', 20), scene('b', 5)]} selectedKey={null} onSelect={onSelect} />);

		const before = screen.getAllByRole('button', { name: /Selecionar como T1/ });
		fireEvent.click(before[0]!);
		expect(onSelect.mock.calls[0]![0].candidateKey).toBe('b');

		fireEvent.change(screen.getByRole('combobox'), { target: { value: 'acquired_desc' } });
		expect(screen.getAllByRole('button', { name: /Selecionar como T1/ })).toHaveLength(2);
	});
});

describe('formatadores', () => {
	it('texto vazio e datas inválidas viram traço', () => {
		expect(truncateSha256(null)).toBe('-');
		expect(truncateSha256('')).toBe('-');
		expect(truncateSha256('abc')).toBe('abc');
		expect(formatDateTimePtBr(null)).toBe('-');
		expect(formatDateTimePtBr('não é data')).toBe('-');
	});
});

describe('filtros da auditoria', () => {
	function renderBar() {
		const onApplyFilters = vi.fn();
		render(<AuditFiltersBar isLoading={false} onApplyFilters={onApplyFilters} onResetFilters={vi.fn()} />);
		return onApplyFilters;
	}

	it('data inicial depois da final é recusada', () => {
		const onApplyFilters = renderBar();
		const dateInputs = document.querySelectorAll('input[type="datetime-local"]');
		fireEvent.change(dateInputs[0]!, { target: { value: '2026-02-10T10:00' } });
		fireEvent.change(dateInputs[1]!, { target: { value: '2026-02-01T10:00' } });
		fireEvent.submit(document.querySelector('form')!);

		expect(screen.getByText(/deve ser anterior ou igual/)).toBeTruthy();
		expect(onApplyFilters).not.toHaveBeenCalled();
	});

	it('valor fora da lista de registros por página volta para 50', () => {
		const onApplyFilters = renderBar();
		fireEvent.change(screen.getByLabelText('Registros por página'), { target: { value: '100' } });
		fireEvent.change(screen.getByLabelText('Registros por página'), { target: { value: 'zzz' } });
		fireEvent.submit(document.querySelector('form')!);

		expect(onApplyFilters.mock.calls[0]![0].limit).toBe(50);
	});
});

describe('edição de metadados com campos vazios', () => {
	const CASE = { id: 'c1', protocolCode: 'CI-1', title: 'Lote', externalRef: null, description: null, responsible: { name: null, document: null, municipality: null } } as never;

	it('abre com campos vazios e envia só o que mudou, inclusive documento e município', async () => {
		vi.mocked(updateCaseMetadata).mockResolvedValue({ id: 'c1' } as never);
		const onUpdated = vi.fn();
		render(<EditCaseMetadataModal open caseData={CASE} onClose={vi.fn()} onUpdated={onUpdated} />);

		expect((screen.getByLabelText(/Referência externa/) as HTMLInputElement).value).toBe('');
		fireEvent.change(screen.getByLabelText(/CPF/), { target: { value: '111' } });
		fireEvent.change(screen.getByLabelText(/Município do responsável/), { target: { value: 'Vilhena' } });
		fireEvent.click(screen.getByRole('button', { name: 'Salvar Metadados' }));

		await waitFor(() => expect(onUpdated).toHaveBeenCalled());
		expect(vi.mocked(updateCaseMetadata).mock.calls[0]![1]).toEqual({ responsibleDocument: '111', responsibleMunicipality: 'Vilhena' });
	});
});

describe('edição de metadados apagando o município do responsável', () => {
	it('campo apagado vira null no envio', async () => {
		vi.mocked(updateCaseMetadata).mockResolvedValue({ id: 'c1' } as never);
		const filled = { id: 'c1', protocolCode: 'CI-1', title: 'Lote', externalRef: null, description: null, responsible: { name: 'Ana', document: '123', municipality: 'Vilhena' } } as never;
		const onUpdated = vi.fn();
		render(<EditCaseMetadataModal open caseData={filled} onClose={vi.fn()} onUpdated={onUpdated} />);

		fireEvent.change(screen.getByLabelText(/Município do responsável/), { target: { value: '  ' } });
		fireEvent.click(screen.getByRole('button', { name: 'Salvar Metadados' }));

		await waitFor(() => expect(onUpdated).toHaveBeenCalled());
		expect(vi.mocked(updateCaseMetadata).mock.calls[0]![1]).toEqual({ responsibleMunicipality: null });
	});
});

describe('janela de pedir emissão', () => {
	const baseProps = { runId: 'r1', runVersion: 1, activeFeatureCount: 2, dismissedFeatureCount: 0, onClose: vi.fn(), onExportRequested: vi.fn() };

	it('fechada não mostra nada; com safras Wayback escolhidas avisa e envia os números', async () => {
		const { container, rerender } = render(<RequestExportModal {...baseProps} open={false} />);
		expect(container.textContent).toBe('');

		vi.mocked(requestRunExport).mockResolvedValue({} as never);
		rerender(<RequestExportModal {...baseProps} open t0WaybackReleaseNum={11} t1WaybackReleaseNum={22} waybackT0Label="2020-01-01" waybackT1Label={null} />);
		expect(screen.getByText('Carta-Imagem em Alta Resolução sincronizada')).toBeTruthy();
		expect(screen.getByText(/T0 \(2020-01-01\)/)).toBeTruthy();
		expect(screen.getByText(/T1 \(22\)/)).toBeTruthy();

		rerender(<RequestExportModal {...baseProps} open t0WaybackReleaseNum={11} t1WaybackReleaseNum={22} waybackT0Label={null} waybackT1Label="2024-01-01" />);
		expect(screen.getByText(/T0 \(11\)/)).toBeTruthy();
		expect(screen.getByText(/T1 \(2024-01-01\)/)).toBeTruthy();
	});
});
