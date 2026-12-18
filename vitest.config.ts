import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const rootDir = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
	esbuild: {
		jsx: 'automatic',
	},
	resolve: {
		alias: {
			'@': path.resolve(rootDir, 'src'),
		},
	},
	test: {
		environment: 'node',
		globals: false,
		include: ['tests/**/*.test.{ts,tsx}'],
		testTimeout: 15000,
		coverage: {
			provider: 'v8',
			reporter: ['text-summary', 'json-summary'],
			include: ['src/**/*.{ts,tsx}'],
			// Tipos gerados a partir do OpenAPI não têm lógica para testar
			exclude: ['src/types/**'],
			// Meta do plano atingida: qualquer código novo precisa vir com teste
			thresholds: { lines: 100, functions: 100, statements: 100, branches: 100 },
		},
	},
});
