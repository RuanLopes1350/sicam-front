'use client';

import { BASEMAP_LABELS, type BasemapVariant } from '@/lib/geo/mapStyles';
import { cn } from '@/lib/utils/cn';

// Grupo de botões para trocar o mapa-base (satélite, mapa de ruas, grade). Usado em todos os mapas do sistema.
export function BasemapSwitcher({
	basemap,
	onChange,
}: {
	basemap: BasemapVariant;
	onChange: (variant: BasemapVariant) => void;
}) {
	return (
		<div className="inline-flex overflow-hidden rounded-lg border border-surface-border bg-white shadow-sm">
			{(Object.keys(BASEMAP_LABELS) as BasemapVariant[]).map((variant) => (
				<button
					key={variant}
					type="button"
					onClick={() => onChange(variant)}
					aria-pressed={basemap === variant}
					className={cn(
						'px-3 py-1.5 text-xs font-medium transition-colors',
						basemap === variant ? 'bg-brand-600 text-white' : 'text-slate-600 hover:bg-surface-muted',
					)}
				>
					{BASEMAP_LABELS[variant]}
				</button>
			))}
		</div>
	);
}
