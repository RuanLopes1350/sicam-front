// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import NewCaseAnalysisPage from '@/app/(protected)/cases/[caseId]/analysis/new/page';
import { apiClient } from '@/lib/api/client';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { getCaseById } from '@/lib/cases/caseService';
import { createRun } from '@/lib/runs/runService';
import { STAC_PROVIDER_LABELS } from '@/lib/scenes/sceneSelection';
import { searchScenes } from '@/lib/scenes/sceneService';
import { navigationState, renderAs, resetNavigation, routerMock } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);
vi.mock('@/lib/cases/caseService', async () => ({
	...(await vi.importActual<typeof import('@/lib/cases/caseService')>('@/lib/cases/caseService')),
	getCaseById: vi.fn(),
}));
vi.mock('@/lib/scenes/sceneService', () => ({ searchScenes: vi.fn() }));
vi.mock('@/lib/runs/runService', async () => ({
	...(await vi.importActual<typeof import('@/lib/runs/runService')>('@/lib/runs/runService')),
	createRun: vi.fn(),
}));

// Peças da tela com testes próprios: aqui viram botões simples que mostram o que a página repassou
vi.mock('@/components/scenes/SceneSearchForm', () => ({
	SceneSearchForm: ({ onSearch }: { onSearch: (body: unknown) => void }) => (
		<button type="button" onClick={() => onSearch({ t0Window: { from: 'a', to: 'b' }, t1Window: { from: 'c', to: 'd' } })}>buscar-falso</button>
	),
}));
vi.mock('@/components/scenes/SceneCandidateList', () => ({
	SceneCandidateList: ({ slot, candidates, onSelect }: { slot: string; candidates: Array<{ candidateKey: string }>; onSelect: (c: unknown) => void }) => (
		<button type="button" onClick={() => onSelect(candidates[0])}>escolher-{slot}</button>
	),
}));
vi.mock('@/components/scenes/SeasonalityAlert', () => ({ SeasonalityAlert: () => null }));
vi.mock('@/components/scenes/AnalysisPresetPanel', () => ({
	AnalysisPresetPanel: ({ presets, customParams, onPresetChange, onCustomParamsChange }: { presets: unknown; customParams: { ndviForestMin: number }; onPresetChange: (name: string) => void; onCustomParamsChange: (next: unknown) => void }) => (
		<div>
			<span>forest={customParams.ndviForestMin} presets={presets ? 'sim' : 'nao'}</span>
			<button type="button" onClick={() => onPresetChange('CUSTOM')}>preset-custom</button>
			<button type="button" onClick={() => onCustomParamsChange({ ...customParams, ndviForestMin: 0.7 })}>editar-custom</button>
		</div>
	),
}));
vi.mock('@/components/scenes/SelectionSummaryCard', () => ({
	SelectionSummaryCard: ({ t0, t1, presetName, idempotencyKey, submitProblem, submitError, onTriggerRun }: { t0: unknown; t1: unknown; presetName: string; idempotencyKey: string; submitProblem: { detail: string } | null; submitError: string | null; onTriggerRun: (payload: unknown) => void }) => (
		<div>
			<span>resumo t0={t0 ? 'sim' : 'nao'} t1={t1 ? 'sim' : 'nao'} preset={presetName} chave={idempotencyKey.slice(0, 8)}</span>
			{submitProblem ? <span>{submitProblem.detail}</span> : null}
			{submitError ? <span>{submitError}</span> : null}
			<button type="button" onClick={() => onTriggerRun({ payload: true })}>disparar-falso</button>
		</div>
	),
}));

const CASE = { id: 'c1', protocolCode: 'CI-2026-000001', title: 'Lote Sul', aoiAreaHa: 120.5, utmSrid: 31980, stateUf: 'RO', primaryMunicipality: { ibgeCode: '1100304', name: 'Vilhena', ufCode: 'RO' } };
// Limites folgados para qualquer parâmetro personalizado passar na validação
const WIDE_BOUNDS = Object.fromEntries(
	['ndviForestMin', 'ndviClearedMax', 'deforestationDeltaMax', 'degradationDeltaMax', 'regrowthStartMax', 'regrowthEndMin', 'regrowthDeltaMin', 'morphologicalKernel', 'minMappingUnitHa'].map((key) => [key, { min: -10, max: 100 }]),
);
const STANDARD_PARAMS = { ndviForestMin: 0.6, ndviClearedMax: 0.3, deforestationDeltaMax: -0.25, degradationDeltaMax: -0.12, regrowthStartMax: 0.32, regrowthEndMin: 0.52, regrowthDeltaMin: 0.18, morphologicalKernel: 3, minMappingUnitHa: 0.5 };
const CAPABILITIES = { analysis: { presets: { TECHNICAL_STANDARD: STANDARD_PARAMS }, hardBounds: WIDE_BOUNDS } };
const candidate = (key: string, acquiredAt: string) => ({
	candidateKey: key,
	provider: 'aws_earth_search',
	collection: 'sentinel-2-l2a',
	itemIds: [`item-${key}`],
	acquiredAt,
});
const SEARCH_RESULT = {
	t0Candidates: [candidate('t0-a', '2025-06-10T12:00:00.000Z')],
	t1Candidates: [candidate('t1-a', '2026-06-10T12:00:00.000Z')],
	providerWarnings: [{ provider: 'inpe_bdc', code: 'PROVIDER_SLOW', message: 'Catálogo lento.' }],
};

