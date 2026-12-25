// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RunInspectionWorkbench } from '@/components/runs/RunInspectionWorkbench';
import { useRunRasters } from '@/hooks/useRunRasters';
import { useRunWayback } from '@/hooks/useRunWayback';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { adjustRunFeatureGeometry, confirmAllRunFeatures, listRunFeaturesGeoJson, reviewRunFeature } from '@/lib/runs/curationService';

vi.mock('@/hooks/useRunRasters', () => ({ useRunRasters: vi.fn() }));
vi.mock('@/hooks/useRunWayback', () => ({ useRunWayback: vi.fn() }));
vi.mock('@/lib/runs/curationService', () => ({
	adjustRunFeatureGeometry: vi.fn(),
	confirmAllRunFeatures: vi.fn(),
	fetchRunSharpImage: vi.fn(async () => null),
	listRunFeaturesGeoJson: vi.fn(),
	reviewRunFeature: vi.fn(),
}));

// Filhos com testes próprios: aqui viram botões simples que repassam as ações para a bancada
vi.mock('@/components/runs/RunSummaryOverview', () => ({ RunSummaryOverview: () => <span>resumo-falso</span> }));
vi.mock('@/components/runs/FrozenExportCustodyCard', () => ({ FrozenExportCustodyCard: ({ runId }: { runId: string }) => <span>custodia {runId}</span> }));
vi.mock('@/components/runs/MultitemporalSwipeMap', () => ({
	MultitemporalSwipeMap: (props: { features: unknown[]; selectedFeatureId: string | null; onSelectFeature: (id: string) => void; onSelectT0Release: (n: number) => void; onSelectT1Release: (n: number) => void }) => (
		<div>
			<span>mapa feicoes={props.features.length} selecionada={props.selectedFeatureId ?? 'nenhuma'}</span>
			<button type="button" onClick={() => props.onSelectFeature('f2')}>mapa-seleciona</button>
			<button type="button" onClick={() => { props.onSelectT0Release(11); props.onSelectT1Release(22); }}>mapa-releases</button>
		</div>
	),
}));
vi.mock('@/components/runs/FeaturesCurationTable', () => ({
	FeaturesCurationTable: (props: { features: Array<{ id: string; properties: { label: string; reviewStatus: string } }>; canCurate: boolean; readOnlyReason: string | null; busyFeatureId: string | null; onSelectAndZoom: (f: unknown) => void; onConfirmFeature: (f: unknown) => void; onAdjustVertices: (f: unknown) => void; onOpenDismissModal: (f: unknown) => void }) => (
		<div>
			<span>tabela curar={String(props.canCurate)} motivo={props.readOnlyReason ?? 'nenhum'} ocupada={props.busyFeatureId ?? 'nenhuma'}</span>
			{props.features.map((feature) => (
				<div key={feature.id}>
					<span>linha {feature.properties.label} {feature.properties.reviewStatus}</span>
					<button type="button" onClick={() => props.onSelectAndZoom(feature)}>zoom-{feature.id}</button>
					<button type="button" onClick={() => props.onConfirmFeature(feature)}>confirmar-{feature.id}</button>
					<button type="button" onClick={() => props.onAdjustVertices(feature)}>ajustar-{feature.id}</button>
					<button type="button" onClick={() => props.onOpenDismissModal(feature)}>descartar-{feature.id}</button>
				</div>
			))}
		</div>
	),
}));
vi.mock('@/components/runs/DismissFeatureModal', () => ({
	DismissFeatureModal: (props: { open: boolean; feature: { id: string } | null; onClose: () => void; onConfirmDismiss: (id: string, reason: string) => void }) =>
		props.open ? (
			<div>
				<span>modal descartar {props.feature?.id}</span>
				<button type="button" onClick={() => props.onConfirmDismiss(props.feature!.id, 'ruído de nuvem')}>confirmar-descarte</button>
				<button type="button" onClick={props.onClose}>fechar-descarte</button>
			</div>
		) : null,
}));
vi.mock('@/components/geo/VertexEditor', () => ({
	VertexEditor: (props: { background?: { status: string }; title: string; onSave: (polygon: unknown) => void; onRestoreOriginal?: () => void; onCancel: () => void }) => (
		<div>
			<span>{props.title}</span>
			<span>fundo {props.background?.status}</span>
			<button type="button" onClick={() => props.onSave({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] })}>salvar-vertices</button>
			{props.onRestoreOriginal ? <button type="button" onClick={props.onRestoreOriginal}>voltar-original</button> : null}
			<button type="button" onClick={props.onCancel}>cancelar-vertices</button>
		</div>
	),
}));
vi.mock('@/components/runs/RequestExportModal', () => ({
	RequestExportModal: (props: { open: boolean; t0WaybackReleaseNum: number | null; t1WaybackReleaseNum: number | null; unreviewedFeatureCount: number; onConfirmAllFeatures: () => Promise<void>; onClose: () => void; onExportRequested: () => void }) =>
		props.open ? (
			<div>
				<span>modal emissao t0={props.t0WaybackReleaseNum ?? 'nenhuma'} t1={props.t1WaybackReleaseNum ?? 'nenhuma'}</span>
				<span>sem revisao={props.unreviewedFeatureCount}</span>
				<button type="button" onClick={() => void props.onConfirmAllFeatures()}>confirmar-todas</button>
				<button type="button" onClick={props.onExportRequested}>pedir-emissao</button>
				<button type="button" onClick={props.onClose}>fechar-emissao</button>
			</div>
		) : null,
}));

