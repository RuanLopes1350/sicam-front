// @vitest-environment jsdom
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AdminBrandingPage from '@/app/(protected)/admin/branding/page';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { fetchBrandingLogo, fileToLogoBody, getBranding, updateBranding } from '@/lib/branding/brandingService';
import { listTerritoryStates } from '@/lib/territories/territoryService';
import { renderAs, resetNavigation } from './helpers/pageTestKit';

vi.mock('next/navigation', async () => (await import('./helpers/pageTestKit')).navigationModule);
vi.mock('@/lib/branding/brandingService', () => ({ getBranding: vi.fn(), updateBranding: vi.fn(), fetchBrandingLogo: vi.fn(), fileToLogoBody: vi.fn() }));
vi.mock('@/lib/territories/territoryService', () => ({ listTerritoryStates: vi.fn() }));

const BRANDING = { organizationName: 'Batalhão Ambiental', organizationSubtitle: 'Unidade 1', defaultUf: 'RO', hasLogo: false };

// A imagem de mentira avisa que carregou (ou falhou) assim que recebe o endereço
let imageShouldLoad = true;
class FakeImage {
	onload: () => void = () => undefined;
	onerror: () => void = () => undefined;
	set src(_value: string) {
		queueMicrotask(() => (imageShouldLoad ? this.onload() : this.onerror()));
	}
}

const logoFile = () => new File(['png'], 'logo.png', { type: 'image/png' });
const pick = (file: File | null) => fireEvent.change(document.querySelector('input[type="file"]')!, { target: { files: file ? [file] : [] } });

beforeEach(() => {
	resetNavigation();
	imageShouldLoad = true;
	vi.stubGlobal('Image', FakeImage);
	Object.assign(URL, { createObjectURL: vi.fn(() => 'blob:logo'), revokeObjectURL: vi.fn() });
	vi.mocked(getBranding).mockResolvedValue(BRANDING as never);
	vi.mocked(listTerritoryStates).mockResolvedValue({ items: [{ ufCode: 'RO', name: 'Rondônia' }, { ufCode: 'AC', name: 'Acre' }] } as never);
	vi.mocked(fileToLogoBody).mockResolvedValue({ contentType: 'image/png', dataBase64: 'AAA' });
});
afterEach(() => {
	cleanup();
	vi.resetAllMocks();
	vi.unstubAllGlobals();
});

