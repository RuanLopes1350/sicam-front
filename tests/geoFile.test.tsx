import { strToU8, zipSync } from 'fflate';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { GeoImportPanel } from '@/components/cases/GeoImportPanel';
import { candidateProblem, ringContainsPoint } from '@/lib/geo/geoCandidates';
import { readGeoFile, readGeoText } from '@/lib/geo/geoFile';

// Shapefile de polígonos (tipo 5), um anel por registro, no sentido horário como manda o formato
function makeShp(rings: number[][][]): Uint8Array {
	const contentBytes = rings.map((ring) => 48 + ring.length * 16);
	const total = 100 + contentBytes.reduce((sum, n) => sum + 8 + n, 0);
	const view = new DataView(new ArrayBuffer(total));
	view.setInt32(0, 9994);
	view.setInt32(24, total / 2);
	view.setInt32(28, 1000, true);
	view.setInt32(32, 5, true);
	let offset = 100;
	rings.forEach((ring, index) => {
		view.setInt32(offset, index + 1);
		view.setInt32(offset + 4, contentBytes[index]! / 2);
		const body = offset + 8;
		view.setInt32(body, 5, true);
		const xs = ring.map((p) => p[0]!);
		const ys = ring.map((p) => p[1]!);
		[Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].forEach((v, i) =>
			view.setFloat64(body + 4 + i * 8, v, true),
		);
		view.setInt32(body + 36, 1, true);
		view.setInt32(body + 40, ring.length, true);
		view.setInt32(body + 44, 0, true);
		ring.forEach(([x, y], i) => {
			view.setFloat64(body + 48 + i * 16, x!, true);
			view.setFloat64(body + 56 + i * 16, y!, true);
		});
		offset = body + contentBytes[index]!;
	});
	return new Uint8Array(view.buffer);
}

// DBF com um único campo de texto
function makeDbf(field: string, values: string[]): Uint8Array {
	const width = 30;
	const headerLength = 32 + 32 + 1;
	const bytes = new Uint8Array(headerLength + values.length * (width + 1) + 1);
	const view = new DataView(bytes.buffer);
	bytes[0] = 3;
	view.setUint32(4, values.length, true);
	view.setUint16(8, headerLength, true);
	view.setUint16(10, width + 1, true);
	bytes.set(strToU8(field), 32);
	bytes[43] = 'C'.charCodeAt(0);
	bytes[48] = width;
	bytes[64] = 0x0d;
	values.forEach((value, i) => {
		const start = headerLength + i * (width + 1);
		bytes.fill(0x20, start, start + width + 1);
		// Latin-1: um byte por caractere, como nos DBF sem codificação declarada
		bytes.set(Uint8Array.from(value, (c) => c.charCodeAt(0)), start + 1);
	});
	bytes[bytes.length - 1] = 0x1a;
	return bytes;
}

const PRJ_UTM_20S =
	'PROJCS["SIRGAS_2000_UTM_Zone_20S",GEOGCS["GCS_SIRGAS_2000",DATUM["D_SIRGAS_2000",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]],PROJECTION["Transverse_Mercator"],PARAMETER["False_Easting",500000.0],PARAMETER["False_Northing",10000000.0],PARAMETER["Central_Meridian",-63.0],PARAMETER["Scale_Factor",0.9996],PARAMETER["Latitude_Of_Origin",0.0],UNIT["Meter",1.0]]';

const square = (x: number, y: number, size: number) => [
	[x, y],
	[x, y + size],
	[x + size, y + size],
	[x + size, y],
	[x, y],
];
const LOTS = [square(500000, 8850000, 1000), square(502000, 8850000, 500)];

const kmlRing = (ring: number[][]) =>
	`<LinearRing><coordinates>${ring.map(([x, y]) => `${x},${y},0`).join(' ')}</coordinates></LinearRing>`;
const KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2"><Document>
  <Placemark><name>Lote fictício</name><MultiGeometry>
    <Polygon><outerBoundaryIs>${kmlRing(square(-63.01, -10.41, 0.01))}</outerBoundaryIs></Polygon>
    <Polygon><outerBoundaryIs>${kmlRing(square(-63.03, -10.43, 0.01))}</outerBoundaryIs></Polygon>
  </MultiGeometry></Placemark>
  <Placemark><name>Com buraco</name><Polygon>
    <outerBoundaryIs>${kmlRing(square(-63.1, -10.5, 0.01))}</outerBoundaryIs>
    <innerBoundaryIs>${kmlRing(square(-63.098, -10.498, 0.002))}</innerBoundaryIs>
  </Polygon></Placemark>
  <Placemark><name>Sede</name><Point><coordinates>-63,-10,0</coordinates></Point></Placemark>
