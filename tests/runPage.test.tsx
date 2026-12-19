// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import CaseRunDetailPage from '@/app/(protected)/cases/[caseId]/runs/[runId]/page';
import { useRunEventsStream } from '@/hooks/useRunEventsStream';
import { apiClient } from '@/lib/api/client';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { getCaseById } from '@/lib/cases/caseService';
import { getRunById } from '@/lib/runs/runService';
import { navigationState, renderAs, resetNavigation } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);
vi.mock('@/hooks/useRunEventsStream', () => ({ useRunEventsStream: vi.fn() }));
vi.mock('@/lib/cases/caseService', async () => ({
	...(await vi.importActual<typeof import('@/lib/cases/caseService')>('@/lib/cases/caseService')),
	getCaseById: vi.fn(),
}));
vi.mock('@/lib/runs/runService', async () => ({
	...(await vi.importActual<typeof import('@/lib/runs/runService')>('@/lib/runs/runService')),
	getRunById: vi.fn(),
}));
vi.mock('@/components/runs/RunVersionSelectorBar', () => ({ RunVersionSelectorBar: ({ isAnalyst }: { isAnalyst: boolean }) => <span>versoes analista={String(isAnalyst)}</span> }));
vi.mock('@/components/runs/RunProgressTracker', () => ({
	RunProgressTracker: ({ status, failureInfo, canRetryNewRun }: { status: string; failureInfo: { errorCode: string } | null; canRetryNewRun: boolean }) => (
		<span>acompanhamento status={status} falha={failureInfo?.errorCode ?? 'nenhuma'} tentar={String(canRetryNewRun)}</span>
	),
}));
vi.mock('@/components/runs/RunInspectionWorkbench', () => ({
	RunInspectionWorkbench: (props: { run: { status: string }; defaultPaperFormat: string; supportedPaperFormats: string[]; summaryExtras: React.ReactNode; onRunSummaryUpdated: (s: unknown) => void; onExportStarted: () => void }) => (
		<div>
			{props.summaryExtras}
			<span>bancada status={props.run.status} papel={props.defaultPaperFormat} formatos={props.supportedPaperFormats.join(',')}</span>
			<button type="button" onClick={() => props.onRunSummaryUpdated({ atualizado: true })}>atualizar-resumo</button>
			<button type="button" onClick={props.onExportStarted}>iniciar-emissao</button>
		</div>
	),
}));

const CASE = {
	id: 'c1',
	protocolCode: 'CI-2026-000001',
	title: 'Lote Sul',
	aoiAreaHa: 120.5,
	stateUf: 'RO',
	aoiGeoJson: { type: 'Polygon', coordinates: [] },
	primaryMunicipality: { ibgeCode: '1100304', name: 'Vilhena', ufCode: 'RO' },
	runs: [],
};
const RUN = { id: 'r1', version: 2, status: 'processing_ndvi', seasonalityWarning: false, errorCode: null, errorDetail: null, exportFailure: null, summary: {} };

const streamState = (overrides: object = {}) => ({
	connectionState: 'streaming',
	status: 'vectorizing',
	progressPct: 60,
	stepText: 'passo',
	timeline: [],
	failureInfo: null,
	lastHeartbeatAt: null,
	streamProblem: null,
	...overrides,
});

// Guarda o que a página passou ao hook para os testes dispararem o fim da execução
let streamOptions: { enabled: boolean; onTerminalStatus: (status: string, failure?: { errorCode: string; message: string }) => void };

beforeEach(() => {
	resetNavigation();
	navigationState.params = { caseId: 'c1', runId: 'r1' };
	vi.mocked(getCaseById).mockResolvedValue(CASE as never);
	vi.mocked(getRunById).mockResolvedValue(RUN as never);
	vi.mocked(useRunEventsStream).mockImplementation(((options: typeof streamOptions) => {
		streamOptions = options;
		return streamState();
	}) as never);
	vi.spyOn(apiClient, 'GET').mockResolvedValue({ data: { export: { defaultPaperFormat: 'A4', supportedPaperFormats: ['A4'] } }, response: new Response(null, { status: 200 }) } as never);
});
afterEach(() => {
	cleanup();
	vi.restoreAllMocks();
	vi.resetAllMocks();
});

