// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GeoImportPanel } from '@/components/cases/GeoImportPanel';

afterEach(cleanup);

const square = (x: number, y: number) => [[x, y], [x, y + 0.01], [x + 0.01, y + 0.01], [x + 0.01, y], [x, y]];
const lot = (name: string, x: number, y: number, extra: object = {}) => ({
	type: 'Feature',
	properties: { nome: name, ...extra },
	geometry: { type: 'Polygon', coordinates: [square(x, y)] },
});
const collection = (...features: object[]) => JSON.stringify({ type: 'FeatureCollection', features });

function renderPanel(mode: 'single' | 'multiple' = 'single') {
	const onConfirm = vi.fn();
	render(<GeoImportPanel mode={mode} confirmLabel="Aplicar" onConfirm={onConfirm} />);
	return onConfirm;
}

async function pasteAndRead(text: string) {
	fireEvent.change(screen.getByLabelText('GeoJSON ou KML colado'), { target: { value: text } });
	fireEvent.click(screen.getByRole('button', { name: 'Ler texto' }));
}

// O jsdom não traz File.arrayBuffer: o arquivo de teste ganha a função com o mesmo conteúdo
function fileWith(content: string, name: string): File {
	const file = new File([content], name);
	const bytes = new TextEncoder().encode(content);
	Object.defineProperty(file, 'arrayBuffer', { value: () => Promise.resolve(bytes.buffer), configurable: true });
	return file;
}

function chooseFile(file: File) {
	const input = document.querySelector('input[type="file"]') as HTMLInputElement;
	fireEvent.change(input, { target: { files: [file] } });
	return input;
}

