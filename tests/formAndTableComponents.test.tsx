// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuditLogsTable } from '@/components/audit/AuditLogsTable';
import { CreateCaseForm } from '@/components/cases/CreateCaseForm';
import { AnalysisPresetPanel } from '@/components/scenes/AnalysisPresetPanel';
import { SelectionSummaryCard } from '@/components/scenes/SelectionSummaryCard';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { evaluateAoiAgainstCapabilities } from '@/lib/geo/aoiGeometry';
import type { AnalysisHardBounds, AnalysisPresets, CustomAlgorithmParams, SceneCandidate } from '@/types/api';

afterEach(cleanup);

describe('tabela de auditoria', () => {
	const actor = { fullName: 'Ana Fictícia', registrationCode: 'MAT-001' };
	const log = (seqId: number, overrides: object = {}) => ({
		seqId,
		occurredAt: '2026-05-01T12:00:00.000Z',
		action: 'CASE_CREATED',
		actor,
		entityType: 'analysis_case',
		entityId: '11111111-2222-3333-4444-555555555555',
		ipAddress: '10.0.0.1',
		correlationId: 'corr-0123456789abcdef',
		actorUserId: 'user-1',
		userAgent: 'Navegador de teste',
		metadata: { chave: 'valor' },
		...overrides,
	}) as never;

	const props = (items: unknown[], overrides: object = {}) => ({
		items: items as never[],
		nextCursorSeqId: null,
		hasCursorActive: false,
		isLoading: false,
		onLoadOlder: vi.fn(),
		onResetToLatest: vi.fn(),
		...overrides,
	});

	it('mostra carregando, vazio e a lista', () => {
		const { rerender } = render(<AuditLogsTable {...props([], { isLoading: true })} />);
		expect(screen.getByText(/Consultando trilha de auditoria/)).toBeTruthy();

		rerender(<AuditLogsTable {...props([])} />);
		expect(screen.getByText(/Nenhum evento encontrado/)).toBeTruthy();
		expect(screen.getByText('Aguardando eventos compatíveis.')).toBeTruthy();

		rerender(<AuditLogsTable {...props([log(7)])} />);
		expect(screen.getByText('#7')).toBeTruthy();
		expect(screen.getByText('Ana Fictícia')).toBeTruthy();
		expect(screen.getByText(/Todos os eventos disponíveis/)).toBeTruthy();
	});

	it('evento sem operador, sem entidade, sem IP e com ação desconhecida usa os textos padrão', () => {
		render(<AuditLogsTable {...props([log(1, { actor: null, entityId: null, ipAddress: null, action: 'ACAO_NOVA_QUE_NAO_EXISTE' })])} />);

		expect(screen.getByText('Sistema / Não autenticado')).toBeTruthy();
		expect(screen.getByText('ACAO_NOVA_QUE_NAO_EXISTE')).toBeTruthy();
		expect(screen.getAllByText('-').length).toBeGreaterThanOrEqual(2);
	});

	it('abre e fecha os detalhes de uma linha', () => {
		render(<AuditLogsTable {...props([log(1), log(2, { entityId: null, actorUserId: null, userAgent: null })])} />);
		const [first, second] = screen.getAllByRole('button', { name: /Detalhes/ });

		fireEvent.click(first!);
		expect(screen.getByText('Navegador de teste')).toBeTruthy();
		expect(screen.getByText(/"chave": "valor"/)).toBeTruthy();
		expect(first!.getAttribute('aria-expanded')).toBe('true');

		// Abrir outra linha fecha a primeira
		fireEvent.click(second!);
		expect(screen.queryByText('Navegador de teste')).toBeNull();
		expect(screen.getAllByText('-').length).toBeGreaterThan(0);

		fireEvent.click(second!);
		expect(screen.queryByText(/Correlation ID/)).toBeNull();
	});

	it('paginação: carregar anteriores e voltar aos mais recentes', () => {
		const onLoadOlder = vi.fn();
		const onResetToLatest = vi.fn();
		render(<AuditLogsTable {...props([log(9)], { nextCursorSeqId: 5, hasCursorActive: true, onLoadOlder, onResetToLatest })} />);

		expect(screen.getByText(/eventos mais antigos/).textContent).toContain('#5');
		fireEvent.click(screen.getByRole('button', { name: /Carregar anteriores/ }));
		expect(onLoadOlder).toHaveBeenCalledWith(5);
		fireEvent.click(screen.getByRole('button', { name: /Voltar aos mais recentes/ }));
		expect(onResetToLatest).toHaveBeenCalledTimes(1);
	});
});

