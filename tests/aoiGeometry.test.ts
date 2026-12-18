import { describe, expect, it } from 'vitest';
import {
	buildClosedPolygonFromVertices,
	buildRectanglePolygon,
	computePolygonBbox,
	evaluateAoiAgainstCapabilities,
	hasSelfIntersection,
	parseGeoJsonPolygonInput,
	projectLonLatToSirgasUtm,
	resolveSirgas2000UtmZoneAndSrid,
} from '@/lib/geo/aoiGeometry';
import type { AoiPolygonGeoJson } from '@/types/api';

// Quadrado de cerca de 100 ha perto de Vilhena (RO), em graus
const SQUARE: AoiPolygonGeoJson = {
	type: 'Polygon',
	coordinates: [[[-60.2, -12.7], [-60.19, -12.7], [-60.19, -12.69], [-60.2, -12.69], [-60.2, -12.7]]],
};

describe('fuso UTM SIRGAS 2000', () => {
	it('hemisfério sul usa 31960 mais o fuso, limitado entre 18 e 25', () => {
		expect(resolveSirgas2000UtmZoneAndSrid(-60.2, -12.7)).toMatchObject({ zone: 20, isSouth: true, srid: 31980 });
		expect(resolveSirgas2000UtmZoneAndSrid(-80, -12).zone).toBe(18);
		expect(resolveSirgas2000UtmZoneAndSrid(-20, -12).zone).toBe(25);
	});

	it('hemisfério norte usa 31954 mais o fuso, limitado entre 18 e 22', () => {
		const north = resolveSirgas2000UtmZoneAndSrid(-60.2, 2);
		expect(north).toMatchObject({ zone: 20, isSouth: false, srid: 31974 });
		expect(north.label).toContain('20N');
		expect(resolveSirgas2000UtmZoneAndSrid(-80, 2).zone).toBe(18);
		expect(resolveSirgas2000UtmZoneAndSrid(-20, 2).zone).toBe(22);
	});

	it('projeta um ponto do meridiano central com easting 500000', () => {
		const [easting, northing] = projectLonLatToSirgasUtm(-63, 0, 20, false);
		expect(easting).toBeCloseTo(500000, 3);
		expect(northing).toBeCloseTo(0, 3);
		expect(projectLonLatToSirgasUtm(-63, -1, 20, true)[1]).toBeGreaterThan(9_800_000);
	});
});

describe('construção de polígonos', () => {
	it('retângulo a partir de dois cantos em qualquer ordem', () => {
		const rect = buildRectanglePolygon([-60.19, -12.69], [-60.2, -12.7]);
		expect(rect?.coordinates[0]).toEqual(SQUARE.coordinates[0]);
	});

	it('retângulo sem largura ou sem altura é recusado', () => {
		expect(buildRectanglePolygon([-60.2, -12.7], [-60.2, -12.6])).toBeNull();
		expect(buildRectanglePolygon([-60.2, -12.7], [-60.1, -12.7])).toBeNull();
	});

	it('polígono por cliques ignora pontos repetidos e fecha o anel', () => {
		const polygon = buildClosedPolygonFromVertices([[-60.2, -12.7], [-60.2, -12.7], [-60.19, -12.7], [-60.19, -12.69]]);
		expect(polygon?.coordinates[0]).toHaveLength(4);
		expect(polygon?.coordinates[0]![3]).toEqual([-60.2, -12.7]);
	});

	it('polígono por cliques que já volta ao primeiro ponto não duplica o fechamento', () => {
		const polygon = buildClosedPolygonFromVertices([[-60.2, -12.7], [-60.19, -12.7], [-60.19, -12.69], [-60.2, -12.7]]);
		expect(polygon?.coordinates[0]).toHaveLength(4);
	});

	it('menos de 3 pontos distintos não forma polígono', () => {
		expect(buildClosedPolygonFromVertices([[-60.2, -12.7], [-60.19, -12.7]])).toBeNull();
		expect(buildClosedPolygonFromVertices([])).toBeNull();
	});
});

