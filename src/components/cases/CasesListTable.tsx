'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CasesCardItem } from '@/components/cases/CasesCardItem';
import { CasesTableRow } from '@/components/cases/CasesTableRow';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import type { CaseListItem, CasesListResponse } from '@/types/api';

export interface CasesListTableProps {
	items: readonly CaseListItem[];
	pagination: CasesListResponse['pagination'];
	selectedCaseId: string | null;
	isLoading: boolean;
	onPageChange: (nextPage: number) => void;
	onFocusCase?: (caseItem: CaseListItem) => void;
}

const TABLE_COLUMNS = [
	{ label: 'Protocolo / Ref.', alignRight: false },
	{ label: 'Título do Caso', alignRight: false },
	{ label: 'Município / UF', alignRight: false },
	{ label: 'Área AOI', alignRight: false },
	{ label: 'Execuções', alignRight: false },
	{ label: 'Responsável / Data', alignRight: false },
	{ label: 'Ações', alignRight: true },
];

// Rodapé com "Página X de Y" e os botões Anterior e Próxima
function CasesPagination({
	pagination,
	isLoading,
	onPageChange,
}: Pick<CasesListTableProps, 'pagination' | 'isLoading' | 'onPageChange'>) {
	return (
		<div className="flex flex-wrap items-center justify-between gap-3 border-t border-surface-border bg-surface-subtle/70 px-4 py-3 sm:px-5 text-xs text-slate-600">
			<span>
				Página <strong>{pagination.page}</strong> de <strong>{Math.max(1, pagination.totalPages)}</strong>
			</span>

			<div className="flex items-center gap-2">
				<Button
					size="sm"
					variant="outline"
					disabled={isLoading || pagination.page <= 1}
					onClick={() => onPageChange(pagination.page - 1)}
				>
					<ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
					Anterior
				</Button>
				<Button
					size="sm"
					variant="outline"
					disabled={isLoading || pagination.page >= pagination.totalPages}
					onClick={() => onPageChange(pagination.page + 1)}
				>
					Próxima
					<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
				</Button>
			</div>
		</div>
	);
}

// Conteúdo do acervo: carregando, vazio ou a lista (tabela nas telas largas, cartões nas estreitas)
function CasesListBody({
	items,
	selectedCaseId,
	isLoading,
	onFocusCase,
}: Pick<CasesListTableProps, 'items' | 'selectedCaseId' | 'isLoading' | 'onFocusCase'>) {
	if (isLoading && items.length === 0) {
		return (
			<div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-600">
				<Spinner size="md" />
				<span>Carregando casos cadastrados...</span>
			</div>
		);
	}

	if (items.length === 0) {
		return (
			<div className="px-6 py-10 text-center text-sm text-slate-500">
				Nenhum caso de análise encontrado para os critérios selecionados.
			</div>
		);
	}

	return (
		<>
			<div className="scroll-x hidden lg:block">
				<table className="min-w-full divide-y divide-slate-200 text-left text-sm">
					<thead className="bg-surface-subtle text-[11px] font-bold uppercase tracking-wider text-slate-600">
						<tr>
							{TABLE_COLUMNS.map((column) => (
								<th
									key={column.label}
									scope="col"
									className={column.alignRight ? 'px-4 py-3 text-right' : 'px-4 py-3'}
								>
									{column.label}
								</th>
							))}
						</tr>
					</thead>
					<tbody className="divide-y divide-slate-100 bg-white">
						{items.map((item) => (
							<CasesTableRow
								key={item.id}
								item={item}
								isSelected={selectedCaseId === item.id}
								onFocusCase={onFocusCase}
							/>
						))}
					</tbody>
				</table>
			</div>

			<ul className="divide-y divide-surface-border lg:hidden">
				{items.map((item) => (
					<CasesCardItem
						key={item.id}
						item={item}
						isSelected={selectedCaseId === item.id}
						onFocusCase={onFocusCase}
					/>
				))}
			</ul>
		</>
	);
}

export function CasesListTable({
	items,
	pagination,
	selectedCaseId,
	isLoading,
	onPageChange,
	onFocusCase,
}: CasesListTableProps) {
	return (
		<Card>
			<CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
				<div className="space-y-1">
					<CardTitle>Acervo de Casos de Análise Multitemporal</CardTitle>
					<CardDescription>
						Áreas de Interesse (AOIs) protocoladas em SIRGAS 2000 UTM com histórico de execuções versionadas.
					</CardDescription>
				</div>

				<Badge variant="neutral">Total registrado: {pagination.total}</Badge>
			</CardHeader>

			<CardContent className="p-0">
				<CasesListBody
					items={items}
					selectedCaseId={selectedCaseId}
					isLoading={isLoading}
					onFocusCase={onFocusCase}
				/>
				<CasesPagination pagination={pagination} isLoading={isLoading} onPageChange={onPageChange} />
			</CardContent>
		</Card>
	);
}
