'use client';

import { Eye, EyeOff, PlusCircle } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { CasesCapabilitiesStrip } from '@/components/cases/CasesCapabilitiesStrip';
import { CasesFilterBar } from '@/components/cases/CasesFilterBar';
import { CasesListTable } from '@/components/cases/CasesListTable';
import { CasesOverviewMap } from '@/components/cases/CasesOverviewMap';
import { AnchorNav } from '@/components/layout/AnchorNav';
import { PageHeader } from '@/components/layout/PageHeader';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { useAuth } from '@/hooks/useAuth';
import { useCasesList } from '@/hooks/useCasesList';
import { useSystemCapabilities } from '@/hooks/useSystemCapabilities';
import { ROLE_LABELS } from '@/lib/auth/rbac';
import type { CaseListItem } from '@/types/api';

function CasesWorkspaceContent() {
	const { user } = useAuth();
	const { capabilities, error: capabilitiesError } = useSystemCapabilities(true);
	const { items, pagination, isLoading, problem, genericError, setPage, applyFilters, resetFilters } =
		useCasesList();

	const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
	const [focusCaseId, setFocusCaseId] = useState<string | null>(null);
	const [focusTrigger, setFocusTrigger] = useState(0);
	const [showOverviewMap, setShowOverviewMap] = useState(true);

	function handleFocusCase(caseItem: CaseListItem) {
		setShowOverviewMap(true);
		setSelectedCaseId(caseItem.id);
		setFocusCaseId(caseItem.id);
		setFocusTrigger((prev) => prev + 1);
	}

	// A tela fica dentro do RequireAuth, então sempre existe um operador logado aqui
	const currentUser = user as NonNullable<typeof user>;
	const isAnalyst = currentUser.role === 'analyst';

	return (
		<div className="space-y-5">
			<PageHeader
				title="Casos de análise e áreas de interesse"
				description="Consulta espacial, protocolo de novas AOIs em SIRGAS 2000 UTM e histórico de análises multitemporais."
				actions={
					<>
						<Button variant="outline" size="sm" onClick={() => setShowOverviewMap((prev) => !prev)}>
							{showOverviewMap ? (
								<>
									<EyeOff className="h-3.5 w-3.5" aria-hidden="true" />
									Ocultar mapa
								</>
							) : (
								<>
									<Eye className="h-3.5 w-3.5" aria-hidden="true" />
									Exibir mapa
								</>
							)}
						</Button>

						{isAnalyst ? (
							<Link
								href="/cases/new"
								className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-brand-700 sm:min-h-8"
							>
								<PlusCircle className="h-4 w-4" aria-hidden="true" />
								Novo caso e desenhar AOI
							</Link>
						) : (
							<Badge variant="info">
								Consulta: {ROLE_LABELS[currentUser.role]} ({currentUser.registrationCode})
							</Badge>
						)}
					</>
				}
			/>

			<AnchorNav
				items={[
					{ id: 'parametros', label: 'Parâmetros' },
					{ id: 'filtros', label: 'Filtros' },
					...(showOverviewMap ? [{ id: 'mapa-geral', label: 'Mapa geral' }] : []),
					{ id: 'acervo', label: 'Acervo de casos' },
				]}
			/>

			{capabilitiesError ? <AlertBanner problem={capabilitiesError} /> : null}
			{problem ? <AlertBanner problem={problem} /> : null}
			{genericError ? (
				<AlertBanner variant="error" title="Erro na listagem" message={genericError} />
			) : null}

			{capabilities ? <CasesCapabilitiesStrip capabilities={capabilities} /> : null}

			<div id="filtros" className="anchor-target">
				<CasesFilterBar
					isLoading={isLoading}
					onApplyFilters={applyFilters}
					onResetFilters={resetFilters}
				/>
			</div>

			{showOverviewMap ? (
				<div id="mapa-geral" className="anchor-target">
					<CasesOverviewMap
						cases={items}
						selectedCaseId={selectedCaseId}
						focusCaseId={focusCaseId}
						focusTrigger={focusTrigger}
						onSelectCase={(caseId) => setSelectedCaseId(caseId)}
						title="Mapa Geral das AOIs Filtradas"
						heightClassName="h-[260px] sm:h-[320px]"
					/>
				</div>
			) : null}

			<div id="acervo" className="anchor-target">
				<CasesListTable
					items={items}
					pagination={pagination}
					selectedCaseId={selectedCaseId}
					isLoading={isLoading}
					onPageChange={(nextPage) => setPage(nextPage)}
					onFocusCase={handleFocusCase}
				/>
			</div>
		</div>
	);
}

export default function CasesWorkspacePage() {
	return (
		<RequireAuth allowedRoles={['analyst', 'auditor', 'admin']}>
			<CasesWorkspaceContent />
		</RequireAuth>
	);
}
