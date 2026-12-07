import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/utils/cn';
import { Spinner } from './Spinner';

const BUTTON_VARIANTS = {
	primary:
		'bg-brand-600 text-white hover:bg-brand-700 active:bg-brand-800 shadow-sm',
	secondary:
		'bg-brand-900 text-white hover:bg-brand-800 shadow-sm',
	outline:
		'border border-brand-600 bg-white text-brand-700 hover:bg-brand-50',
	ghost:
		'bg-transparent text-brand-700 hover:bg-brand-50',
	danger:
		'bg-red-700 text-white hover:bg-red-800 shadow-sm',
} as const;

const BUTTON_SIZES = {
	sm: 'min-h-9 px-3 text-xs gap-1.5 sm:min-h-8',
	md: 'min-h-11 px-4 text-sm gap-2 sm:min-h-10',
	lg: 'min-h-12 px-6 text-sm gap-2 sm:min-h-11',
} as const;

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
	variant?: keyof typeof BUTTON_VARIANTS;
	size?: keyof typeof BUTTON_SIZES;
	isLoading?: boolean;
}

export function Button({
	variant = 'primary',
	size = 'md',
	isLoading = false,
	disabled,
	type = 'button',
	className,
	children,
	...props
}: ButtonProps) {
	return (
		<button
			type={type}
			disabled={disabled || isLoading}
			aria-busy={isLoading || undefined}
			className={cn(
				'inline-flex items-center justify-center rounded-lg text-center font-semibold leading-tight transition-colors disabled:pointer-events-none disabled:opacity-50',
				BUTTON_VARIANTS[variant],
				BUTTON_SIZES[size],
				className,
			)}
			{...props}
		>
			{isLoading ? <Spinner size="sm" /> : null}
			{children}
		</button>
	);
}