const square = { type: 'Polygon', coordinates: [[[-60.2, -12.7], [-60.1, -12.7], [-60.1, -12.6], [-60.2, -12.7]]] };
const feature = (id: string, label: string, overrides: object = {}) => ({
	type: 'Feature',
	id,
	geometry: square,
	properties: { id, label, reviewStatus: 'auto_detected', isAdjusted: false, originalGeometry: null, ...overrides },
});
const SUMMARY = { activeFeatureCount: 2, dismissedFeatureCount: 1 };
const RUN = { id: 'r1', version: 1, status: 'ready_for_review', rasterAssets: [], t0: { acquiredAt: '2020-01-01' }, t1: { acquiredAt: '2022-01-01' }, summary: SUMMARY };

const onRunSummaryUpdated = vi.fn();

// As etapas da bancada são abas: só a aberta fica na tela
const openTab = (name: RegExp) => fireEvent.click(screen.getByRole('tab', { name }));
const emissionButton = async () => {
	fireEvent.click(await screen.findByRole('tab', { name: /Emissão/ }));
	return screen.findByRole('button', { name: /Emitir carta-imagem/ });
};
const onExportStarted = vi.fn();
const setT0 = vi.fn();
const setT1 = vi.fn();

function renderWorkbench(props: { run?: object; userRole?: 'analyst' | 'auditor' | 'admin' | null; withExportCallback?: boolean } = {}) {
	return render(
		<RunInspectionWorkbench
			run={(props.run ?? RUN) as never}
			aoiGeoJson={null}
			userRole={props.userRole === undefined ? 'analyst' : props.userRole}
			onRunSummaryUpdated={onRunSummaryUpdated}
			onExportStarted={props.withExportCallback === false ? undefined : onExportStarted}
		/>,
	);
}

