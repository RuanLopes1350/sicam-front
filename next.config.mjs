import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

// @type {import('next').NextConfig}
const baseConfig = {
	output: 'standalone',
	reactStrictMode: true,
	poweredByHeader: false,
};

// Só em desenvolvimento: a tela chama /api no próprio endereço e o Next repassa para a API. Assim a tela e a API são o
// mesmo site para o navegador, e o cookie de renovação da sessão (SameSite=Strict) não é descartado.
// Em produção quem faz esse repasse é o Traefik.
function developmentConfig() {
	const apiTarget = (process.env.NEXT_PUBLIC_API_BASE_URL?.trim() || 'http://localhost:3333').replace(/\/+$/, '');
	return {
		...baseConfig,
		// Miniaturas e downloads podem passar dos 30 s que o repasse espera por padrão
		experimental: { proxyTimeout: 600_000 },
		// Permite abrir a tela pelo endereço do computador na rede interna, e não só por localhost
		allowedDevOrigins: ['192.168.*.*', '10.*.*.*', '172.*.*.*'],
		async rewrites() {
			return [{ source: '/api/:path*', destination: `${apiTarget}/api/:path*` }];
		},
	};
}

export default function nextConfig(phase) {
	return phase === PHASE_DEVELOPMENT_SERVER ? developmentConfig() : baseConfig;
}
