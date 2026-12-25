'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import type { LonLat } from '@/lib/geo/vertexEditing';
import type { CreateAssessmentBody } from '@/types/api';

type ReferenceAnswer = Extract<CreateAssessmentBody, { kind: 'reference' }>['answer'];

const TYPES: Array<[ReferenceAnswer, string]> = [
	['deforestation', 'Área derrubada'],
	['selective_logging', 'Corte seletivo'],
	['fire', 'Fogo'],
];

export interface ReferenceCardProps {
	savedCount: number;
	// null quando não se está desenhando
	draft: LonLat[] | null;
	canAnswer: boolean;
	isSaving: boolean;
	onDraft: (draft: LonLat[] | null) => void;
	onAnswer: (body: CreateAssessmentBody) => void;
}

// Pergunta 3: o operador desenha a área certa, que vira gabarito para medir e ajustar o sistema
export function ReferenceCard(props: ReferenceCardProps) {
	const [type, setType] = useState<ReferenceAnswer>('deforestation');
	const { draft } = props;

	return (
		<Card>
			<CardContent className="space-y-2 p-4">
				<h2 className="text-sm font-bold text-slate-900">3. O sistema errou ou não viu uma área? Desenhe a certa</h2>
				<label className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
					O que você vai desenhar
					<select
						value={type}
						disabled={!props.canAnswer}
						onChange={(event) => setType(event.target.value as ReferenceAnswer)}
						className="rounded-lg border border-slate-300 bg-white p-1.5"
					>
						{TYPES.map(([value, label]) => (
							<option key={value} value={value}>
								{label}
							</option>
						))}
					</select>
				</label>

				{draft === null ? (
					<Button size="sm" variant="outline" disabled={!props.canAnswer} onClick={() => props.onDraft([])}>
						Começar desenho
					</Button>
				) : (
					<div className="space-y-2">
						<p className="text-xs text-slate-700" aria-live="polite">
							Clique no mapa em cada canto da área, na ordem. {draft.length} ponto(s), mínimo de 3.
						</p>
						<div className="flex flex-wrap gap-1.5">
							<Button size="sm" variant="outline" disabled={draft.length === 0} onClick={() => props.onDraft(draft.slice(0, -1))}>
								Desfazer ponto
							</Button>
							<Button size="sm" variant="ghost" onClick={() => props.onDraft(null)}>
								Cancelar
							</Button>
							<Button
								size="sm"
								disabled={draft.length < 3}
								isLoading={props.isSaving}
								onClick={() =>
									props.onAnswer({
										kind: 'reference',
										answer: type,
										// O anel fecha repetindo o primeiro ponto
										geometry: { type: 'Polygon', coordinates: [[...draft, draft[0]!]] },
									})
								}
							>
								Salvar desenho
							</Button>
						</div>
					</div>
				)}

				<p className="text-xs text-slate-500">{props.savedCount} desenho(s) seu(s) nesta análise.</p>
			</CardContent>
		</Card>
	);
}