describe('painel de importação de polígonos', () => {
	it('o botão de ler texto só liga com texto preenchido', () => {
		renderPanel();
		expect(screen.getByRole('button', { name: 'Ler texto' })).toHaveProperty('disabled', true);
		fireEvent.change(screen.getByLabelText('GeoJSON ou KML colado'), { target: { value: 'x' } });
		expect(screen.getByRole('button', { name: 'Ler texto' })).toHaveProperty('disabled', false);
	});

	it('um único polígono utilizável já vem selecionado e confirma o anel', async () => {
		const onConfirm = renderPanel();
		await pasteAndRead(collection(lot('Lote A', -63, -10)));

		expect(await screen.findByText('Lote A')).toBeTruthy();
		expect(screen.getByText(/1 de 1 polígono\(s\)/)).toBeTruthy();
		expect(screen.queryByLabelText('Filtrar polígonos')).toBeNull();
		fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));

		expect(onConfirm).toHaveBeenCalledTimes(1);
		expect(onConfirm.mock.calls[0]![0]).toHaveLength(1);
	});

	it('vários polígonos: nada vem escolhido, modo único troca a escolha', async () => {
		const onConfirm = renderPanel('single');
		await pasteAndRead(collection(lot('Lote A', -63, -10), lot('Lote B', -62, -10)));
		await screen.findByText('Lote A');

		expect(screen.getByRole('button', { name: 'Aplicar' })).toHaveProperty('disabled', true);
		fireEvent.click(screen.getByLabelText(/Lote A/));
		fireEvent.click(screen.getByLabelText(/Lote B/));
		fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));

		expect(onConfirm.mock.calls[0]![0]).toHaveLength(1);
		expect(onConfirm.mock.calls[0]![0][0][0][0]).toBeCloseTo(-62, 3);
	});

	it('modo múltiplo marca e desmarca vários polígonos', async () => {
		const onConfirm = renderPanel('multiple');
		await pasteAndRead(collection(lot('Lote A', -63, -10), lot('Lote B', -62, -10)));
		await screen.findByText('Lote A');

		fireEvent.click(screen.getByLabelText(/Lote A/));
		fireEvent.click(screen.getByLabelText(/Lote B/));
		fireEvent.click(screen.getByLabelText(/Lote A/));
		fireEvent.click(screen.getByRole('button', { name: 'Aplicar' }));

		expect(onConfirm.mock.calls[0]![0]).toHaveLength(1);
	});

	it('filtra por texto e por coordenada dentro do polígono', async () => {
		renderPanel();
		await pasteAndRead(collection(lot('Lote A', -63, -10, { municipio: 'Vilhena' }), lot('Lote B', -62, -10)));
		await screen.findByText('Lote A');
		const filter = screen.getByLabelText('Filtrar polígonos');

		fireEvent.change(filter, { target: { value: 'vilhena' } });
		expect(screen.getByText(/1 de 2 polígono\(s\)/)).toBeTruthy();
		expect(screen.queryByText('Lote B')).toBeNull();

		fireEvent.change(filter, { target: { value: '-9.995, -61.995' } });
		expect(screen.getByText('Lote B')).toBeTruthy();
		expect(screen.queryByText('Lote A')).toBeNull();

		fireEvent.change(filter, { target: { value: '   ' } });
		expect(screen.getByText(/2 de 2 polígono\(s\)/)).toBeTruthy();
	});

	it('polígono com buraco aparece desabilitado com o motivo', async () => {
		renderPanel();
		const withHole = { type: 'Feature', properties: { nome: 'Com buraco' }, geometry: { type: 'Polygon', coordinates: [square(-63, -10), square(-62.995, -9.995).reverse()] } };
		await pasteAndRead(collection(withHole, lot('Normal', -62, -10)));

		expect(await screen.findByText(/tem buracos/)).toBeTruthy();
		expect(screen.getByLabelText(/Com buraco/)).toHaveProperty('disabled', true);
	});

	it('um único polígono com problema não vem selecionado', async () => {
		renderPanel();
		const withHole = { type: 'Feature', properties: { nome: 'Com buraco' }, geometry: { type: 'Polygon', coordinates: [square(-63, -10), square(-62.995, -9.995).reverse()] } };
		await pasteAndRead(collection(withHole));

		await screen.findByText(/tem buracos/);
		expect(screen.getByRole('button', { name: 'Aplicar' })).toHaveProperty('disabled', true);
	});

	it('mais de cem polígonos mostram só os cem primeiros', async () => {
		renderPanel();
		const many = Array.from({ length: 105 }, (_, i) => lot(`Lote ${i}`, -70 + (i % 10) * 0.05, -10 - Math.floor(i / 10) * 0.05));
		await pasteAndRead(collection(...many));

		expect(await screen.findByText(/mostrando 100, refine o filtro/)).toBeTruthy();
		expect(screen.getAllByRole('radio')).toHaveLength(100);
	});

	it('mostra aviso do que foi ignorado e erro de leitura', async () => {
		renderPanel();
		const point = { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } };
		await pasteAndRead(collection(point, lot('Lote A', -63, -10)));
		expect(await screen.findByText(/ignorado\(s\)/)).toBeTruthy();

		await pasteAndRead('isto não é geojson');
		expect(await screen.findByText('Arquivo não lido')).toBeTruthy();
		expect(screen.getByText(/esperado GeoJSON ou KML/)).toBeTruthy();
		expect(screen.queryByText('Lote A')).toBeNull();
	});

	it('lê um arquivo escolhido e deixa escolher o mesmo de novo', async () => {
		renderPanel();
		const file = fileWith(collection(lot('Do arquivo', -63, -10)), 'lotes.geojson');
		const input = chooseFile(file);

		expect(await screen.findByText('Do arquivo')).toBeTruthy();
		await waitFor(() => expect(input.value).toBe(''));
	});

	it('arquivo ilegível mostra erro; arquivo acima de 100 MB é recusado antes de ler', async () => {
		renderPanel();
		chooseFile(fileWith('lixo', 'ruim.geojson'));
		expect(await screen.findByText(/esperado GeoJSON ou KML/)).toBeTruthy();

		const big = fileWith('x', 'grande.zip');
		Object.defineProperty(big, 'size', { value: 100 * 1024 * 1024 + 1 });
		chooseFile(big);
		expect(await screen.findByText('O arquivo excede o limite de 100 MB.')).toBeTruthy();
	});

	it('erro que não é Error usa a mensagem padrão', async () => {
		renderPanel();
		const file = fileWith('{}', 'a.geojson');
		Object.defineProperty(file, 'arrayBuffer', { value: () => Promise.reject('falhou') });
		chooseFile(file);

		expect(await screen.findByText('Não foi possível ler o conteúdo.')).toBeTruthy();
	});

	it('cancelar a escolha de arquivo não faz nada', () => {
		renderPanel();
		const input = document.querySelector('input[type="file"]') as HTMLInputElement;
		fireEvent.change(input, { target: { files: [] } });

		expect(screen.queryByText('Arquivo não lido')).toBeNull();
	});

	it('o botão Escolher arquivo abre o seletor', () => {
		renderPanel();
		const input = document.querySelector('input[type="file"]') as HTMLInputElement;
		const click = vi.spyOn(input, 'click');
		fireEvent.click(screen.getByRole('button', { name: /Escolher arquivo/ }));

		expect(click).toHaveBeenCalled();
	});
});
