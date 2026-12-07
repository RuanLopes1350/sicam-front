'use client';

import { ChevronRight, Home } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STATIC_LABELS: Record<string, string> = {
	cases: 'Casos',
	new: 'Novo caso',
	analysis: 'Análise',
	runs: 'Execução',
	series: 'Série',
	integrity: 'Verificar integridade',
	'audit-logs': 'Trilha de auditoria',
	admin: 'Administração',
	users: 'Operadores e perfis',
	branding: 'Identidade visual',
};

interface Crumb {
	href: string;
	label: string;
	current: boolean;
}

export function buildBreadcrumbs(pathname: string): Crumb[] {
	const segments = pathname.split('/').filter(Boolean);
	const crumbs: Crumb[] = [];
	let acc = '';
	segments.forEach((segment, index) => {
		acc += `/${segment}`;
		const prev = segments[index - 1];
		let label = STATIC_LABELS[segment];
		if (!label && UUID_RE.test(segment)) {
			label = prev === 'runs' ? 'Detalhe da execução' : prev === 'series' ? 'Detalhe da série' : 'Detalhe do caso';
		}
		if (!label) label = segment;
		// "analysis" e "runs" não têm página própria: não geram link intermediário
		const hasOwnPage = !(segment === 'analysis' || segment === 'runs' || segment === 'series' || segment === 'admin');
		crumbs.push({
			href: hasOwnPage ? acc : '',
			label,
			current: index === segments.length - 1,
		});
	});
	return crumbs;
}

export function Breadcrumbs() {
	const pathname = usePathname() ?? '/';
	const crumbs = buildBreadcrumbs(pathname);
	if (crumbs.length === 0) return null;

	// "Execução" sem página própria é fundida ao próximo item para não exibir texto morto
	const visible = crumbs.filter((c) => c.href !== '' || c.current);

	return (
		<nav aria-label="Você está aqui" className="mb-4">
			<ol className="flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs text-slate-600">
				<li className="inline-flex items-center">
					<Link
						href="/cases"
						className="inline-flex items-center gap-1 rounded font-medium text-brand-700 hover:underline"
					>
						<Home className="h-3.5 w-3.5" aria-hidden="true" />
						<span className="sr-only sm:not-sr-only">Início</span>
					</Link>
				</li>
				{visible.map((crumb) => (
					<li key={crumb.label + crumb.href} className="inline-flex items-center gap-1">
						<ChevronRight className="h-3 w-3 text-slate-400" aria-hidden="true" />
						{crumb.current || !crumb.href ? (
							<span aria-current={crumb.current ? 'page' : undefined} className="font-semibold text-slate-800">
								{crumb.label}
							</span>
						) : (
							<Link href={crumb.href} className="font-medium text-brand-700 hover:underline">
								{crumb.label}
							</Link>
						)}
					</li>
				))}
			</ol>
		</nav>
	);
}
