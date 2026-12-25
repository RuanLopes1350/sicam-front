'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Card, CardContent } from '@/components/ui/Card';
import { formatAreaHa } from '@/lib/utils/formatters';
import type { AssessmentOverview, ContourComparisonResponse, CreateAssessmentBody } from '@/types/api';

export type ContourSide = 'a' | 'b' | 'both';
type ContourAnswer = NonNullable<AssessmentOverview['answers']['contour']>;

export const SIDE_COLORS = { a: '#22d3ee', b: '#e879f9' } as const;

const DIFFERENT_ANSWERS: Array<[ContourAnswer, string]> = [
	['a', 'A está melhor'],
	['b', 'B está melhor'],
	['both', 'Os dois servem'],
	['neither', 'Nenhum serve'],
	['unsure', 'Não dá para ver'],
];
const IDENTICAL_ANSWERS: Array<[ContourAnswer, string]> = [
	['both', 'O contorno está certo'],
	['neither', 'O contorno está errado'],
	['unsure', 'Não dá para ver'],
];

const cutoffText = (cutoff: number) => cutoff.toFixed(2).replace('.', ',');

export interface ContourChoiceCardProps {
	// undefined enquanto calcula; null quando o cálculo falhou
	data: ContourComparisonResponse | null | undefined;
	answer: AssessmentOverview['answers']['contour'];
	visible: ContourSide;
	canAnswer: boolean;
	isSaving: boolean;
	onShow: (side: ContourSide) => void;
	onRetry: () => void;
	onAnswer: (body: CreateAssessmentBody) => void;
}

// Pergunta 1: dois contornos sem dizer qual é qual. Os números só aparecem depois da resposta.
export function ContourChoiceCard(props: ContourChoiceCardProps) {
	const [note, setNote] = useState('');
	const comparison = props.data?.comparison;

	return (
		<Card>
			<CardContent className="space-y-3 p-4">
				<h2 className="text-sm font-bold text-slate-900">1. Qual contorno acompanha melhor a área derrubada?</h2>

				{props.data === undefined ? (
					<p className="text-xs text-slate-600" aria-live="polite">
						Calculando os dois contornos. Na primeira vez pode levar um minuto.
					</p>
				) : null}
				{props.data === null ? (
					<div className="space-y-2">
						<p role="alert" className="text-xs font-semibold text-red-700">
							Não foi possível calcular os contornos agora.
						</p>
						<Button size="sm" variant="outline" onClick={props.onRetry}>
							Tentar de novo
						</Button>
					</div>
				) : null}
				{props.data?.unavailableReason ? <p className="text-xs text-slate-600">{props.data.unavailableReason}</p> : null}

				{comparison ? (
					<>
						<div className="flex flex-wrap items-center gap-1.5">
							{(
								[
									['a', 'Só A (azul)'],
									['b', 'Só B (rosa)'],
									['both', 'A e B'],
								] as Array<[ContourSide, string]>
							).map(([side, label]) => (
								<Button
									key={side}
									size="sm"
									variant={props.visible === side ? 'secondary' : 'outline'}
									aria-pressed={props.visible === side}
									onClick={() => props.onShow(side)}
								>
									{label}
								</Button>
							))}
						</div>

						{comparison.identical ? (
							<p className="text-xs text-slate-600">Os dois cortes marcaram exatamente a mesma área.</p>
						) : null}

						<div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Sua resposta">
							{(comparison.identical ? IDENTICAL_ANSWERS : DIFFERENT_ANSWERS).map(([value, label]) => (
								<Button
									key={value}
									size="sm"
									variant={props.answer === value ? 'primary' : 'outline'}
									aria-pressed={props.answer === value}
									disabled={!props.canAnswer || props.isSaving}
									onClick={() => props.onAnswer({ kind: 'contour', answer: value, note })}
								>
									{label}
								</Button>
							))}
						</div>

						<label className="block text-xs text-slate-600">
							Observação para quem ajusta o sistema (sem nomes de pessoas), enviada junto com a resposta
							<textarea
								value={note}
								maxLength={500}
								rows={2}
								disabled={!props.canAnswer}
								onChange={(event) => setNote(event.target.value)}
								className="mt-1 w-full rounded-lg border border-slate-300 p-2 text-xs"
							/>
						</label>

						{comparison.a.revealed && comparison.b.revealed ? (
							<p className="text-xs font-semibold text-slate-800" aria-live="polite">
								A: corte {cutoffText(comparison.a.revealed.cutoff)}, {formatAreaHa(comparison.a.revealed.areaHa)}. B: corte{' '}
								{cutoffText(comparison.b.revealed.cutoff)}, {formatAreaHa(comparison.b.revealed.areaHa)}.
							</p>
						) : (
							<p className="text-xs text-slate-500">As áreas e os cortes aparecem depois que você responder.</p>
						)}
					</>
				) : null}
			</CardContent>
		</Card>
	);
}
