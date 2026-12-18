import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { type ApiProblemError, isApiProblemError } from '@/lib/api/problemDetails';
import { createRun, generateIdempotencyKey } from '@/lib/runs/runService';
import { deriveIdempotencyFingerprint } from '@/lib/runs/runStages';
import {
	buildCreateRunPayload,
	validateCustomParams,
	validateSelectionPair,
} from '@/lib/scenes/sceneSelection';
import type {
	CreateRunBody,
	CustomAlgorithmParams,
	RunPresetName,
	SceneCandidate,
	SystemCapabilitiesResponse,
} from '@/types/api';

type HardBounds = SystemCapabilitiesResponse['analysis']['hardBounds'];

// Monta o corpo do disparo. Devolve null enquanto a escolha estiver incompleta ou inválida
// (cenas que não formam um par, ou parâmetros personalizados fora dos limites do servidor).
function buildReadyPayload(
	t0: SceneCandidate | null,
	t1: SceneCandidate | null,
	presetName: RunPresetName,
	customParams: CustomAlgorithmParams,
	hardBounds: HardBounds | undefined,
): CreateRunBody | null {
	if (!t0 || !t1 || validateSelectionPair(t0, t1).length > 0) {
		return null;
	}
	if (presetName !== 'CUSTOM') {
		return buildCreateRunPayload({ t0, t1, presetName, customParams: null });
	}
	if (!hardBounds || validateCustomParams(customParams, hardBounds).length > 0) {
		return null;
	}
	return buildCreateRunPayload({ t0, t1, presetName, customParams });
}

// Disparo da análise. A chave de idempotência muda sempre que a escolha muda (outra cena ou outro preset),
// e fica igual enquanto o analista só repete o clique, para o servidor não criar duas execuções iguais.
export function useRunSubmission(args: {
	caseId: string;
	selectedT0: SceneCandidate | null;
	selectedT1: SceneCandidate | null;
	presetName: RunPresetName;
	customParams: CustomAlgorithmParams;
	hardBounds: HardBounds | undefined;
}) {
	const { caseId, selectedT0, selectedT1, presetName, customParams, hardBounds } = args;
	const router = useRouter();

	const [isSubmittingRun, setIsSubmittingRun] = useState(false);
	const [submitProblem, setSubmitProblem] = useState<ApiProblemError | null>(null);
	const [submitError, setSubmitError] = useState<string | null>(null);

	const readyPayload = useMemo(
		() => buildReadyPayload(selectedT0, selectedT1, presetName, customParams, hardBounds),
		[selectedT0, selectedT1, presetName, customParams, hardBounds],
	);
	const fingerprint = useMemo(
		() => deriveIdempotencyFingerprint(caseId, readyPayload),
		[caseId, readyPayload],
	);
	const [idempotencyKey, setIdempotencyKey] = useState<string>(() => generateIdempotencyKey());
	const lastFingerprintRef = useRef(fingerprint);

	useEffect(() => {
		if (lastFingerprintRef.current !== fingerprint) {
			lastFingerprintRef.current = fingerprint;
			setIdempotencyKey(generateIdempotencyKey());
			setSubmitProblem(null);
			setSubmitError(null);
		}
	}, [fingerprint]);

	async function triggerRun(payload: CreateRunBody) {
		setIsSubmittingRun(true);
		setSubmitProblem(null);
		setSubmitError(null);

		try {
			const accepted = await createRun(caseId, payload, idempotencyKey);
			router.push(`/cases/${caseId}/runs/${accepted.runId}`);
		} catch (err) {
			if (isApiProblemError(err)) {
				setSubmitProblem(err);
			} else {
				setSubmitError('Falha inesperada ao disparar a análise na fila geo-analysis.');
			}
		} finally {
			setIsSubmittingRun(false);
		}
	}

	return { idempotencyKey, isSubmittingRun, submitProblem, submitError, triggerRun };
}