</Document></kml>`;

describe('Importação de arquivos geográficos', () => {
	it('reprojeta shapefile UTM zipado e usa o código do imóvel como nome', () => {
		const zip = zipSync({
			'AREA_IMOVEL.shp': makeShp(LOTS),
			'AREA_IMOVEL.dbf': makeDbf('cod_imovel', ['RO-FICTICIO-001', 'RO-FICTICIO-002']),
			'AREA_IMOVEL.prj': strToU8(PRJ_UTM_20S),
		});
		const { candidates, warnings } = readGeoFile('lotes.zip', zip);
		expect(warnings).toEqual([]);
		expect(candidates.map((c) => c.label)).toEqual(['RO-FICTICIO-001', 'RO-FICTICIO-002']);
		const [lon, lat] = candidates[0]!.ring[0]!;
		expect(lon).toBeCloseTo(-63, 4);
		expect(lat).toBeCloseTo(-10.4, 1);
		// Quadrado de 1 km = 100 ha
		expect(candidates[0]!.approxAreaHa).toBeGreaterThan(98);
		expect(candidates[0]!.approxAreaHa).toBeLessThan(102);
		expect(ringContainsPoint(candidates[0]!.ring, -62.996, -10.396)).toBe(true);
		expect(ringContainsPoint(candidates[1]!.ring, -62.996, -10.396)).toBe(false);
	});

	it('lê acentos de DBF em Latin-1, com ou sem arquivo que diga a codificação', () => {
		for (const extra of [{}, { 'a.cst': strToU8('ISO-8859-1') }]) {
			const zip = zipSync({
				'a.shp': makeShp([LOTS[0]!]),
				'a.dbf': makeDbf('nome', ['São João do Açaí']),
				'a.prj': strToU8(PRJ_UTM_20S),
				...extra,
			});
			expect(readGeoFile('a.zip', zip).candidates[0]!.label).toBe('São João do Açaí');
		}
	});

	it('abre zip dentro de zip (formato do CAR) e recusa UTM sem .prj', () => {
		const inner = zipSync({ 'a.shp': makeShp([LOTS[0]!]), 'a.prj': strToU8(PRJ_UTM_20S) });
		expect(readGeoFile('car.zip', zipSync({ 'AREA_IMOVEL.zip': inner })).candidates).toHaveLength(1);
		expect(() => readGeoFile('s.zip', zipSync({ 'a.shp': makeShp(LOTS) }))).toThrow('.prj');
	});

	it('lê KML e KMZ, separa partes, marca buracos e avisa o que ignorou', () => {
		for (const result of [readGeoText(KML), readGeoFile('lote.kmz', zipSync({ 'doc.kml': strToU8(KML) }))]) {
			expect(result.candidates.map((c) => c.label)).toEqual([
				'Lote fictício (parte 1)',
				'Lote fictício (parte 2)',
				'Com buraco',
			]);
			expect(candidateProblem(result.candidates[0]!)).toBeNull();
			expect(candidateProblem(result.candidates[2]!)).toContain('buracos');
			expect(result.warnings.join(' ')).toContain('1 item(ns) ignorado(s)');
		}
	});

	it('lê GeoJSON em qualquer das formas e explica o que não serve', () => {
		const polygon = { type: 'Polygon', coordinates: [square(-63.01, -10.41, 0.01)] };
		expect(readGeoText(JSON.stringify(polygon)).candidates).toHaveLength(1);
		expect(
			readGeoText(JSON.stringify({ type: 'MultiPolygon', coordinates: [polygon.coordinates, polygon.coordinates] }))
				.candidates,
		).toHaveLength(2);
		expect(
			readGeoText(
				JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: polygon }] }),
			).candidates,
		).toHaveLength(1);
		expect(() => readGeoText('{"type":"Point","coordinates":[0,0]}')).toThrow('Nenhum polígono');
		expect(() => readGeoText('x')).toThrow('esperado GeoJSON ou KML');
		expect(() => readGeoText('<kml><Placemark>')).toThrow();
		expect(() => readGeoFile('lote.shp', new Uint8Array([0, 1]))).toThrow('.zip');
	});

	it('oferece os formatos aceitos na tela', () => {
		const html = renderToStaticMarkup(<GeoImportPanel mode="single" confirmLabel="Usar" onConfirm={() => {}} />);
		expect(html).toContain('.kml,.kmz,.zip');
		expect(html).toContain('lido neste computador');
	});
});
