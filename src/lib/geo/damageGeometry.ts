import { parseGeoJsonPolygonInput } from '@/lib/geo/aoiGeometry';

/** Anel fechado [lon, lat] de um polígono de dano. */
export type DamageRing = [number, number][];

function collectPolygons(value: unknown): unknown[] {
	const node = value as {
		type?: unknown;
		geometry?: unknown;
		features?: unknown;
		coordinates?: unknown;
	} | null;
	if (node?.type === 'FeatureCollection' && Array.isArray(node.features)) {
		return node.features.flatMap(collectPolygons);
	}
	if (node?.type === 'Feature') return collectPolygons(node.geometry);
	if (node?.type === 'MultiPolygon' && Array.isArray(node.coordinates)) {
		return node.coordinates.map((coordinates) => ({ type: 'Polygon', coordinates }));
	}
	return [node];
}

/** Aceita Polygon, MultiPolygon, Feature ou FeatureCollection e devolve um anel por polígono. */
export function parseDamageGeoJsonInput(rawJson: string): DamageRing[] {
	let parsed: unknown;
	try {
		parsed = JSON.parse(rawJson);
	} catch {
		throw new Error('JSON inválido: verifique chaves, vírgulas e aspas do GeoJSON.');
	}
	const polygons = collectPolygons(parsed);
	if (polygons.length === 0) throw new Error('Nenhum polígono encontrado no GeoJSON.');
	return polygons.map(
		(polygon) => parseGeoJsonPolygonInput(JSON.stringify(polygon)).coordinates[0] as DamageRing,
	);
}
