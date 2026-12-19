'use client';

import { Check, Crosshair, FileCode2, Hand, Pentagon, Square, Trash2, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import type { AoiOverlayToolMode as DrawingToolMode } from '@/lib/geo/aoiDraftOverlay';

export interface AoiToolbarProps {
	toolMode: DrawingToolMode;
	draftVertexCount: number;
	hasAoi: boolean;
	hasRectStart: boolean;
	onSelectTool: (mode: DrawingToolMode) => void;
	onOpenGeoJsonModal: () => void;
	onUndoVertex: () => void;
	onFinishPolygon: () => void;
	onFitAoi: () => void;
	onClearAll: () => void;
}

// Ferramentas de desenho (navegar, quadrante, polígono, importar) e ações sobre o desenho atual
export function AoiToolbar({
	toolMode,
	draftVertexCount,
	hasAoi,
	hasRectStart,
	onSelectTool,
	onOpenGeoJsonModal,
	onUndoVertex,
	onFinishPolygon,
	onFitAoi,
	onClearAll,
}: AoiToolbarProps) {
	return (
		<div className="flex flex-wrap items-center gap-1.5">
			<div className="flex flex-wrap items-center gap-1.5">
				<Button
					size="sm"
					variant={toolMode === 'pan' ? 'secondary' : 'outline'}
					onClick={() => onSelectTool('pan')}
					aria-label="Navegar"
				>
					<Hand className="h-3.5 w-3.5" aria-hidden="true" />
					<span className="hidden sm:inline">Navegar</span>
				</Button>

				<Button
					size="sm"
					variant={toolMode === 'rectangle' ? 'primary' : 'outline'}
					onClick={() => onSelectTool('rectangle')}
					aria-label="Quadrante"
				>
					<Square className="h-3.5 w-3.5" aria-hidden="true" />
					<span className="hidden sm:inline">Quadrante</span>
				</Button>

				<Button
					size="sm"
					variant={toolMode === 'polygon' ? 'primary' : 'outline'}
					onClick={() => onSelectTool('polygon')}
					aria-label="Polígono"
				>
					<Pentagon className="h-3.5 w-3.5" aria-hidden="true" />
					<span className="hidden sm:inline">Polígono</span>
				</Button>

				<Button size="sm" variant="outline" onClick={onOpenGeoJsonModal} aria-label="Importar">
					<FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
					<span className="hidden sm:inline">Importar</span>
				</Button>
			</div>

			<div className="flex flex-wrap items-center gap-1.5">
				{toolMode === 'polygon' && draftVertexCount >= 1 ? (
					<Button
						size="sm"
						variant="outline"
						onClick={onUndoVertex}
					>
						<Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
						Desfazer
					</Button>
				) : null}

				{toolMode === 'polygon' && draftVertexCount >= 3 ? (
					<Button size="sm" variant="primary" onClick={onFinishPolygon}>
						<Check className="h-3.5 w-3.5" aria-hidden="true" />
						Fechar ({draftVertexCount})
					</Button>
				) : null}

				{hasAoi ? (
					<Button size="sm" variant="ghost" onClick={onFitAoi}>
						Centralizar
					</Button>
				) : null}

				{hasAoi || draftVertexCount > 0 || hasRectStart ? (
					<Button size="sm" variant="danger" onClick={onClearAll}>
						<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
						Limpar
					</Button>
				) : null}
			</div>
		</div>
	);
}

export interface AoiGotoFormProps {
	text: string;
	onTextChange: (text: string) => void;
	error: string | null;
	hasPoint: boolean;
	onSubmit: () => void;
	onClear: () => void;
}

// Campo "Ir para coordenada" e legenda das linhas de referência territorial
export function AoiGotoForm({ text, onTextChange, error, hasPoint, onSubmit, onClear }: AoiGotoFormProps) {
	return (
		<div className="space-y-1">
			<form
				className="flex flex-wrap items-center gap-1.5"
				onSubmit={(event) => {
					event.preventDefault();
					onSubmit();
				}}
			>
				<label className="sr-only" htmlFor="goto-coord">Ir para coordenada</label>
				<input
					id="goto-coord"
					value={text}
					onChange={(event) => onTextChange(event.target.value)}
					placeholder="Ir para coordenada (ex.: -12,7405 -60,1452)"
					className="min-w-0 flex-1 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100"
				/>
				<Button type="submit" size="sm" variant="outline">
					<Crosshair className="h-3.5 w-3.5" aria-hidden="true" />
					Ir
				</Button>
				{hasPoint ? (
					<Button
						type="button"
						size="sm"
						variant="ghost"
						onClick={onClear}
					>
						Remover marca
					</Button>
				) : null}
			</form>
			{error ? <p role="alert" className="text-[11px] text-red-700">{error}</p> : null}
			<p className="hidden flex-wrap items-center gap-x-3 text-[11px] text-slate-500 sm:flex">
				<span className="inline-flex items-center gap-1"><i className="inline-block h-0.5 w-4 bg-sky-300" />município</span>
				<span className="inline-flex items-center gap-1"><i className="inline-block h-0.5 w-4 bg-amber-400" />estado</span>
				<span className="inline-flex items-center gap-1"><i className="inline-block h-0.5 w-4 border-t-2 border-dashed border-fuchsia-400" />fronteira nacional</span>
			</p>
		</div>
	);
}

export interface AoiStatusBarProps {
	cursorCoord: [number, number] | null;
	toolMode: DrawingToolMode;
	hasRectStart: boolean;
	draftVertexCount: number;
}

// Texto de apoio: coordenada sob o cursor e o próximo passo da ferramenta ativa
function toolHint(toolMode: DrawingToolMode, hasRectStart: boolean, draftVertexCount: number): string {
	if (toolMode === 'rectangle') {
		return hasRectStart ? 'Clique no canto oposto para concluir o quadrante' : 'Clique no 1º canto do quadrante';
	}
	if (toolMode === 'polygon') {
		return draftVertexCount >= 3
			? `Clique nos vértices (${draftVertexCount} pts; clique no ponto inicial ou duplo clique para fechar)`
			: `Clique nos vértices (${draftVertexCount} adicionados)`;
	}
	return 'Arraste para mover ou use o scroll para zoom';
}

export function AoiStatusBar({ cursorCoord, toolMode, hasRectStart, draftVertexCount }: AoiStatusBarProps) {
	return (
		<div className="pointer-events-none absolute bottom-3 left-3 right-24 flex flex-wrap items-center gap-2 rounded-md bg-slate-950/80 px-2.5 py-1 font-mono text-[11px] text-slate-100 shadow">
			<span>
				{cursorCoord
					? `${cursorCoord[1].toFixed(5)}°, ${cursorCoord[0].toFixed(5)}°`
					: 'Mova o cursor sobre o mapa'}
			</span>
			<span className="hidden text-slate-400 sm:inline">•</span>
			<span className="hidden text-amber-300 sm:inline">{toolHint(toolMode, hasRectStart, draftVertexCount)}</span>
		</div>
	);
}
