'use client';

import { Input } from '@/components/ui/Input';

export interface ResponsibleValues {
	name: string;
	document: string;
	municipality: string;
}

export const EMPTY_RESPONSIBLE: ResponsibleValues = { name: '', document: '', municipality: '' };

export interface ResponsibleFieldsProps {
	values: ResponsibleValues;
	onChange: (values: ResponsibleValues) => void;
	disabled?: boolean;
}

// Campos opcionais: o que ficar vazio sai como linha em branco na carta, para preenchimento à mão.
export function ResponsibleFields({ values, onChange, disabled }: ResponsibleFieldsProps) {
	return (
		<div className="space-y-3">
			<Input
				label="Nome"
				value={values.name}
				onChange={(event) => onChange({ ...values, name: event.target.value })}
				maxLength={200}
				disabled={disabled}
				autoComplete="off"
			/>
			<Input
				label="CPF / CNPJ"
				value={values.document}
				onChange={(event) => onChange({ ...values, document: event.target.value })}
				maxLength={20}
				disabled={disabled}
				autoComplete="off"
				hint="Deixe em branco se ainda não souber."
			/>
			<Input
				label="Município do responsável"
				value={values.municipality}
				onChange={(event) => onChange({ ...values, municipality: event.target.value })}
				maxLength={100}
				disabled={disabled}
				autoComplete="off"
			/>
		</div>
	);
}
