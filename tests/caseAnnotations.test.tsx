import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CaseAnnotationsCard } from '@/components/cases/CaseAnnotationsCard';
import { createSicamApiClient } from '@/lib/api/client';
import { updateCaseAnnotations } from '@/lib/cases/caseService';
import { buildRectanglePolygon } from '@/lib/geo/aoiGeometry';
import { parseDamageGeoJsonInput } from '@/lib/geo/damageGeometry';

const AOI = buildRectanglePolygon([-63.905, -8.765], [-63.89, -8.75])!;
const RING = buildRectanglePolygon([-63.902, -8.762], [-63.898, -8.758])!.coordinates[0]!;

describe('Dano ambiental e ponto de referência', () => {
	it('lê Polygon, MultiPolygon e FeatureCollection como um anel por polígono', () => {
		const polygon = { type: 'Polygon', coordinates: [RING] };
		expect(parseDamageGeoJsonInput(JSON.stringify(polygon))).toEqual([RING]);
		expect(
			parseDamageGeoJsonInput(JSON.stringify({ type: 'MultiPolygon', coordinates: [[RING], [RING]] })),
		).toHaveLength(2);
		expect(
			parseDamageGeoJsonInput(
				JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: polygon }] }),
			),
		).toEqual([RING]);
		expect(() => parseDamageGeoJsonInput('{"type":"Point","coordinates":[0,0]}')).toThrow('Polygon');
		expect(() => parseDamageGeoJsonInput('x')).toThrow('JSON inválido');
	});

	it('envia as duas anotações por PUT no caso', async () => {
		const fetchImpl = vi.fn(async (request: Request) => {
			expect(request.method).toBe('PUT');
			expect(request.url).toContain('/api/v1/cases/abc/annotations');
			expect(await request.json()).toEqual({ damageGeoJson: null, referencePoint: [-63.9, -8.76] });
			return new Response(
				JSON.stringify({ damageGeoJson: null, damageAreaHa: null, referencePoint: [-63.9, -8.76] }),
				{ status: 200, headers: { 'content-type': 'application/json' } },
			);
		});
		const client = createSicamApiClient({ baseUrl: 'http://localhost', fetchImpl: fetchImpl as unknown as typeof fetch });
		const result = await updateCaseAnnotations('abc', { damageGeoJson: null, referencePoint: [-63.9, -8.76] }, client);
		expect(result.referencePoint).toEqual([-63.9, -8.76]);
		expect(fetchImpl).toHaveBeenCalledOnce();
	});

	it('mostra ferramentas de edição só a quem pode editar', () => {
		const annotations = {
			damageGeoJson: { type: 'MultiPolygon' as const, coordinates: [[RING]] },
			damageAreaHa: 19.5,
			referencePoint: null,
		};
		const render = (canEdit: boolean) =>
			renderToStaticMarkup(
				<CaseAnnotationsCard caseId="abc" aoi={AOI} annotations={annotations} canEdit={canEdit} onSaved={() => {}} />,
			);
		expect(render(true)).toContain('Desenhar polígono de dano');
		expect(render(true)).toContain('Remover polígono 1');
		expect(render(false)).not.toContain('Desenhar polígono de dano');
		expect(render(false)).not.toContain('Remover polígono 1');
		expect(render(false)).toContain('19,5');
	});
});
