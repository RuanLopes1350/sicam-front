'use client';

import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { formatAreaHa } from '@/lib/utils/formatters';
import type { AssessmentOverview, CreateAssessmentBody } from '@/types/api';

type PartialAnswer = AssessmentOverview['answers']['partialChanges'][string];

const OPTIONS: Array<[PartialAnswer, string]> = [
	['selective_logging', 'Corte seletivo'],
	['fire', 'Fogo'],
	['clearing_residue', 'Resto ou borda de derrubada'],
	['no_change', 'Nada mudou'],
	['unsure', 'Não dá para dizer'],
];

export interface PartialChangesCardProps {
	changes: AssessmentOverview['partialChanges'];
	answers: AssessmentOverview['answers']['partialChanges'];
	focused: string | null;
	canAnswer: boolean;
	isSaving: boolean;
	onFocus: (featureId: string) => void;
	onAnswer: (body: CreateAssessmentBody) => void;
}

// Pergunta 2: o que é cada área que o sistema marcou como alteração parcial
export function PartialChangesCard(props: PartialChangesCardProps) {
	return (
		<Card>
			<CardContent className="space-y-2 p-4">
				<h2 className="text-sm font-bold text-slate-900">2. Alteração parcial (a verificar): o que é cada área?</h2>
				{props.changes.length === 0 ? (
					<p className="text-xs text-slate-600">Esta análise não tem áreas de alteração parcial.</p>
				) : null}
				<ul className="max-h-64 space-y-2 overflow-y-auto">
					{props.changes.map((change, index) => (
						<li key={change.featureId} className="flex flex-wrap items-center gap-2 text-xs">
							<Button
								size="sm"
								variant={props.focused === change.featureId ? 'secondary' : 'outline'}
								aria-pressed={props.focused === change.featureId}
								onClick={() => props.onFocus(change.featureId)}
							>
								Ver área {index + 1}
							</Button>
							<span className="font-mono text-slate-700">{formatAreaHa(change.areaHa)}</span>
							<select
								aria-label={`O que é a área ${index + 1}`}
								value={props.answers[change.featureId] ?? ''}
								disabled={!props.canAnswer || props.isSaving}
								onChange={(event) =>
									props.onAnswer({
										kind: 'partial_change',
										featureId: change.featureId,
										answer: event.target.value as PartialAnswer,
									})
								}
								className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white p-1.5"
							>
								<option value="" disabled>
									Escolha
								</option>
								{OPTIONS.map(([value, label]) => (
									<option key={value} value={value}>
										{label}
									</option>
								))}
							</select>
						</li>
					))}
				</ul>
			</CardContent>
		</Card>
	);
}
