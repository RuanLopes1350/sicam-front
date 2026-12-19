'use client';

import { PlusCircle } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { CasesFilterBar } from '@/components/cases/CasesFilterBar';
import { CasesListTable } from '@/components/cases/CasesListTable';
import { CasesOverviewMap } from '@/components/cases/CasesOverviewMap';
import { PageHeader } from '@/components/layout/PageHeader';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Tabs } from '@/components/ui/Tabs';
import { useAuth } from '@/hooks/useAuth';
import { useCasesList } from '@/hooks/useCasesList';
import type { CaseListItem } from '@/types/api';

function CasesWorkspaceContent() {
	const { user } = useAuth();
	const { items, pagination, isLoading, problem, genericError, setPage, applyFilters, resetFilters } =
		useCasesList();

	const [selectedCaseId, setSelectedCaseId] = useState<string | null>(null);
	const [focusCaseId, setFocusCaseId] = useState<string | null>(null);
	const [focusTrigger, setFocusTrigger] = useState(0);
	const [tab, setTab] = useState('lista');

	function handleFocusCase(caseItem: CaseListItem) {
		setTab('mapa');
		setSelectedCaseId(caseItem.id);
		setFocusCaseId(caseItem.id);
		setFocusTrigger((prev) => prev + 1);
	}

	// A tela fica dentro do RequireAuth, então sempre existe um operador logado aqui
	const currentUser = user as NonNullable<typeof user>;
	const isAnalyst = currentUser.role === 'analyst';

	return (
		<div className="flex min-h-0 flex-1 flex-col gap-3">
			<PageHeader
				title="Casos"
				actions={
					isAnalyst ? (
						<Link
							href="/cases/new"
							className="inline-flex min-h-9 items-center justify-center gap-2 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-700"
						>
							<PlusCircle className="h-4 w-4" aria-hidden="true" />
							Novo caso
						</Link>
					) : null
				}
			/>

			{problem ? <AlertBanner problem={problem} /> : null}
			{genericError ? <AlertBanner variant="error" title="Erro na listagem" message={genericError} /> : null}

			<CasesFilterBar isLoading={isLoading} onApplyFilters={applyFilters} onResetFilters={resetFilters} />

			<Tabs
				className="min-h-0 flex-1"
				panelClassName="pt-3"
				value={tab}
				onChange={setTab}
				label="Visualização dos casos"
				tabs={[
					{
						id: 'lista',
						label: 'Lista',
						badge: pagination.total,
						content: (
							<CasesListTable
								items={items}
								pagination={pagination}
								selectedCaseId={selectedCaseId}
								isLoading={isLoading}
								onPageChange={(nextPage) => setPage(nextPage)}
								onFocusCase={handleFocusCase}
							/>
						),
					},
					{
						id: 'mapa',
						label: 'Mapa',
						content: (
							<CasesOverviewMap
								cases={items}
								selectedCaseId={selectedCaseId}
								focusCaseId={focusCaseId}
								focusTrigger={focusTrigger}
								onSelectCase={(caseId) => setSelectedCaseId(caseId)}
							/>
						),
					},
				]}
			/>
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
