'use client';

import { type FormEvent, useState } from 'react';
import { EMPTY_RESPONSIBLE, ResponsibleFields } from '@/components/cases/ResponsibleFields';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Input } from '@/components/ui/Input';
import type { AoiEvaluationResult } from '@/lib/geo/aoiGeometry';
import type { AoiPolygonGeoJson, CreateCaseBody } from '@/types/api';

// O botão de enviar fica fora do formulário (no rodapé do painel) e aponta para ele por este id
export const CREATE_CASE_FORM_ID = 'create-case-form';

export interface CreateCaseFormProps {
	aoi: AoiPolygonGeoJson | null;
	evaluation: AoiEvaluationResult;
	isSubmitting: boolean;
	onSubmitCase: (payload: CreateCaseBody) => void;
	// Chamado quando o envio é barrado por dado faltando, para a tela levar quem preenche até o aviso
	onInvalid?: () => void;
}

export function CreateCaseForm({
	aoi,
	evaluation,
	isSubmitting,
	onSubmitCase,
	onInvalid,
}: CreateCaseFormProps) {
	const [title, setTitle] = useState('');
	const [externalRef, setExternalRef] = useState('');
	const [description, setDescription] = useState('');
	const [responsible, setResponsible] = useState(EMPTY_RESPONSIBLE);
	const [localError, setLocalError] = useState<string | null>(null);

	function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		setLocalError(null);

		const cleanTitle = title.trim();
		if (cleanTitle.length < 3) {
			setLocalError('Informe um título com no mínimo 3 caracteres.');
			onInvalid?.();
			return;
		}
		if (!aoi || !evaluation.isValid) {
			setLocalError(
				evaluation.issues[0] ??
					'Delimite uma área de interesse válida no mapa antes de criar o caso.',
			);
			onInvalid?.();
			return;
		}

		onSubmitCase({
			title: cleanTitle,
			externalRef: externalRef.trim() ? externalRef.trim() : null,
			description: description.trim() ? description.trim() : null,
			aoiGeoJson: aoi,
			responsibleName: responsible.name.trim() || null,
			responsibleDocument: responsible.document.trim() || null,
			responsibleMunicipality: responsible.municipality.trim() || null,
		});
	}

	return (
		<form id={CREATE_CASE_FORM_ID} onSubmit={handleSubmit} className="space-y-3" noValidate>
			{localError ? <AlertBanner variant="error" title="Falta preencher" message={localError} /> : null}

			<Input
				label="Título"
				placeholder="Ex.: Gleba Rio Jamari, setor norte"
				value={title}
				onChange={(event) => setTitle(event.target.value)}
				maxLength={200}
				disabled={isSubmitting}
				required
			/>

			<Input
				label="Referência externa"
				placeholder="Opcional (ex.: número do processo)"
				value={externalRef}
				onChange={(event) => setExternalRef(event.target.value)}
				maxLength={100}
				disabled={isSubmitting}
			/>

			<div className="space-y-1.5">
				<label htmlFor="create-case-description" className="block text-xs font-semibold tracking-wide text-slate-700">
					Observações
				</label>
				<textarea
					id="create-case-description"
					rows={3}
					maxLength={2000}
					placeholder="Contexto, denúncia associada ou finalidade da análise."
					value={description}
					onChange={(event) => setDescription(event.target.value)}
					disabled={isSubmitting}
					className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 disabled:bg-slate-50"
				/>
			</div>

			<details className="rounded-lg border border-surface-border px-3 py-2">
				<summary className="cursor-pointer text-sm font-medium text-slate-700">Responsável (opcional)</summary>
				<div className="pt-3">
					<ResponsibleFields values={responsible} onChange={setResponsible} disabled={isSubmitting} />
				</div>
			</details>
		</form>
	);
}
