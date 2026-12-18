import { useCallback, useEffect, useState } from 'react';
import { type ApiProblemError, isApiProblemError } from '@/lib/api/problemDetails';
import { listCases } from '@/lib/cases/caseService';
import type { CaseListItem, CasesListQuery, CasesListResponse } from '@/types/api';

export const CASES_PAGE_LIMIT = 15;

export type CasesFilters = Omit<CasesListQuery, 'page' | 'limit'>;

const EMPTY_PAGINATION: CasesListResponse['pagination'] = {
	page: 1,
	limit: CASES_PAGE_LIMIT,
	total: 0,
	totalPages: 0,
};

// Lista de casos com filtros e paginação. Mudar o filtro volta para a página 1;
// o carregamento acontece sozinho sempre que o filtro ou a página mudam.
export function useCasesList() {
	const [filters, setFilters] = useState<CasesFilters>({});
	const [page, setPage] = useState(1);
	const [items, setItems] = useState<CaseListItem[]>([]);
	const [pagination, setPagination] = useState<CasesListResponse['pagination']>(EMPTY_PAGINATION);
	const [isLoading, setIsLoading] = useState(true);
	const [problem, setProblem] = useState<ApiProblemError | null>(null);
	const [genericError, setGenericError] = useState<string | null>(null);

	const fetchCases = useCallback(async (activeFilters: CasesFilters, targetPage: number) => {
		setIsLoading(true);
		setProblem(null);
		setGenericError(null);

		try {
			const response = await listCases({ ...activeFilters, page: targetPage, limit: CASES_PAGE_LIMIT });
			setItems(response.items);
			setPagination(response.pagination);
		} catch (err) {
			if (isApiProblemError(err)) {
				setProblem(err);
			} else {
				setGenericError('Falha ao carregar o acervo de casos.');
			}
		} finally {
			setIsLoading(false);
		}
	}, []);

	useEffect(() => {
		void fetchCases(filters, page);
	}, [fetchCases, filters, page]);

	function applyFilters(nextFilters: CasesFilters) {
		setPage(1);
		setFilters(nextFilters);
	}

	function resetFilters() {
		setPage(1);
		setFilters({});
	}

	return { items, pagination, isLoading, problem, genericError, setPage, applyFilters, resetFilters };
}
