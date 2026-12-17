// shpjs não publica tipos; só o que o SICAM usa
declare module 'shpjs' {
	import type { FeatureCollection, Geometry } from 'geojson';
	export function parseShp(shp: Uint8Array, prj?: Uint8Array): Geometry[];
	export function parseDbf(dbf: Uint8Array, cpg?: Uint8Array): Record<string, unknown>[];
	export function combine(parts: [Geometry[], Record<string, unknown>[]?]): FeatureCollection;
}
