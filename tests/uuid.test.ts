import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateUuidV4 } from '@/lib/utils/uuid';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('gerador de UUID v4 (chave de idempotência)', () => {
	it('usa o randomUUID do navegador quando existe', () => {
		vi.stubGlobal('crypto', { randomUUID: () => '11111111-1111-4111-8111-111111111111' });
		expect(generateUuidV4()).toBe('11111111-1111-4111-8111-111111111111');
	});

	it('em página HTTP (sem randomUUID) usa getRandomValues e gera UUID v4 válido, diferente a cada chamada', () => {
		let counter = 0;
		vi.stubGlobal('crypto', {
			getRandomValues: (bytes: Uint8Array) => {
				counter += 1;
				bytes.fill(counter);
				return bytes;
			},
		});

		const first = generateUuidV4();
		const second = generateUuidV4();

		expect(first).toMatch(UUID_V4);
		expect(second).toMatch(UUID_V4);
		expect(second).not.toBe(first);
	});

	it('sem nenhum recurso de crypto cai para Math.random e continua válido e diferente', () => {
		vi.stubGlobal('crypto', undefined);
		const keys = new Set(Array.from({ length: 50 }, () => generateUuidV4()));

		expect(keys.size).toBe(50);
		for (const key of keys) {
			expect(key).toMatch(UUID_V4);
		}
	});
});
