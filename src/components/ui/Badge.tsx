import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils/cn';

const BADGE_VARIANTS = {
	neutral: 'border-slate-300 bg-slate-100 text-slate-800',
	info: 'border-brand-100 bg-brand-50 text-brand-700',
	success: 'border-emerald-300 bg-emerald-50 text-emerald-800',
	warning: 'border-amber-300 bg-amber-50 text-amber-900',
	danger: 'border-red-300 bg-red-50 text-red-800',
	frozen: 'border-indigo-300 bg-indigo-50 text-indigo-800 font-semibold',
} as const;

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement> {
	variant?: keyof typeof BADGE_VARIANTS;
}

export function Badge({
	variant = 'neutral',
	className,
	...props
}: BadgeProps) {
	return (
		<span
			className={cn(
				'inline-flex items-center gap-1 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold',
				BADGE_VARIANTS[variant],
				className,
			)}
			{...props}
		/>
	);
}