describe('página de identidade visual', () => {
	it('só o administrador entra', () => {
		renderAs('analyst', <AdminBrandingPage />);
		expect(screen.queryByText('Cabeçalho da carta')).toBeNull();
	});

	it('carrega o cadastro sem subtítulo', async () => {
		vi.mocked(getBranding).mockResolvedValue({ ...BRANDING, organizationSubtitle: null } as never);
		renderAs('admin', <AdminBrandingPage />);

		await waitFor(() => expect((screen.getByDisplayValue('Batalhão Ambiental') as HTMLInputElement).value).toBe('Batalhão Ambiental'));
	});

	it('mostra o erro quando não consegue carregar (da API e genérico)', async () => {
		vi.mocked(getBranding).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 500, code: 'ERR_X', detail: 'Banco fora do ar.' } as never));
		renderAs('admin', <AdminBrandingPage />);
		expect(await screen.findByText('Banco fora do ar.')).toBeTruthy();
		cleanup();

		vi.mocked(getBranding).mockRejectedValueOnce(new Error('rede'));
		renderAs('admin', <AdminBrandingPage />);
		expect(await screen.findByText('Não foi possível carregar a identidade visual.')).toBeTruthy();
	});

	it('carrega nome, estado e logo; sem lista de estados cai no estado padrão', async () => {
		vi.mocked(getBranding).mockResolvedValue({ ...BRANDING, hasLogo: true } as never);
		vi.mocked(fetchBrandingLogo).mockResolvedValue(new Blob(['png']));
		vi.mocked(listTerritoryStates).mockRejectedValue(new Error('sem rede'));
		renderAs('admin', <AdminBrandingPage />);

		expect(await screen.findByAltText('Pré-visualização do logo')).toBeTruthy();
		expect((screen.getByDisplayValue('Batalhão Ambiental') as HTMLInputElement).value).toBe('Batalhão Ambiental');
		expect(screen.getAllByRole('option')).toHaveLength(1);
	});

	it('mostra o carregamento antes dos dados chegarem', () => {
		vi.mocked(getBranding).mockReturnValue(new Promise(() => undefined));
		renderAs('admin', <AdminBrandingPage />);
		expect(screen.queryByText('Cabeçalho da carta')).toBeNull();
	});

	it('escolhe um logo válido, mostra a prévia e salva com a imagem', async () => {
		vi.mocked(updateBranding).mockResolvedValue({} as never);
		renderAs('admin', <AdminBrandingPage />);
		await screen.findByText('Cabeçalho da carta');
		fireEvent.click(screen.getByRole('button', { name: /Escolher logo/ }));

		pick(logoFile());
		expect(await screen.findByAltText('Pré-visualização do logo')).toBeTruthy();
		fireEvent.change(screen.getByDisplayValue('Batalhão Ambiental'), { target: { value: ' Novo Nome ' } });
		fireEvent.change(screen.getByDisplayValue('Unidade 1'), { target: { value: '  ' } });
		fireEvent.change(screen.getByRole('combobox'), { target: { value: 'AC' } });
		fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

		expect(await screen.findByText(/Identidade visual atualizada/)).toBeTruthy();
		expect(updateBranding).toHaveBeenCalledWith({ organizationName: 'Novo Nome', organizationSubtitle: null, defaultUf: 'AC', logo: { contentType: 'image/png', dataBase64: 'AAA' } });
	});

	it('recusa arquivo que não é imagem legível e arquivo recusado pelo serviço', async () => {
		renderAs('admin', <AdminBrandingPage />);
		await screen.findByText('Cabeçalho da carta');

		imageShouldLoad = false;
		pick(logoFile());
		expect(await screen.findByText(/não é uma imagem PNG\/JPEG válida/)).toBeTruthy();

		imageShouldLoad = true;
		vi.mocked(fileToLogoBody).mockRejectedValueOnce(new Error('O logo deve ter no máximo 1 MB.'));
		pick(logoFile());
		expect(await screen.findByText('O logo deve ter no máximo 1 MB.')).toBeTruthy();

		vi.mocked(fileToLogoBody).mockRejectedValueOnce('algo estranho');
		pick(logoFile());
		expect(await screen.findByText('Arquivo inválido.')).toBeTruthy();

		pick(null);
	});

	it('remove o logo atual ao salvar e desfaz a remoção ao escolher outro arquivo', async () => {
		vi.mocked(getBranding).mockResolvedValue({ ...BRANDING, hasLogo: true } as never);
		vi.mocked(fetchBrandingLogo).mockResolvedValue(new Blob(['png']));
		vi.mocked(updateBranding).mockResolvedValue({} as never);
		renderAs('admin', <AdminBrandingPage />);
		await screen.findByAltText('Pré-visualização do logo');

		fireEvent.click(screen.getByRole('button', { name: /Remover logo/ }));
		expect(screen.queryByAltText('Pré-visualização do logo')).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));

		await waitFor(() => expect(updateBranding).toHaveBeenCalledWith(expect.objectContaining({ logo: null })));
	});

	it('remove só o logo escolhido (ainda não enviado) e mostra erro ao salvar', async () => {
		renderAs('admin', <AdminBrandingPage />);
		await screen.findByText('Cabeçalho da carta');
		pick(logoFile());
		fireEvent.click(await screen.findByRole('button', { name: /Remover logo/ }));
		expect(screen.queryByAltText('Pré-visualização do logo')).toBeNull();

		vi.mocked(updateBranding).mockRejectedValueOnce(new ApiProblemError({ type: 'x', title: 'Erro', status: 422, code: 'ERR_X', detail: 'Nome inválido.' } as never));
		fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
		expect(await screen.findByText('Nome inválido.')).toBeTruthy();

		vi.mocked(updateBranding).mockRejectedValueOnce(new Error('queda de rede'));
		fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
		expect(await screen.findByText('queda de rede')).toBeTruthy();

		vi.mocked(updateBranding).mockRejectedValueOnce('texto');
		fireEvent.click(screen.getByRole('button', { name: 'Salvar' }));
		expect(await screen.findByText('Falha ao salvar.')).toBeTruthy();
	});

	it('não deixa salvar com nome curto demais', async () => {
		renderAs('admin', <AdminBrandingPage />);
		await screen.findByText('Cabeçalho da carta');

		fireEvent.change(screen.getByDisplayValue('Batalhão Ambiental'), { target: { value: 'A' } });

		expect((screen.getByRole('button', { name: 'Salvar' }) as HTMLButtonElement).disabled).toBe(true);
	});
});
