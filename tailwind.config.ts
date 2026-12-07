import type { Config } from 'tailwindcss';

const config: Config = {
	content: ['./src/**/*.{ts,tsx}'],
	theme: {
		extend: {
			borderRadius: {
				md: '3px',
				lg: '4px',
				xl: '6px',
				'2xl': '8px',
			},
			boxShadow: {
				sm: '0 1px 2px rgba(7, 29, 65, 0.08)',
				md: '0 2px 6px rgba(7, 29, 65, 0.12)',
			},
			fontFamily: {
				sans: ['var(--font-sans)', 'system-ui', 'sans-serif'],
				mono: ['var(--font-mono)', 'ui-monospace', 'monospace'],
			},
			colors: {
				// Azul institucional (padrão visual de portais de governo)
				brand: {
					50: '#eef4fc',
					100: '#d9e6f8',
					500: '#2670e8',
					600: '#1351b4',
					700: '#0c3b87',
					800: '#0a2f6b',
					900: '#071d41',
				},
				gov: {
					yellow: '#ffcd07',
					green: '#168821',
				},
				surface: {
					DEFAULT: '#ffffff',
					subtle: '#f3f5f9',
					muted: '#e9edf4',
					border: '#d5dbe6',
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
