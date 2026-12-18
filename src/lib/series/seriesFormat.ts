// Formatos de número usados nas telas da série: sempre em português do Brasil, "-" quando não há valor

export function formatHa(value: number | null): string {
	return value == null ? '-' : value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
}

export function formatPct(value: number | null): string {
	return value == null ? '-' : `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
}
