// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SeriesCreateModal } from '@/components/series/SeriesCreateModal';
import { ApiProblemError } from '@/lib/api/problemDetails';
import { createSeries } from '@/lib/series/seriesService';

vi.mock('@/lib/series/seriesService', () => ({ createSeries: vi.fn() }));

const onCreated = vi.fn();

function renderModal() {
	return render(<SeriesCreateModal open caseId="case-1" onClose={vi.fn()} onCreated={onCreated} />);
}

const submit = () => fireEvent.click(screen.getByRole('button', { name: /Criar|Gerar|Iniciar/ }));
const sentBody = () => vi.mocked(createSeries).mock.calls[0]![1];

afterEach(() => {
	cleanup();
	vi.resetAllMocks();
});

describe('criação da série', () => {
	it('começa sem nenhuma âncora marcada', async () => {
		vi.mocked(createSeries).mockResolvedValue({ seriesId: 'series-1' } as never);
		renderModal();

		expect(screen.getAllByRole('checkbox').map((box) => (box as HTMLInputElement).checked)).toEqual([false, false]);
		submit();

		await waitFor(() => expect(onCreated).toHaveBeenCalledWith('series-1'));
		expect(sentBody()).toMatchObject({ strategy: 'back_to_forest', anchorYears: [] });
	});

	it('envia 1998 e 2008 quando as duas são marcadas', async () => {
		vi.mocked(createSeries).mockResolvedValue({ seriesId: 'series-1' } as never);
		renderModal();

		for (const box of screen.getAllByRole('checkbox')) fireEvent.click(box);
		submit();

		await waitFor(() => expect(createSeries).toHaveBeenCalled());
		expect(sentBody()).toMatchObject({ anchorYears: [1998, 2008] });
	});

	it('mostra o motivo quando a API recusa', async () => {
		vi.mocked(createSeries).mockRejectedValue(
			new ApiProblemError({ type: 'x', title: 'Conflito', status: 409, code: 'ERR_CONCURRENT_JOBS_LIMIT', detail: 'Limite atingido.' }),
		);
		renderModal();
		submit();
		expect(await screen.findByText('Limite atingido.')).toBeTruthy();

		vi.mocked(createSeries).mockRejectedValue(new Error('rede'));
		submit();
		expect(await screen.findByText('Não foi possível criar a série.')).toBeTruthy();
	});

	const chooseStrategy = (value: string) => fireEvent.change(screen.getAllByRole('combobox')[0]!, { target: { value } });

	it('anos de mata e preset espectral escolhidos seguem no envio', async () => {
		vi.mocked(createSeries).mockResolvedValue({ seriesId: 'series-1' } as never);
		renderModal();
		fireEvent.change(screen.getByLabelText('Anos de mata antes do desmate'), { target: { value: '3' } });
		fireEvent.change(screen.getByLabelText('Preset espectral'), { target: { value: 'CONSERVATIVE' } });
		submit();

		await waitFor(() => expect(createSeries).toHaveBeenCalled());
		expect(sentBody()).toMatchObject({ presetName: 'CONSERVATIVE', yearsBeforeClearing: 3 });
	});

	it('envia a história anual com o ano de referência e as âncoras', async () => {
		vi.mocked(createSeries).mockResolvedValue({ seriesId: 'series-1' } as never);
		renderModal();
		chooseStrategy('annual_history');
		expect(screen.queryByText('Anos de mata antes do desmate')).toBeNull();
		fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '2024' } });
		fireEvent.click(screen.getAllByRole('checkbox')[0]!);
		submit();

		await waitFor(() => expect(createSeries).toHaveBeenCalled());
		expect(sentBody()).toEqual({ strategy: 'annual_history', presetName: 'TECHNICAL_STANDARD', referenceYear: 2024, anchorYears: [2008] });
	});

	it('com anos manuais, exige ao menos dois e envia a lista', async () => {
		vi.mocked(createSeries).mockResolvedValue({ seriesId: 'series-1' } as never);
		renderModal();
		chooseStrategy('fixed_years');
		submit();
		expect(await screen.findByText(/ao menos dois anos/)).toBeTruthy();

		fireEvent.change(screen.getByRole('textbox'), { target: { value: '2020, 2021' } });
		submit();
		await waitFor(() => expect(createSeries).toHaveBeenCalled());
		expect(sentBody()).toMatchObject({ strategy: 'fixed_years', years: [2020, 2021] });
	});
});
