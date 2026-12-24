'use client';

import { ArrowLeft, Edit3, GitCompareArrows } from 'lucide-react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { SeriesCreateModal } from '@/components/series/SeriesCreateModal';
import { SeriesSection } from '@/components/series/SeriesSection';
import { CaseAnnotationsCard } from '@/components/cases/CaseAnnotationsCard';
import { CaseAttributesCard } from '@/components/cases/CaseAttributesCard';
import { CaseRunsHistoryCard } from '@/components/cases/CaseRunsHistoryCard';
import { CasesOverviewMap } from '@/components/cases/CasesOverviewMap';
import { EditCaseMetadataModal } from '@/components/cases/EditCaseMetadataModal';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { PageHeader } from '@/components/layout/PageHeader';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Spinner } from '@/components/ui/Spinner';
import { Tabs } from '@/components/ui/Tabs';
import { useAuth } from '@/hooks/useAuth';
import { type ApiProblemError, isApiProblemError } from '@/lib/api/problemDetails';
import { getCaseById } from '@/lib/cases/caseService';
import type { CaseDetailResponse, UpdateCaseResponse } from '@/types/api';

function CaseDetailContent() {
	const params = useParams<{ caseId: string }>();
	const caseId = typeof params?.caseId === 'string' ? params.caseId : '';
	const { user } = useAuth();
	const router = useRouter();
	const [timelineModalOpen, setTimelineModalOpen] = useState(false);

	const [caseData, setCaseData] = useState<CaseDetailResponse | null>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [problem, setProblem] = useState<ApiProblemError | null>(null);
	const [genericError, setGenericError] = useState<string | null>(null);
	const [editModalOpen, setEditModalOpen] = useState(false);

	const loadCase = useCallback(async () => {
		// Rota sem identificador: não há o que consultar, mostra a tela de volta ao acervo
		if (!caseId) {
			setIsLoading(false);
			return;
		}
		setIsLoading(true);
		setProblem(null);
		setGenericError(null);

		try {
			const detail = await getCaseById(caseId);
			setCaseData(detail);
		} catch (err) {
			if (isApiProblemError(err)) {
				setProblem(err);
			} else {
				setGenericError('Não foi possível carregar os detalhes do caso.');
			}
		} finally {
			setIsLoading(false);
		}
	}, [caseId]);

	useEffect(() => {
		void loadCase();
	}, [loadCase]);

	function handleMetadataUpdated(updated: UpdateCaseResponse) {
		// O modal de edição só abre com o caso já carregado, então o estado anterior nunca é nulo
		setCaseData((prev) => ({
			...(prev as CaseDetailResponse),
			title: updated.title,
			externalRef: updated.externalRef,
			description: updated.description,
			responsible: updated.responsible,
			updatedAt: updated.updatedAt,
		}));
	}

	if (isLoading) {
		return (
			<div className="flex items-center justify-center gap-2 py-20 text-sm text-slate-600">
				<Spinner size="md" />
				<span>Carregando caso...</span>
			</div>
		);
	}

	if (problem || genericError || !caseData) {
		return (
			<div className="space-y-4">
				<Link
					href="/cases"
					className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline"
				>
					<ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
					Voltar aos casos
				</Link>
				{problem ? <AlertBanner problem={problem} /> : null}
				{genericError ? (
					<AlertBanner variant="error" title="Falha na consulta" message={genericError} />
				) : null}
			</div>
		);
	}

	const isAnalyst = user?.role === 'analyst';

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3">
			<PageHeader
				parents={[{ label: 'Casos', href: '/cases' }]}
				title={caseData.title}
				meta={
					<>
						<span className="rounded-md bg-slate-900 px-2 py-0.5 font-mono text-xs font-bold text-white">
							{caseData.protocolCode}
						</span>
						{caseData.externalRef ? <Badge variant="neutral">Ref.: {caseData.externalRef}</Badge> : null}
					</>
				}
				actions={
					isAnalyst ? (
						<>
							<Button variant="outline" size="sm" onClick={() => setEditModalOpen(true)}>
								<Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
								Editar
							</Button>
							<Link
								href={`/cases/${caseData.id}/analysis/new`}
								className="inline-flex min-h-9 items-center px-2 text-xs font-medium text-slate-500 hover:text-brand-700 hover:underline sm:min-h-8"
							>
								Comparar duas datas
							</Link>
							<Button size="sm" onClick={() => setTimelineModalOpen(true)}>
								<GitCompareArrows className="h-3.5 w-3.5" aria-hidden="true" />
								Nova linha do tempo
							</Button>
						</>
					) : null
				}
			/>

			<Tabs
				className="min-h-0 flex-1"
				panelClassName="pt-3"
				label="Seções do caso"
				tabs={[
					{
						id: 'resumo',
						label: 'Resumo',
						content: (
							<div className="flex h-full min-h-0 flex-col gap-3 lg:flex-row">
								<div className="h-[40dvh] shrink-0 lg:h-auto lg:min-w-0 lg:flex-1">
									<CasesOverviewMap
										cases={[
											{
												id: caseData.id,
												protocolCode: caseData.protocolCode,
												title: caseData.title,
												aoiGeoJson: caseData.aoiGeoJson,
											},
										]}
										selectedCaseId={caseData.id}
									/>
								</div>
								<div className="min-h-0 overflow-y-auto lg:w-[380px] lg:flex-none">
									<CaseAttributesCard caseData={caseData} />
								</div>
							</div>
						),
					},
					{
						id: 'dano',
						label: 'Dano e referência',
						content: (
							<CaseAnnotationsCard
								caseId={caseData.id}
								aoi={caseData.aoiGeoJson}
								annotations={caseData.annotations}
								canEdit={isAnalyst}
								onSaved={(annotations) => setCaseData({ ...caseData, annotations })}
							/>
						),
					},
					{
						id: 'series',
						label: 'Séries',
						content: (
							<div className="h-full overflow-y-auto">
								<SeriesSection caseId={caseData.id} canCreate={user?.role === 'analyst'} />
							</div>
						),
					},
					{
						id: 'execucoes',
						label: 'Execuções',
						badge: caseData.runs.length,
						content: (
							<div className="h-full overflow-y-auto">
								<CaseRunsHistoryCard caseData={caseData} />
							</div>
						),
					},
				]}
			/>

			<SeriesCreateModal
				open={timelineModalOpen}
				caseId={caseData.id}
				onClose={() => setTimelineModalOpen(false)}
				onCreated={(id) => {
					setTimelineModalOpen(false);
					router.push(`/cases/${caseData.id}/series/${id}`);
				}}
			/>

			<EditCaseMetadataModal
				open={editModalOpen}
				caseData={caseData}
				onClose={() => setEditModalOpen(false)}
				onUpdated={handleMetadataUpdated}
			/>
		</div>
	);
}

export default function CaseDetailPage() {
	return (
		<RequireAuth allowedRoles={['analyst', 'auditor', 'admin']}>
			<CaseDetailContent />
		</RequireAuth>
	);
}
