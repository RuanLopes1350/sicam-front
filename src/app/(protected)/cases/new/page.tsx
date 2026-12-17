'use client';

import { ArrowLeft, Compass } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { Feature } from 'geojson';
import { useEffect, useMemo, useRef, useState } from 'react';
import { getBranding } from '@/lib/branding/brandingService';
import { getCountryOutline, getMunicipalityGeometry, getStateOutline, listTerritoryStates } from '@/lib/territories/territoryService';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { AoiDrawingMap } from '@/components/cases/AoiDrawingMap';
import { AoiMetricsPanel } from '@/components/cases/AoiMetricsPanel';
import { CreateCaseForm } from '@/components/cases/CreateCaseForm';
import { GeoJsonImportModal } from '@/components/cases/GeoJsonImportModal';
import { MunicipalitySearchBox } from '@/components/cases/MunicipalitySearchBox';
import { AnchorNav } from '@/components/layout/AnchorNav';
import { PageHeader } from '@/components/layout/PageHeader';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { useSystemCapabilities } from '@/hooks/useSystemCapabilities';
import { type ApiProblemError, isApiProblemError } from '@/lib/api/problemDetails';
import { createCase } from '@/lib/cases/caseService';
import {
	computePolygonBbox,
	evaluateAoiAgainstCapabilities,
} from '@/lib/geo/aoiGeometry';
import type {
	AoiPolygonGeoJson,
	CreateCaseBody,
	TerritoryMunicipalityItem,
	TerritoryStateItem,
} from '@/types/api';

function NewCaseWorkspaceContent() {
	const router = useRouter();
	const { capabilities, error: capabilitiesError } = useSystemCapabilities(true);

	const [selectedUf, setSelectedUf] = useState('');
	const [selectedMunicipality, setSelectedMunicipality] =
		useState<TerritoryMunicipalityItem | null>(null);
	const [municipalityShape, setMunicipalityShape] = useState<Feature | null>(null);
	const [aoi, setAoi] = useState<AoiPolygonGeoJson | null>(null);
	const [stateShape, setStateShape] = useState<Feature | null>(null);
	const [countryShape, setCountryShape] = useState<Feature | null>(null);
	const statesRef = useRef<TerritoryStateItem[]>([]);

	const [focusBounds, setFocusBounds] = useState<[number, number, number, number] | null>(
		null,
	);
	const [focusSequence, setFocusSequence] = useState(0);
	const [geoJsonModalOpen, setGeoJsonModalOpen] = useState(false);

	const [isSubmitting, setIsSubmitting] = useState(false);
	const [problem, setProblem] = useState<ApiProblemError | null>(null);
	const [genericError, setGenericError] = useState<string | null>(null);

	const evaluation = useMemo(
		() => evaluateAoiAgainstCapabilities(aoi, capabilities?.aoi ?? null),
		[aoi, capabilities],
	);

	// UF padrão definida pelo administrador (Identidade Visual): já abre o mapa nela
	useEffect(() => {
		let active = true;
		void (async () => {
			try {
				const [branding, states] = await Promise.all([getBranding(), listTerritoryStates()]);
				if (!active) return;
				statesRef.current = states.items;
				const uf = states.items.find((st) => st.ufCode === branding.defaultUf) ?? states.items[0];
				if (uf) {
					setSelectedUf(uf.ufCode);
					triggerBoundsFocus(uf.bbox);
				}
			} catch {
				// Sem UF padrão: o operador escolhe manualmente
			}
		})();
		return () => {
			active = false;
		};
	}, []);

	// Busca a divisão territorial real do município em foco
	useEffect(() => {
		if (!selectedMunicipality) {
			setMunicipalityShape(null);
			return;
		}
		let active = true;
		void (async () => {
			try {
				const shape = await getMunicipalityGeometry(selectedMunicipality.ibgeCode);
				if (active) setMunicipalityShape(shape as unknown as Feature);
			} catch {
				if (active) setMunicipalityShape(null);
			}
		})();
		return () => {
			active = false;
		};
	}, [selectedMunicipality]);

	// Fronteira nacional (uma vez)
	useEffect(() => {
		let active = true;
		void (async () => {
			try {
				const shape = await getCountryOutline();
				if (active) setCountryShape(shape as unknown as Feature);
			} catch {
				// Camada opcional
			}
		})();
		return () => {
			active = false;
		};
	}, []);

	// Contorno da UF selecionada
	useEffect(() => {
		if (!selectedUf) {
			setStateShape(null);
			return;
		}
		let active = true;
		void (async () => {
			try {
				const shape = await getStateOutline(selectedUf);
				if (active) setStateShape(shape as unknown as Feature);
			} catch {
				if (active) setStateShape(null);
			}
		})();
		return () => {
			active = false;
		};
	}, [selectedUf]);

	function handleSelectUf(uf: string) {
		setSelectedUf(uf);
		const st = statesRef.current.find((item) => item.ufCode === uf);
		if (st) triggerBoundsFocus(st.bbox);
	}

	function triggerBoundsFocus(bounds: [number, number, number, number]) {
		setFocusBounds(bounds);
		setFocusSequence((prev) => prev + 1);
	}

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
								selectedUf={selectedUf}
								onSelectUf={handleSelectUf}
								selectedMunicipality={selectedMunicipality}
								onSelectMunicipality={setSelectedMunicipality}
								onFocusMunicipality={(mun) => triggerBoundsFocus(mun.bbox)}
							/>
						</CardContent>
					</Card>

					<div id="delimitacao" className="anchor-target">
					<AoiDrawingMap
						aoi={aoi}
						isValidAoi={evaluation.isValid}
						municipalityBbox={municipalityShape ? null : (selectedMunicipality?.bbox ?? null)}
						municipalityShape={municipalityShape}
						stateShape={stateShape}
						countryShape={countryShape}
						focusBounds={focusBounds}
						focusSequence={focusSequence}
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

			<GeoJsonImportModal
				open={geoJsonModalOpen}
				onClose={() => setGeoJsonModalOpen(false)}
				onImport={(imported) => {
					setAoi(imported);
					setProblem(null);
					const bbox = computePolygonBbox(imported);
					if (bbox) {
						triggerBoundsFocus(bbox);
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
