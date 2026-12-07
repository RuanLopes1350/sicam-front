import type { HTMLAttributes } from 'react';
import { cn } from '@/lib/utils/cn';

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
	return (
		<div
			className={cn(
				'min-w-0 rounded-xl border border-surface-border bg-white text-slate-900 shadow-sm',
				className,
			)}
			{...props}
		/>
	);
}

export function CardHeader({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
	return (
		<div
			className={cn('flex flex-col space-y-1 rounded-t-xl border-b border-surface-border bg-surface-subtle/70 px-4 py-3 sm:px-5 sm:py-3.5', className)}
			{...props}
		/>
	);
}

export function CardTitle({ className, ...props }: HTMLAttributes<HTMLHeadingElement>) {
	return (
		<h3
			className={cn('text-sm font-bold leading-snug tracking-tight text-brand-900', className)}
			{...props}
		/>
	);
}

export function CardDescription({
	className,
	...props
}: HTMLAttributes<HTMLParagraphElement>) {
	return <p className={cn('text-xs leading-relaxed text-slate-600', className)} {...props} />;
}

export function CardContent({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
	return <div className={cn('px-4 py-4 sm:px-5', className)} {...props} />;
}
