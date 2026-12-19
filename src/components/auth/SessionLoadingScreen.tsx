import { Spinner } from '@/components/ui/Spinner';

export interface SessionLoadingScreenProps {
	label?: string;
}

export function SessionLoadingScreen({
	label = 'Carregando...',
}: SessionLoadingScreenProps) {
	return (
		<div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 px-4 py-12 text-center">
			<Spinner size="lg" label={label} className="text-brand-600" />
			<p className="text-sm font-medium text-slate-700">{label}</p>
		</div>
	);
}
