'use client';

import { useState, type ReactNode } from 'react';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { Select } from '@/components/ui/Select';
import { messageFromError } from '@/lib/api/problemDetails';
import { createSeries } from '@/lib/series/seriesService';

type Strategy = 'back_to_forest' | 'annual_history' | 'fixed_years';

const STRATEGY_HINT: Record<Strategy, string> = {
	back_to_forest: 'O sistema volta no tempo até achar mata nas áreas hoje desmatadas e inclui anos anteriores ao desmate.',
	annual_history:
		'Analisa todos os anos desde 2016: marca o que perdeu a mata, mesmo que tenha rebrotado, e informa quando. Demora mais.',
	fixed_years: 'Você escolhe os anos; cada ano consecutivo é comparado ao seguinte.',
};

export interface SeriesCreateModalProps {
	open: boolean;
	caseId: string;
	onClose: () => void;
	onCreated: (seriesId: string) => void;
}

export function SeriesCreateModal({ open, caseId, onClose, onCreated }: SeriesCreateModalProps) {
	const currentYear = new Date().getFullYear();
	const [strategy, setStrategy] = useState<Strategy>('back_to_forest');
	const [referenceYear, setReferenceYear] = useState(String(currentYear));
	const [yearsBefore, setYearsBefore] = useState('2');
	const [yearsText, setYearsText] = useState('');
	// As duas começam desmarcadas: cada uma baixa uma cena Landsat a mais
	const [useAnchor2008, setUseAnchor2008] = useState(false);
	const [useAnchor1998, setUseAnchor1998] = useState(false);
	const [preset, setPreset] = useState<'TECHNICAL_STANDARD' | 'CONSERVATIVE'>('TECHNICAL_STANDARD');
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);

	function chosenAnchorYears(): number[] {
		const years: number[] = [];
		if (useAnchor1998) years.push(1998);
		if (useAnchor2008) years.push(2008);
		return years;
	}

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
					anchorYears: chosenAnchorYears(),
				};
			} else if (strategy === 'annual_history') {
				body = { strategy, presetName: preset, referenceYear: Number(referenceYear), anchorYears: chosenAnchorYears() };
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
			setError(messageFromError(err, 'Não foi possível criar a série.'));
		} finally {
			setBusy(false);
		}
	}

	return (
		<Modal
			open={open}
			onClose={onClose}
			disableClose={busy}
			title="Nova linha do tempo"
			description="Uma cena por ano na estação seca, comparadas em sequência sobre a mesma AOI."
			footer={
				<>
					<Button variant="ghost" onClick={onClose} disabled={busy}>
						Cancelar
					</Button>
					<Button onClick={() => void submit()} isLoading={busy}>
						Iniciar linha do tempo
					</Button>
				</>
			}
		>
			<div className="space-y-4">
				<Select
					label="Estratégia"
					value={strategy}
					onChange={(e) => setStrategy(e.target.value as typeof strategy)}
					hint={STRATEGY_HINT[strategy]}
				>
					<option value="back_to_forest">Automática: voltar até achar mata</option>
					<option value="annual_history">História anual desde 2016</option>
					<option value="fixed_years">Anos definidos manualmente</option>
				</Select>

				{strategy === 'fixed_years' ? (
					<Input
						label="Anos"
						placeholder="2020, 2021, 2022, 2023"
						value={yearsText}
						onChange={(e) => setYearsText(e.target.value)}
					/>
				) : (
					<div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
						<Input
							label="Ano de referência"
							type="number"
							min={2016}
							max={currentYear}
							value={referenceYear}
							onChange={(e) => setReferenceYear(e.target.value)}
						/>
						{strategy === 'back_to_forest' ? (
							<Input
								label="Anos de mata antes do desmate"
								type="number"
								min={1}
								max={5}
								value={yearsBefore}
								onChange={(e) => setYearsBefore(e.target.value)}
								hint="Conta o ano com mata. 2 = ele e o anterior."
							/>
						) : null}
					</div>
				)}

				{strategy !== 'fixed_years' ? (
					<div className="space-y-2">
						<AnchorOption checked={useAnchor2008} onChange={setUseAnchor2008} title="Âncora legal 2008 (Landsat).">
							Usa a cena Landsat mais próxima de 22/07/2008 para separar o que já estava sem mata no marco legal do que foi
							desmatado depois.
						</AnchorOption>
						<AnchorOption checked={useAnchor1998} onChange={setUseAnchor1998} title="Referência histórica 1998 (Landsat).">
							Acrescenta a imagem de 1998 ao quadro temporal. Não altera o cálculo de áreas.
						</AnchorOption>
					</div>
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

function AnchorOption({
	checked,
	onChange,
	title,
	children,
}: {
	checked: boolean;
	onChange: (checked: boolean) => void;
	title: string;
	children: ReactNode;
}) {
	return (
		<label className="flex items-start gap-2 text-xs text-slate-700">
			<input type="checkbox" className="mt-0.5 h-4 w-4" checked={checked} onChange={(e) => onChange(e.target.checked)} />
			<span>
				<strong>{title}</strong> {children}
			</span>
		</label>
	);
}
