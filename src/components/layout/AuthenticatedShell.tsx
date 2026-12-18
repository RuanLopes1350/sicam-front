'use client';

import {
	FileSearch,
	FolderOpen,
	ImageIcon,
	LogOut,
	Menu,
	ScrollText,
	ShieldCheck,
	Users,
	X,
	type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { Breadcrumbs } from '@/components/layout/Breadcrumbs';
import { InstitutionalHeader } from '@/components/layout/InstitutionalHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/hooks/useAuth';
import {
	getVisibleNavigationItems,
	type NavigationItem,
	ROLE_BADGE_VARIANTS,
	ROLE_LABELS,
} from '@/lib/auth/rbac';
import { cn } from '@/lib/utils/cn';

const NAV_ICONS: Record<NavigationItem['id'], LucideIcon> = {
	cases: FolderOpen,
	integrity: FileSearch,
	'audit-logs': ScrollText,
	'admin-users': Users,
	'admin-branding': ImageIcon,
};

function initialsOf(fullName: string): string {
	const parts = fullName.trim().split(/\s+/).filter(Boolean);
	if (parts.length === 0) {
		return '';
	}
	// Primeira letra do primeiro nome e, havendo mais de um nome, da última palavra
	const firstLetter = (parts[0] as string)[0] as string;
	const lastLetter = parts.length > 1 ? ((parts[parts.length - 1] as string)[0] as string) : '';
	return (firstLetter + lastLetter).toUpperCase();
}

function NavList({
	items,
	pathname,
	onNavigate,
}: {
	items: readonly NavigationItem[];
	pathname: string;
	onNavigate?: () => void;
}) {
	return (
		<ul className="space-y-1">
			{items.map((item) => {
				const isActive = pathname === item.href || pathname.startsWith(`${item.href}/`);
				const Icon = NAV_ICONS[item.id];
				return (
					<li key={item.id}>
						<Link
							href={item.href}
							onClick={onNavigate}
							aria-current={isActive ? 'page' : undefined}
							className={cn(
								'flex items-start gap-3 rounded-lg border-l-4 px-3 py-2.5 transition-colors',
								isActive
									? 'border-l-brand-600 bg-brand-50 text-brand-800'
									: 'border-l-transparent text-slate-700 hover:bg-surface-muted',
							)}
						>
							<Icon className={cn('mt-0.5 h-4 w-4 shrink-0', isActive ? 'text-brand-600' : 'text-slate-500')} aria-hidden="true" />
							<span className="min-w-0">
								<span className="block text-sm font-semibold leading-tight">{item.label}</span>
								<span className="mt-0.5 block text-[11px] leading-snug text-slate-500">{item.description}</span>
							</span>
						</Link>
					</li>
				);
			})}
		</ul>
	);
}

export function AuthenticatedShell({ children }: { children: ReactNode }) {
	const { user, logout } = useAuth();
	const pathname = usePathname() ?? '';
	const router = useRouter();
	const [isLoggingOut, setIsLoggingOut] = useState(false);
	const [drawerOpen, setDrawerOpen] = useState(false);

	// Fecha o menu ao trocar de rota e trava a rolagem do corpo enquanto aberto
	useEffect(() => {
		setDrawerOpen(false);
	}, [pathname]);

	useEffect(() => {
		if (!drawerOpen) return;
		const prev = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		const onKey = (e: KeyboardEvent) => {
			if (e.key === 'Escape') setDrawerOpen(false);
		};
		window.addEventListener('keydown', onKey);
		return () => {
			document.body.style.overflow = prev;
			window.removeEventListener('keydown', onKey);
		};
	}, [drawerOpen]);

	if (!user) {
		return null;
	}

	const navItems = getVisibleNavigationItems(user.role);

	async function handleLogout() {
		setIsLoggingOut(true);
		try {
			await logout();
			router.replace('/login');
		} finally {
			setIsLoggingOut(false);
		}
	}

	return (
		<div className="flex min-h-screen flex-col bg-surface-subtle">
			<a
				href="#conteudo-principal"
				className="sr-only z-[100] rounded bg-gov-yellow px-4 py-2 text-sm font-bold text-brand-900 focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
			>
				Ir para o conteúdo principal
			</a>

			<InstitutionalHeader
				sticky
				brandHref="/cases"
				leftSlot={
					<button
						type="button"
						onClick={() => setDrawerOpen(true)}
						aria-label="Abrir menu de navegação"
						aria-expanded={drawerOpen}
						className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-white hover:bg-white/10 lg:hidden"
					>
						<Menu className="h-5 w-5" aria-hidden="true" />
					</button>
				}
				rightSlot={
					<>
						<span className="hidden items-center gap-1.5 text-[11px] text-sky-100/90 xl:inline-flex">
							<ShieldCheck className="h-4 w-4 text-emerald-300" aria-hidden="true" />
							SIRGAS 2000 · Zero Trust
						</span>
						<div className="hidden text-right md:block">
							<p className="max-w-[16rem] truncate text-xs font-semibold text-white">{user.fullName}</p>
							<p className="font-mono text-[11px] text-sky-100/80">{user.registrationCode}</p>
						</div>
						<span
							aria-hidden="true"
							className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15 text-xs font-bold text-white md:hidden"
						>
							{initialsOf(user.fullName)}
						</span>
						<Badge variant={ROLE_BADGE_VARIANTS[user.role]} className="hidden sm:inline-flex">
							{ROLE_LABELS[user.role]}
						</Badge>
						<Button
							variant="outline"
							size="sm"
							isLoading={isLoggingOut}
							onClick={() => void handleLogout()}
							aria-label="Sair do sistema"
							className="border-white/40 bg-transparent text-white hover:bg-white/10"
						>
							<LogOut className="h-4 w-4" aria-hidden="true" />
							<span className="hidden sm:inline">Sair</span>
						</Button>
					</>
				}
			/>

			<div className="mx-auto flex w-full max-w-[1600px] flex-1">
				<aside className="hidden w-64 shrink-0 border-r border-surface-border bg-white lg:block">
					<nav
						aria-label="Navegação principal"
						className="sticky top-[var(--header-h)] max-h-[calc(100dvh-var(--header-h))] overflow-y-auto p-3"
					>
						<p className="px-3 pb-2 pt-1 text-[11px] font-bold uppercase tracking-wider text-slate-500">
							Menu
						</p>
						<NavList items={navItems} pathname={pathname} />
					</nav>
				</aside>

				<div className="flex min-w-0 flex-1 flex-col">
					<main
						id="conteudo-principal"
						tabIndex={-1}
						className="min-w-0 flex-1 px-3 py-4 outline-none sm:px-6 sm:py-6"
					>
						<Breadcrumbs />
						{children}
					</main>

					<footer className="border-t border-surface-border bg-white px-3 py-4 text-[11px] leading-relaxed text-slate-600 sm:px-6">
						<div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
							<p>
								<strong className="text-slate-800">SICAM</strong> - Sistema de Carta-Imagem e Análise
								Multitemporal · Uso restrito a operadores autorizados.
							</p>
							<p className="font-mono">Referência geodésica: SIRGAS 2000 (EPSG:4674) · UTM</p>
						</div>
					</footer>
				</div>
			</div>

			{drawerOpen ? (
				<div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu de navegação">
					<button
						type="button"
						aria-label="Fechar menu"
						onClick={() => setDrawerOpen(false)}
						className="absolute inset-0 bg-brand-900/70"
					/>
					<div className="absolute inset-y-0 left-0 flex w-[min(20rem,88vw)] flex-col bg-white shadow-2xl">
						<div className="flex items-center justify-between border-b border-surface-border bg-brand-900 px-4 py-3 text-white">
							<div className="min-w-0">
								<p className="truncate text-sm font-bold">{user.fullName}</p>
								<p className="font-mono text-[11px] text-sky-100/80">
									{user.registrationCode} · {ROLE_LABELS[user.role]}
								</p>
							</div>
							<button
								type="button"
								onClick={() => setDrawerOpen(false)}
								aria-label="Fechar menu"
								className="rounded-lg p-2 hover:bg-white/10"
							>
								<X className="h-5 w-5" aria-hidden="true" />
							</button>
						</div>
						<nav aria-label="Navegação principal (móvel)" className="flex-1 overflow-y-auto p-3">
							<NavList items={navItems} pathname={pathname} onNavigate={() => setDrawerOpen(false)} />
						</nav>
					</div>
				</div>
			) : null}
		</div>
	);
}