describe('formulário de criação do caso', () => {
	const SQUARE = { type: 'Polygon' as const, coordinates: [[[-60.2, -12.7], [-60.19, -12.7], [-60.19, -12.69], [-60.2, -12.69], [-60.2, -12.7]]] };
	const validEvaluation = evaluateAoiAgainstCapabilities(SQUARE);
	const emptyEvaluation = evaluateAoiAgainstCapabilities(null);

	function typeInto(label: RegExp | string, value: string) {
		fireEvent.change(screen.getByLabelText(label), { target: { value } });
	}

	// O botão de enviar fica fora do formulário (no rodapé do painel da tela): aqui o envio é feito pelo próprio formulário
	const submitForm = (container: HTMLElement) => fireEvent.submit(container.querySelector('form')!);

	it('sem AOI válida o envio é recusado com aviso, e a tela é avisada', () => {
		const onInvalid = vi.fn();
		const { container } = render(<CreateCaseForm aoi={null} evaluation={{ ...emptyEvaluation, issues: [] }} isSubmitting={false} onSubmitCase={vi.fn()} onInvalid={onInvalid} />);
		typeInto(/^Título/, 'Lote Sul');
		submitForm(container);

		expect(screen.getByText(/Delimite uma área de interesse válida/)).toBeTruthy();
		expect(onInvalid).toHaveBeenCalledTimes(1);
	});

	it('título curto demais é recusado', () => {
		const onSubmitCase = vi.fn();
		const { container } = render(<CreateCaseForm aoi={SQUARE} evaluation={validEvaluation} isSubmitting={false} onSubmitCase={onSubmitCase} />);
		typeInto(/^Título/, 'ab');
		submitForm(container);

		expect(screen.getByText(/no mínimo 3 caracteres/)).toBeTruthy();
		expect(onSubmitCase).not.toHaveBeenCalled();
	});

	it('AOI inválida mostra o primeiro problema, ou um texto padrão quando não há nenhum', () => {
		const { container, rerender } = render(<CreateCaseForm aoi={SQUARE} evaluation={{ ...validEvaluation, isValid: false, issues: ['Área pequena demais.'] }} isSubmitting={false} onSubmitCase={vi.fn()} />);
		typeInto(/^Título/, 'Lote Sul');
		fireEvent.submit(container.querySelector('form')!);
		expect(screen.getByText('Área pequena demais.')).toBeTruthy();

		rerender(<CreateCaseForm aoi={null} evaluation={{ ...emptyEvaluation, issues: [] }} isSubmitting={false} onSubmitCase={vi.fn()} />);
		fireEvent.submit(container.querySelector('form')!);
		expect(screen.getByText(/Delimite uma área de interesse/)).toBeTruthy();
	});

	it('envia os dados limpos, com vazios como nulo', () => {
		const onSubmitCase = vi.fn();
		const { container } = render(<CreateCaseForm aoi={SQUARE} evaluation={validEvaluation} isSubmitting={false} onSubmitCase={onSubmitCase} />);
		typeInto(/^Título/, '  Lote Sul  ');
		submitForm(container);

		expect(onSubmitCase).toHaveBeenCalledWith({
			title: 'Lote Sul',
			externalRef: null,
			description: null,
			aoiGeoJson: SQUARE,
			responsibleName: null,
			responsibleDocument: null,
			responsibleMunicipality: null,
		});
	});

	it('envia também referência, descrição e responsável quando preenchidos', () => {
		const onSubmitCase = vi.fn();
		const { container } = render(<CreateCaseForm aoi={SQUARE} evaluation={validEvaluation} isSubmitting={false} onSubmitCase={onSubmitCase} />);
		typeInto(/^Título/, 'Lote Sul');
		typeInto(/Referência externa/, ' SEI 1 ');
		typeInto(/Observações/, ' texto ');
		typeInto('Nome', ' Fulano Fictício ');
		typeInto(/CPF/, '000.000.000-00');
		typeInto(/Município do responsável/, 'Vilhena');
		submitForm(container);

		expect(onSubmitCase.mock.calls[0]![0]).toMatchObject({ externalRef: 'SEI 1', description: 'texto', responsibleName: 'Fulano Fictício', responsibleDocument: '000.000.000-00', responsibleMunicipality: 'Vilhena' });
	});
});

