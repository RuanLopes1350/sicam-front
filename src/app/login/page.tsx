'use client';

import { FileCheck2, Lock, ShieldCheck } from 'lucide-react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { LoginForm } from '@/components/auth/LoginForm';
import { SessionLoadingScreen } from '@/components/auth/SessionLoadingScreen';
import { InstitutionalHeader } from '@/components/layout/InstitutionalHeader';
import { useAuth } from '@/hooks/useAuth';
import { getDefaultLandingRoute, sanitizeInternalRedirect } from '@/lib/auth/rbac';

function LoginPageContent() {
	const { status, user } = useAuth();
	const router = useRouter();
	const searchParams = useSearchParams();
	const nextParam = searchParams.get('next');

	useEffect(() => {
		if (status === 'authenticated' && user) {
			const destination = sanitizeInternalRedirect(
				nextParam,
				getDefaultLandingRoute(user.role),
			);
			router.replace(destination);
		}
	}, [status, user, nextParam, router]);

	if (status === 'initializing' || status === 'authenticated') {
		return <SessionLoadingScreen label="Verificando sessão ativa..." />;
	}

	return (
		<main id="conteudo-principal" className="grid flex-1 lg:grid-cols-2">
			<section
				aria-label="Sobre o sistema"
				className="relative hidden flex-col justify-center gap-6 overflow-hidden bg-brand-800 px-12 py-16 text-white lg:flex"
			>
				<div
					aria-hidden="true"
					className="absolute inset-0 opacity-[0.12] [background-image:linear-gradient(rgba(255,255,255,.6)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.6)_1px,transparent_1px)] [background-size:48px_48px]"
				/>
				<div className="relative max-w-lg space-y-5">
					<p className="text-xs font-bold uppercase tracking-[0.2em] text-gov-yellow">
						Fiscalização ambiental
					</p>
					<h1 className="text-3xl font-extrabold leading-tight">
						Análise multitemporal de áreas de interesse com rastreabilidade pericial
					</h1>
					<ul className="space-y-3 text-sm leading-relaxed text-sky-50/95">
						<li className="flex gap-3">
							<ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-gov-yellow" aria-hidden="true" />
							Demarcação da área e comparação de imagens Sentinel-2 ao longo dos anos.
						</li>
						<li className="flex gap-3">
							<FileCheck2 className="mt-0.5 h-5 w-5 shrink-0 text-gov-yellow" aria-hidden="true" />
							Carta-imagem em 300 DPI e pacote técnico selados com SHA-256.
						</li>
						<li className="flex gap-3">
							<Lock className="mt-0.5 h-5 w-5 shrink-0 text-gov-yellow" aria-hidden="true" />
							Acesso por perfil, com trilha de auditoria imutável de todas as ações.
						</li>
					</ul>
				</div>
			</section>
			<section className="flex items-center justify-center px-4 py-10 sm:px-8">
				<LoginForm
					nextPath={nextParam}
					onSuccessRedirect={(targetPath) => router.replace(targetPath)}
				/>
			</section>
		</main>
	);
}

export default function LoginPage() {
	return (
		<div className="flex min-h-screen flex-col bg-surface-subtle">
			<InstitutionalHeader />
			<Suspense fallback={<SessionLoadingScreen label="Carregando autenticação..." />}>
				<LoginPageContent />
			</Suspense>
		</div>
	);
}
