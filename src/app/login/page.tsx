'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { LoginForm } from '@/components/auth/LoginForm';
import { SessionLoadingScreen } from '@/components/auth/SessionLoadingScreen';
import { BrandMark } from '@/components/layout/BrandMark';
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
		return <SessionLoadingScreen label="Carregando..." />;
	}

	return (
		<main id="conteudo-principal" className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-10">
			<BrandMark />
			<LoginForm nextPath={nextParam} onSuccessRedirect={(targetPath) => router.replace(targetPath)} />
		</main>
	);
}

export default function LoginPage() {
	return (
		<div className="flex min-h-screen flex-col bg-surface-subtle">
			<Suspense fallback={<SessionLoadingScreen label="Carregando..." />}>
				<LoginPageContent />
			</Suspense>
		</div>
	);
}
