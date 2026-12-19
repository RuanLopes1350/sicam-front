'use client';

import { Crosshair, Layers, Sliders } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import {
	SPECTRAL_MODE_ASSETS,
	type SpectralCompositionMode,
	type SwipeVisualMode,
	WAYBACK_VISUAL_MODE_LABEL,
} from '@/lib/runs/curationLogic';
import { cn } from '@/lib/utils/cn';
import type { WaybackVintageItem } from '@/types/api';

export interface SwipeMapToolbarProps {
	visualMode: SwipeVisualMode;
	onVisualModeChange: (mode: SwipeVisualMode) => void;
	isHiResMode: boolean;
	showMask: boolean;
	onShowMaskChange: (value: boolean) => void;
	maskOpacity: number;
	onMaskOpacityChange: (value: number) => void;
	showAoiOverlay: boolean;
	onShowAoiOverlayChange: (value: boolean) => void;
	showVectors: boolean;
	onShowVectorsChange: (value: boolean) => void;
	rasterResampling: 'linear' | 'nearest';
	onRasterResamplingChange: (value: 'linear' | 'nearest') => void;
	// Ausente quando ainda não há área para enquadrar
	onFitAoi?: () => void;
}

// Barra de ferramentas: modo de imagem, máscara de mudanças, camadas visíveis, resolução do pixel e enquadramento
export function SwipeMapToolbar({
	visualMode,
	onVisualModeChange,
	isHiResMode,
	showMask,
	onShowMaskChange,
	maskOpacity,
	onMaskOpacityChange,
	showAoiOverlay,
	onShowAoiOverlayChange,
	showVectors,
	onShowVectorsChange,
	rasterResampling,
	onRasterResamplingChange,
	onFitAoi,
}: SwipeMapToolbarProps) {
	return (
		<div className="flex flex-wrap items-center justify-between gap-3">
			<div className="flex flex-wrap items-center gap-1.5">
				<Button
					size="sm"
					variant={visualMode === 'hires_wayback' ? 'primary' : 'outline'}
					onClick={() => onVisualModeChange('hires_wayback')}
				>
					<Layers className="h-3.5 w-3.5" aria-hidden="true" />
					{WAYBACK_VISUAL_MODE_LABEL}
				</Button>
				{(Object.keys(SPECTRAL_MODE_ASSETS) as SpectralCompositionMode[]).map((mode) => (
					<Button
						key={mode}
						size="sm"
						variant={visualMode === mode ? 'primary' : 'outline'}
						onClick={() => onVisualModeChange(mode)}
					>
						<Layers className="h-3.5 w-3.5" aria-hidden="true" />
						{SPECTRAL_MODE_ASSETS[mode].label}
					</Button>
				))}
			</div>

			<div className="flex flex-wrap items-center gap-3 text-xs">
				<label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
					<input
						type="checkbox"
						checked={showMask}
						onChange={(event) => onShowMaskChange(event.target.checked)}
						className="h-4 w-4 rounded border-slate-300 text-brand-600"
					/>
					<span>Mudanças</span>
				</label>

				{showMask ? (
					<span className="flex basis-full flex-wrap items-center gap-x-3 gap-y-1 rounded-md bg-slate-50 px-2.5 py-1.5 text-[11px] text-slate-600">
						<span className="font-semibold text-slate-700">Cores no lado direito (data mais recente):</span>
						<span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-[#E53935]" />desmatamento</span>
						<span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-[#FB8C00]" />degradação</span>
						<span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-[#00E676]" />regeneração</span>
						<span className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-[#9E9E9E]" />nuvem ou sombra (sem leitura)</span>
						<span>Sem cor: nada mudou de forma relevante.</span>
					</span>
				) : null}

				{showMask ? (
					<label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600">
						<Sliders className="h-3 w-3" aria-hidden="true" />
						<input
							type="range"
							min={10}
							max={100}
							value={Math.round(maskOpacity * 100)}
							aria-label="Opacidade da máscara Delta NDVI"
							onChange={(event) =>
								onMaskOpacityChange(Number(event.target.value) / 100)
							}
							className="w-20 accent-brand-600"
						/>
						<span className="font-mono">{Math.round(maskOpacity * 100)}%</span>
					</label>
				) : null}

				<label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
					<input
						type="checkbox"
						checked={showAoiOverlay}
						onChange={(event) => onShowAoiOverlayChange(event.target.checked)}
						className="h-4 w-4 rounded border-slate-300 text-emerald-600"
					/>
					<span>Limite da área</span>
				</label>

				<label className="inline-flex cursor-pointer items-center gap-1.5 font-medium text-slate-700">
					<input
						type="checkbox"
						checked={showVectors}
						onChange={(event) => onShowVectorsChange(event.target.checked)}
						className="h-4 w-4 rounded border-slate-300 text-brand-600"
					/>
					<span>Polígonos</span>
				</label>

				{!isHiResMode ? (
					<div
						role="group"
						aria-label="Modo de exibição do pixel Sentinel-2"
						className="inline-flex overflow-hidden rounded-md border border-slate-300 bg-white"
					>
						<button
							type="button"
							onClick={() => onRasterResamplingChange('linear')}
							className={cn(
								'px-2 py-1 text-[11px] font-medium transition-colors',
								rasterResampling === 'linear'
									? 'bg-brand-600 text-white'
									: 'text-slate-600 hover:bg-slate-100',
							)}
						>
							Suavizado
						</button>
						<button
							type="button"
							onClick={() => onRasterResamplingChange('nearest')}
							className={cn(
								'border-l border-slate-300 px-2 py-1 text-[11px] font-medium transition-colors',
								rasterResampling === 'nearest'
									? 'bg-brand-600 text-white'
									: 'text-slate-600 hover:bg-slate-100',
							)}
						>
							Pixel 10 m
						</button>
					</div>
				) : null}

				{onFitAoi ? (
					<Button
						size="sm"
						variant="outline"
						onClick={onFitAoi}
					>
						<Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
						Enquadrar
					</Button>
				) : null}
			</div>
		</div>
	);
}

export interface WaybackVintagePickerProps {
	isHiResMode: boolean;
	isLoadingWayback: boolean;
	vintages: readonly WaybackVintageItem[];
	t0Release: number | undefined;
	t1Release: number | undefined;
	// Anos das duas datas analisadas: aparecem na lista quando não há foto daquele ano
	t0Year: string;
	t1Year: string;
	onSelectT0Release?: (releaseNum: number) => void;
	onSelectT1Release?: (releaseNum: number) => void;
}

// Escolha da safra Wayback de cada lado da cortina (ou aviso de que as safras ainda estão sendo consultadas)
export function WaybackVintagePicker({
	isHiResMode,
	isLoadingWayback,
	vintages: waybackVintages,
	t0Release,
	t1Release,
	t0Year,
	t1Year,
	onSelectT0Release,
	onSelectT1Release,
}: WaybackVintagePickerProps) {
	return isHiResMode && waybackVintages.length > 0 ? (
		<div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs">
			<label className="inline-flex items-center gap-2 font-medium text-slate-700">
				<span className="text-[11px] font-semibold text-sky-700">Safra T0 (Antes):</span>
				<select
					aria-label="Selecionar safra histórica T0"
					value={t0Release ?? ''}
					onChange={(event) => onSelectT0Release?.(Number(event.target.value))}
					className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:border-brand-600 focus:outline-none"
				>
					{t0Release === undefined ? (
						<option value="" disabled>
							Sem foto de {t0Year}
						</option>
					) : null}
					{waybackVintages.map((v) => (
						<option key={v.releaseNum} value={v.releaseNum}>
							{v.effectiveDate}
							{v.resolutionM ? ` (${v.resolutionM.toFixed(2).replace('.', ',')} m)` : ''}
						</option>
					))}
				</select>
			</label>

			<label className="inline-flex items-center gap-2 font-medium text-slate-700">
				<span className="text-[11px] font-semibold text-amber-700">Safra T1 (Depois):</span>
				<select
					aria-label="Selecionar safra histórica T1"
					value={t1Release ?? ''}
					onChange={(event) => onSelectT1Release?.(Number(event.target.value))}
					className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-800 focus:border-brand-600 focus:outline-none"
				>
					{t1Release === undefined ? (
						<option value="" disabled>
							Sem foto de {t1Year}
						</option>
					) : null}
					{waybackVintages.map((v) => (
						<option key={v.releaseNum} value={v.releaseNum}>
							{v.effectiveDate}
							{v.resolutionM ? ` (${v.resolutionM.toFixed(2).replace('.', ',')} m)` : ''}
						</option>
					))}
				</select>
			</label>

			<span className="text-[11px] text-slate-500">
				Imagens históricas em alta resolução sincronizadas com a grade oficial (detecção NDVI 10m por cima).
			</span>
		</div>
	) : isHiResMode && isLoadingWayback ? (
		<div className="flex items-center gap-2 text-[11px] text-slate-500">
			<Spinner size="sm" />
			<span>Consultando safras históricas locais de alta resolução...</span>
		</div>
	) : null;
}

// Aviso quando a foto de alta resolução é de uma data muito diferente da cena Sentinel-2 analisada
export function WaybackGapWarning({
	t0AcquiredAt,
	t1AcquiredAt,
	waybackT0,
	waybackT1,
}: {
	t0AcquiredAt: string;
	t1AcquiredAt: string;
	waybackT0: WaybackVintageItem | undefined;
	waybackT1: WaybackVintageItem | undefined;
}) {
	return (
		<div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
			<strong>Defasagem temporal entre Wayback e Sentinel-2:</strong> o cálculo ΔNDVI utilizou{' '}
			<span className="font-mono font-semibold">
				T0 {t0AcquiredAt.slice(0, 10)} → T1 {t1AcquiredAt.slice(0, 10)}
			</span>
			, enquanto a visualização de alta resolução exibe{' '}
			<span className="font-mono font-semibold">
				T0 {waybackT0?.effectiveDate} → T1 {waybackT1?.effectiveDate}
			</span>
			. Alterações ocorridas entre a safra Wayback e a cena Sentinel-2 podem aparecer nos polígonos sem constar na foto de alta resolução; alterne para <em>RGB Cor Natural</em> para conferir a data exata analisada.
		</div>
	);
}

// Aviso de que não existe foto de alta resolução do ano de um dos lados (a revisão não usa foto de outro ano no lugar)
export function WaybackMissingYearNotice({
	isHiResMode,
	missingT0Year,
	missingT1Year,
}: {
	isHiResMode: boolean;
	missingT0Year: string | null;
	missingT1Year: string | null;
}) {
	const missingYears = [missingT0Year, missingT1Year].filter((year): year is string => year !== null);
	const yearsText = [...new Set(missingYears)].join(' e ');
	return (
		<div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-950">
			<strong>Sem foto de alta resolução de {yearsText} para esta área.</strong>{' '}
			{isHiResMode
				? 'O lado sem foto fica vazio. Escolha uma safra na lista (a data de cada lado aparece no mapa) ou use a cena Sentinel-2 da data analisada.'
				: 'A revisão mostra a cena Sentinel-2 da data analisada. Para ver alta resolução mesmo assim, volte ao modo Alta Resolução e escolha uma safra na lista.'}
		</div>
	);
}
