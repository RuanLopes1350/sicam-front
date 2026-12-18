import { useCallback, useEffect, useState } from 'react';
import { type ApiProblemError, isApiProblemError } from '@/lib/api/problemDetails';
import { getCaseById } from '@/lib/cases/caseService';
import { getRunById } from '@/lib/runs/runService';
import type { CaseDetailResponse, RunDetailResponse } from '@/types/api';

// Carrega o caso e a execução juntos. `loadInitial` mostra a tela de carregamento e guarda o erro;
// `refresh` atualiza em segundo plano (usado quando o servidor avisa que o estado mudou) e só guarda erros da API.
export function useRunWorkspaceData(caseId: string, runId: string) {
	const [caseData, setCaseData] = useState<CaseDetailResponse | null>(null);
	const [runData, setRunData] = useState<RunDetailResponse | null>(null);
	const [isLoading, setIsLoading] = useState(true);
	const [isRefreshing, setIsRefreshing] = useState(false);
	const [problem, setProblem] = useState<ApiProblemError | null>(null);
	const [genericError, setGenericError] = useState<string | null>(null);

	const loadInitial = useCallback(async () => {
		if (!caseId || !runId) {
			setIsLoading(false);
			return;
		}
		setIsLoading(true);
		setProblem(null);
		setGenericError(null);

		try {
			const [caseRes, runRes] = await Promise.all([getCaseById(caseId), getRunById(runId)]);
			setCaseData(caseRes);
			setRunData(runRes);
		} catch (err) {
			if (isApiProblemError(err)) {
				setProblem(err);
			} else {
				setGenericError('Não foi possível carregar os dados da execução.');
			}
		} finally {
			setIsLoading(false);
		}
	}, [caseId, runId]);

	const refresh = useCallback(async () => {
		setIsRefreshing(true);
		try {
			const [freshCase, freshRun] = await Promise.all([getCaseById(caseId), getRunById(runId)]);
			setCaseData(freshCase);
			setRunData(freshRun);
		} catch (err) {
			if (isApiProblemError(err)) {
				setProblem(err);
			}
		} finally {
			setIsRefreshing(false);
		}
	}, [caseId, runId]);

	useEffect(() => {
		void loadInitial();
	}, [loadInitial]);

	return { caseData, runData, setRunData, isLoading, isRefreshing, problem, genericError, refresh };
}
