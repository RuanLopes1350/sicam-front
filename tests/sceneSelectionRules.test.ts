import { describe, expect, it } from 'vitest';
import {
	buildCreateRunPayload,
	computeSeasonalityGap,
	computeWindowSpanDays,
	isIsoDateOnly,
	sortSceneCandidates,
	validateCustomParams,
	validateSceneSearchForm,
	validateSelectionPair,
} from '@/lib/scenes/sceneSelection';
import type { AnalysisHardBounds, CustomAlgorithmParams, SceneCandidate, SceneSearchBody } from '@/types/api';

const VALID_BODY: SceneSearchBody = {
	t0Window: { from: '2024-01-01', to: '2024-03-01' },
	t1Window: { from: '2025-01-01', to: '2025-03-01' },
	providers: ['aws_earth_search'],
	maxGlobalCloudPct: 40,
	limitPerWindow: 15,
};

const PARAMS: CustomAlgorithmParams = {
	ndviForestMin: 0.55,
	ndviClearedMax: 0.3,
	deforestationDeltaMax: -0.25,
	degradationDeltaMax: -0.12,
	regrowthStartMax: 0.32,
	regrowthEndMin: 0.52,
	regrowthDeltaMin: 0.18,
	morphologicalKernel: 3,
	minMappingUnitHa: 0.5,
};

const BOUNDS = Object.fromEntries(Object.keys(PARAMS).map((key) => [key, { min: -1, max: 5 }])) as unknown as AnalysisHardBounds;

function scene(overrides: Partial<SceneCandidate> = {}): SceneCandidate {
	return {
		candidateKey: 'k',
		provider: 'aws_earth_search',
		collection: 'sentinel-2-l2a',
		itemIds: ['a'],
		acquiredAt: '2024-06-01T12:00:00.000Z',
		aoiCloudPct: 10,
		aoiCoveragePct: 90,
		hazy: false,
		...overrides,
	} as SceneCandidate;
}

describe('datas das janelas de busca', () => {
	it('só aceita AAAA-MM-DD válido', () => {
		expect(isIsoDateOnly('2025-01-31')).toBe(true);
		expect(isIsoDateOnly('2025-13-40')).toBe(false);
		expect(isIsoDateOnly('01/02/2025')).toBe(false);
	});

	it('conta os dias da janela ou devolve nulo quando a data é inválida', () => {
		expect(computeWindowSpanDays({ from: '2025-01-01', to: '2025-01-11' })).toBeCloseTo(11, 0);
		expect(computeWindowSpanDays({ from: 'x', to: '2025-01-11' })).toBeNull();
	});
});

describe('validação do formulário de busca', () => {
	it('formulário correto não tem erros', () => {
		expect(validateSceneSearchForm(VALID_BODY)).toEqual([]);
	});

	it('janela com data inválida, invertida ou longa demais é apontada', () => {
		const errors = validateSceneSearchForm({
			...VALID_BODY,
			t0Window: { from: 'ontem', to: '2024-03-01' },
			t1Window: { from: '2025-03-01', to: '2025-01-01' },
		});
		expect(errors.join(' ')).toContain('Janela T0 (base): informe datas válidas');
		expect(errors.join(' ')).toContain('Janela T1 (alvo): a data inicial deve ser anterior');

		const long = validateSceneSearchForm({ ...VALID_BODY, t1Window: { from: '2025-01-01', to: '2025-12-31' } });
		expect(long.join(' ')).toContain('excede o limite máximo');
	});

	it('T1 que termina antes do começo de T0 é apontado', () => {
		const errors = validateSceneSearchForm({ ...VALID_BODY, t0Window: { from: '2025-02-01', to: '2025-03-01' }, t1Window: { from: '2024-01-01', to: '2024-02-01' } });
		expect(errors.join(' ')).toContain('deve conter datas posteriores');
	});

	it('provedor, nuvem e limite fora do permitido são apontados', () => {
		const errors = validateSceneSearchForm({ ...VALID_BODY, providers: [], maxGlobalCloudPct: 150, limitPerWindow: 0 });
		expect(errors).toContain('Selecione ao menos um provedor STAC.');
		expect(errors).toContain('A nuvem global máxima deve estar entre 0 e 100%.');
		expect(errors).toContain('O limite por janela deve ser um inteiro entre 1 e 25.');

		const wrongTypes = validateSceneSearchForm({ ...VALID_BODY, providers: undefined, maxGlobalCloudPct: 'x', limitPerWindow: 2.5 } as never);
		expect(wrongTypes).toHaveLength(3);
	});
});

describe('defasagem sazonal', () => {
	it('mesma época do ano não gera aviso', () => {
		const gap = computeSeasonalityGap('2024-06-10T00:00:00Z', '2025-06-12T00:00:00Z');
		expect(gap.warning).toBe(false);
		expect(gap.minDiffDays).toBeCloseTo(2, 0);
	});

	it('estações diferentes geram aviso', () => {
		expect(computeSeasonalityGap('2024-01-10T00:00:00Z', '2025-06-12T00:00:00Z').warning).toBe(true);
	});

	it('29 de fevereiro em ano não bissexto vira 28 de fevereiro', () => {
		const gap = computeSeasonalityGap('2024-02-29T00:00:00Z', '2025-02-28T00:00:00Z');
		expect(gap.minDiffDays).toBeCloseTo(0, 5);
		const centuryGap = computeSeasonalityGap('2000-02-29T00:00:00Z', '2100-02-28T00:00:00Z');
		expect(centuryGap.minDiffDays).toBeCloseTo(0, 5);
		const leap = computeSeasonalityGap('2024-02-29T00:00:00Z', '2028-02-29T00:00:00Z');
		expect(leap.minDiffDays).toBeCloseTo(0, 5);
	});
});

