'use client';

import { GeoImportPanel } from '@/components/cases/GeoImportPanel';
import { Button } from '@/components/ui/Button';
import { Modal } from '@/components/ui/Modal';
import type { AoiPolygonGeoJson } from '@/types/api';

export interface GeoFileImportModalProps {
	open: boolean;
	onClose: () => void;
	onImport: (aoi: AoiPolygonGeoJson) => void;
}

export function GeoFileImportModal({ open, onClose, onImport }: GeoFileImportModalProps) {
	return (
		<Modal
			open={open}
			onClose={onClose}
			title="Importar limite do lote de arquivo"
			description="Escolha um polígono simples, sem buracos (SIRGAS 2000 / WGS84)."
			maxWidthClassName="max-w-xl"
			footer={
				<Button variant="outline" onClick={onClose}>
					Cancelar
				</Button>
			}
		>
			<div className="max-h-[65vh] overflow-y-auto">
				<GeoImportPanel
					mode="single"
					confirmLabel="Aplicar polígono no mapa"
					onConfirm={(rings) => {
						onImport({ type: 'Polygon', coordinates: [rings[0]!] });
						onClose();
					}}
				/>
			</div>
		</Modal>
	);
}
