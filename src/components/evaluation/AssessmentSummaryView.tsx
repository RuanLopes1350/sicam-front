import { Card, CardContent } from '@/components/ui/Card';
import type { AssessmentSummary } from '@/types/api';

const percent = (value: number | null) => (value === null ? '-' : `${Math.round(value * 100)}%`);

// Uma linha por resposta possível, com quantas vezes foi escolhida
function CountTable(props: { title: string; columns: string[]; rows: Array<[string, number[]]> }) {
	return (
		<Card>
			<CardContent className="space-y-2 overflow-x-auto p-4">
				<h2 className="text-sm font-bold text-slate-900">{props.title}</h2>
				<table className="w-full text-left text-xs text-slate-700">
					<thead>
						<tr className="text-slate-500">
							<th scope="col" className="py-1 font-semibold">
								Resposta
							</th>
							{props.columns.map((column) => (
								<th key={column} scope="col" className="py-1 text-right font-semibold">
									{column}
								</th>
							))}
						</tr>
					</thead>
					<tbody>
						{props.rows.map(([label, values]) => (
							<tr key={label} className="border-t border-surface-border">
								<th scope="row" className="py-1 font-medium">
									{label}
								</th>
								{values.map((value, index) => (
									<td key={props.columns[index]} className="py-1 text-right font-mono">
										{value}
									</td>
								))}
							</tr>
						))}
					</tbody>
				</table>
			</CardContent>
		</Card>
	);
}

export function AssessmentSummaryView({ summary }: { summary: AssessmentSummary }) {
	const { contour, partialChange, reference } = summary;
	const partialRows: Array<[string, keyof AssessmentSummary['partialChange']['near']]> = [
		['Corte seletivo', 'selective_logging'],
		['Fogo', 'fire'],
		['Resto ou borda de derrubada', 'clearing_residue'],
		['Nada mudou', 'no_change'],
		['Não dá para dizer', 'unsure'],
	];

	return (
		<div className="space-y-3">
			<p className="text-sm text-slate-700">
				{summary.runs} análise(s) conferida(s) por {summary.operators} operador(es). {reference.count} área(s)
				desenhada(s).
			</p>
			<div className="grid gap-3 lg:grid-cols-2">
				<CountTable
					title="Contorno da área derrubada"
					columns={['Vezes']}
					rows={[
						['Preferiu o corte atual', [contour.current]],
						['Preferiu o corte de 0,50', [contour.candidate]],
						['Os dois servem', [contour.both]],
						['Nenhum serve', [contour.neither]],
						['Não dá para ver', [contour.unsure]],
					]}
				/>
				<CountTable
					title="Alteração parcial (a verificar)"
					columns={['Junto da derrubada', 'Longe dela']}
					rows={partialRows.map(([label, key]) => [label, [partialChange.near[key], partialChange.far[key]]])}
				/>
			</div>
			<Card>
				<CardContent className="space-y-1 p-4 text-xs text-slate-700">
					<h2 className="text-sm font-bold text-slate-900">Desenhos dos operadores contra o sistema</h2>
					<p>
						Coincidência média com o corte atual: <strong>{percent(reference.meanAgreementCurrent)}</strong>. Com o corte de
						0,50: <strong>{percent(reference.meanAgreementCandidate)}</strong>.
					</p>
					<p className="text-slate-500">
						Calculada em {reference.agreementCount} desenho(s) de área derrubada. 100% seria o mesmo contorno.
					</p>
				</CardContent>
			</Card>
		</div>
	);
}
