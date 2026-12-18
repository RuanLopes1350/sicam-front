'use client';

import { MoveHorizontal } from 'lucide-react';
import type { RefObject } from 'react';
import { Badge } from '@/components/ui/Badge';

// Texto do selo técnico no canto do mapa: de onde vem a imagem e qual a resolução
export function resolutionBadgeText(
	isHiResMode: boolean,
	waybackResolutionM: number | null | undefined,
	rasterResampling: 'linear' | 'nearest',
): string {
	if (isHiResMode) {
		return waybackResolutionM
			? `Alta Resolução Wayback · ${waybackResolutionM.toFixed(2).replace('.', ',')} m/px (Detecção Sentinel-2 10m)`
			: 'Alta Resolução Esri World Imagery (Detecção Sentinel-2 10m)';
	}
	return rasterResampling === 'linear'
		? 'Sentinel-2 L2A · 10 m/px (Super-resolução 4×)'
		: 'Sentinel-2 L2A · 10 m/px (Pixel Nativo)';
}

export interface SwipeMapStageProps {
	stageRef: RefObject<HTMLDivElement | null>;
	containerT0Ref: RefObject<HTMLDivElement | null>;
	containerT1Ref: RefObject<HTMLDivElement | null>;
	// Quanto da largura mostra T0 (0 a 100)
	swipePct: number;
	onStartDragging: (clientX: number) => void;
	isHiResMode: boolean;
	// Datas já formatadas para os rótulos T0 e T1
	t0Label: string;
	t1Label: string;
	resolutionText: string;
}

// Quadro do mapa: T1 embaixo, T0 por cima recortado pela cortina, linha divisória, alça e rótulos
export function SwipeMapStage({
	stageRef,
	containerT0Ref,
	containerT1Ref,
	swipePct,
	onStartDragging,
	t0Label,
	t1Label,
	resolutionText,
}: SwipeMapStageProps) {
	return (
		<div
			ref={stageRef}
			className="relative h-[60dvh] min-h-[320px] w-full select-none overflow-hidden bg-slate-950 sm:h-[480px]"
		>
			{
				// Os dois mapas são criados dentro destes dois contêineres
			}
			<div ref={containerT1Ref} className="absolute inset-0 h-full w-full" />
			<div
				ref={containerT0Ref}
				className="absolute inset-0 h-full w-full"
				style={{ clipPath: `inset(0 ${100 - swipePct}% 0 0)` }}
			/>

			<div
				className="pointer-events-none absolute bottom-0 top-0 z-20 w-0.5 bg-white shadow-[0_0_8px_rgba(15,23,42,0.9)]"
				style={{ left: `${swipePct}%` }}
			/>

			<button
				type="button"
				aria-label="Arrastar cortina Before After T0 versus T1"
				onPointerDown={(event) => {
					event.preventDefault();
					onStartDragging(event.clientX);
				}}
				style={{ left: `${swipePct}%` }}
				className="absolute top-1/2 z-30 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 cursor-ew-resize items-center justify-center rounded-full border-2 border-white bg-brand-700 text-white shadow-lg hover:bg-brand-600"
			>
				<MoveHorizontal className="h-4 w-4" aria-hidden="true" />
			</button>

			<div className="pointer-events-none absolute left-3 top-3 z-20 flex items-center gap-2">
				<Badge variant="info" className="bg-slate-950/85 text-white border-slate-700">
					T0 Base · {t0Label}
				</Badge>
			</div>

			<div className="pointer-events-none absolute right-12 top-3 z-20 flex items-center gap-2">
				<Badge variant="warning" className="bg-slate-950/85 text-amber-200 border-slate-700">
					T1 Alvo · {t1Label}
				</Badge>
			</div>

			<div className="pointer-events-none absolute bottom-3 left-3 z-20 flex items-center gap-2">
				<Badge
					variant="neutral"
					className="border-slate-700 bg-slate-950/85 text-[11px] font-medium text-slate-100"
				>
					{resolutionText}
				</Badge>
			</div>
		</div>
	);
}

// Aviso de que o zoom passou do que a imagem de 10 m consegue mostrar
export function OverZoomWarning({ onFitAoi }: { onFitAoi: () => void }) {
	return (
		<div className="border-t border-amber-200 bg-amber-50 px-4 py-1.5 text-[11px] text-amber-900">
			Zoom acima do detalhamento físico do Sentinel-2 (10 m/px). Reduza o zoom ou clique em{' '}
			<button type="button" onClick={onFitAoi} className="font-semibold underline hover:text-amber-700">
				Enquadrar AOI
			</button>{' '}
			para nitidez ideal.
		</div>
	);
}

export interface SwipeCurtainFooterProps {
	swipePct: number;
	onChange: (pct: number) => void;
}

// Rodapé: controle deslizante da cortina e legenda das cores
export function SwipeCurtainFooter({ swipePct, onChange }: SwipeCurtainFooterProps) {
	return (
		<div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-xs text-slate-600">
			<div className="flex flex-1 items-center gap-3">
				<span className="font-semibold text-slate-700">Posição da cortina:</span>
				<input
					type="range"
					min={0}
					max={100}
					value={swipePct}
					aria-label="Posição da cortina comparativa T0 versus T1"
					onChange={(event) => onChange(Number(event.target.value))}
					className="h-2 max-w-xs flex-1 accent-brand-600"
				/>
				<span className="font-mono font-semibold text-slate-900">{swipePct}% T0</span>
			</div>

			<div className="flex flex-wrap items-center gap-2 text-[11px]">
				<span className="inline-flex items-center gap-1">
					<span className="h-2.5 w-2.5 rounded-sm border border-emerald-500 bg-emerald-400/40" /> Território AOI
				</span>
				<span className="inline-flex items-center gap-1">
					<span className="h-2.5 w-2.5 rounded-sm bg-red-500" /> Desmatamento
				</span>
				<span className="inline-flex items-center gap-1">
					<span className="h-2.5 w-2.5 rounded-sm bg-amber-500" /> Degradação
				</span>
				<span className="inline-flex items-center gap-1">
					<span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" /> Regeneração
				</span>
			</div>
		</div>
	);
}
