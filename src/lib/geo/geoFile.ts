import { kml } from '@tmcw/togeojson';
import { DOMParser } from '@xmldom/xmldom';
import { unzipSync } from 'fflate';
import type { Geometry } from 'geojson';
import { combine, parseDbf, parseShp } from 'shpjs';
import { buildClosedPolygonFromVertices } from '@/lib/geo/aoiGeometry';
import {
	type GeoCandidate,
	type GeoReadResult,
	type LonLatRing,
	MAX_GEO_FILE_BYTES,
} from '@/lib/geo/geoCandidates';

// Leitura local (no navegador) de GeoJSON, KML, KMZ e shapefile zipado: o arquivo não é enviado a lugar nenhum.

const MAX_UNZIPPED_BYTES = 400 * 1024 * 1024;
const NAME_FIELDS = ['name', 'nome', 'nome_area', 'cod_imovel', 'parcela_co', 'codigo_imo'];
const METERS_PER_DEGREE_LON = 111_320;
const METERS_PER_DEGREE_LAT = 110_600;

interface SourceFeature {
	geometry: Geometry | null;
	properties: Record<string, unknown>;
}

class Collector {
	readonly candidates: GeoCandidate[] = [];
	readonly warnings = new Set<string>();
	private ignored = 0;

	add(source: string, feature: SourceFeature): void {
		const { geometry, properties } = feature;
		if (!geometry) return;
		const polygons = this.polygonsOf(geometry);
		polygons.forEach((rings, index) => {
			this.addPolygon(source, rings, properties, polygons.length > 1 ? index + 1 : null);
		});
	}

	// MultiPolygon e MultiGeometry do KML (GeometryCollection) viram uma lista de polígonos
	private polygonsOf(geometry: Geometry): number[][][][] {
		if (geometry.type === 'Polygon') return [geometry.coordinates];
		if (geometry.type === 'MultiPolygon') return geometry.coordinates;
		if (geometry.type === 'GeometryCollection') {
			return geometry.geometries.flatMap((part) => this.polygonsOf(part));
		}
		this.ignored++;
		return [];
	}

	private addPolygon(
		source: string,
		rings: number[][][],
		properties: Record<string, unknown>,
		part: number | null,
	): void {
		const outer = (rings[0] ?? []).map((p) => [Number(p[0]), Number(p[1])] as [number, number]);
		if (outer.some(([lon, lat]) => !Number.isFinite(lon) || !Number.isFinite(lat))) {
			this.ignored++;
			return;
		}
		if (outer.some(([lon, lat]) => Math.abs(lon) > 180 || Math.abs(lat) > 90)) {
			throw new Error(
				`As coordenadas de "${source}" não estão em graus. Inclua o arquivo .prj no zip ou exporte em SIRGAS 2000 / WGS84.`,
			);
		}
		const ring = buildClosedPolygonFromVertices(outer)?.coordinates[0] as LonLatRing | undefined;
		if (!ring) {
			this.ignored++;
			return;
		}

		const entries = Object.entries(properties).filter(
			([key, value]) =>
				(typeof value === 'string' || typeof value === 'number') &&
				String(value).trim() !== '' &&
				!/^(description|styleUrl|styleHash|stroke|fill|icon)/i.test(key),
		) as [string, string | number][];
		const named = NAME_FIELDS.map((field) => entries.find(([key]) => key.toLowerCase() === field)).find(
			(entry) => entry !== undefined,
		);
		const baseLabel = named ? String(named[1]) : `Polígono ${this.candidates.length + 1}`;

		this.candidates.push({
			source,
			label: part ? `${baseLabel} (parte ${part})` : baseLabel,
			details: entries
				.filter((entry) => entry !== named)
				.slice(0, 4)
				.map(([key, value]) => `${key}: ${String(value).slice(0, 60)}`)
				.join(' · '),
			ring,
			hasHoles: rings.length > 1,
			vertexCount: ring.length - 1,
			approxAreaHa: approxAreaHa(ring),
			searchText: [source, ...entries.map(([, value]) => String(value))].join(' ').toLowerCase(),
		});
	}

	result(): GeoReadResult {
		if (this.ignored > 0) {
			this.warnings.add(
				`${this.ignored} item(ns) ignorado(s): não são polígonos (ponto, linha ou caminho não fechado como polígono).`,
			);
		}
		if (this.candidates.length === 0) {
			throw new Error('Nenhum polígono encontrado. Verifique se o arquivo traz áreas, e não só pontos ou linhas.');
		}
		return { candidates: this.candidates, warnings: [...this.warnings] };
	}
}

function approxAreaHa(ring: LonLatRing): number {
	const [lon0, lat0] = ring[0]!;
	const kx = METERS_PER_DEGREE_LON * Math.cos((lat0 * Math.PI) / 180);
	let twice = 0;
	for (let i = 1; i < ring.length; i++) {
		const [ax, ay] = ring[i - 1]!;
		const [bx, by] = ring[i]!;
		twice += (ax - lon0) * kx * (by - lat0) - (bx - lon0) * kx * (ay - lat0);
	}
	return (Math.abs(twice) * METERS_PER_DEGREE_LAT) / 2 / 10_000;
}

