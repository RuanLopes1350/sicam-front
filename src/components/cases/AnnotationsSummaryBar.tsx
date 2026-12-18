'use client';

import { Pencil, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { AnnotationsDraft } from '@/lib/geo/annotationsMapLayers';
import { formatAreaHa } from '@/lib/utils/formatters';

export interface AnnotationsSummaryBarProps {
	draft: AnnotationsDraft;
	// Área do dano já calculada pelo servidor (null quando nada foi salvo)
	savedDamageAreaHa: number | null;
	// Há marcações ainda não salvas
	isDirty: boolean;
	isSaving: boolean;
	canEdit: boolean;
	onEditRing: (index: number) => void;
	onRemoveRing: (index: number) => void;
	onRemoveReferencePoint: () => void;
	onDiscard: () => void;
	onSave: () => void;
}

// Texto da área do dano: só o servidor calcula, então com alteração pendente mostramos um aviso
function damageAreaText(isDirty: boolean, savedDamageAreaHa: number | null): string {
	if (isDirty) return 'calculada ao salvar';
	if (savedDamageAreaHa === null) return 'não marcada';
	return formatAreaHa(savedDamageAreaHa, 4);
}

// Lista de polígonos e ponto de referência marcados, com os botões de ajustar, remover, descartar e salvar
export function AnnotationsSummaryBar({
	draft,
	savedDamageAreaHa,
	isDirty,
	isSaving,
	canEdit,
	onEditRing,
	onRemoveRing,
	onRemoveReferencePoint,
	onDiscard,
	onSave,
}: AnnotationsSummaryBarProps) {
	return (
		<div className="flex flex-wrap items-center justify-between gap-3 text-xs">
			<ul className="flex flex-wrap items-center gap-2">
				<li className="font-semibold text-slate-700">
					Área do dano:{' '}
					<span className="font-mono text-slate-900">{damageAreaText(isDirty, savedDamageAreaHa)}</span>
				</li>

				{draft.rings.map((ring, index) => (
					<li key={JSON.stringify(ring)} className="flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1">
						Polígono {index + 1} ({ring.length - 1} vértices)
						{canEdit ? (
							<button
								type="button"
								aria-label={`Ajustar vértices do polígono ${index + 1}`}
								onClick={() => onEditRing(index)}
								className="text-brand-700"
							>
								<Pencil className="h-3.5 w-3.5" aria-hidden="true" />
							</button>
						) : null}
						{canEdit ? (
							<button
								type="button"
								aria-label={`Remover polígono ${index + 1}`}
								onClick={() => onRemoveRing(index)}
								className="text-red-700"
							>
								<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
							</button>
						) : null}
					</li>
				))}

				{draft.referencePoint ? (
					<li className="flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1">
						Referência {draft.referencePoint[1].toFixed(5)}°, {draft.referencePoint[0].toFixed(5)}°
						{canEdit ? (
							<button
								type="button"
								aria-label="Remover ponto de referência"
								onClick={onRemoveReferencePoint}
								className="text-red-700"
							>
								<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
							</button>
						) : null}
					</li>
				) : null}
			</ul>

			{canEdit && isDirty ? (
				<div className="flex items-center gap-1.5">
					<Button size="sm" variant="ghost" onClick={onDiscard} disabled={isSaving}>
						Descartar
					</Button>
					<Button size="sm" variant="primary" onClick={onSave} isLoading={isSaving}>
						<Save className="h-3.5 w-3.5" aria-hidden="true" />
						Salvar marcações
					</Button>
				</div>
			) : null}
		</div>
	);
}
