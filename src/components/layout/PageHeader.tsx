import type { ReactNode } from 'react';

export interface PageHeaderProps {
	title: string;
	description?: ReactNode;
	eyebrow?: ReactNode;
	meta?: ReactNode;
	actions?: ReactNode;
}

// Cabeçalho padrão de página: título em destaque, descrição e ações alinhadas; empilha no celular.
export function PageHeader({ title, description, eyebrow, meta, actions }: PageHeaderProps) {
	return (
		<div className="mb-5 flex flex-col gap-3 border-b border-surface-border pb-4 sm:flex-row sm:items-start sm:justify-between">
			<div className="min-w-0 space-y-1.5">
				{eyebrow ? <div className="flex flex-wrap items-center gap-2">{eyebrow}</div> : null}
				<h1 className="text-xl font-extrabold leading-tight tracking-tight text-brand-900 sm:text-2xl">{title}</h1>
				{description ? <p className="max-w-3xl text-sm leading-relaxed text-slate-600">{description}</p> : null}
				{meta ? <div className="flex flex-wrap items-center gap-2 pt-0.5">{meta}</div> : null}
			</div>
			{actions ? <div className="flex flex-wrap items-center gap-2 sm:justify-end">{actions}</div> : null}
		</div>
	);
}