describe('painel do preset espectral', () => {
	const PARAMS: CustomAlgorithmParams = { ndviForestMin: 0.55, ndviClearedMax: 0.3, deforestationDeltaMax: -0.25, degradationDeltaMax: -0.12, regrowthStartMax: 0.32, regrowthEndMin: 0.52, regrowthDeltaMin: 0.18, morphologicalKernel: 3, minMappingUnitHa: 0.5 };
	const PRESETS = { TECHNICAL_STANDARD: PARAMS, CONSERVATIVE: { ...PARAMS, morphologicalKernel: 0 } } as unknown as AnalysisPresets;
	const BOUNDS = Object.fromEntries(Object.keys(PARAMS).map((key) => [key, { min: -1, max: 5 }])) as unknown as AnalysisHardBounds;

	function renderPanel(overrides: object = {}) {
		const onPresetChange = vi.fn();
		const onCustomParamsChange = vi.fn();
		render(<AnalysisPresetPanel presets={PRESETS} hardBounds={BOUNDS} presetName="TECHNICAL_STANDARD" onPresetChange={onPresetChange} customParams={PARAMS} onCustomParamsChange={onCustomParamsChange} {...overrides} />);
		return { onPresetChange, onCustomParamsChange };
	}

	it('sem presets carregados mostra a espera', () => {
		renderPanel({ presets: null });
		expect(screen.getByText(/Carregando presets espectrais/)).toBeTruthy();
	});

	it('preset padrão mostra os valores só para leitura, com o kernel por extenso', () => {
		renderPanel();
		expect(screen.getByText('3 (cruz 3×3)')).toBeTruthy();
		cleanup();

		renderPanel({ presetName: 'CONSERVATIVE' });
		expect(screen.getByText('0 (desativado)')).toBeTruthy();
	});

	it('trocar o preset avisa a tela', () => {
		const { onPresetChange } = renderPanel();
		fireEvent.click(screen.getByRole('radio', { name: /CUSTOM/ }));

		expect(onPresetChange).toHaveBeenCalledWith('CUSTOM');
	});

	it('preset personalizado edita números, limpa campos e troca o kernel', () => {
		const { onCustomParamsChange } = renderPanel({ presetName: 'CUSTOM' });
		const inputs = screen.getAllByRole('spinbutton');
		expect(inputs).toHaveLength(8);

		fireEvent.change(inputs[0]!, { target: { value: '0.6' } });
		expect(onCustomParamsChange).toHaveBeenLastCalledWith({ ...PARAMS, ndviForestMin: 0.6 });

		fireEvent.change(inputs[1]!, { target: { value: '' } });
		expect(Number.isNaN(onCustomParamsChange.mock.calls.at(-1)![0].ndviClearedMax)).toBe(true);

		const kernel = screen.getAllByRole('combobox').at(-1)!;
		fireEvent.change(kernel, { target: { value: '0' } });
		expect(onCustomParamsChange).toHaveBeenLastCalledWith({ ...PARAMS, morphologicalKernel: 0 });
		fireEvent.change(kernel, { target: { value: '3' } });
		expect(onCustomParamsChange).toHaveBeenLastCalledWith({ ...PARAMS, morphologicalKernel: 3 });
	});

	it('valor inválido no personalizado mostra o erro no campo e deixa o campo vazio', () => {
		renderPanel({ presetName: 'CUSTOM', customParams: { ...PARAMS, ndviForestMin: Number.NaN, minMappingUnitHa: 99 } });

		expect(screen.getByText('Informe um número válido.')).toBeTruthy();
		expect(screen.getByText(/Fora do limite técnico/)).toBeTruthy();
	});
});