describe('caixa envolvente', () => {
	it('calcula os quatro limites', () => {
		expect(computePolygonBbox(SQUARE)).toEqual([-60.2, -12.7, -60.19, -12.69]);
	});

	it('sem anel, anel vazio ou coordenada inválida devolve nulo', () => {
		expect(computePolygonBbox(null)).toBeNull();
		expect(computePolygonBbox({ type: 'Polygon', coordinates: [] })).toBeNull();
		expect(computePolygonBbox({ type: 'Polygon', coordinates: [[]] })).toBeNull();
		expect(computePolygonBbox({ type: 'Polygon', coordinates: [[[Number.NaN, 1], [2, 3]]] })).toBeNull();
	});
});

describe('autointerseção', () => {
	it('quadrado simples não cruza', () => {
		expect(hasSelfIntersection(SQUARE.coordinates[0] as [number, number][])).toBe(false);
	});

	it('gravata-borboleta cruza', () => {
		expect(hasSelfIntersection([[0, 0], [2, 2], [2, 0], [0, 2], [0, 0]])).toBe(true);
	});

	it('vértice repetido no meio do anel conta como cruzamento', () => {
		expect(hasSelfIntersection([[0, 0], [2, 0], [2, 2], [2, 0], [0, 2], [0, 0]])).toBe(true);
	});

	it('anel com poucas arestas não é analisado', () => {
		expect(hasSelfIntersection([[0, 0], [1, 1], [0, 0]])).toBe(false);
	});

	it('aresta que encosta no meio de outra conta como cruzamento (colinear)', () => {
		// O vértice (1,0) cai sobre a aresta (0,0)-(2,0) vista do outro lado
		expect(hasSelfIntersection([[0, 0], [2, 0], [2, 1], [1, 1], [1, 0.0000001], [1, 0], [0, 1], [0, 0]])).toBe(true);
	});

	it('arestas colineares sobrepostas contam; colineares afastadas não', () => {
		// Duas arestas na mesma reta, uma sobre a outra
		expect(hasSelfIntersection([[0, 0], [4, 0], [4, 1], [3, 0], [1, 0], [0, 1], [0, 0]])).toBe(true);
		// Duas arestas na mesma reta mas separadas
		expect(hasSelfIntersection([[0, 0], [1, 0], [1, 1], [2, 1], [2, 0], [3, 0], [3, 2], [0, 2], [0, 0]])).toBe(false);
	});
});

describe('autointerseção colinear, uma aresta dentro da outra', () => {
	it('aresta curta dentro de uma longa na mesma reta conta como cruzamento', () => {
		expect(hasSelfIntersection([[2, 0], [3, 0], [0, 0], [5, 0], [5, 1], [2, 0]])).toBe(true);
	});

	it('aresta longa que cobre a curta pelo outro lado também conta', () => {
		expect(hasSelfIntersection([[0, 0], [5, 0], [5, 1], [2, 0], [3, 0], [3, 1], [0, 0]])).toBe(true);
	});
});

describe('autointerseção colinear, início da outra aresta dentro', () => {
	it('começo da segunda aresta dentro da primeira conta como cruzamento', () => {
		expect(hasSelfIntersection([[0, 0], [5, 0], [2, 0], [3, 0], [3, 1], [0, 0]])).toBe(true);
	});
});

describe('autointerseção colinear, ponta da outra aresta dentro', () => {
	it('fim da segunda aresta dentro da primeira conta como cruzamento', () => {
		expect(hasSelfIntersection([[0, 0], [4, 0], [6, 0], [3, 0], [3, 1], [0, 0]])).toBe(true);
	});
});

describe('autointerseção, ponta alinhada mas fora da aresta', () => {
	it('ponta na mesma reta, porém depois do fim da aresta, não cruza', () => {
		expect(hasSelfIntersection([[0, 0], [4, 0], [4, 1], [6, 1], [6, 0], [7, -1], [0, -1], [0, 0]])).toBe(false);
	});
});

