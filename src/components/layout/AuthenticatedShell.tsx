'use client';

import {
	ClipboardCheck,
	FileSearch,
	FolderOpen,
	ImageIcon,
	LogOut,
	Menu,
	ScrollText,
	Users,
	X,
	type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useState } from 'react';
import { BrandMark } from '@/components/layout/BrandMark';
import { useAuth } from '@/hooks/useAuth';
import { getVisibleNavigationItems, type NavigationItem, ROLE_LABELS } from '@/lib/auth/rbac';
import { cn } from '@/lib/utils/cn';
import type { OperatorRole } from '@/types/api';

const NAV_ICONS: Record<NavigationItem['id'], LucideIcon> = {
	cases: FolderOpen,
	assessments: ClipboardCheck,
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
								'flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors',
								isActive
									? 'bg-brand-50 text-brand-800'
									: 'text-slate-600 hover:bg-surface-muted hover:text-slate-900',
							)}
						>
							<Icon className={cn('h-[18px] w-[18px] shrink-0', isActive ? 'text-brand-600' : 'text-slate-400')} aria-hidden="true" />
							{item.label}
						</Link>
					</li>
				);
			})}
		</ul>
	);
}

// Quem está logado: iniciais, nome, perfil e o botão de sair
function UserCard({
	fullName,
	role,
	isLoggingOut,
	onLogout,
}: {
	fullName: string;
	role: OperatorRole;
	isLoggingOut: boolean;
	onLogout: () => void;
}) {
	return (
		<div className="flex items-center gap-3 border-t border-surface-border p-3">
			<span
				aria-hidden="true"
				className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-800"
			>
				{initialsOf(fullName)}
			</span>
			<div className="min-w-0 flex-1">
				<p className="truncate text-sm font-semibold text-slate-900">{fullName}</p>
				<p className="text-xs text-slate-500">{ROLE_LABELS[role]}</p>
			</div>
			<button
				type="button"
				onClick={onLogout}
				disabled={isLoggingOut}
				aria-label="Sair"
				title="Sair"
				className="rounded-lg p-2 text-slate-500 hover:bg-surface-muted hover:text-slate-900 disabled:opacity-50"
			>
				<LogOut className="h-4 w-4" aria-hidden="true" />
			</button>
		</div>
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

	const userCard = (
		<UserCard fullName={user.fullName} role={user.role} isLoggingOut={isLoggingOut} onLogout={() => void handleLogout()} />
	);

	return (
		<div className="h-dvh bg-surface-subtle lg:flex">
			<a
				href="#conteudo-principal"
				className="sr-only z-[100] rounded bg-brand-700 px-4 py-2 text-sm font-semibold text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
			>
				Ir para o conteúdo
			</a>

			<aside className="hidden w-60 shrink-0 border-r border-surface-border bg-white lg:flex lg:h-full lg:flex-col">
				<div className="px-5 py-5">
					<BrandMark href="/cases" />
				</div>
				<nav aria-label="Navegação principal" className="flex-1 overflow-y-auto px-3 py-1">
					<NavList items={navItems} pathname={pathname} />
				</nav>
				{userCard}
			</aside>

			<div className="flex h-full min-w-0 flex-1 flex-col">
				<header className="sticky top-0 z-40 flex h-14 items-center justify-between gap-2 border-b border-surface-border bg-white px-3 lg:hidden">
					<div className="flex items-center gap-1">
						<button
							type="button"
							onClick={() => setDrawerOpen(true)}
							aria-label="Abrir menu de navegação"
							aria-expanded={drawerOpen}
							className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-surface-muted"
						>
							<Menu className="h-5 w-5" aria-hidden="true" />
						</button>
						<BrandMark href="/cases" />
					</div>
					<span
						aria-hidden="true"
						className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-100 text-xs font-bold text-brand-800"
					>
						{initialsOf(user.fullName)}
					</span>
				</header>

				<main
					id="conteudo-principal"
					tabIndex={-1}
					className="flex min-h-0 w-full min-w-0 flex-1 flex-col gap-3 overflow-y-auto px-4 py-3 outline-none sm:px-5"
				>
					{children}
				</main>
			</div>

			{drawerOpen ? (
				<div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label="Menu de navegação">
					<button
						type="button"
						aria-label="Fechar menu"
						onClick={() => setDrawerOpen(false)}
						className="absolute inset-0 bg-slate-900/50"
					/>
					<div className="absolute inset-y-0 left-0 flex w-[min(18rem,88vw)] flex-col bg-white shadow-2xl">
						<div className="flex items-center justify-between px-4 py-4">
							<BrandMark />
							<button
								type="button"
								onClick={() => setDrawerOpen(false)}
								aria-label="Fechar menu"
								className="rounded-lg p-2 text-slate-600 hover:bg-surface-muted"
							>
								<X className="h-5 w-5" aria-hidden="true" />
							</button>
						</div>
						<nav aria-label="Navegação principal (móvel)" className="flex-1 overflow-y-auto px-3 py-1">
							<NavList items={navItems} pathname={pathname} onNavigate={() => setDrawerOpen(false)} />
						</nav>
						{userCard}
					</div>
				</div>
			) : null}
		</div>
	);
}
