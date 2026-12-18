'use client';

import { useState } from 'react';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/Button';
import { messageFromError } from '@/lib/api/problemDetails';
import { listMainImageOptions } from '@/lib/series/seriesService';
import type { MainImageOption } from '@/types/api';

export interface MainImagePickerProps {
	seriesId: string;
	// 'auto', 'sentinel' ou o identificador de uma cena CBERS
	value: string;
	onChange: (value: string) => void;
}

function toBrazilianDate(isoDate: string): string {
	return isoDate.split('-').reverse().join('/');
}

// Escolha do fundo do mapa principal. O catálogo do CBERS não informa nuvens,
// então o analista confere nas miniaturas do próprio lote antes de escolher.
export function MainImagePicker({ seriesId, value, onChange }: MainImagePickerProps) {
	const [options, setOptions] = useState<MainImageOption[] | null>(null);
	const [isLoading, setIsLoading] = useState(false);
	const [error, setError] = useState<string | null>(null);

	async function loadOptions() {
		setIsLoading(true);
		setError(null);
		try {
			setOptions(await listMainImageOptions(seriesId));
		} catch (err) {
			setError(messageFromError(err, 'Não foi possível carregar as imagens.'));
		} finally {
			setIsLoading(false);
		}
	}

	return (
		<fieldset className="space-y-2">
			<legend className="font-medium">Imagem do mapa principal</legend>

			<div className="flex flex-wrap items-center gap-3">
				<Choice name={seriesId} value="auto" selected={value} onChange={onChange} label="CBERS 2 m (mais próxima da data)" />
				<Choice name={seriesId} value="sentinel" selected={value} onChange={onChange} label="Sentinel-2 10 m" />
				<Button size="sm" variant="outline" onClick={() => void loadOptions()} isLoading={isLoading}>
					Ver imagens do lote
				</Button>
			</div>

			{error ? <AlertBanner variant="error" message={error} /> : null}
			{options?.length === 0 ? (
				<p className="text-slate-500">Nenhuma imagem CBERS cobre este lote no ano de referência.</p>
			) : null}

			{options && options.length > 0 ? (
				<div className="flex flex-wrap gap-3">
					{options.map((option) => (
						<label key={option.sceneId} className="w-40 cursor-pointer space-y-1 rounded-lg border border-slate-200 p-2">
							{
								// eslint-disable-next-line @next/next/no-img-element
							}
							<img
								src={option.thumbnailDataUri}
								alt={`Lote em ${toBrazilianDate(option.acquiredAt)}`}
								className="h-36 w-full object-contain"
							/>
							<span className="flex items-center gap-1.5">
								<input
									type="radio"
									name={`main-image-${seriesId}`}
									value={option.sceneId}
									checked={value === option.sceneId}
									onChange={() => onChange(option.sceneId)}
								/>
								{toBrazilianDate(option.acquiredAt)}
							</span>
							{option.coveragePct < 99 ? (
								<span className="block text-amber-700">Cobre {Math.round(option.coveragePct)}% do mapa</span>
							) : null}
						</label>
					))}
				</div>
			) : null}
		</fieldset>
	);
}

function Choice({
	name,
	value,
	selected,
	onChange,
	label,
}: {
	name: string;
	value: string;
	selected: string;
	onChange: (value: string) => void;
	label: string;
}) {
	return (
		<label className="flex items-center gap-1.5">
			<input
				type="radio"
				name={`main-image-${name}`}
				value={value}
				checked={selected === value}
				onChange={() => onChange(value)}
			/>
			{label}
		</label>
	);
}
