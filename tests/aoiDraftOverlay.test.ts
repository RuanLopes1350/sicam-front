import type { Feature } from 'geojson';
import { describe, expect, it } from 'vitest';
import type { AoiPolygonGeoJson } from '@/types/api';
import { type BuildAoiOverlayParams, buildAoiOverlayFeatureCollection } from '@/lib/geo/aoiDraftOverlay';

const BASE: BuildAoiOverlayParams = {
	toolMode: 'pan',
	aoi: null,
	isValidAoi: false,
	municipalityBbox: null,
	rectStart: null,
	draftVertices: [],
	cursorCoord: null,
};

const SQUARE: AoiPolygonGeoJson = { type: 'Polygon', coordinates: [[[-60.2, -12.7], [-60.1, -12.7], [-60.1, -12.6], [-60.2, -12.6], [-60.2, -12.7]]] };

const kinds = (params: Partial<BuildAoiOverlayParams>) =>
	buildAoiOverlayFeatureCollection({ ...BASE, ...params }).features.map((item: Feature) => item.properties?.kind);

describe('camadas de desenho da AOI', () => {
	it('sem nada para mostrar devolve coleção vazia', () => {
		expect(buildAoiOverlayFeatureCollection(BASE).features).toEqual([]);
	});

	it('mostra a caixa do município', () => {
		expect(kinds({ municipalityBbox: [-61, -13, -60, -12] })).toEqual(['mun_bbox']);
	});

	it('AOI pronta mostra o polígono e um marcador por vértice, com a validade informada', () => {
		const collection = buildAoiOverlayFeatureCollection({ ...BASE, aoi: SQUARE, isValidAoi: true });
		expect(collection.features.map((item) => item.properties?.kind)).toEqual(['aoi_polygon', 'vertex', 'vertex', 'vertex', 'vertex']);
		expect(collection.features[0]!.properties?.valid).toBe(true);
	});

	it('AOI sem anel não gera marcadores', () => {
		expect(kinds({ aoi: { type: 'Polygon', coordinates: [] } })).toEqual(['aoi_polygon']);
	});

	it('retângulo em desenho mostra a pré-visualização sempre válida e o primeiro canto', () => {
		const collection = buildAoiOverlayFeatureCollection({ ...BASE, toolMode: 'rectangle', rectStart: [-60.2, -12.7], cursorCoord: [-60.1, -12.6], isValidAoi: false });
		expect(collection.features[0]!.properties).toMatchObject({ kind: 'aoi_polygon', valid: true });
		expect(collection.features.at(-1)!.properties?.kind).toBe('first_vertex');
	});

	it('retângulo com cursor alinhado ao canto mostra só a linha reta', () => {
		const kindsList = kinds({ toolMode: 'rectangle', rectStart: [-60.2, -12.7], cursorCoord: [-60.1, -12.7] });
		expect(kindsList).toEqual(['draft_solid_line', 'first_vertex']);
	});

	it('retângulo com cursor no mesmo ponto mostra só o primeiro canto', () => {
		expect(kinds({ toolMode: 'rectangle', rectStart: [-60.2, -12.7], cursorCoord: [-60.2, -12.7] })).toEqual(['first_vertex']);
		expect(kinds({ toolMode: 'rectangle', rectStart: [-60.2, -12.7] })).toEqual(['first_vertex']);
	});

	it('polígono com um clique mostra linha elástica curta até o cursor', () => {
		const collection = buildAoiOverlayFeatureCollection({ ...BASE, toolMode: 'polygon', draftVertices: [[-60.2, -12.7]], cursorCoord: [-60.1, -12.7] });
		const rubber = collection.features.find((item) => item.properties?.kind === 'draft_rubber_line')!;
		expect((rubber.geometry as { coordinates: unknown[] }).coordinates).toHaveLength(2);
		expect(collection.features.some((item) => item.properties?.kind === 'draft_fill')).toBe(false);
	});

	it('polígono com dois cliques e cursor mostra área, linha sólida e elástica voltando ao início', () => {
		const collection = buildAoiOverlayFeatureCollection({ ...BASE, toolMode: 'polygon', draftVertices: [[-60.2, -12.7], [-60.1, -12.7]], cursorCoord: [-60.1, -12.6] });
		const types = collection.features.map((item) => item.properties?.kind);
		expect(types).toEqual(['draft_fill', 'draft_solid_line', 'draft_rubber_line', 'vertex', 'vertex']);
		const rubber = collection.features.find((item) => item.properties?.kind === 'draft_rubber_line')!;
		expect((rubber.geometry as { coordinates: unknown[] }).coordinates).toHaveLength(3);
	});

	it('polígono com três cliques e sem cursor fecha com linha até o primeiro ponto e destaca o primeiro', () => {
		const collection = buildAoiOverlayFeatureCollection({ ...BASE, toolMode: 'polygon', draftVertices: [[-60.2, -12.7], [-60.1, -12.7], [-60.1, -12.6]] });
		const types = collection.features.map((item) => item.properties?.kind);
		expect(types).toEqual(['draft_fill', 'draft_solid_line', 'draft_rubber_line', 'first_vertex', 'vertex', 'vertex']);
	});

	it('polígono com dois cliques e sem cursor não tem linha elástica', () => {
		expect(kinds({ toolMode: 'polygon', draftVertices: [[-60.2, -12.7], [-60.1, -12.7]] })).toEqual(['draft_solid_line', 'vertex', 'vertex']);
	});

	it('cursor sobre o último clique é ignorado', () => {
		expect(kinds({ toolMode: 'polygon', draftVertices: [[-60.2, -12.7]], cursorCoord: [-60.2, -12.7] })).toEqual(['vertex']);
	});
});
