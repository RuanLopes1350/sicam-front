// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import IntegrityPage from '@/app/(protected)/integrity/page';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { verifyIntegrityByFile, verifyIntegrityByHash } from '@/lib/integrity/integrityService';
import { renderAs, resetNavigation } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);
vi.mock('@/lib/integrity/integrityService', async () => ({
	...(await vi.importActual<typeof import('@/lib/integrity/integrityService')>('@/lib/integrity/integrityService')),
	verifyIntegrityByFile: vi.fn(),
	verifyIntegrityByHash: vi.fn(),
}));

const HASH = 'a'.repeat(64);
const found = { authentic: true, matchedArtifact: 'PDF_CARTA_IMAGEM', sha256: HASH } as never;

const fileInput = () => document.querySelector('input[type="file"]') as HTMLInputElement;
const choose = (file: File) => fireEvent.change(fileInput(), { target: { files: [file] } });
// O botão de enviar é o único do tipo submit (o outro "Consultar Hash" só troca de modo)
const submit = () => fireEvent.click(document.querySelector('button[type="submit"]')!);
const switchToHash = () => fireEvent.click(screen.getByRole('button', { name: /Consultar Hash SHA-256/ }));
const problem = () => new ApiProblemError({ type: 'x', title: 'Erro', status: 422, code: 'ERR_X', detail: 'Arquivo ilegível.' } as never);

beforeEach(() => resetNavigation());
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe('verificação de integridade (botão de escolher arquivo)', () => {
	it('o botão abre o seletor de arquivos do navegador', () => {
		renderAs('auditor', <IntegrityPage />);
		const openPicker = vi.spyOn(fileInput(), 'click');
		fireEvent.click(screen.getByRole('button', { name: /Selecionar Arquivo do Computador/ }));

		expect(openPicker).toHaveBeenCalled();
	});
});

describe('verificação de integridade (arquivo)', () => {
	it('pede um arquivo antes de verificar', () => {
		renderAs('auditor', <IntegrityPage />);
		submit();
		expect(screen.getByText(/Anexe um arquivo/)).toBeTruthy();
	});

	it('recusa extensão errada, arquivo vazio e arquivo grande demais', () => {
		renderAs('auditor', <IntegrityPage />);

		choose(new File(['x'], 'foto.png'));
		expect(screen.getByText(/apenas arquivos oficiais/)).toBeTruthy();
		choose(new File([], 'vazio.pdf'));
		expect(screen.getByText(/possui 0 bytes/)).toBeTruthy();
		const huge = new File(['x'], 'grande.zip');
		Object.defineProperty(huge, 'size', { value: 101 * 1024 * 1024 });
		choose(huge);
		expect(screen.getByText(/limite máximo de 100 MB/)).toBeTruthy();
		fireEvent.change(fileInput(), { target: { files: [] } });
	});

	it('verifica o arquivo escolhido e mostra o resultado; permite remover o arquivo', async () => {
		vi.mocked(verifyIntegrityByFile).mockResolvedValue(found);
		renderAs('auditor', <IntegrityPage />);

		choose(new File(['pdf'], 'carta.pdf'));
		fireEvent.click(screen.getByRole('button', { name: 'Remover arquivo' }));
		expect(screen.queryByText('carta.pdf')).toBeNull();

		choose(new File(['pdf'], 'carta.pdf'));
		submit();

		await waitFor(() => expect(verifyIntegrityByFile).toHaveBeenCalled());
		expect(vi.mocked(verifyIntegrityByFile).mock.calls[0]![1]).toEqual({ fileName: 'carta.pdf' });
		expect(await screen.findByText(HASH)).toBeTruthy();
	});

	it('aceita arquivo arrastado e mostra o destaque enquanto arrasta', () => {
		renderAs('auditor', <IntegrityPage />);
		const zone = screen.getByText(/Arraste aqui/).closest('div')!;

		fireEvent.dragOver(zone);
		fireEvent.dragLeave(zone);
		fireEvent.drop(zone, { dataTransfer: { files: [new File(['z'], 'pacote.zip')] } });
		expect(screen.getByText('pacote.zip')).toBeTruthy();
		fireEvent.drop(zone, { dataTransfer: { files: [] } });
	});

	it('mostra o motivo da API ou uma mensagem genérica', async () => {
		renderAs('auditor', <IntegrityPage />);
		choose(new File(['pdf'], 'carta.pdf'));

		vi.mocked(verifyIntegrityByFile).mockRejectedValueOnce(problem());
		submit();
		expect(await screen.findByText('Arquivo ilegível.')).toBeTruthy();

		vi.mocked(verifyIntegrityByFile).mockRejectedValueOnce(new Error('rede'));
		submit();
		expect(await screen.findByText(/Não foi possível concluir a verificação do arquivo/)).toBeTruthy();
	});
});

describe('verificação de integridade (hash)', () => {
	it('valida o código antes de consultar e consulta em minúsculas', async () => {
		vi.mocked(verifyIntegrityByHash).mockResolvedValue(found);
		renderAs('analyst', <IntegrityPage />);
		switchToHash();

		fireEvent.change(screen.getByLabelText(/Código Hash/), { target: { value: 'curto' } });
		submit();
		expect(screen.getByText(/exatamente 64 caracteres/)).toBeTruthy();

		fireEvent.change(screen.getByLabelText(/Código Hash/), { target: { value: ` ${HASH.toUpperCase()} ` } });
		submit();

		await waitFor(() => expect(verifyIntegrityByHash).toHaveBeenCalledWith(HASH));
	});

	it('volta ao envio de arquivo e mostra erros da consulta', async () => {
		renderAs('analyst', <IntegrityPage />);
		switchToHash();
		fireEvent.change(screen.getByLabelText(/Código Hash/), { target: { value: HASH } });

		vi.mocked(verifyIntegrityByHash).mockRejectedValueOnce(problem());
		submit();
		expect(await screen.findByText('Arquivo ilegível.')).toBeTruthy();

		vi.mocked(verifyIntegrityByHash).mockRejectedValueOnce(new Error('rede'));
		submit();
		expect(await screen.findByText(/Não foi possível consultar o código SHA-256/)).toBeTruthy();

		fireEvent.click(screen.getByRole('button', { name: /Upload de Arquivo/ }));
		expect(screen.getByText(/Arraste aqui/)).toBeTruthy();
	});
});
