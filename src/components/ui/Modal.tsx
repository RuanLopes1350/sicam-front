'use client';

import { X } from 'lucide-react';
import { type ReactNode, useEffect, useId } from 'react';
import { cn } from '@/lib/utils/cn';

export interface ModalProps {
	open: boolean;
	onClose: () => void;
	title: string;
	description?: string;
	children: ReactNode;
	footer?: ReactNode;
	maxWidthClassName?: string;
	disableClose?: boolean;
}

export function Modal({
	open,
	onClose,
	title,
	description,
	children,
	footer,
	maxWidthClassName = 'max-w-lg',
	disableClose = false,
}: ModalProps) {
	const titleId = useId();
	const descriptionId = useId();

	useEffect(() => {
		if (!open || disableClose) {
			return;
		}
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') {
				onClose();
			}
		};
		window.addEventListener('keydown', handleKeyDown);
		return () => {
			window.removeEventListener('keydown', handleKeyDown);
		};
	}, [open, disableClose, onClose]);

	if (!open) {
		return null;
	}

	return (
		<div
			className="fixed inset-0 z-[70] flex items-end justify-center bg-brand-900/70 p-0 sm:items-center sm:p-4"
			onClick={(event) => {
				if (event.target === event.currentTarget && !disableClose) {
					onClose();
				}
			}}
		>
			<div
				role="dialog"
				aria-modal="true"
				aria-labelledby={titleId}
				aria-describedby={description ? descriptionId : undefined}
				className={cn(
					'flex max-h-[92dvh] w-full flex-col overflow-hidden rounded-b-none rounded-t-xl border border-surface-border bg-white shadow-2xl sm:max-h-[90dvh] sm:rounded-xl',
					maxWidthClassName,
				)}
			>
				<div className="flex items-start justify-between gap-4 border-b border-surface-border bg-surface-subtle/70 px-4 py-3 sm:px-5 sm:py-4">
					<div className="space-y-1">
						<h2 id={titleId} className="text-base font-bold text-brand-900">
							{title}
						</h2>
						{description ? (
							<p id={descriptionId} className="text-xs text-slate-500">
								{description}
							</p>
						) : null}
					</div>
					<button
						type="button"
						disabled={disableClose}
						onClick={onClose}
						aria-label="Fechar janela"
						className="shrink-0 rounded-lg p-2 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 disabled:pointer-events-none disabled:opacity-40"
					>
						<X className="h-4 w-4" aria-hidden="true" />
					</button>
				</div>

				<div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">{children}</div>

				{footer ? (
					<div className="flex flex-wrap items-center justify-end gap-2 border-t border-surface-border bg-surface-subtle px-4 py-3 sm:px-5">
						{footer}
					</div>
				) : null}
			</div>
		</div>
	);
}
