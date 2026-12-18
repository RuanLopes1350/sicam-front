import { useState } from 'react';
import { type ApiProblemError, isApiProblemError } from '@/lib/api/problemDetails';
import { searchScenes } from '@/lib/scenes/sceneService';
import type { SceneCandidate, SceneSearchBody, SceneSearchResponse } from '@/types/api';

// Busca de cenas do caso e escolha das cenas T0 (base) e T1 (alvo).
// Uma nova busca sempre limpa as cenas escolhidas, porque elas podem não existir mais nos resultados.
export function useSceneSelection(caseId: string) {
	const [isSearching, setIsSearching] = useState(false);
	const [searchProblem, setSearchProblem] = useState<ApiProblemError | null>(null);
	const [searchError, setSearchError] = useState<string | null>(null);
	const [searchResult, setSearchResult] = useState<SceneSearchResponse | null>(null);
	const [selectedT0, setSelectedT0] = useState<SceneCandidate | null>(null);
	const [selectedT1, setSelectedT1] = useState<SceneCandidate | null>(null);

	async function search(body: SceneSearchBody) {
		setIsSearching(true);
		setSearchProblem(null);
		setSearchError(null);
		setSelectedT0(null);
		setSelectedT1(null);

		try {
			setSearchResult(await searchScenes(caseId, body));
		} catch (err) {
			if (isApiProblemError(err)) {
				setSearchProblem(err);
			} else {
				setSearchError('Falha ao consultar os catálogos STAC.');
			}
		} finally {
			setIsSearching(false);
		}
	}

	return {
		isSearching,
		searchProblem,
		searchError,
		searchResult,
		selectedT0,
		selectedT1,
		setSelectedT0,
		setSelectedT1,
		search,
	};
}
