import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AuthProvider } from '@/contexts/AuthContext';
import 'maplibre-gl/dist/maplibre-gl.css';
import './globals.css';

export const metadata: Metadata = {
	title: 'SICAM',
	description: 'Análise de imagens de satélite ao longo do tempo e emissão de cartas-imagem.',
	icons: {
		icon: '/favicon.svg',
	},
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
	return (
		<html lang="pt-BR">
			<body className="min-h-screen bg-surface-subtle text-slate-900 antialiased">
				<AuthProvider>{children}</AuthProvider>
			</body>
		</html>
	);
}