beforeEach(() => {
	vi.mocked(useRunRasters).mockReturnValue({ rasters: {}, isLoadingRasters: false, rasterError: null } as never);
	vi.mocked(useRunWayback).mockReturnValue({
		vintages: [],
		selectedT0ReleaseNum: null,
		selectedT1ReleaseNum: null,
		setSelectedT0ReleaseNum: setT0,
		setSelectedT1ReleaseNum: setT1,
		selectedT0Vintage: { effectiveDate: '2020-05-01' },
		selectedT1Vintage: null,
		isLoadingWayback: false,
	} as never);
	vi.mocked(listRunFeaturesGeoJson).mockResolvedValue({ features: [feature('f1', 'P-1'), feature('f2', 'P-2', { reviewStatus: 'dismissed_noise' })] } as never);
});
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe('bancada de inspeção da execução', () => {
	it('carrega as feições e mostra mapa, tabela e botão de emissão para o analista', async () => {
		renderWorkbench();

		expect(await screen.findByText(/mapa feicoes=2/)).toBeTruthy();
		openTab(/Resumo/);
		expect(screen.getByText('resumo-falso')).toBeTruthy();
		openTab(/Revisar/);
		expect(screen.getByText(/tabela curar=true motivo=nenhum/)).toBeTruthy();
		expect(await emissionButton()).toBeTruthy();
		expect(screen.getByText(/2 feição\(ões\) ativa\(s\)/)).toBeTruthy();
	});

	it('mostra o carregamento, depois erro da API ou genérico ao listar feições', async () => {
		vi.mocked(listRunFeaturesGeoJson).mockReturnValueOnce(new Promise(() => {}));
		renderWorkbench();
		expect(screen.getByText(/Carregando polígonos/)).toBeTruthy();
		cleanup();

		vi.mocked(listRunFeaturesGeoJson).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 500, code: 'ERR_X', detail: 'Feições fora do ar.' } as never));
		renderWorkbench();
		expect(await screen.findByText('Feições fora do ar.')).toBeTruthy();
		cleanup();

		vi.mocked(listRunFeaturesGeoJson).mockRejectedValueOnce(new Error('rede'));
		renderWorkbench();
		expect(await screen.findByText(/Não foi possível carregar os polígonos detectados/)).toBeTruthy();
	});

	it('mostra o erro dos rasters como texto ou como problema da API', async () => {
		vi.mocked(useRunRasters).mockReturnValue({ rasters: {}, isLoadingRasters: false, rasterError: 'Imagem não baixou.' } as never);
		renderWorkbench();
		expect(await screen.findByText('Imagem não baixou.')).toBeTruthy();
		cleanup();

		vi.mocked(useRunRasters).mockReturnValue({ rasters: {}, isLoadingRasters: false, rasterError: new ApiProblemError({ type: 'x', title: 'Erro', status: 500, code: 'ERR_X', detail: 'Raster com problema.' } as never) } as never);
		renderWorkbench();
		expect(await screen.findByText('Raster com problema.')).toBeTruthy();
	});

	it('o mapa seleciona feição e repassa as versões de imagem escolhidas', async () => {
		renderWorkbench();
		fireEvent.click(await screen.findByText('mapa-seleciona'));
		expect(screen.getByText(/selecionada=f2/)).toBeTruthy();

		fireEvent.click(screen.getByText('mapa-releases'));
		expect(setT0).toHaveBeenCalledWith(11);
		expect(setT1).toHaveBeenCalledWith(22);
	});

	it('selecionar e dar zoom marca a feição', async () => {
		renderWorkbench();
		fireEvent.click(await screen.findByText('zoom-f1'));

		expect(screen.getByText(/selecionada=f1/)).toBeTruthy();
	});

	it('feição com geometria sem caixa seleciona mas não muda o zoom', async () => {
		vi.mocked(listRunFeaturesGeoJson).mockResolvedValue({ features: [{ ...feature('f1', 'P-1'), geometry: { type: 'Polygon', coordinates: [] } }] } as never);
		renderWorkbench();
		fireEvent.click(await screen.findByText('zoom-f1'));

		expect(screen.getByText(/selecionada=f1/)).toBeTruthy();
	});

	it('confirma uma feição detectada', async () => {
		vi.mocked(reviewRunFeature).mockResolvedValue({ feature: { id: 'f1', label: 'P-1', reviewStatus: 'confirmed' }, updatedSummary: SUMMARY } as never);
		renderWorkbench();
		fireEvent.click(await screen.findByText('confirmar-f1'));

		expect(await screen.findByText('Polígono P-1 confirmado com sucesso.')).toBeTruthy();
		expect(vi.mocked(reviewRunFeature).mock.calls[0]![2]).toEqual({ reviewStatus: 'confirmed', dismissalReason: null });
		expect(screen.getByText('linha P-1 confirmed')).toBeTruthy();
		expect(onRunSummaryUpdated).toHaveBeenCalledWith(SUMMARY);
	});

	it('restaura uma feição descartada como ruído', async () => {
		vi.mocked(reviewRunFeature).mockResolvedValue({ feature: { id: 'f2', label: 'P-2', reviewStatus: 'auto_detected' }, updatedSummary: SUMMARY } as never);
		renderWorkbench();
		fireEvent.click(await screen.findByText('confirmar-f2'));

		expect(await screen.findByText('Polígono P-2 restaurado e áreas recalculadas.')).toBeTruthy();
		expect(vi.mocked(reviewRunFeature).mock.calls[0]![2]).toEqual({ reviewStatus: 'auto_detected', dismissalReason: null });
	});

	it('erro da API ao confirmar aparece; erro de rede é ignorado', async () => {
		vi.mocked(reviewRunFeature).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 409, code: 'ERR_X', detail: 'Versão congelada.' } as never));
		renderWorkbench();
		fireEvent.click(await screen.findByText('confirmar-f1'));
		expect(await screen.findByText('Versão congelada.')).toBeTruthy();

		vi.mocked(reviewRunFeature).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByText('confirmar-f1'));
		await waitFor(() => expect(screen.queryByText('Versão congelada.')).toBeNull());
	});

	it('descarta uma feição pelo modal com o motivo informado', async () => {
		vi.mocked(reviewRunFeature).mockResolvedValue({ feature: { id: 'f1', label: 'P-1', reviewStatus: 'dismissed_noise' }, updatedSummary: SUMMARY } as never);
		renderWorkbench();
		fireEvent.click(await screen.findByText('descartar-f1'));
		expect(screen.getByText('modal descartar f1')).toBeTruthy();
		fireEvent.click(screen.getByText('confirmar-descarte'));

		expect(await screen.findByText(/descartado como ruído/)).toBeTruthy();
		expect(vi.mocked(reviewRunFeature).mock.calls[0]![2]).toEqual({ reviewStatus: 'dismissed_noise', dismissalReason: 'ruído de nuvem' });
		expect(screen.queryByText('modal descartar f1')).toBeNull();
	});

	it('erro ao descartar fica no modal; fechar o modal esquece a feição', async () => {
		vi.mocked(reviewRunFeature).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 409, code: 'ERR_X', detail: 'Não pode descartar.' } as never));
		renderWorkbench();
		fireEvent.click(await screen.findByText('descartar-f1'));
		fireEvent.click(screen.getByText('confirmar-descarte'));
		await waitFor(() => expect(reviewRunFeature).toHaveBeenCalled());
		// Com o modal aberto o erro é mostrado dentro dele, não no topo da tela
		expect(screen.queryByText('Não pode descartar.')).toBeNull();

		vi.mocked(reviewRunFeature).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByText('confirmar-descarte'));
		await waitFor(() => expect(reviewRunFeature).toHaveBeenCalledTimes(2));

		fireEvent.click(screen.getByText('fechar-descarte'));
		expect(screen.queryByText('modal descartar f1')).toBeNull();
	});

	it('ajusta os vértices, salva e atualiza o resumo', async () => {
		vi.mocked(adjustRunFeatureGeometry).mockResolvedValue({ feature: { id: 'f1', label: 'P-1', reviewStatus: 'auto_detected', isAdjusted: true }, updatedSummary: SUMMARY } as never);
		renderWorkbench();
		fireEvent.click(await screen.findByText('ajustar-f1'));
		expect(screen.getByText('Ajustar vértices do polígono P-1')).toBeTruthy();
		expect(screen.queryByText('voltar-original')).toBeNull();
		// A imagem de 2 m é buscada quando o editor abre
		expect(await screen.findByText('fundo none')).toBeTruthy();
		fireEvent.click(screen.getByText('salvar-vertices'));

		expect(await screen.findByText(/Vértices do polígono P-1 salvos/)).toBeTruthy();
		expect(screen.queryByText('salvar-vertices')).toBeNull();
		expect(onRunSummaryUpdated).toHaveBeenCalledWith(SUMMARY);
	});

	it('feição já ajustada pode voltar ao contorno original', async () => {
		vi.mocked(listRunFeaturesGeoJson).mockResolvedValue({ features: [feature('f1', 'P-1', { isAdjusted: true, originalGeometry: square })] } as never);
		vi.mocked(adjustRunFeatureGeometry).mockResolvedValue({ feature: { id: 'f1', label: 'P-1', reviewStatus: 'auto_detected', isAdjusted: false }, updatedSummary: SUMMARY } as never);
		renderWorkbench();
		fireEvent.click(await screen.findByText('ajustar-f1'));
		fireEvent.click(screen.getByText('voltar-original'));

		expect(await screen.findByText('Polígono P-1 voltou ao contorno detectado.')).toBeTruthy();
		expect(vi.mocked(adjustRunFeatureGeometry).mock.calls[0]![2]).toBeNull();
	});

	it('voltar ao contorno sem original guardado usa a geometria atual', async () => {
		vi.mocked(listRunFeaturesGeoJson).mockResolvedValue({ features: [feature('f1', 'P-1', { isAdjusted: true, originalGeometry: null })] } as never);
		vi.mocked(adjustRunFeatureGeometry).mockResolvedValue({ feature: { id: 'f1', label: 'P-1', reviewStatus: 'auto_detected', isAdjusted: false }, updatedSummary: SUMMARY } as never);
		renderWorkbench();
		fireEvent.click(await screen.findByText('ajustar-f1'));
		fireEvent.click(screen.getByText('voltar-original'));

		expect(await screen.findByText(/voltou ao contorno detectado/)).toBeTruthy();
	});

	it('erro ao salvar vértices (da API e genérico) e cancelar a edição', async () => {
		vi.mocked(adjustRunFeatureGeometry).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 422, code: 'ERR_X', detail: 'Polígono inválido.' } as never));
		renderWorkbench();
		fireEvent.click(await screen.findByText('ajustar-f1'));
		fireEvent.click(screen.getByText('salvar-vertices'));
		expect(await screen.findByText('Polígono inválido.')).toBeTruthy();

		vi.mocked(adjustRunFeatureGeometry).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByText('salvar-vertices'));
		expect(await screen.findByText('Não foi possível salvar os vértices.')).toBeTruthy();

		fireEvent.click(screen.getByText('cancelar-vertices'));
		expect(screen.queryByText('salvar-vertices')).toBeNull();
	});

	it('com safra Wayback de T1 escolhida o modal de emissão também abre', async () => {
		vi.mocked(useRunWayback).mockReturnValue({
			vintages: [],
			selectedT0ReleaseNum: 10,
			selectedT1ReleaseNum: 20,
			setSelectedT0ReleaseNum: setT0,
			setSelectedT1ReleaseNum: setT1,
			selectedT0Vintage: { effectiveDate: '2020-05-01' },
			selectedT1Vintage: { effectiveDate: '2025-05-01' },
			isLoadingWayback: false,
		} as never);
		renderWorkbench();
		fireEvent.click(await emissionButton());

		expect(screen.getByText(/modal emissao t0=10 t1=20/)).toBeTruthy();
	});

	it('o botão de emissão abre o modal com as versões de imagem e avisa a página ao pedir', async () => {
		renderWorkbench();
		fireEvent.click(await emissionButton());
		expect(screen.getByText(/modal emissao t0=nenhuma t1=nenhuma/)).toBeTruthy();

		fireEvent.click(screen.getByText('pedir-emissao'));
		expect(onExportStarted).toHaveBeenCalledTimes(1);
		fireEvent.click(screen.getByText('fechar-emissao'));
		expect(screen.queryByText(/modal emissao/)).toBeNull();
	});

	it('conta só as marcações automáticas sem revisão e as passa para a janela de emissão', async () => {
		vi.mocked(listRunFeaturesGeoJson).mockResolvedValue({
			features: [feature('f1', 'P-1'), feature('f2', 'P-2', { reviewStatus: 'confirmed' }), feature('f3', 'P-3', { reviewStatus: 'dismissed_noise' }), feature('f4', 'P-4')],
		} as never);
		renderWorkbench();

		fireEvent.click(await emissionButton());

		expect(screen.getByText('sem revisao=2')).toBeTruthy();
	});

	it('confirmar todas chama a API, recarrega as feições e avisa quantas foram confirmadas', async () => {
		vi.mocked(confirmAllRunFeatures).mockResolvedValue(2);
		renderWorkbench();
		fireEvent.click(await emissionButton());
		vi.mocked(listRunFeaturesGeoJson).mockResolvedValue({ features: [feature('f1', 'P-1', { reviewStatus: 'confirmed' })] } as never);

		fireEvent.click(screen.getByText('confirmar-todas'));

		await waitFor(() => expect(confirmAllRunFeatures).toHaveBeenCalledWith('r1'));
		expect(await screen.findByText('sem revisao=0')).toBeTruthy();
		expect(listRunFeaturesGeoJson).toHaveBeenCalledTimes(2);
		openTab(/Revisar/);
		expect(await screen.findByText(/2 marcação\(ões\) confirmada\(s\) de uma vez/)).toBeTruthy();
	});

	it('pedir a emissão sem função de aviso não quebra', async () => {
		renderWorkbench({ withExportCallback: false });
		fireEvent.click(await emissionButton());
		fireEvent.click(screen.getByText('pedir-emissao'));

		expect(screen.getByText(/modal emissao/)).toBeTruthy();
	});

	it('execução congelada mostra a custódia e bloqueia a curadoria', async () => {
		renderWorkbench({ run: { ...RUN, status: 'frozen' } });

		openTab(/Emissão/);
		expect(await screen.findByText('custodia r1')).toBeTruthy();
		openTab(/Revisar/);
		expect(screen.getByText(/tabela curar=false motivo=Esta versão está congelada/)).toBeTruthy();
	});

	it('auditor vê a revisão sem botão de emissão e com motivo de somente leitura', async () => {
		renderWorkbench({ userRole: 'auditor' });

		openTab(/Emissão/);
		expect(await screen.findByText('Aguardando emissão cartográfica')).toBeTruthy();
		expect(screen.queryByRole('button', { name: /Emitir carta-imagem/ })).toBeNull();
		openTab(/Revisar/);
		expect(screen.getByText(/tabela curar=false motivo=Somente operadores com perfil Analista/)).toBeTruthy();
	});

	it('analista com execução em emissão não pode curar nem emitir, e sem papel conhecido vale como leitura', async () => {
		renderWorkbench({ run: { ...RUN, status: 'exporting' } });
		expect(await screen.findByText(/tabela curar=false motivo=nenhum/)).toBeTruthy();
		openTab(/Emissão/);
		expect(screen.getByText('Aguardando emissão cartográfica')).toBeTruthy();
		cleanup();

		renderWorkbench({ userRole: null });
		expect(await screen.findByText(/motivo=Somente operadores/)).toBeTruthy();
	});
});
