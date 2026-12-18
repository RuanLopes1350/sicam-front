'use client';

import { useCallback, useEffect, useState } from 'react';
import { type ApiProblemError, isApiProblemError } from '@/lib/api/problemDetails';
import { getCaseById } from '@/lib/cases/caseService';
import type { CaseDetailResponse } from '@/types/api';

// Carrega os dados de um caso. Sem `caseId` (rota ainda sem parâmetro), não busca nada.
// Guarda o erro em dois formatos: `caseProblem` quando o servidor respondeu com problema,
// `caseError` (texto) para qualquer outra falha, como queda de rede.
export function useCaseDetail(caseId: string) {
	const [caseData, setCaseData] = useState<CaseDetailResponse | null>(null);
	const [isLoadingCase, setIsLoadingCase] = useState(true);
	const [caseProblem, setCaseProblem] = useState<ApiProblemError | null>(null);
	const [caseError, setCaseError] = useState<string | null>(null);

	const loadCase = useCallback(async () => {
		if (!caseId) {
			setIsLoadingCase(false);
			return;
		}
		setIsLoadingCase(true);
		setCaseProblem(null);
		setCaseError(null);
		try {
			setCaseData(await getCaseById(caseId));
		} catch (err) {
			if (isApiProblemError(err)) {
				setCaseProblem(err);
			} else {
				setCaseError('Não foi possível carregar os dados do caso.');
			}
		} finally {
			setIsLoadingCase(false);
		}
	}, [caseId]);

	useEffect(() => {
		void loadCase();
	}, [loadCase]);

	return { caseData, isLoadingCase, caseProblem, caseError };
}
