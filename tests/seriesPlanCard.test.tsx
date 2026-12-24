// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { SeriesPlanCard } from '@/components/series/SeriesPlanCard';

afterEach(cleanup);

const series = (status: string) =>
	({ status, strategy: 'fixed_years', planSummary: null, queuedAt: '2026-12-23T12:00:00.000Z', progress: { completed: 1, running: 0, failed: 0, totalComparisons: 1 } }) as never;

describe('frase do plano sem resumo automático', () => {
	it('série pronta não diz que ainda está escolhendo cenas', () => {
		render(<SeriesPlanCard series={series('ready_for_review')} inProgress={false} />);

		expect(screen.getByText('Comparações entre os anos escolhidos.')).toBeTruthy();
		expect(screen.queryByText('Escolhendo a cena de cada ano...')).toBeNull();
	});

	it('série que falhou diz que o plano não foi concluído', () => {
		render(<SeriesPlanCard series={series('failed')} inProgress={false} />);

		expect(screen.getByText('O plano não foi concluído.')).toBeTruthy();
	});
});
