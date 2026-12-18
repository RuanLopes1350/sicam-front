import { strToU8, zipSync } from 'fflate';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_GEO_FILE_BYTES } from '@/lib/geo/geoCandidates';
import { readGeoFile, readGeoText } from '@/lib/geo/geoFile';

// Duas peças externas são trocadas por versões que deixam os testes forçarem casos que
// arquivos reais quase nunca produzem: zip gigante e KML cujas feições vêm sem propriedades
const fakes = vi.hoisted(() => ({ fakeOriginalSize: 0, kmlWithoutProperties: false, shapeWithoutProperties: false }));

vi.mock('fflate', async () => {
	const actual = await vi.importActual<typeof import('fflate')>('fflate');
	return {
		...actual,
		unzipSync: (data: Uint8Array, options: { filter?: (file: { name: string; originalSize: number }) => boolean }) => {
			if (fakes.fakeOriginalSize === 0 || !options?.filter) return actual.unzipSync(data, options as never);
			const filter = options.filter;
			return actual.unzipSync(data, { filter: (file) => filter({ name: file.name, originalSize: fakes.fakeOriginalSize }) });
		},
	};
});
vi.mock('shpjs', async () => {
	const actual = await vi.importActual<typeof import('shpjs')>('shpjs');
	return {
		...actual,
		combine: (parts: Parameters<typeof actual.combine>[0]) => {
			const result = actual.combine(parts);
			if (!fakes.shapeWithoutProperties) return result;
			return { ...result, features: result.features.map((feature) => ({ ...feature, properties: null })) };
		},
	};
});
vi.mock('@tmcw/togeojson', async () => {
	const actual = await vi.importActual<typeof import('@tmcw/togeojson')>('@tmcw/togeojson');
	return {
		...actual,
		kml: (document: Parameters<typeof actual.kml>[0]) => {
			const result = actual.kml(document);
			if (!fakes.kmlWithoutProperties) return result;
			return { ...result, features: result.features.map((feature) => ({ ...feature, properties: null })) };
		},
	};
});

// Shapefile mínimo de polígonos (tipo 5) com um anel por registro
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
		[Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)].forEach((v, i) => view.setFloat64(body + 4 + i * 8, v, true));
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

const SQUARE = [[-63.01, -10.41], [-63.01, -10.4], [-63, -10.4], [-63, -10.41], [-63.01, -10.41]];
const POLYGON = { type: 'Polygon', coordinates: [SQUARE] };
const KML_TEXT = `<kml xmlns="http://www.opengis.net/kml/2.2"><Placemark><Polygon><outerBoundaryIs><LinearRing><coordinates>${SQUARE.map(([x, y]) => `${x},${y},0`).join(' ')}</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></kml>`;

beforeEach(() => {
	fakes.fakeOriginalSize = 0;
	fakes.kmlWithoutProperties = false;
	fakes.shapeWithoutProperties = false;
});

