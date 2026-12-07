import { Compass } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';

export interface InstitutionalHeaderProps {
	leftSlot?: ReactNode;
	rightSlot?: ReactNode;
	/** Quando false (padrão), a marca é apenas texto estático (ex.: tela de login). */
	brandHref?: string;
	sticky?: boolean;
}

export function InstitutionalHeader({
	leftSlot,
	rightSlot,
	brandHref,
	sticky = false,
}: InstitutionalHeaderProps) {
	const brand = (
		<span className="flex min-w-0 items-center gap-3">
			<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-white/20 bg-white/10 text-white">
				<Compass className="h-5 w-5" aria-hidden="true" />
			</span>
			<span className="min-w-0 leading-tight">
				<span className="block text-base font-extrabold tracking-wide text-white">SICAM</span>
				<span className="hidden truncate text-[11px] text-sky-100/90 sm:block">
					Sistema de Carta-Imagem e Análise Multitemporal
				</span>
			</span>
		</span>
	);

	return (
		<header
			className={
				sticky
					? 'sticky top-0 z-50 border-b border-brand-800 bg-brand-900 text-white shadow-md'
					: 'border-b border-brand-800 bg-brand-900 text-white'
			}
		>
			<div aria-hidden="true" className="h-1 w-full bg-gradient-to-r from-gov-yellow via-gov-yellow to-gov-green" />
			<div className="mx-auto flex h-[calc(var(--header-h)-0.25rem)] max-w-[1600px] items-center justify-between gap-3 px-3 sm:px-6">
				<div className="flex min-w-0 items-center gap-2">
					{leftSlot}
					{brandHref ? (
						<Link href={brandHref} className="min-w-0 rounded-lg" aria-label="SICAM - página inicial">
							{brand}
						</Link>
					) : (
						brand
					)}
				</div>
				<div className="flex shrink-0 items-center gap-2 sm:gap-3">{rightSlot}</div>
			</div>
		</header>
	);
}
