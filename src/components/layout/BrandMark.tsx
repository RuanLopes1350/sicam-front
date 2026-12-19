import { Satellite } from 'lucide-react';
import Link from 'next/link';

export interface BrandMarkProps {
	// Com endereço, a marca vira link para a página inicial; sem ele é só texto (ex.: tela de login)
	href?: string;
}

// Marca do sistema: ícone e nome, sem slogan
export function BrandMark({ href }: BrandMarkProps) {
	const mark = (
		<span className="flex items-center gap-2.5">
			<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-600 text-white">
				<Satellite className="h-5 w-5" aria-hidden="true" />
			</span>
			<span className="text-base font-bold tracking-tight text-slate-900">SICAM</span>
		</span>
	);
	return href ? (
		<Link href={href} aria-label="SICAM - página inicial" className="rounded-lg">
			{mark}
		</Link>
	) : (
		mark
	);
}
