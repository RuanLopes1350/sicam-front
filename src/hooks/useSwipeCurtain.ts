'use client';

import { type RefObject, useCallback, useEffect, useState } from 'react';

// Limites da cortina em %: nunca encosta nas bordas, para a alça continuar visível e clicável
const MIN_SWIPE_PCT = 2;
const MAX_SWIPE_PCT = 98;

// Controla a posição da cortina (0 a 100, % da largura que mostra T0) e o arraste com o mouse ou o dedo.
// `stageRef` é o quadro do mapa: a posição do ponteiro é medida em relação a ele.
export function useSwipeCurtain(stageRef: RefObject<HTMLDivElement | null>) {
	const [swipePct, setSwipePct] = useState(50);
	const [isDragging, setIsDragging] = useState(false);

	const updateFromClientX = useCallback(
		(clientX: number) => {
			const rect = stageRef.current?.getBoundingClientRect();
			if (!rect || rect.width <= 0) return;
			const pct = ((clientX - rect.left) / rect.width) * 100;
			setSwipePct(Math.max(MIN_SWIPE_PCT, Math.min(MAX_SWIPE_PCT, Math.round(pct))));
		},
		[stageRef],
	);

	// Chamado ao apertar a alça: começa o arraste e já move a cortina para o ponto clicado
	const startDragging = useCallback(
		(clientX: number) => {
			setIsDragging(true);
			updateFromClientX(clientX);
		},
		[updateFromClientX],
	);

	// Enquanto arrasta, acompanha o ponteiro em toda a janela (mesmo fora do mapa) até soltar
	useEffect(() => {
		if (!isDragging) {
			return;
		}
		const handleMove = (event: PointerEvent) => updateFromClientX(event.clientX);
		const handleUp = () => setIsDragging(false);
		window.addEventListener('pointermove', handleMove);
		window.addEventListener('pointerup', handleUp);
		return () => {
			window.removeEventListener('pointermove', handleMove);
			window.removeEventListener('pointerup', handleUp);
		};
	}, [isDragging, updateFromClientX]);

	return { swipePct, setSwipePct, startDragging };
}
