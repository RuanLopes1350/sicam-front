'use client';

import { useEffect, useState } from 'react';
import { Spinner } from '@/components/ui/Spinner';

// Aviso "análise em andamento" com cronômetro, para o analista saber que a página não travou
export function SeriesWorkingIndicator() {
	const [seconds, setSeconds] = useState(0);
	useEffect(() => {
		const timer = setInterval(() => setSeconds((v) => v + 1), 1000);
		return () => clearInterval(timer);
	}, []);
	const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
	const ss = String(seconds % 60).padStart(2, '0');
	return (
		<div role="status" aria-live="polite" className="rounded-lg border border-brand-200 bg-brand-50 p-3">
			<div className="flex items-center gap-2.5 text-sm font-semibold text-brand-900">
				<Spinner size="md" className="text-brand-600" label="Análise em andamento" />
				<span>Análise em andamento. Pode levar alguns minutos.</span>
				<span className="ml-auto font-mono text-xs font-medium text-brand-700">{mm}:{ss}</span>
			</div>
			<div className="relative mt-2.5 h-1.5 w-full overflow-hidden rounded bg-brand-100">
				<div className="sicam-indeterminate absolute inset-y-0 w-1/3 rounded bg-brand-600" />
			</div>
			<p className="mt-2 text-[11px] text-brand-800">
				O sistema está buscando as imagens de satélite e comparando os anos. Você pode deixar esta página aberta; ela se
				atualiza sozinha.
			</p>
		</div>
	);
}
