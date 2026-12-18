// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { TemporalSummary } from '@/components/series/TemporalSummary';

afterEach(cleanup);

describe('resumo da regra temporal', () => {
	const base = { startYear: 2016, endYear: 2025, suppressedHa: 12.5, regrowthHa: 1 };

	it('lista os intervalos da primeira supressão', () => {
		render(<TemporalSummary temporal={{ ...base, intervals: [{ lastForestYear: 2019, firstClearedYear: 2021, areaHa: 12.5 }] }} />);

		expect(screen.getByRole('listitem').textContent).toBe('Entre 2019 (com mata) e 2021 (sem mata): 12,5 ha');
		expect(screen.getByText(/de 2016 a 2025/)).toBeTruthy();
	});

	it('avisa quando nada foi suprimido', () => {
		render(<TemporalSummary temporal={{ ...base, suppressedHa: 0, intervals: [] }} />);

		expect(screen.getByText('Nenhuma supressão observada no período.')).toBeTruthy();
	});
});
