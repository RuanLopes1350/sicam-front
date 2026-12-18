'use client';

import { useRouter } from 'next/navigation';
import { useMemo, useState } from 'react';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { AoiDrawingMap } from '@/components/cases/AoiDrawingMap';
import { AoiMetricsPanel } from '@/components/cases/AoiMetricsPanel';
import { CreateCaseForm } from '@/components/cases/CreateCaseForm';
import { GeoFileImportModal } from '@/components/cases/GeoFileImportModal';
import { MunicipalitySearchBox } from '@/components/cases/MunicipalitySearchBox';
import { AnchorNav } from '@/components/layout/AnchorNav';
import { PageHeader } from '@/components/layout/PageHeader';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useSystemCapabilities } from '@/hooks/useSystemCapabilities';
import { useTerritoryFocus } from '@/hooks/useTerritoryFocus';
import { type ApiProblemError, isApiProblemError } from '@/lib/api/problemDetails';
import { createCase } from '@/lib/cases/caseService';
import {
	computePolygonBbox,
	evaluateAoiAgainstCapabilities,
} from '@/lib/geo/aoiGeometry';
import type { AoiPolygonGeoJson, CreateCaseBody } from '@/types/api';

function NewCaseWorkspaceContent() {
	const router = useRouter();
	const { capabilities } = useSystemCapabilities(true);

	const territory = useTerritoryFocus();
	const [aoi, setAoi] = useState<AoiPolygonGeoJson | null>(null);
	const [geoJsonModalOpen, setGeoJsonModalOpen] = useState(false);

	const [isSubmitting, setIsSubmitting] = useState(false);
	const [problem, setProblem] = useState<ApiProblemError | null>(null);
	const [genericError, setGenericError] = useState<string | null>(null);

	const evaluation = useMemo(
		() => evaluateAoiAgainstCapabilities(aoi, capabilities?.aoi ?? null),
		[aoi, capabilities],
	);

	async function handleSubmitCase(payload: CreateCaseBody) {
		setIsSubmitting(true);
		setProblem(null);
		setGenericError(null);

		try {
			const created = await createCase(payload);
			router.push(`/cases/${created.id}`);
		} catch (err) {
			if (isApiProblemError(err)) {
				setProblem(err);
			} else {
				setGenericError('Falha inesperada ao protocolar o caso no servidor.');
			}
		} finally {
			setIsSubmitting(false);
		}
	}

	return (
		<div className="space-y-5">
			<PageHeader
				title="Novo caso de análise e delimitação de AOI"
				description="Localize o município na malha IBGE, desenhe o quadrante ou polígono da AOI e valide a área em SIRGAS 2000 UTM antes de protocolar."
			/>

			{problem ? <AlertBanner problem={problem} /> : null}
			{genericError ? (
				<AlertBanner variant="error" title="Falha ao protocolar" message={genericError} />
			) : null}

			<AnchorNav
				items={[
					{ id: 'localizacao', label: 'Localização IBGE' },
					{ id: 'delimitacao', label: 'Delimitação da AOI' },
					{ id: 'telemetria', label: 'Telemetria' },
					{ id: 'identificacao', label: 'Identificação do caso' },
				]}
			/>

			<div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
				<div className="min-w-0 space-y-4 lg:col-span-8">
					<Card id="localizacao" className="anchor-target">
						<CardHeader className="pb-3">
							<CardTitle>Localização Territorial IBGE</CardTitle>
							<CardDescription>
								Selecione a UF e pesquise um município para enquadrar automaticamente sua extensão no mapa.
							</CardDescription>
						</CardHeader>
						<CardContent>
							<MunicipalitySearchBox
								selectedUf={territory.selectedUf}
								onSelectUf={territory.selectUf}
								selectedMunicipality={territory.selectedMunicipality}
								onSelectMunicipality={territory.setSelectedMunicipality}
								onFocusMunicipality={(mun) => territory.focusOnBounds(mun.bbox)}
							/>
						</CardContent>
					</Card>

					<div id="delimitacao" className="anchor-target">
						<AoiDrawingMap
							aoi={aoi}
							isValidAoi={evaluation.isValid}
							municipalityBbox={territory.municipalityShape ? null : (territory.selectedMunicipality?.bbox ?? null)}
							municipalityShape={territory.municipalityShape}
							stateShape={territory.stateShape}
							countryShape={territory.countryShape}
							focusBounds={territory.focusBounds}
							focusSequence={territory.focusSequence}
							onChangeAoi={(next) => {
								setAoi(next);
								setProblem(null);
							}}
							onOpenGeoJsonModal={() => setGeoJsonModalOpen(true)}
						/>
					</div>
				</div>

				<div className="min-w-0 space-y-4 lg:col-span-4">
					<div id="telemetria" className="anchor-target">
						<AoiMetricsPanel
							evaluation={evaluation}
							aoiCapabilities={capabilities?.aoi ?? null}
							hasGeometry={aoi !== null}
						/>
					</div>

					<div id="identificacao" className="anchor-target">
						<CreateCaseForm
							aoi={aoi}
							evaluation={evaluation}
							isSubmitting={isSubmitting}
							onSubmitCase={(payload) => void handleSubmitCase(payload)}
						/>
					</div>
				</div>
			</div>

			<GeoFileImportModal
				open={geoJsonModalOpen}
				onClose={() => setGeoJsonModalOpen(false)}
				onImport={(imported) => {
					setAoi(imported);
					setProblem(null);
					const bbox = computePolygonBbox(imported);
					if (bbox) {
						territory.focusOnBounds(bbox);
					}
				}}
			/>
		</div>
	);
}

export default function NewCasePage() {
	return (
		<RequireAuth allowedRoles={['analyst']}>
			<NewCaseWorkspaceContent />
		</RequireAuth>
	);
}
