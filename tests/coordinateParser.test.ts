import { describe, expect, it } from 'vitest';
import { parseCoordinateInput } from '@/lib/geo/coordinateParser';

describe('parseCoordinateInput', () => {
	it('graus decimais com ponto, vírgula e separadores variados', () => {
		for (const t of ['-12.7405, -60.1452', '-12,7405 -60,1452', '-12.7405;-60.1452', ' -12.7405   -60.1452 ']) {
			const r = parseCoordinateInput(t)!;
			expect(r.format).toBe('decimal');
			expect(r.lat).toBeCloseTo(-12.7405, 4);
			expect(r.lon).toBeCloseTo(-60.1452, 4);
		}
	});

	it('graus decimais com hemisfério, em qualquer ordem', () => {
		const r = parseCoordinateInput('60.1452 W 12.7405 S')!;
		expect(r.lat).toBeCloseTo(-12.7405, 4);
		expect(r.lon).toBeCloseTo(-60.1452, 4);
	});

	it('graus, minutos e segundos', () => {
		const r = parseCoordinateInput(`12° 44' 25,8" S 60° 08' 42,7" W`)!;
		expect(r.format).toBe('dms');
		expect(r.lat).toBeCloseTo(-(12 + 44 / 60 + 25.8 / 3600), 6);
		expect(r.lon).toBeCloseTo(-(60 + 8 / 60 + 42.7 / 3600), 6);
	});

	it('DMS colado, oeste como O e prefixo de hemisfério', () => {
		const a = parseCoordinateInput(`13°00'30"S, 60°10'20"O`)!;
		expect(a.lat).toBeCloseTo(-13.008333, 5);
		expect(a.lon).toBeCloseTo(-60.172222, 5);
		const b = parseCoordinateInput(`S 13° 00' 30" W 60° 10' 20"`)!;
		expect(b.lat).toBeCloseTo(-13.008333, 5);
	});

	it('recusa entradas inválidas', () => {
		for (const t of ['', 'abc', '-95, -60', '-12, -190', `12° 75' 00" S 60° 00' 00" W`, '1 2 3']) {
			expect(parseCoordinateInput(t)).toBeNull();
		}
	});
});
