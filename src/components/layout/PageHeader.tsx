import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

export interface PageParent {
	label: string;
	href: string;
}

export interface PageHeaderProps {
	title: string;
	// Páginas acima desta, em ordem (ex.: Casos). Aparecem na mesma linha do título, em cinza.
	parents?: readonly PageParent[];
	// Selos ao lado do título (protocolo, status...)
	meta?: ReactNode;
	actions?: ReactNode;
}

// Cabeçalho de página em UMA linha: caminho, título, selos e ações. Fino de propósito, para sobrar tela ao conteúdo.
export function PageHeader({ title, parents = [], meta, actions }: PageHeaderProps) {
	return (
		<header className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2">
			<div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
				{parents.map((parent) => (
					<span key={parent.href} className="inline-flex items-center gap-2">
						<Link href={parent.href} className="text-sm font-medium text-slate-500 hover:text-brand-700">
							{parent.label}
						</Link>
						<ChevronRight className="h-3.5 w-3.5 text-slate-300" aria-hidden="true" />
					</span>
				))}
				<h1 className="min-w-0 truncate text-lg font-bold tracking-tight text-slate-900">{title}</h1>
				{meta}
			</div>
			{actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
		</header>
	);
}
