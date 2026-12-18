'use client';

import { BASEMAP_LABELS, type BasemapVariant } from '@/lib/geo/mapStyles';
import { cn } from '@/lib/utils/cn';

// Botões para trocar o mapa-base (satélite, ruas e assim por diante). Usado em todos os mapas do sistema.
export function BasemapSwitcher({
	basemap,
	onChange,
}: {
	basemap: BasemapVariant;
	onChange: (variant: BasemapVariant) => void;
}) {
	return (
		<div className="flex flex-wrap items-center gap-1.5">
			{(Object.keys(BASEMAP_LABELS) as BasemapVariant[]).map((variant) => (
				<button
					key={variant}
					type="button"
					onClick={() => onChange(variant)}
					className={cn(
						'rounded-md border px-2.5 py-1 text-[11px] font-medium transition-colors',
						basemap === variant
							? 'border-brand-600 bg-brand-600 text-white'
							: 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100',
					)}
				>
					{BASEMAP_LABELS[variant]}
				</button>
			))}
		</div>
	);
}
