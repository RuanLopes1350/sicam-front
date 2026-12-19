'use client';

import { useRouter } from 'next/navigation';
import { FilePlus2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { AoiDrawingMap } from '@/components/cases/AoiDrawingMap';
import { AoiMetricsPanel } from '@/components/cases/AoiMetricsPanel';
import { CREATE_CASE_FORM_ID, CreateCaseForm } from '@/components/cases/CreateCaseForm';
import { GeoFileImportModal } from '@/components/cases/GeoFileImportModal';
import { MunicipalitySearchBox } from '@/components/cases/MunicipalitySearchBox';
import { PageHeader } from '@/components/layout/PageHeader';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/Button';
import { Tabs } from '@/components/ui/Tabs';
import { useSystemCapabilities } from '@/hooks/useSystemCapabilities';
import { useTerritoryFocus } from '@/hooks/useTerritoryFocus';
import { type ApiProblemError, isApiProblemError } from '@/lib/api/problemDetails';
import { createCase } from '@/lib/cases/caseService';
import { formatAreaHa } from '@/lib/utils/formatters';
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
	const [tab, setTab] = useState('local');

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
		<div className="flex min-h-0 flex-1 flex-col gap-3">
			<PageHeader title="Novo caso" parents={[{ label: 'Casos', href: '/cases' }]} />

			{problem ? <AlertBanner problem={problem} /> : null}
			{genericError ? <AlertBanner variant="error" title="Não foi possível criar o caso" message={genericError} /> : null}

			<div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
				<div className="order-1 h-[42dvh] shrink-0 lg:h-auto lg:min-w-0 lg:flex-1">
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

				<aside className="order-2 flex min-h-0 flex-1 flex-col rounded-xl border border-surface-border bg-white lg:w-[400px] lg:flex-none">
					<Tabs
						className="flex-1"
						panelClassName="overflow-y-auto p-4"
						keepMounted
						value={tab}
						onChange={setTab}
						label="Etapas do novo caso"
						tabs={[
							{
								id: 'local',
								label: 'Local',
								content: (
									<MunicipalitySearchBox
										selectedUf={territory.selectedUf}
										onSelectUf={territory.selectUf}
										selectedMunicipality={territory.selectedMunicipality}
										onSelectMunicipality={territory.setSelectedMunicipality}
										onFocusMunicipality={(mun) => territory.focusOnBounds(mun.bbox)}
									/>
								),
							},
							{
								id: 'area',
								label: 'Área',
								content: (
									<AoiMetricsPanel
										evaluation={evaluation}
										aoiCapabilities={capabilities?.aoi ?? null}
										hasGeometry={aoi !== null}
									/>
								),
							},
							{
								id: 'caso',
								label: 'Caso',
								content: (
									<CreateCaseForm
										aoi={aoi}
										evaluation={evaluation}
										isSubmitting={isSubmitting}
										onSubmitCase={(payload) => void handleSubmitCase(payload)}
										onInvalid={() => setTab('caso')}
									/>
								),
							},
						]}
					/>

					<div className="flex shrink-0 items-center justify-between gap-3 border-t border-surface-border p-3">
						<div className="min-w-0 text-xs text-slate-500">
							{aoi !== null ? (
								<span className={evaluation.isValid ? 'font-semibold text-emerald-700' : 'font-semibold text-red-700'}>
									{formatAreaHa(evaluation.areaHa, 2)}
								</span>
							) : (
								'Desenhe a área no mapa'
							)}
						</div>
						<Button type="submit" form={CREATE_CASE_FORM_ID} isLoading={isSubmitting} disabled={!aoi || !evaluation.isValid}>
							<FilePlus2 className="h-4 w-4" aria-hidden="true" />
							Criar caso
						</Button>
					</div>
				</aside>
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