describe('dados do município no cabeçalho', () => {
	it('sem município mostra a UF; sem UF mostra traço', async () => {
		vi.mocked(getRunById).mockResolvedValue({ ...RUN, status: 'ready_for_review' } as never);
		vi.mocked(getCaseById).mockResolvedValue({ ...CASE, primaryMunicipality: null } as never);
		renderAs('analyst', <CaseRunDetailPage />);
		expect(await screen.findByText('RO')).toBeTruthy();
		cleanup();

		vi.mocked(getCaseById).mockResolvedValue({ ...CASE, primaryMunicipality: null, stateUf: null } as never);
		renderAs('analyst', <CaseRunDetailPage />);
		expect(await screen.findByText('-')).toBeTruthy();
	});
});

describe('página da execução', () => {
	it('execução em andamento mostra o acompanhamento, o estado do stream e o cabeçalho do caso', async () => {
		renderAs('analyst', <CaseRunDetailPage />);

		expect(await screen.findByText(/acompanhamento status=vectorizing falha=nenhuma tentar=true/)).toBeTruthy();
		expect(screen.getByText('Execução v2')).toBeTruthy();
		expect(streamOptions.enabled).toBe(true);
	});

	it('execução pronta mostra a bancada com os formatos da API e o índice da página', async () => {
		vi.mocked(getRunById).mockResolvedValue({ ...RUN, status: 'ready_for_review' } as never);
		renderAs('auditor', <CaseRunDetailPage />);

		expect(await screen.findByText(/bancada status=ready_for_review papel=A4 formatos=A4/)).toBeTruthy();
		expect(screen.getByText('Vilhena - RO')).toBeTruthy();
		expect(screen.getByText(/versoes analista=false/)).toBeTruthy();
		expect(streamOptions.enabled).toBe(false);
	});

	it('usa A3 e A4 quando a API não informa os formatos', async () => {
		vi.mocked(getRunById).mockResolvedValue({ ...RUN, status: 'frozen' } as never);
		vi.spyOn(apiClient, 'GET').mockRejectedValue(new Error('sem rede'));
		renderAs('analyst', <CaseRunDetailPage />);

		expect(await screen.findByText(/papel=A3 formatos=A3,A4/)).toBeTruthy();
	});

	it('atualiza o resumo e marca a execução como em emissão', async () => {
		vi.mocked(getRunById).mockResolvedValue({ ...RUN, status: 'ready_for_review' } as never);
		renderAs('analyst', <CaseRunDetailPage />);

		fireEvent.click(await screen.findByText('atualizar-resumo'));
		fireEvent.click(screen.getByText('iniciar-emissao'));

		// Em emissão a página volta a mostrar o acompanhamento em tempo real
		expect(await screen.findByText(/acompanhamento status=/)).toBeTruthy();
	});

	it('mostra a falha da execução que veio da API quando o stream não tem falha', async () => {
		vi.mocked(getRunById).mockResolvedValue({ ...RUN, status: 'failed', errorCode: 'ERR_RUN', errorDetail: null } as never);
		renderAs('analyst', <CaseRunDetailPage />);

		expect(await screen.findByText(/falha=ERR_RUN/)).toBeTruthy();
	});

	it('mostra a falha de uma emissão anterior guardada na execução', async () => {
		vi.mocked(getRunById).mockResolvedValue({ ...RUN, status: 'ready_for_review', exportFailure: { errorCode: 'ERR_PDF', errorDetail: 'Chromium caiu.' } } as never);
		renderAs('analyst', <CaseRunDetailPage />);

		expect(await screen.findByText(/Falha na última emissão \(ERR_PDF\)/)).toBeTruthy();
		cleanup();

		vi.mocked(getRunById).mockResolvedValue({ ...RUN, status: 'ready_for_review', exportFailure: { errorCode: 'ERR_PDF', errorDetail: null } } as never);
		renderAs('analyst', <CaseRunDetailPage />);
		expect(await screen.findByText(/A emissão do pacote técnico falhou/)).toBeTruthy();
	});

	it('ao terminar a análise mostra o aviso de conclusão e recarrega os dados', async () => {
		renderAs('analyst', <CaseRunDetailPage />);
		await screen.findByText(/acompanhamento/);

		await act(async () => streamOptions.onTerminalStatus('ready_for_review'));
		expect(await screen.findByText(/transição automática/)).toBeTruthy();
		await waitFor(() => expect(getRunById).toHaveBeenCalledTimes(2));

		await act(async () => streamOptions.onTerminalStatus('frozen'));
		expect(await screen.findByText(/congelada com selo FROZEN/)).toBeTruthy();
	});

	it('falha durante a emissão mostra o aviso de erro e limpa o de sucesso', async () => {
		renderAs('analyst', <CaseRunDetailPage />);
		await screen.findByText(/acompanhamento/);
		await act(async () => streamOptions.onTerminalStatus('ready_for_review'));

		await act(async () => streamOptions.onTerminalStatus('failed', { errorCode: 'ERR_EXPORT', message: 'Disco cheio.' }));

		expect(await screen.findByText('Falha na emissão (ERR_EXPORT)')).toBeTruthy();
		expect(screen.queryByText(/transição automática/)).toBeNull();
	});

	it('o botão atualizar recarrega o caso e a execução', async () => {
		renderAs('analyst', <CaseRunDetailPage />);
		fireEvent.click(await screen.findByRole('button', { name: /Atualizar/ }));

		await waitFor(() => expect(getRunById).toHaveBeenCalledTimes(2));
	});

	it('erro na atualização aparece; erro que não é da API é ignorado', async () => {
		renderAs('analyst', <CaseRunDetailPage />);
		await screen.findByText(/acompanhamento/);

		vi.mocked(getRunById).mockRejectedValueOnce(new Error('rede'));
		fireEvent.click(screen.getByRole('button', { name: /Atualizar/ }));
		await waitFor(() => expect(getRunById).toHaveBeenCalledTimes(2));
		expect(screen.getByText(/acompanhamento/)).toBeTruthy();

		vi.mocked(getRunById).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 500, code: 'ERR_X', detail: 'Falhou ao atualizar.' } as never));
		fireEvent.click(screen.getByRole('button', { name: /Atualizar/ }));
		expect(await screen.findByText('Falhou ao atualizar.')).toBeTruthy();
	});

	it('mostra erro ao carregar (da API e genérico) com link de volta', async () => {
		vi.mocked(getRunById).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 404, code: 'ERR_X', detail: 'Execução não existe.' } as never));
		renderAs('analyst', <CaseRunDetailPage />);
		expect(await screen.findByText('Execução não existe.')).toBeTruthy();
		expect(screen.getByRole('link', { name: /Voltar ao dossiê/ }).getAttribute('href')).toBe('/cases/c1');
		cleanup();

		vi.mocked(getRunById).mockRejectedValueOnce(new Error('rede'));
		renderAs('analyst', <CaseRunDetailPage />);
		expect(await screen.findByText('Não foi possível carregar os dados da execução.')).toBeTruthy();
	});

	it('sem identificadores na rota não consulta e volta ao acervo', async () => {
		navigationState.params = {};
		renderAs('analyst', <CaseRunDetailPage />);

		expect(await screen.findByRole('link', { name: /Voltar ao dossiê/ })).toBeTruthy();
		expect(screen.getByRole('link', { name: /Voltar ao dossiê/ }).getAttribute('href')).toBe('/cases');
		expect(getRunById).not.toHaveBeenCalled();
	});
});
