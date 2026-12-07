'use client';

import { useEffect, useState } from 'react';
import { cn } from '@/lib/utils/cn';

export interface AnchorItem {
	id: string;
	label: string;
}

// Índice "Nesta página": barra fixa sob o cabeçalho com rolagem horizontal no celular
// e destaque da seção visível (IntersectionObserver). Cada seção deve ter o `id` e a classe `anchor-target`.
export function AnchorNav({ items, label = 'Nesta página' }: { items: readonly AnchorItem[]; label?: string }) {
	const [activeId, setActiveId] = useState<string>(items[0]?.id ?? '');

	useEffect(() => {
		const elements = items
			.map((item) => document.getElementById(item.id))
			.filter((el): el is HTMLElement => el !== null);
		if (elements.length === 0 || typeof IntersectionObserver === 'undefined') return;

		const visible = new Map<string, number>();
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					if (entry.isIntersecting) visible.set(entry.target.id, entry.boundingClientRect.top);
					else visible.delete(entry.target.id);
				}
				if (visible.size > 0) {
					const top = [...visible.entries()].sort((a, b) => a[1] - b[1])[0];
					if (top) setActiveId(top[0]);
				}
			},
			{ rootMargin: '-120px 0px -60% 0px', threshold: 0 },
		);
		elements.forEach((el) => observer.observe(el));
		return () => observer.disconnect();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [items.map((i) => i.id).join('|')]);

	return (
		<nav
			aria-label={label}
			className="sticky top-[var(--header-h)] z-40 -mx-3 mb-5 border-b border-surface-border bg-white/95 px-3 backdrop-blur sm:-mx-6 sm:px-6"
		>
			<ul className="flex gap-1 overflow-x-auto py-1.5 [scrollbar-width:thin]">
				<li className="hidden shrink-0 items-center pr-2 text-[11px] font-bold uppercase tracking-wider text-slate-500 md:flex">
					{label}
				</li>
				{items.map((item) => (
					<li key={item.id} className="shrink-0">
						<a
							href={`#${item.id}`}
							aria-current={activeId === item.id ? 'location' : undefined}
							onClick={() => setActiveId(item.id)}
							className={cn(
								'inline-flex min-h-9 items-center rounded-lg px-3 text-xs font-semibold transition-colors',
								activeId === item.id
									? 'bg-brand-600 text-white'
									: 'text-brand-700 hover:bg-brand-50',
							)}
						>
							{item.label}
						</a>
					</li>
				))}
			</ul>
		</nav>
	);
}