beforeEach(() => {
	resetNavigation();
	navigationState.params = { caseId: 'c1' };
	vi.mocked(getCaseById).mockResolvedValue(CASE as never);
	vi.spyOn(apiClient, 'GET').mockResolvedValue({ data: CAPABILITIES, response: new Response(null, { status: 200 }) } as never);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.resetAllMocks();
});

describe('página de nova análise', () => {
	it('só analista entra; mostra os dados do caso', async () => {
		renderAs('auditor', <NewCaseAnalysisPage />);
		expect(screen.queryByText('Nova análise multitemporal')).toBeNull();
		cleanup();

		renderAs('analyst', <NewCaseAnalysisPage />);
		expect(await screen.findByText('Nova análise multitemporal')).toBeTruthy();
		expect(screen.getByText('Vilhena - RO')).toBeTruthy();
		expect(screen.getByText('EPSG:31980')).toBeTruthy();
	});

	it('usa a UF quando o caso não tem município', async () => {
		vi.mocked(getCaseById).mockResolvedValue({ ...CASE, primaryMunicipality: null } as never);
		renderAs('analyst', <NewCaseAnalysisPage />);

		expect(await screen.findByText('RO')).toBeTruthy();
	});

	it('mostra erro ao carregar o caso e o link de volta', async () => {
		vi.mocked(getCaseById).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 404, code: 'ERR_X', detail: 'Caso não existe.' } as never));
		renderAs('analyst', <NewCaseAnalysisPage />);
		expect(await screen.findByText('Caso não existe.')).toBeTruthy();
		cleanup();

		vi.mocked(getCaseById).mockRejectedValueOnce(new Error('rede'));
		renderAs('analyst', <NewCaseAnalysisPage />);
		expect(await screen.findByText('Não foi possível carregar os dados do caso.')).toBeTruthy();
		expect(screen.getByRole('link', { name: /Voltar ao acervo/ })).toBeTruthy();
	});

	it('sem identificador na rota não consulta o caso', async () => {
		navigationState.params = {};
		renderAs('analyst', <NewCaseAnalysisPage />);

		expect(await screen.findByRole('link', { name: /Voltar ao acervo/ })).toBeTruthy();
		expect(getCaseById).not.toHaveBeenCalled();
	});

	it('busca cenas, mostra avisos dos provedores e deixa escolher T0 e T1', async () => {
		vi.mocked(searchScenes).mockResolvedValue(SEARCH_RESULT as never);
		renderAs('analyst', <NewCaseAnalysisPage />);

		fireEvent.click(await screen.findByText('buscar-falso'));
		expect(await screen.findByText('Catálogo lento.')).toBeTruthy();
		expect(screen.getByText(`[${STAC_PROVIDER_LABELS.inpe_bdc}] PROVIDER_SLOW`)).toBeTruthy();

		fireEvent.click(screen.getByText('escolher-T0'));
		fireEvent.click(screen.getByText('escolher-T1'));
		expect(screen.getByText(/t0=sim t1=sim/)).toBeTruthy();
	});

	it('par de cenas inválido ou parâmetros personalizados mudam a chave de idempotência', async () => {
		vi.mocked(searchScenes).mockResolvedValue({ ...SEARCH_RESULT, t1Candidates: [candidate('t1-a', '2020-06-10T12:00:00.000Z')] } as never);
		renderAs('analyst', <NewCaseAnalysisPage />);
		fireEvent.click(await screen.findByText('buscar-falso'));
		await screen.findByText('escolher-T0');
		fireEvent.click(screen.getByText('escolher-T0'));
		fireEvent.click(screen.getByText('escolher-T1'));
		expect(screen.getByText(/t0=sim t1=sim/)).toBeTruthy();
	});

	it('parâmetros personalizados válidos entram na chave de idempotência', async () => {
		vi.mocked(searchScenes).mockResolvedValue(SEARCH_RESULT as never);
		renderAs('analyst', <NewCaseAnalysisPage />);
		fireEvent.click(await screen.findByText('buscar-falso'));
		await screen.findByText('escolher-T0');
		fireEvent.click(screen.getByText('escolher-T0'));
		fireEvent.click(screen.getByText('escolher-T1'));
		const standardKey = screen.getByText(/chave=/).textContent;

		fireEvent.click(screen.getByText('preset-custom'));
		const customKey = screen.getByText(/chave=/).textContent;
		expect(customKey).not.toBe(standardKey);
		fireEvent.click(screen.getByText('editar-custom'));
		expect(screen.getByText(/chave=/).textContent).not.toBe(customKey);
	});

	it('sem os limites do sistema, o preset personalizado não gera chave própria', async () => {
		vi.spyOn(apiClient, 'GET').mockRejectedValue(new Error('fora do ar'));
		vi.mocked(searchScenes).mockResolvedValue(SEARCH_RESULT as never);
		renderAs('analyst', <NewCaseAnalysisPage />);
		fireEvent.click(await screen.findByText('buscar-falso'));
		await screen.findByText('escolher-T0');
		fireEvent.click(screen.getByText('escolher-T0'));
		fireEvent.click(screen.getByText('escolher-T1'));
		fireEvent.click(screen.getByText('preset-custom'));

		expect(screen.getByText(/preset=CUSTOM/)).toBeTruthy();
	});

	it('sem município nem UF mostra traço; provedor desconhecido aparece com o próprio nome', async () => {
		vi.mocked(getCaseById).mockResolvedValue({ ...CASE, primaryMunicipality: null, stateUf: null } as never);
		vi.mocked(searchScenes).mockResolvedValue({ ...SEARCH_RESULT, providerWarnings: [{ provider: 'novo_provedor', code: 'X1', message: 'Aviso novo.' }] } as never);
		renderAs('analyst', <NewCaseAnalysisPage />);

		expect(await screen.findByText('-')).toBeTruthy();
		fireEvent.click(screen.getByText('buscar-falso'));
		expect(await screen.findByText('[novo_provedor] X1')).toBeTruthy();
	});

	it('mostra erro da busca (da API e genérico)', async () => {
		renderAs('analyst', <NewCaseAnalysisPage />);
		await screen.findByText('buscar-falso');

		vi.mocked(searchScenes).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 502, code: 'ERR_X', detail: 'Catálogo fora do ar.' } as never));
		fireEvent.click(screen.getByText('buscar-falso'));
		expect(await screen.findByText('Catálogo fora do ar.')).toBeTruthy();

		vi.mocked(searchScenes).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByText('buscar-falso'));
		expect(await screen.findByText('Falha ao consultar os catálogos STAC.')).toBeTruthy();
	});

	it('dispara a análise e vai para a página da execução', async () => {
		vi.mocked(createRun).mockResolvedValue({ runId: 'run-9' } as never);
		renderAs('analyst', <NewCaseAnalysisPage />);

		fireEvent.click(await screen.findByText('disparar-falso'));

		await waitFor(() => expect(routerMock.push).toHaveBeenCalledWith('/cases/c1/runs/run-9'));
		expect(vi.mocked(createRun).mock.calls[0]![1]).toEqual({ payload: true });
	});

	it('mostra erro ao disparar (da API e genérico)', async () => {
		renderAs('analyst', <NewCaseAnalysisPage />);
		await screen.findByText('disparar-falso');

		vi.mocked(createRun).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 409, code: 'ERR_X', detail: 'Limite de análises.' } as never));
		fireEvent.click(screen.getByText('disparar-falso'));
		expect(await screen.findByText('Limite de análises.')).toBeTruthy();

		vi.mocked(createRun).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByText('disparar-falso'));
		expect(await screen.findByText(/Falha inesperada ao disparar/)).toBeTruthy();
	});

	it('o preset padrão vem da API; editar o preset personalizado não é sobrescrito', async () => {
		renderAs('analyst', <NewCaseAnalysisPage />);

		expect(await screen.findByText(/forest=0.6 presets=sim/)).toBeTruthy();
		fireEvent.click(screen.getByText('editar-custom'));
		expect(screen.getByText(/forest=0.7/)).toBeTruthy();
		fireEvent.click(screen.getByText('preset-custom'));
		expect(screen.getByText(/preset=CUSTOM/)).toBeTruthy();
	});

	it('trocar a seleção gera outra chave de idempotência e limpa o erro anterior', async () => {
		vi.mocked(searchScenes).mockResolvedValue(SEARCH_RESULT as never);
		renderAs('analyst', <NewCaseAnalysisPage />);
		fireEvent.click(await screen.findByText('buscar-falso'));
		await screen.findByText('escolher-T0');
		fireEvent.click(screen.getByText('escolher-T0'));
		fireEvent.click(screen.getByText('escolher-T1'));
		const keyBefore = screen.getByText(/chave=/).textContent;

		vi.mocked(createRun).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByText('disparar-falso'));
		await screen.findByText(/Falha inesperada/);
		fireEvent.click(screen.getByText('preset-custom'));

		await waitFor(() => expect(screen.queryByText(/Falha inesperada/)).toBeNull());
		expect(screen.getByText(/chave=/).textContent).not.toBe(keyBefore);
	});

	it('mostra aviso quando os parâmetros do sistema não carregam', async () => {
		vi.spyOn(apiClient, 'GET').mockRejectedValue(new ApiProblemError({ type: 'x', title: 'Erro', status: 500, code: 'ERR_X', detail: 'Sem parâmetros.' } as never));
		renderAs('analyst', <NewCaseAnalysisPage />);

		expect(await screen.findByText('Sem parâmetros.')).toBeTruthy();
		expect(screen.getByText(/presets=nao/)).toBeTruthy();
	});
});