describe('resumo da seleção de cenas', () => {
	const PARAMS: CustomAlgorithmParams = { ndviForestMin: 0.55, ndviClearedMax: 0.3, deforestationDeltaMax: -0.25, degradationDeltaMax: -0.12, regrowthStartMax: 0.32, regrowthEndMin: 0.52, regrowthDeltaMin: 0.18, morphologicalKernel: 3, minMappingUnitHa: 0.5 };
	const BOUNDS = Object.fromEntries(Object.keys(PARAMS).map((key) => [key, { min: -1, max: 5 }])) as unknown as AnalysisHardBounds;
	const scene = (overrides: object = {}) => ({ candidateKey: 'k', provider: 'aws_earth_search', collection: 'sentinel-2-l2a', itemIds: ['a'], acquiredAt: '2024-06-01T12:00:00.000Z', isMultiTile: false, aoiCloudPct: 5, aoiCoveragePct: 100, ...overrides }) as SceneCandidate;
	const T0 = scene();
	const T1 = scene({ candidateKey: 'k2', itemIds: ['b', 'c'], isMultiTile: true, acquiredAt: '2025-06-10T12:00:00.000Z' });

	function renderCard(overrides: object = {}) {
		return render(<SelectionSummaryCard t0={T0} t1={T1} presetName="TECHNICAL_STANDARD" customParams={PARAMS} hardBounds={BOUNDS} {...overrides} />);
	}

	it('sem cenas mostra pendências e nenhuma cena selecionada', () => {
		renderCard({ t0: null, t1: null });

		expect(screen.getByText('Seleção incompleta')).toBeTruthy();
		expect(screen.getAllByText('Nenhuma cena selecionada')).toHaveLength(2);
		expect(screen.getByText('Defina T0 e T1 para calcular defasagem')).toBeTruthy();
		expect(screen.getByText('Selecione a cena T0 (base).')).toBeTruthy();
	});

	it('seleção completa mostra o payload, o mosaico e a defasagem', () => {
		renderCard();

		expect(screen.getByText('Seleção pronta para disparo')).toBeTruthy();
		expect(screen.getByText('Mosaico (2 tiles)')).toBeTruthy();
		expect(screen.getByText('Tile único')).toBeTruthy();
		expect(screen.getByText(/Defasagem anual: \d+ dias/)).toBeTruthy();
		expect(screen.getByText(/Payload validado/)).toBeTruthy();
		expect(screen.getAllByText(/WEB-06/).length).toBeGreaterThan(0);
	});

	it('avisa quando uma das cenas escolhidas tem fumaça', () => {
		const title = 'Cena com fumaça ou névoa selecionada';
		renderCard();
		expect(screen.queryByText(title)).toBeNull();
		cleanup();

		renderCard({ t0: scene({ hazy: true }) });
		expect(screen.getByText(title)).toBeTruthy();
		cleanup();

		renderCard({ t1: scene({ hazy: true }) });
		expect(screen.getByText(title)).toBeTruthy();
	});

	it('cena base em mosaico também mostra a quantidade de tiles', () => {
		renderCard({ t0: scene({ itemIds: ['a', 'b', 'c'], isMultiTile: true }) });

		expect(screen.getByText('Mosaico (3 tiles)')).toBeTruthy();
	});

	it('com função de disparo mostra a chave e dispara o payload', () => {
		const onTriggerRun = vi.fn();
		renderCard({ onTriggerRun, idempotencyKey: 'chave-123' });

		expect(screen.getByText('Chave: chave-123')).toBeTruthy();
		fireEvent.click(screen.getByRole('button', { name: /Disparar Análise/ }));
		expect(onTriggerRun.mock.calls[0]![0]).toMatchObject({ presetName: 'TECHNICAL_STANDARD', customParams: null });
	});

	it('sem chave não mostra a linha da chave; mostra os erros do envio', () => {
		const problem = new ApiProblemError({ type: 'x', title: 'Erro', status: 409, code: 'ERR_X', detail: 'Já existe.', instance: '', correlationId: '' });
		renderCard({ onTriggerRun: vi.fn(), submitProblem: problem, submitError: 'Falha geral.' });

		expect(screen.queryByText(/Chave:/)).toBeNull();
		expect(screen.getByText('Já existe.')).toBeTruthy();
		expect(screen.getByText('Falha geral.')).toBeTruthy();
	});

	it('provedores diferentes geram aviso', () => {
		renderCard({ t1: scene({ candidateKey: 'k2', provider: 'inpe_bdc', acquiredAt: '2025-06-10T12:00:00.000Z' }) });

		expect(screen.getByText(/Provedores STAC diferentes/)).toBeTruthy();
	});

	it('preset personalizado inválido lista as pendências e não libera o disparo', () => {
		renderCard({ presetName: 'CUSTOM', customParams: { ...PARAMS, ndviForestMin: 0.1 }, onTriggerRun: vi.fn() });

		expect(screen.getByText('Pendências para liberar o disparo:')).toBeTruthy();
		expect(within(screen.getByText('Pendências para liberar o disparo:').parentElement!).getAllByRole('listitem').length).toBeGreaterThan(0);
		expect(screen.queryByRole('button', { name: /Disparar Análise/ })).toBeNull();
	});

	it('preset personalizado válido leva os parâmetros no payload', () => {
		const onTriggerRun = vi.fn();
		renderCard({ presetName: 'CUSTOM', onTriggerRun });
		fireEvent.click(screen.getByRole('button', { name: /Disparar Análise/ }));

		expect(onTriggerRun.mock.calls[0]![0].customParams).toEqual(PARAMS);
	});
});