describe('avaliação da AOI', () => {
	it('quadrado válido devolve área, perímetro, bbox e fuso', () => {
		const result = evaluateAoiAgainstCapabilities(SQUARE);
		expect(result.isValid).toBe(true);
		expect(result.areaHa).toBeGreaterThan(100);
		expect(result.areaHa).toBeLessThan(130);
		expect(result.perimeterM).toBeGreaterThan(3000);
		expect(result.distinctVertices).toBe(4);
		expect(result.utmSrid).toBe(31980);
		expect(result.bbox).toEqual([-60.2, -12.7, -60.19, -12.69]);
	});

	it('sem geometria ou com tipo errado pede para desenhar', () => {
		expect(evaluateAoiAgainstCapabilities(null).issues[0]).toContain('Desenhe');
		expect(evaluateAoiAgainstCapabilities({ type: 'Point' } as never).isValid).toBe(false);
		expect(evaluateAoiAgainstCapabilities({ type: 'Polygon', coordinates: 'x' } as never).isValid).toBe(false);
	});

	it('polígono sem anel é recusado', () => {
		const result = evaluateAoiAgainstCapabilities({ type: 'Polygon', coordinates: [] });
		expect(result.issues).toEqual(['O polígono da AOI não possui anel de coordenadas.']);
	});

	it('anel curto é recusado e conta os vértices distintos', () => {
		const result = evaluateAoiAgainstCapabilities({ type: 'Polygon', coordinates: [[[-60.2, -12.7], [-60.19, -12.7], [-60.2, -12.7]]] });
		expect(result.isValid).toBe(false);
		expect(result.distinctVertices).toBe(2);
		expect(result.issues.join(' ')).toContain('pelo menos 3 vértices');
	});

	it('buraco no polígono é recusado', () => {
		const withHole = { type: 'Polygon', coordinates: [SQUARE.coordinates[0]!, [[-60.199, -12.699], [-60.195, -12.699], [-60.195, -12.695], [-60.199, -12.699]]] } as AoiPolygonGeoJson;
		expect(evaluateAoiAgainstCapabilities(withHole).issues.join(' ')).toContain('buracos');
	});

	it('anel aberto é recusado', () => {
		const open: AoiPolygonGeoJson = { type: 'Polygon', coordinates: [[[-60.2, -12.7], [-60.19, -12.7], [-60.19, -12.69], [-60.2, -12.69]]] };
		const result = evaluateAoiAgainstCapabilities(open);
		expect(result.issues.join(' ')).toContain('deve ser fechado');
		expect(result.distinctVertices).toBe(4);
	});

	it('vértices demais, coordenada fora do Brasil e coordenada inválida são apontados', () => {
		expect(evaluateAoiAgainstCapabilities(SQUARE, { minAreaHa: 0.5, maxAreaHa: 50000, maxVertices: 3 }).issues.join(' ')).toContain('excedendo');
		const outside: AoiPolygonGeoJson = { type: 'Polygon', coordinates: [[[10, 10], [10.01, 10], [10.01, 10.01], [10, 10]]] };
		expect(evaluateAoiAgainstCapabilities(outside).issues.join(' ')).toContain('fora dos limites');
		const notNumber: AoiPolygonGeoJson = { type: 'Polygon', coordinates: [[[Number.NaN, -12.7], [-60.19, -12.7], [-60.19, -12.69], [Number.NaN, -12.7]]] };
		expect(evaluateAoiAgainstCapabilities(notNumber).issues.join(' ')).toContain('não numéricas');
	});

	it('polígono que se cruza é apontado', () => {
		const bowtie: AoiPolygonGeoJson = { type: 'Polygon', coordinates: [[[-60.2, -12.7], [-60.19, -12.69], [-60.19, -12.7], [-60.2, -12.69], [-60.2, -12.7]]] };
		expect(evaluateAoiAgainstCapabilities(bowtie).issues.join(' ')).toContain('se cruzam');
	});

	it('área abaixo do mínimo e acima do teto são apontadas', () => {
		const tiny: AoiPolygonGeoJson = { type: 'Polygon', coordinates: [[[-60.2, -12.7], [-60.1999, -12.7], [-60.1999, -12.6999], [-60.2, -12.6999], [-60.2, -12.7]]] };
		expect(evaluateAoiAgainstCapabilities(tiny).issues.join(' ')).toContain('inferior ao mínimo');
		expect(evaluateAoiAgainstCapabilities(SQUARE, { minAreaHa: 0.5, maxAreaHa: 10, maxVertices: 500 }).issues.join(' ')).toContain('superior ao teto');
	});

	it('hemisfério norte é avaliado no fuso norte', () => {
		const north: AoiPolygonGeoJson = { type: 'Polygon', coordinates: [[[-60.2, 2], [-60.19, 2], [-60.19, 2.01], [-60.2, 2.01], [-60.2, 2]]] };
		expect(evaluateAoiAgainstCapabilities(north).utmSrid).toBe(31974);
	});
});

