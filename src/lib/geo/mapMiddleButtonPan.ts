import type { Map as MapLibreMapInstance } from 'maplibre-gl';

// Botão do meio (scroll) arrasta o mapa mesmo durante o desenho; o botão direito continua girando a visão.
// Os ouvintes da janela são removidos quando o `signal` é abortado.
export function bindMiddleButtonPan(
	map: MapLibreMapInstance,
	getToolMode: () => string,
	signal: AbortSignal,
): void {
	const canvas = map.getCanvas();
	let lastPoint: { x: number; y: number } | null = null;

	canvas.addEventListener('mousedown', (event: MouseEvent) => {
		if (event.button !== 1) return;
		event.preventDefault();
		lastPoint = { x: event.clientX, y: event.clientY };
		canvas.style.cursor = 'grabbing';
	});

	window.addEventListener(
		'mousemove',
		(event: MouseEvent) => {
			if (!lastPoint) return;
			map.panBy([lastPoint.x - event.clientX, lastPoint.y - event.clientY], { animate: false });
			lastPoint = { x: event.clientX, y: event.clientY };
		},
		{ signal },
	);

	window.addEventListener(
		'mouseup',
		(event: MouseEvent) => {
			if (event.button !== 1 || !lastPoint) return;
			lastPoint = null;
			canvas.style.cursor = getToolMode() === 'pan' ? '' : 'crosshair';
		},
		{ signal },
	);

	// Evita o menu/autoscroll do navegador no clique do meio
	canvas.addEventListener('auxclick', (event: MouseEvent) => event.preventDefault());
}
