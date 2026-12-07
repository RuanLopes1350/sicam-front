import { describe, expect, it } from 'vitest';
import { buildBreadcrumbs } from '../src/components/layout/Breadcrumbs';

const CASE = '2c57bdf1-c9ff-44aa-955d-001c36da007a';
const RUN = 'cfad1b32-79f6-404d-aa76-6a029c2eeb79';

describe('buildBreadcrumbs', () => {
	it('rotula UUIDs conforme o contexto e marca a página atual', () => {
		const crumbs = buildBreadcrumbs(`/cases/${CASE}/runs/${RUN}`);
		expect(crumbs.map((c) => c.label)).toEqual(['Casos', 'Detalhe do caso', 'Execução', 'Detalhe da execução']);
		expect(crumbs.at(-1)?.current).toBe(true);
	});

	it('não gera link para segmentos sem página própria (runs/analysis/admin)', () => {
		const crumbs = buildBreadcrumbs(`/cases/${CASE}/analysis/new`);
		expect(crumbs.find((c) => c.label === 'Análise')?.href).toBe('');
		expect(crumbs.find((c) => c.label === 'Detalhe do caso')?.href).toBe(`/cases/${CASE}`);
	});

	it('rotula a página de série', () => {
		const crumbs = buildBreadcrumbs(`/cases/${CASE}/series/${RUN}`);
		expect(crumbs.map((c) => c.label)).toEqual(['Casos', 'Detalhe do caso', 'Série', 'Detalhe da série']);
	});
});