describe('leitura de GeoJSON em texto', () => {
	const polygonText = JSON.stringify({ type: 'Polygon', coordinates: [[[-60.2, -12.7], [-60.19, -12.7], [-60.19, -12.69]]] });

	it('aceita Polygon, Feature e FeatureCollection com uma feição e fecha o anel', () => {
		const parsed = parseGeoJsonPolygonInput(polygonText);
		expect(parsed.coordinates[0]).toHaveLength(4);
		const feature = JSON.stringify({ type: 'Feature', properties: {}, geometry: JSON.parse(polygonText) });
		expect(parseGeoJsonPolygonInput(feature).type).toBe('Polygon');
		const collection = JSON.stringify({ type: 'FeatureCollection', features: [JSON.parse(feature)] });
		expect(parseGeoJsonPolygonInput(collection).type).toBe('Polygon');
	});

	it('anel que já fecha não ganha ponto extra', () => {
		const closed = JSON.stringify({ type: 'Polygon', coordinates: [[[-60.2, -12.7], [-60.19, -12.7], [-60.19, -12.69], [-60.2, -12.7]]] });
		expect(parseGeoJsonPolygonInput(closed).coordinates[0]).toHaveLength(4);
	});

	it('recusa JSON quebrado e conteúdo que não é objeto', () => {
		expect(() => parseGeoJsonPolygonInput('{')).toThrow('JSON inválido');
		expect(() => parseGeoJsonPolygonInput('null')).toThrow('não é um objeto JSON válido');
		expect(() => parseGeoJsonPolygonInput('3')).toThrow('não é um objeto JSON válido');
	});

	it('recusa coleção com número errado de feições e formatos desconhecidos', () => {
		expect(() => parseGeoJsonPolygonInput(JSON.stringify({ type: 'FeatureCollection', features: [] }))).toThrow('exatamente 1 feição');
		expect(() => parseGeoJsonPolygonInput(JSON.stringify({ type: 'FeatureCollection', features: [{}] }))).toThrow('não suportado');
		expect(() => parseGeoJsonPolygonInput(JSON.stringify({ type: 'Point' }))).toThrow('não suportado');
	});

	it('recusa geometria que não é Polygon', () => {
		const line = JSON.stringify({ type: 'Feature', geometry: { type: 'LineString', coordinates: [] } });
		expect(() => parseGeoJsonPolygonInput(line)).toThrow("estritamente 'Polygon'");
	});

	it('recusa polígono sem coordenadas, com buraco ou com anel curto', () => {
		expect(() => parseGeoJsonPolygonInput(JSON.stringify({ type: 'Polygon', coordinates: [] }))).toThrow('não contém coordenadas');
		expect(() => parseGeoJsonPolygonInput(JSON.stringify({ type: 'Polygon' }))).toThrow('não contém coordenadas');
		expect(() => parseGeoJsonPolygonInput(JSON.stringify({ type: 'Polygon', coordinates: [[[0, 0], [1, 1], [2, 2]], [[0, 0]]] }))).toThrow('buracos');
		expect(() => parseGeoJsonPolygonInput(JSON.stringify({ type: 'Polygon', coordinates: [[[0, 0], [1, 1]]] }))).toThrow('pelo menos 3 pares');
		expect(() => parseGeoJsonPolygonInput(JSON.stringify({ type: 'Polygon', coordinates: ['x'] }))).toThrow('pelo menos 3 pares');
	});

	it('recusa vértice malformado ou não numérico', () => {
		expect(() => parseGeoJsonPolygonInput(JSON.stringify({ type: 'Polygon', coordinates: [[[0, 0], [1], [2, 2]]] }))).toThrow('posição 1 inválido');
		expect(() => parseGeoJsonPolygonInput(JSON.stringify({ type: 'Polygon', coordinates: [[[0, 0], ['a', 1], [2, 2]]] }))).toThrow('vértice 1');
	});

	it('recusa anel que, depois de fechar, ainda tem menos de 3 pontos distintos', () => {
		expect(() => parseGeoJsonPolygonInput(JSON.stringify({ type: 'Polygon', coordinates: [[[0, 0], [0, 0], [0, 0]]] }))).toThrow('pelo menos 3 vértices distintos');
	});
});