function readGeoJsonValue(collector: Collector, source: string, value: unknown): void {
	const node = value as {
		type?: string;
		geometry?: Geometry | null;
		properties?: Record<string, unknown> | null;
		features?: unknown[];
	} | null;
	if (node?.type === 'FeatureCollection' && Array.isArray(node.features)) {
		for (const feature of node.features) readGeoJsonValue(collector, source, feature);
	} else if (node?.type === 'Feature') {
		collector.add(source, { geometry: node.geometry ?? null, properties: node.properties ?? {} });
	} else if (node && typeof node.type === 'string') {
		collector.add(source, { geometry: node as unknown as Geometry, properties: {} });
	} else {
		throw new Error('O conteúdo não é um GeoJSON reconhecido.');
	}
}

function readText(collector: Collector, source: string, text: string): void {
	const trimmed = text.replace(/^﻿/, '').trim();
	if (trimmed.startsWith('<')) {
		let document: unknown;
		try {
			document = new DOMParser({
				onError: (level: string, message: string) => {
					if (level !== 'warning') throw new Error(message);
				},
			}).parseFromString(trimmed, 'text/xml');
		} catch {
			throw new Error('KML inválido: o XML não pôde ser lido.');
		}
		for (const feature of kml(document as Parameters<typeof kml>[0]).features) {
			collector.add(source, { geometry: feature.geometry, properties: feature.properties ?? {} });
		}
		return;
	}
	let parsed: unknown;
	try {
		parsed = JSON.parse(trimmed);
	} catch {
		throw new Error('Conteúdo inválido: esperado GeoJSON ou KML.');
	}
	readGeoJsonValue(collector, source, parsed);
}

// O DBF não diz sempre a própria codificação: .cpg (ESRI), .cst (GeoServer) ou, sem nenhum,
// Windows-1252 quando os registros não forem UTF-8 válido (comum em arquivos brasileiros)
function dbfEncoding(dbf: Uint8Array, hint: Uint8Array | undefined): Uint8Array | undefined {
	if (hint) return hint;
	const headerLength = new DataView(dbf.buffer, dbf.byteOffset, dbf.byteLength).getUint16(8, true);
	try {
		new TextDecoder('utf-8', { fatal: true }).decode(dbf.subarray(headerLength));
		return undefined;
	} catch {
		return new TextEncoder().encode('windows-1252');
	}
}

function readZip(collector: Collector, source: string, bytes: Uint8Array, depth: number): void {
	let total = 0;
	let files: Record<string, Uint8Array>;
	try {
		files = unzipSync(bytes, {
			filter: (file) => {
				if (file.name.includes('__MACOSX')) return false;
				if (!/\.(shp|dbf|prj|cpg|cst|kml|geojson|zip)$/i.test(file.name)) return false;
				total += file.originalSize;
				if (total > MAX_UNZIPPED_BYTES) throw new Error('TOO_LARGE');
				return true;
			},
		});
	} catch (err) {
		throw new Error(
			err instanceof Error && err.message === 'TOO_LARGE'
				? 'O conteúdo do zip é grande demais para o navegador. Recorte a área num SIG antes de importar.'
				: `Não foi possível abrir "${source}" como zip.`,
		);
	}

	const byLowerName = new Map(Object.entries(files).map(([name, data]) => [name.toLowerCase(), data]));
	for (const [name, data] of Object.entries(files)) {
		const lower = name.toLowerCase();
		if (lower.endsWith('.shp')) {
			const base = lower.slice(0, -4);
			const prj = byLowerName.get(`${base}.prj`);
			const dbf = byLowerName.get(`${base}.dbf`);
			const cpg = byLowerName.get(`${base}.cpg`) ?? byLowerName.get(`${base}.cst`);
			if (!prj) {
				collector.warnings.add(`"${name}" veio sem .prj: coordenadas tratadas como SIRGAS 2000 / WGS84.`);
			}
			const { features } = combine([parseShp(data, prj), dbf ? parseDbf(dbf, dbfEncoding(dbf, cpg)) : []]);
			for (const feature of features) {
				collector.add(name, { geometry: feature.geometry, properties: feature.properties ?? {} });
			}
		} else if (lower.endsWith('.kml') || lower.endsWith('.geojson')) {
			readText(collector, name, new TextDecoder().decode(data));
		} else if (lower.endsWith('.zip') && depth < 2) {
			// O download do CAR traz um zip por camada dentro do zip principal
			readZip(collector, name, data, depth + 1);
		}
	}
}

/** GeoJSON ou KML colado como texto. */
export function readGeoText(text: string): GeoReadResult {
	const collector = new Collector();
	readText(collector, 'texto colado', text);
	return collector.result();
}

export function readGeoFile(fileName: string, bytes: Uint8Array): GeoReadResult {
	if (bytes.byteLength > MAX_GEO_FILE_BYTES) {
		throw new Error('O arquivo excede o limite de 100 MB.');
	}
	const collector = new Collector();
	// Zip e KMZ começam com "PK", independentemente da extensão
	if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
		readZip(collector, fileName, bytes, 0);
	} else if (/\.(shp|dbf|shx|prj)$/i.test(fileName)) {
		throw new Error('Envie o shapefile compactado em .zip, com os arquivos .shp, .dbf e .prj juntos.');
	} else {
		readText(collector, fileName, new TextDecoder().decode(bytes));
	}
	return collector.result();
}
