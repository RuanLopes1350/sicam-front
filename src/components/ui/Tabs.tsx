'use client';

import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from 'react';
import { cn } from '@/lib/utils/cn';

export interface TabItem {
	id: string;
	label: string;
	// Número ou texto curto ao lado do nome (ex.: quantidade de itens)
	badge?: ReactNode;
	content: ReactNode;
}

export interface TabsProps {
	tabs: readonly TabItem[];
	// Controlado: quem usa guarda a aba ativa. Sem value, o componente guarda sozinho, começando em defaultValue.
	value?: string;
	defaultValue?: string;
	onChange?: (id: string) => void;
	// true: as abas fechadas continuam montadas (só escondidas). Use quando elas têm formulário que não pode perder o que foi digitado.
	keepMounted?: boolean;
	label?: string;
	className?: string;
	// Classes do painel da aba ativa (ex.: rolagem interna)
	panelClassName?: string;
}

// Abas que trocam o conteúdo no mesmo lugar, sem rolar a página.
// Setas, Home e End movem entre as abas, como em qualquer lista de abas acessível.
export function Tabs({
	tabs,
	value,
	defaultValue,
	onChange,
	keepMounted = false,
	label = 'Seções',
	className,
	panelClassName,
}: TabsProps) {
	const baseId = useId();
	const [innerValue, setInnerValue] = useState(defaultValue ?? tabs[0]?.id ?? '');
	const buttons = useRef<Record<string, HTMLButtonElement | null>>({});
	const activeId = value ?? innerValue;
	const activeTab = tabs.find((tab) => tab.id === activeId) ?? tabs[0];

	function select(id: string) {
		setInnerValue(id);
		onChange?.(id);
	}

	function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
		const lastIndex = tabs.length - 1;
		const nextIndex =
			event.key === 'ArrowRight' ? (index === lastIndex ? 0 : index + 1)
			: event.key === 'ArrowLeft' ? (index === 0 ? lastIndex : index - 1)
			: event.key === 'Home' ? 0
			: event.key === 'End' ? lastIndex
			: null;
		if (nextIndex === null) {
			return;
		}
		event.preventDefault();
		const next = tabs[nextIndex]!;
		select(next.id);
		buttons.current[next.id]?.focus();
	}

	return (
		<div className={cn('flex min-h-0 flex-col', className)}>
			<div
				role="tablist"
				aria-label={label}
				className="flex shrink-0 gap-0 overflow-x-auto sm:gap-1 overflow-y-hidden px-1 shadow-[inset_0_-1px_0_theme(colors.surface.border)]"
			>
				{tabs.map((tab, index) => {
					const isActive = tab.id === activeTab?.id;
					return (
						<button
							key={tab.id}
							ref={(element) => {
								buttons.current[tab.id] = element;
							}}
							type="button"
							role="tab"
							id={`${baseId}-tab-${tab.id}`}
							aria-selected={isActive}
							aria-controls={`${baseId}-panel-${tab.id}`}
							tabIndex={isActive ? 0 : -1}
							onClick={() => select(tab.id)}
							onKeyDown={(event) => handleKeyDown(event, index)}
							className={cn(
								'inline-flex shrink-0 items-center gap-1.5 border-b-2 px-2 py-2.5 text-[13px] font-medium transition-colors sm:px-3 sm:text-sm',
								isActive
									? 'border-brand-600 text-brand-700'
									: 'border-transparent text-slate-500 hover:text-slate-800',
							)}
						>
							{tab.label}
							{tab.badge !== undefined ? (
								<span className="rounded-full bg-surface-muted px-1.5 text-xs font-semibold text-slate-600">{tab.badge}</span>
							) : null}
						</button>
					);
				})}
			</div>

			{tabs.map((tab) => {
				const isActive = tab.id === activeTab?.id;
				if (!isActive && !keepMounted) {
					return null;
				}
				return (
					<div
						key={tab.id}
						role="tabpanel"
						id={`${baseId}-panel-${tab.id}`}
						aria-labelledby={`${baseId}-tab-${tab.id}`}
						hidden={!isActive}
						className={cn('min-h-0 flex-1', isActive ? panelClassName : undefined)}
					>
						{tab.content}
					</div>
				);
			})}
		</div>
	);
}
