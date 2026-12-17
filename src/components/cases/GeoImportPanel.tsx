'use client';

import { Upload } from 'lucide-react';
import { type ChangeEvent, useMemo, useRef, useState } from 'react';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/Button';
import { parseCoordinateInput } from '@/lib/geo/coordinateParser';
import {
	candidateProblem,
	type GeoReadResult,
	type LonLatRing,
	MAX_GEO_FILE_BYTES,
	ringContainsPoint,
} from '@/lib/geo/geoCandidates';

const MAX_LISTED = 100;
const loadReader = () => import('@/lib/geo/geoFile');

export interface GeoImportPanelProps {
	/** `single` escolhe um polígono (AOI); `multiple` permite vários (dano) */
	mode: 'single' | 'multiple';
	confirmLabel: string;
	onConfirm: (rings: LonLatRing[]) => void;
}

/** Lê um arquivo ou texto geográfico e deixa o analista escolher o(s) polígono(s). */
export function GeoImportPanel({ mode, confirmLabel, onConfirm }: GeoImportPanelProps) {
	const [text, setText] = useState('');
	const [result, setResult] = useState<GeoReadResult | null>(null);
	const [selected, setSelected] = useState<number[]>([]);
	const [filter, setFilter] = useState('');
	const [errorMsg, setErrorMsg] = useState<string | null>(null);
	const [isReading, setIsReading] = useState(false);
	const fileInputRef = useRef<HTMLInputElement | null>(null);

	function show(next: GeoReadResult) {
		setResult(next);
		setFilter('');
		// Com um único polígono utilizável não há o que escolher
		const only = next.candidates.length === 1 && !candidateProblem(next.candidates[0]!);
		setSelected(only ? [0] : []);
	}

	function fail(err: unknown) {
		setResult(null);
		setSelected([]);
		setErrorMsg(err instanceof Error ? err.message : 'Não foi possível ler o conteúdo.');
	}

	async function handleFile(event: ChangeEvent<HTMLInputElement>) {
		const input = event.target;
		const file = input.files?.[0];
		if (!file) return;
		setErrorMsg(null);
		setIsReading(true);
		try {
			if (file.size > MAX_GEO_FILE_BYTES) throw new Error('O arquivo excede o limite de 100 MB.');
			const { readGeoFile } = await loadReader();
			show(readGeoFile(file.name, new Uint8Array(await file.arrayBuffer())));
		} catch (err) {
			fail(err);
		} finally {
			setIsReading(false);
			// Permite escolher o mesmo arquivo de novo
			input.value = '';
		}
	}

	async function handleText() {
		setErrorMsg(null);
		try {
			const { readGeoText } = await loadReader();
			show(readGeoText(text));
		} catch (err) {
			fail(err);
		}
	}

	const matches = useMemo(() => {
		const all = (result?.candidates ?? []).map((candidate, index) => ({ candidate, index }));
		const query = filter.trim().toLowerCase();
		if (!query) return all;
		// Uma coordenada no filtro mostra os polígonos que a contêm (útil nos arquivos do CAR e do SIGEF)
		const point = parseCoordinateInput(filter);
		return all.filter(({ candidate }) =>
			point ? ringContainsPoint(candidate.ring, point.lon, point.lat) : candidate.searchText.includes(query),
		);
	}, [result, filter]);

	function toggle(index: number) {
		setSelected((prev) =>
			mode === 'single'
				? [index]
				: prev.includes(index)
					? prev.filter((i) => i !== index)
					: [...prev, index],
		);
	}

	return (
		<div className="space-y-3">
			<div className="flex flex-wrap items-center gap-2">
				<input
					ref={fileInputRef}
					type="file"
					accept=".geojson,.json,.kml,.kmz,.zip"
					className="sr-only"
					onChange={(event) => void handleFile(event)}
				/>
				<Button size="sm" variant="outline" onClick={() => fileInputRef.current?.click()} isLoading={isReading}>
					<Upload className="h-3.5 w-3.5" aria-hidden="true" />
					Escolher arquivo
				</Button>
				<span className="text-[11px] text-slate-500">
					GeoJSON, KML, KMZ ou shapefile em .zip. O arquivo é lido neste computador.
				</span>
			</div>

			<div className="space-y-1.5">
				<textarea
					rows={3}
					aria-label="GeoJSON ou KML colado"
					value={text}
					onChange={(event) => setText(event.target.value)}
					placeholder="Ou cole aqui o GeoJSON ou o KML"
					className="block w-full rounded-md border border-slate-300 p-2 font-mono text-xs"
				/>
				<Button size="sm" variant="outline" onClick={() => void handleText()} disabled={!text.trim()}>
					Ler texto
				</Button>
			</div>

			{errorMsg ? <AlertBanner variant="error" title="Arquivo não lido" message={errorMsg} /> : null}
			{result?.warnings.map((warning) => (
				<AlertBanner key={warning} variant="warning" title="Atenção" message={warning} />
			))}

			{result ? (
				<div className="space-y-2">
					{result.candidates.length > 1 ? (
						<input
							aria-label="Filtrar polígonos"
							value={filter}
							onChange={(event) => setFilter(event.target.value)}
							placeholder="Filtrar por código, nome ou coordenada dentro do polígono"
							className="block w-full rounded-md border border-slate-300 px-2.5 py-1.5 text-xs"
						/>
					) : null}
					<p className="text-[11px] text-slate-500">
						{matches.length} de {result.candidates.length} polígono(s)
						{matches.length > MAX_LISTED ? `; mostrando ${MAX_LISTED}, refine o filtro` : ''}
					</p>
					<ul className="max-h-52 divide-y divide-slate-100 overflow-y-auto rounded-md border border-slate-200">
						{matches.slice(0, MAX_LISTED).map(({ candidate, index }) => {
							const problem = candidateProblem(candidate);
							return (
								<li key={index}>
									<label className={`flex gap-2 px-2.5 py-1.5 text-xs ${problem ? 'opacity-60' : 'cursor-pointer'}`}>
										<input
											type={mode === 'single' ? 'radio' : 'checkbox'}
											name="geo-candidate"
											checked={selected.includes(index)}
											disabled={problem !== null}
											onChange={() => toggle(index)}
										/>
										<span className="min-w-0">
											<span className="block break-words font-semibold text-slate-800">{candidate.label}</span>
											<span className="block text-slate-600">
												≈ {candidate.approxAreaHa.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} ha ·{' '}
												{candidate.vertexCount} vértices
												{problem ? ` · ${problem}` : ''}
											</span>
											{candidate.details ? (
												<span className="block break-words text-[11px] text-slate-500">{candidate.details}</span>
											) : null}
										</span>
									</label>
								</li>
							);
						})}
					</ul>
					<Button
						size="sm"
						variant="primary"
						disabled={selected.length === 0}
						onClick={() => onConfirm(selected.map((index) => result.candidates[index]!.ring))}
					>
						{confirmLabel}
					</Button>
				</div>
			) : null}
		</div>
	);
}
