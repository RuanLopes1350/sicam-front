// Operações sobre os vértices de um polígono, usadas pelo editor de vértices.
//
// Aqui cada anel é uma lista de pontos SEM repetir o primeiro no final. Isso deixa mover,
// inserir e apagar mais simples. O fechamento só acontece ao gerar o GeoJSON.

export type LonLat = [number, number];
export type OpenRing = LonLat[];

export interface EditablePolygon {
	type: 'Polygon';
	coordinates: LonLat[][];
}

// Posição de um vértice: qual anel (0 = contorno, os demais = buracos) e qual ponto
export interface VertexPosition {
	ringIndex: number;
	vertexIndex: number;
}

const MIN_RING_VERTICES = 3;
const METERS_PER_DEGREE = 111_320;

export function openRings(polygon: { coordinates: number[][][] }): OpenRing[] {
	const rings: OpenRing[] = [];
	for (const closedRing of polygon.coordinates) {
		const ring = closedRing.map((point) => [point[0]!, point[1]!] as LonLat);
		const first = ring[0];
		const last = ring[ring.length - 1];
		if (ring.length > 1 && first![0] === last![0] && first![1] === last![1]) {
			ring.pop();
		}
		rings.push(ring);
	}
	return rings;
}

export function closeRings(rings: OpenRing[]): EditablePolygon {
	const coordinates = rings.map((ring) => [...ring, [ring[0]![0], ring[0]![1]] as LonLat]);
	return { type: 'Polygon', coordinates };
}

export function countVertices(rings: OpenRing[]): number {
	let total = 0;
	for (const ring of rings) {
		total += ring.length;
	}
	return total;
}

// Todas as funções abaixo devolvem uma cópia nova: assim o "Desfazer" só precisa guardar as versões antigas.
function copyRings(rings: OpenRing[]): OpenRing[] {
	return rings.map((ring) => ring.map((point) => [point[0], point[1]] as LonLat));
}

export function moveVertex(rings: OpenRing[], position: VertexPosition, point: LonLat): OpenRing[] {
	const next = copyRings(rings);
	next[position.ringIndex]![position.vertexIndex] = point;
	return next;
}

// Insere um vértice logo depois da posição informada
export function insertVertexAfter(rings: OpenRing[], position: VertexPosition, point: LonLat): OpenRing[] {
	const next = copyRings(rings);
	next[position.ringIndex]!.splice(position.vertexIndex + 1, 0, point);
	return next;
}

export function canRemoveVertex(rings: OpenRing[], position: VertexPosition): boolean {
	return rings[position.ringIndex]!.length > MIN_RING_VERTICES;
}

export function removeVertex(rings: OpenRing[], position: VertexPosition): OpenRing[] {
	if (!canRemoveVertex(rings, position)) {
		return rings;
	}
	const next = copyRings(rings);
	next[position.ringIndex]!.splice(position.vertexIndex, 1);
	return next;
}

// Ponto no meio de cada aresta; é onde o editor mostra o botão de inserir vértice
export function edgeMidpoints(rings: OpenRing[]): Array<VertexPosition & { point: LonLat }> {
	const midpoints: Array<VertexPosition & { point: LonLat }> = [];
	for (const [ringIndex, ring] of rings.entries()) {
		for (const [vertexIndex, start] of ring.entries()) {
			const end = ring[(vertexIndex + 1) % ring.length]!;
			const point: LonLat = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
			midpoints.push({ ringIndex, vertexIndex, point });
		}
	}
	return midpoints;
}

// Distância, em metros, do ponto até o segmento start-end (aproximação plana, suficiente para lotes)
function distanceToSegmentMeters(point: LonLat, start: LonLat, end: LonLat): number {
	const lonScale = Math.cos((point[1] * Math.PI) / 180);
	const px = (point[0] - start[0]) * lonScale * METERS_PER_DEGREE;
	const py = (point[1] - start[1]) * METERS_PER_DEGREE;
	const ex = (end[0] - start[0]) * lonScale * METERS_PER_DEGREE;
	const ey = (end[1] - start[1]) * METERS_PER_DEGREE;

	const lengthSquared = ex * ex + ey * ey;
	let along = 0;
	if (lengthSquared > 0) {
		along = Math.max(0, Math.min(1, (px * ex + py * ey) / lengthSquared));
	}
	return Math.hypot(px - along * ex, py - along * ey);
}

// Remove vértices que quase não mudam o desenho (os "degraus" dos pixels).
// A cada volta apaga o vértice menos importante, até todos passarem da tolerância.
export function simplifyRing(ring: OpenRing, toleranceMeters: number): OpenRing {
	const result = [...ring];

	while (result.length > MIN_RING_VERTICES) {
		let weakestIndex = -1;
		let weakestDistance = toleranceMeters;

		for (let index = 0; index < result.length; index++) {
			const previous = result[(index - 1 + result.length) % result.length]!;
			const next = result[(index + 1) % result.length]!;
			const distance = distanceToSegmentMeters(result[index]!, previous, next);
			if (distance < weakestDistance) {
				weakestDistance = distance;
				weakestIndex = index;
			}
		}

		if (weakestIndex === -1) {
			break;
		}
		result.splice(weakestIndex, 1);
	}

	return result;
}

export function simplifyRings(rings: OpenRing[], toleranceMeters: number): OpenRing[] {
	return rings.map((ring) => simplifyRing(ring, toleranceMeters));
}
