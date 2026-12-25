'use client';

import { useEffect, useState } from 'react';
import { fetchRunSharpImage } from '@/lib/runs/curationService';
import type { RunSharpImage } from '@/types/api';

export type SharpBackground =
	| { status: 'loading' | 'none' | 'error'; image: null }
	| { status: 'ready'; image: RunSharpImage };

// Busca a imagem de 2 m só quando alguém abre o ajuste de vértices: na primeira vez ela pode levar minutos para baixar.
export function useRunSharpImage(runId: string, enabled: boolean): SharpBackground {
	const [background, setBackground] = useState<SharpBackground>({ status: 'loading', image: null });

	useEffect(() => {
		if (!enabled) {
			return;
		}
		const controller = new AbortController();
		setBackground({ status: 'loading', image: null });
		fetchRunSharpImage(runId, { signal: controller.signal })
			.then((image) => {
				if (!controller.signal.aborted) {
					setBackground(image ? { status: 'ready', image } : { status: 'none', image: null });
				}
			})
			.catch(() => {
				if (!controller.signal.aborted) {
					setBackground({ status: 'error', image: null });
				}
			});
		return () => controller.abort();
	}, [runId, enabled]);

	return background;
}