describe('ordenação das cenas', () => {
	const clear = scene({ candidateKey: 'clear', aoiCloudPct: 5, aoiCoveragePct: 70, acquiredAt: '2024-05-01T00:00:00.000Z' });
	const full = scene({ candidateKey: 'full', aoiCloudPct: 20, aoiCoveragePct: 100, acquiredAt: '2024-06-01T00:00:00.000Z' });
	const recent = scene({ candidateKey: 'recent', aoiCloudPct: 20, aoiCoveragePct: 100, acquiredAt: '2024-07-01T00:00:00.000Z' });
	const keys = (list: SceneCandidate[]) => list.map((item) => item.candidateKey);

	it('por menos nuvem, desempata por cobertura e depois por data', () => {
		expect(keys(sortSceneCandidates([full, recent, clear], 'aoi_cloud_asc'))).toEqual(['clear', 'recent', 'full']);
	});

	it('cena com fumaça vai para o fim, mesmo com menos nuvem que as outras', () => {
		const smoky = scene({ candidateKey: 'smoky', hazy: true, aoiCloudPct: 0, aoiCoveragePct: 100 });

		expect(keys(sortSceneCandidates([smoky, full, clear], 'aoi_cloud_asc'))).toEqual(['clear', 'full', 'smoky']);
	});

	it('por data mais recente', () => {
		expect(keys(sortSceneCandidates([clear, full, recent], 'acquired_desc'))).toEqual(['recent', 'full', 'clear']);
	});

	it('por cobertura, desempata por menos nuvem', () => {
		const lessCloud = scene({ candidateKey: 'less', aoiCloudPct: 1, aoiCoveragePct: 100 });
		expect(keys(sortSceneCandidates([clear, full, lessCloud], 'coverage_desc'))).toEqual(['less', 'full', 'clear']);
	});

	it('não altera a lista original', () => {
		const original = [full, clear];
		sortSceneCandidates(original, 'aoi_cloud_asc');
		expect(keys(original)).toEqual(['full', 'clear']);
	});
});

describe('par de cenas T0 e T1', () => {
	it('pede as duas cenas quando faltam', () => {
		expect(validateSelectionPair(null, null)).toEqual(['Selecione a cena T0 (base).', 'Selecione a cena T1 (alvo).']);
		expect(validateSelectionPair(scene(), null)).toEqual(['Selecione a cena T1 (alvo).']);
	});

	it('T1 precisa ser posterior a T0', () => {
		const errors = validateSelectionPair(scene({ acquiredAt: '2025-01-01T00:00:00.000Z' }), scene({ acquiredAt: '2024-01-01T00:00:00.000Z' }));
		expect(errors).toContain('A cena T1 deve ser posterior à cena T0.');
	});

	it('itens STAC vazios, demais ou repetidos são apontados', () => {
		const later = { acquiredAt: '2026-01-01T00:00:00.000Z' };
		expect(validateSelectionPair(scene({ itemIds: [] }), scene(later)).join(' ')).toContain('T0 não possui itens');
		expect(validateSelectionPair(scene(), scene({ ...later, itemIds: ['1', '2', '3', '4', '5', '6', '7', '8', '9'] })).join(' ')).toContain('T1 excede o máximo de 8');
		expect(validateSelectionPair(scene({ itemIds: ['a', 'a'] }), scene(later)).join(' ')).toContain('duplicados');
	});

	it('par correto não tem erros', () => {
		expect(validateSelectionPair(scene(), scene({ acquiredAt: '2026-01-01T00:00:00.000Z' }))).toEqual([]);
	});
});

describe('parâmetros personalizados', () => {
	it('valores padrão dentro dos limites passam', () => {
		expect(validateCustomParams(PARAMS, BOUNDS)).toEqual([]);
	});

	it('valor que não é número ou fora do limite técnico é apontado', () => {
		const issues = validateCustomParams({ ...PARAMS, ndviForestMin: Number.NaN, minMappingUnitHa: 99 }, BOUNDS);
		expect(issues.map((issue) => issue.message)).toContain('Informe um número válido.');
		expect(issues.map((issue) => issue.message).join(' ')).toContain('Fora do limite técnico permitido');
	});

	it('kernel e relações entre limiares são conferidos', () => {
		const issues = validateCustomParams({ ...PARAMS, morphologicalKernel: 5 as never, ndviForestMin: 0.2, deforestationDeltaMax: 0, regrowthEndMin: 0.1 }, BOUNDS);
		const fields = issues.map((issue) => issue.field);
		expect(fields).toEqual(expect.arrayContaining(['morphologicalKernel', 'ndviForestMin', 'deforestationDeltaMax', 'regrowthEndMin']));
	});
});

describe('corpo da criação da execução', () => {
	it('preset padrão não leva parâmetros personalizados', () => {
		const payload = buildCreateRunPayload({ t0: scene(), t1: scene(), presetName: 'TECHNICAL_STANDARD', customParams: null });
		expect(payload.customParams).toBeNull();
		expect(payload.t0.itemIds).toEqual(['a']);
	});

	it('preset personalizado leva uma cópia dos parâmetros', () => {
		const payload = buildCreateRunPayload({ t0: scene(), t1: scene(), presetName: 'CUSTOM', customParams: PARAMS });
		expect(payload.customParams).toEqual(PARAMS);
		expect(payload.customParams).not.toBe(PARAMS);
	});

	it('preset personalizado sem parâmetros é erro de programação', () => {
		expect(() => buildCreateRunPayload({ t0: scene(), t1: scene(), presetName: 'CUSTOM', customParams: null })).toThrow('exige parâmetros');
	});
});
