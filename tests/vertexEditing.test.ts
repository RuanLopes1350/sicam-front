import { describe, expect, it } from 'vitest';
import {
	canRemoveVertex,
	closeRings,
	countVertices,
	edgeMidpoints,
	insertVertexAfter,
	moveVertex,
	openRings,
	type OpenRing,
	removeVertex,
	simplifyRing,
	simplifyRings,
} from '@/lib/geo/vertexEditing';

const square: OpenRing = [
	[-63.9, -8.76],
	[-63.899, -8.76],
	[-63.899, -8.759],
	[-63.9, -8.759],
];

describe('edição de vértices', () => {
	it('abre e fecha anéis sem perder pontos', () => {
		const polygon = closeRings([square]);
		expect(polygon.coordinates[0]).toHaveLength(5);
		expect(openRings(polygon)).toEqual([square]);
	});

	it('aceita anel que já veio aberto ou com um ponto só', () => {
		expect(openRings({ coordinates: [[[1, 2], [3, 4]]] })).toEqual([[[1, 2], [3, 4]]]);
		expect(openRings({ coordinates: [[[1, 2]]] })).toEqual([[[1, 2]]]);
	});

	it('move, insere e apaga sem alterar o original', () => {
		const moved = moveVertex([square], { ringIndex: 0, vertexIndex: 1 }, [-63.898, -8.76]);
		expect(moved[0]![1]).toEqual([-63.898, -8.76]);
		expect(square[1]).toEqual([-63.899, -8.76]);

		const inserted = insertVertexAfter([square], { ringIndex: 0, vertexIndex: 0 }, [-63.8995, -8.76]);
		expect(countVertices(inserted)).toBe(5);
		expect(inserted[0]![1]).toEqual([-63.8995, -8.76]);

		const removed = removeVertex(inserted, { ringIndex: 0, vertexIndex: 1 });
		expect(removed).toEqual([square]);
	});

	it('não deixa o anel com menos de 3 vértices', () => {
		const triangle = [square.slice(0, 3)];
		const position = { ringIndex: 0, vertexIndex: 0 };
		expect(canRemoveVertex(triangle, position)).toBe(false);
		expect(removeVertex(triangle, position)).toBe(triangle);
	});

	it('calcula o meio de cada aresta, inclusive a que fecha o anel', () => {
		const midpoints = edgeMidpoints([square]);
		expect(midpoints).toHaveLength(4);
		expect(midpoints[3]!.point[0]).toBeCloseTo(-63.9, 6);
		expect(midpoints[3]!.point[1]).toBeCloseTo(-8.7595, 6);
	});

	it('simplifica os degraus e mantém os cantos', () => {
		// Ponto a ~1 m da aresta de baixo: some com tolerância de 7 m
		const stair: OpenRing = [square[0]!, [-63.8995, -8.76001], ...square.slice(1)];
		expect(simplifyRing(stair, 7)).toEqual(square);
		expect(simplifyRings([square], 7)).toEqual([square]);
	});

	it('para em 3 vértices e lida com arestas de tamanho zero', () => {
		const degenerate: OpenRing = [
			[0, 0],
			[0, 0],
			[0, 0],
			[0, 0],
		];
		expect(simplifyRing(degenerate, 1)).toHaveLength(3);
	});
});