describe('importação de arquivos: casos de borda', () => {
	it('feição sem geometria é ignorada e as outras seguem', () => {
		const collection = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: null }, { type: 'Feature', geometry: POLYGON }] };
		expect(readGeoText(JSON.stringify(collection)).candidates).toHaveLength(1);
		expect(() => readGeoText(JSON.stringify({ type: 'Feature' }))).toThrow('Nenhum polígono');
	});

	it('conteúdo que não é GeoJSON reconhecido explica o problema', () => {
		expect(() => readGeoText('null')).toThrow('não é um GeoJSON reconhecido');
		expect(() => readGeoText('{"x":1}')).toThrow('não é um GeoJSON reconhecido');
		expect(() => readGeoText('5')).toThrow('não é um GeoJSON reconhecido');
	});

	it('coordenadas que não são números e anéis degenerados são ignorados com aviso', () => {
		const words = { type: 'Polygon', coordinates: [[['a', 'b'], ['c', 'd'], ['e', 'f'], ['a', 'b']]] };
		const flat = { type: 'Polygon', coordinates: [[[-63, -10], [-63, -10], [-63, -10], [-63, -10]]] };
		const result = readGeoText(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: words }, { type: 'Feature', geometry: flat }, { type: 'Feature', geometry: POLYGON }] }));
		expect(result.candidates).toHaveLength(1);
		expect(result.warnings.join(' ')).toContain('2 item(ns) ignorado(s)');
	});

	it('polígono sem nenhum anel é ignorado', () => {
		const empty = { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [] } }, { type: 'Feature', geometry: POLYGON }] };
		const result = readGeoText(JSON.stringify(empty));
		expect(result.candidates).toHaveLength(1);
		expect(result.warnings.join(' ')).toContain('1 item(ns) ignorado(s)');
	});

	it('coordenada fora de graus manda incluir o .prj', () => {
		const projected = { type: 'Polygon', coordinates: [[[500000, 8850000], [500000, 8851000], [501000, 8851000], [500000, 8850000]]] };
		expect(() => readGeoText(JSON.stringify(projected))).toThrow('não estão em graus');
	});

	it('propriedades: aceita texto e número, ignora vazios, objetos e estilos, e escolhe o nome conhecido', () => {
		const feature = {
			type: 'Feature',
			geometry: POLYGON,
			properties: { Nome: 'Lote Ficticio', municipio: 'Vilhena', area: 12.5, vazio: '  ', objeto: { a: 1 }, ativo: true, styleUrl: '#x', descricao: 'd1', b: 'b', c: 'c', d: 'd' },
		};
		const [candidate] = readGeoText(JSON.stringify(feature)).candidates;
		expect(candidate!.label).toBe('Lote Ficticio');
		expect(candidate!.details.split(' · ')).toHaveLength(4);
		expect(candidate!.details).not.toContain('styleUrl');
		expect(candidate!.searchText).toContain('vilhena');
	});

	it('sem campo de nome o rótulo é numerado; feição sem propriedades também', () => {
		const result = readGeoText(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', geometry: POLYGON, properties: null }, { type: 'Feature', geometry: POLYGON }] }));
		expect(result.candidates.map((candidate) => candidate.label)).toEqual(['Polígono 1', 'Polígono 2']);
	});

	it('KML cujas feições vêm sem propriedades também é aceito', () => {
		fakes.kmlWithoutProperties = true;
		expect(readGeoText(KML_TEXT).candidates).toHaveLength(1);
	});

	it('shapefile cujas feições vêm sem propriedades também é aceito', () => {
		fakes.shapeWithoutProperties = true;
		const ring = [[-63.01, -10.41], [-63.01, -10.4], [-63, -10.4], [-63, -10.41], [-63.01, -10.41]];
		const zip = zipSync({ 'a.shp': makeShp([ring]) });
		const result = readGeoFile('a.zip', zip);
		expect(result.candidates).toHaveLength(1);
		expect(result.warnings.join(' ')).toContain('sem .prj');
	});

	it('arquivo de texto comum (geojson) é lido como texto; acima de 100 MB é recusado', () => {
		expect(readGeoFile('lote.geojson', strToU8(JSON.stringify(POLYGON))).candidates).toHaveLength(1);
		expect(() => readGeoFile('grande.zip', new Uint8Array(MAX_GEO_FILE_BYTES + 1))).toThrow('excede o limite de 100 MB');
	});

	it('zip: ignora pastas do macOS e arquivos de outros tipos, e avisa quando não sobra nada', () => {
		const zip = zipSync({ '__MACOSX/lote.kml': strToU8(KML_TEXT), 'leia-me.txt': strToU8('oi') });
		expect(() => readGeoFile('so-lixo.zip', zip)).toThrow('Nenhum polígono');
		const withKml = zipSync({ '__MACOSX/lote.kml': strToU8('lixo'), 'lote.kml': strToU8(KML_TEXT) });
		expect(readGeoFile('ok.zip', withKml).candidates).toHaveLength(1);
	});

	it('zip dentro de zip dentro de zip é aceito; mais fundo que isso é ignorado', () => {
		const level0 = zipSync({ 'a.kml': strToU8(KML_TEXT) });
		const level1 = zipSync({ 'b.zip': level0 });
		const level2 = zipSync({ 'c.zip': level1 });
		const level3 = zipSync({ 'd.zip': level2 });
		expect(readGeoFile('x.zip', level2).candidates).toHaveLength(1);
		expect(() => readGeoFile('y.zip', level3)).toThrow('Nenhum polígono');
	});

	it('zip corrompido e zip grande demais têm mensagens próprias', () => {
		expect(() => readGeoFile('quebrado.zip', Uint8Array.from([0x50, 0x4b, 1, 2, 3, 4, 5, 6]))).toThrow('Não foi possível abrir "quebrado.zip" como zip');

		fakes.fakeOriginalSize = 500 * 1024 * 1024;
		expect(() => readGeoFile('enorme.zip', zipSync({ 'a.kml': strToU8(KML_TEXT) }))).toThrow('grande demais para o navegador');
	});
});
