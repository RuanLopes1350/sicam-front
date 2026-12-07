export interface ParsedCoordinate {
	lat: number;
	lon: number;
	format: 'decimal' | 'dms';
}

const NUM = String.raw`\d+(?:[.,]\d+)?`;
const toNum = (v: string) => Number(v.replace(',', '.'));

function normalize(raw: string): string {
	return raw
		.replace(/[’′‘`´]/g, "'")
		.replace(/[”″“]/g, '"')
		.replace(/''/g, '"')
		.replace(/[º˚]/g, '°')
		.replace(/[−–—]/g, '-')
		.trim();
}

function hemisphereAxis(letter: string): 'lat' | 'lon' {
	return letter === 'N' || letter === 'S' ? 'lat' : 'lon';
}

function hemisphereSign(letter: string): 1 | -1 {
	return letter === 'S' || letter === 'W' || letter === 'O' ? -1 : 1;
}

function finish(a: { value: number; axis: 'lat' | 'lon' | null }, b: { value: number; axis: 'lat' | 'lon' | null }, format: ParsedCoordinate['format']): ParsedCoordinate | null {
	let lat = a;
	let lon = b;
	if (a.axis === 'lon' || b.axis === 'lat') {
		lat = b;
		lon = a;
	}
	if (lat.axis === 'lon' || lon.axis === 'lat') return null;
	if (Math.abs(lat.value) > 90 || Math.abs(lon.value) > 180) return null;
	return { lat: lat.value, lon: lon.value, format };
}

/**
 * Interpreta coordenadas digitadas pelo operador, em graus decimais ("-12,7405 -60,1452")
 * ou graus, minutos e segundos (`12° 44' 25,8" S 60° 08' 42,7" W`). Sem letra de hemisfério, a ordem é latitude, longitude.
 */
export function parseCoordinateInput(raw: string): ParsedCoordinate | null {
	const text = normalize(raw);
	if (!text) return null;

	if (text.includes('°')) {
		// Hemisfério antes (S 13° ...) ou depois (13° ... S) dos números, conforme o início do texto
		const prefixStyle = /^[NSEWOL]/i.test(text);
		const body = String.raw`(-)?\s*(${NUM})\s*°\s*(?:(${NUM})\s*')?\s*(?:(${NUM})\s*")?`;
		const re = new RegExp(
			prefixStyle ? String.raw`([NSEWOL])\s*${body}()` : String.raw`()${body}\s*([NSEWOL])?`,
			'gi',
		);
		const parts: Array<{ value: number; axis: 'lat' | 'lon' | null }> = [];
		for (const m of text.matchAll(re)) {
			const letter = (prefixStyle ? m[1] : m[6])?.toUpperCase();
			const deg = toNum(m[3]!);
			const min = m[4] ? toNum(m[4]) : 0;
			const sec = m[5] ? toNum(m[5]) : 0;
			if (min >= 60 || sec >= 60) return null;
			let value = deg + min / 60 + sec / 3600;
			if (m[2]) value = -value;
			if (letter) value *= hemisphereSign(letter);
			parts.push({ value, axis: letter ? hemisphereAxis(letter) : null });
		}
		if (parts.length !== 2) return null;
		return finish(parts[0]!, parts[1]!, 'dms');
	}

	// Graus decimais, com ou sem hemisfério (ex.: "12.74 S 60.14 W")
	const re = new RegExp(String.raw`([NSEWOL])?\s*([+-])?\s*(${NUM})\s*([NSEWOL])?(?![A-Za-z])`, 'gi');
	const parts: Array<{ value: number; axis: 'lat' | 'lon' | null }> = [];
	for (const m of text.matchAll(re)) {
		const letter = (m[4] ?? m[1])?.toUpperCase();
		let value = toNum(m[3]!);
		if (m[2] === '-') value = -value;
		if (letter) value *= hemisphereSign(letter);
		parts.push({ value, axis: letter ? hemisphereAxis(letter) : null });
	}
	if (parts.length !== 2) return null;
	return finish(parts[0]!, parts[1]!, 'decimal');
}
