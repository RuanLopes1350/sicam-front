'use client';

import { useState } from 'react';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { isApiProblemError } from '@/lib/api/problemDetails';
import { createSeries } from '@/lib/series/seriesService';

export interface SeriesCreateModalProps {
	open: boolean;
	caseId: string;
	onClose: () => void;
	onCreated: (seriesId: string) => void;
}

export function SeriesCreateModal({ open, caseId, onClose, onCreated }: SeriesCreateModalProps) {
	const currentYear = new Date().getFullYear();
	const [strategy, setStrategy] = useState<'back_to_forest' | 'fixed_years'>('back_to_forest');
	const [referenceYear, setReferenceYear] = useState(String(currentYear));
	const [yearsBefore, setYearsBefore] = useState('2');
	const [yearsText, setYearsText] = useState('');
	const [useAnchor, setUseAnchor] = useState(false);
	const [preset, setPreset] = useState<'TECHNICAL_STANDARD' | 'CONSERVATIVE'>('TECHNICAL_STANDARD');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function submit() {
		setError(null);
		setBusy(true);
		try {
			let body: Parameters<typeof createSeries>[1];
			if (strategy === 'back_to_forest') {
				body = {
					strategy,
					presetName: preset,
					referenceYear: Number(referenceYear),
					yearsBeforeClearing: Number(yearsBefore),
					...(useAnchor ? { anchorYear: 2008 } : {}),
				};
			} else {
				const years = yearsText
					.split(/[\s,;]+/)
					.filter(Boolean)
					.map(Number);
				if (years.length < 2 || years.some((y) => !Number.isInteger(y))) {
					setError('Informe ao menos dois anos válidos, separados por vírgula.');
					setBusy(false);
					return;
				}
				body = { strategy, presetName: preset, years, comparisonMode: 'consecutive' };
			}
			const created = await createSeries(caseId, body);
			onCreated(created.seriesId);
		} catch (err) {
			setError(isApiProblemError(err) ? err.detail || err.title : 'Não foi possível criar a série.');
		} finally {
			setBusy(false);
		}
	}

	return (
		<Modal
			open={open}
			onClose={onClose}
			disableClose={busy}
			title="Nova série multitemporal"
			description="Uma cena por ano na estação seca, comparadas em sequência sobre a mesma AOI."
			footer={
				<>
					<Button variant="ghost" onClick={onClose} disabled={busy}>
						Cancelar
					</Button>
					<Button onClick={() => void submit()} isLoading={busy}>
						Iniciar série
					</Button>
				</>
			}
		>
			<div className="space-y-4">
				<Select
					label="Estratégia"
					value={strategy}
					onChange={(e) => setStrategy(e.target.value as typeof strategy)}
					hint={
						strategy === 'back_to_forest'
							? 'O sistema volta no tempo até achar mata nas áreas hoje desmatadas e inclui anos anteriores ao desmate.'
							: 'Você escolhe os anos; cada ano consecutivo é comparado ao seguinte.'
					}
				>
					<option value="back_to_forest">Automática: voltar até achar mata</option>
					<option value="fixed_years">Anos definidos manualmente</option>
				</Select>

				{strategy === 'back_to_forest' ? (
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						<Input
							label="Ano de referência"
							type="number"
							min={2016}
							max={currentYear}
							value={referenceYear}
							onChange={(e) => setReferenceYear(e.target.value)}
						/>
						<Input
							label="Anos de mata antes do desmate"
							type="number"
							min={1}
							max={5}
							value={yearsBefore}
							onChange={(e) => setYearsBefore(e.target.value)}
							hint="Conta o ano com mata. 2 = ele e o anterior."
						/>
					</div>
				) : (
					<Input
						label="Anos"
						placeholder="2020, 2021, 2022, 2023"
						value={yearsText}
						onChange={(e) => setYearsText(e.target.value)}
					/>
				)}

				{strategy === 'back_to_forest' ? (
					<label className="flex items-start gap-2 text-xs text-slate-700">
						<input
							type="checkbox"
							className="mt-0.5 h-4 w-4"
							checked={useAnchor}
							onChange={(e) => setUseAnchor(e.target.checked)}
						/>
						<span>
							<strong>Âncora legal 2008 (Landsat).</strong> Usa a cena Landsat mais próxima de 22/07/2008 para separar o que já
							estava sem mata no marco legal do que foi desmatado depois.
						</span>
					</label>
				) : null}

				<Select
					label="Preset espectral"
					value={preset}
					onChange={(e) => setPreset(e.target.value as typeof preset)}
				>
					<option value="TECHNICAL_STANDARD">Padrão técnico</option>
					<option value="CONSERVATIVE">Conservador</option>
				</Select>

				{error ? <AlertBanner variant="error" message={error} /> : null}
			</div>
		</Modal>
	);
}
