import type { Config } from 'tailwindcss';

const config: Config = {
	content: ['./src/**/*.{ts,tsx}'],
	theme: {
		extend: {
			borderRadius: {
				md: '6px',
				lg: '8px',
				xl: '12px',
				'2xl': '16px',
			},
			boxShadow: {
				sm: '0 1px 2px rgba(15, 23, 42, 0.05)',
				md: '0 4px 12px rgba(15, 23, 42, 0.08)',
			},
			fontFamily: {
				sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
				mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
			},
			colors: {
				// Cor de destaque do sistema (verde-água). Todas as telas usam estes nomes.
				brand: {
					50: '#f0fdfa',
					100: '#ccfbf1',
					500: '#14b8a6',
					600: '#0d9488',
					700: '#0f766e',
					800: '#115e59',
					900: '#134e4a',
				},
				surface: {
					DEFAULT: '#ffffff',
					subtle: '#f8fafc',
					muted: '#f1f5f9',
					border: '#e2e8f0',
				},
				deforestation: '#D32F2F',
				degradation: '#F57C00',
				regrowth: '#00C853',
				aoi: '#FFD600',
			},
		},
	},
	plugins: [],
};

export default config;
