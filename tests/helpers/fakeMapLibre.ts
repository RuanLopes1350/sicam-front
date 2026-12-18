// MapLibre de mentira para os testes: não desenha nada, só guarda o que o componente pediu.
// Assim dá para conferir camadas e dados e simular cliques sem WebGL.
type Handler = (event?: unknown) => void;

interface Registration {
	event: string;
	layer: string | null;
	handler: Handler;
}

export class FakeSource {
	constructor(public spec: Record<string, unknown>) {}

	setData(data: unknown) {
		this.spec = { ...this.spec, data };
	}

	updateImage(image: Record<string, unknown>) {
		this.spec = { ...this.spec, ...image };
	}

	setTiles(tiles: string[]) {
		this.spec = { ...this.spec, tiles };
	}
}

export class FakeMap {
	static instances: FakeMap[] = [];

	sources = new Map<string, FakeSource>();
	layers: Array<Record<string, unknown>> = [];
	registrations: Registration[] = [];
	controls: unknown[] = [];
	canvas = document.createElement('canvas');
	removed = false;
	styleLoaded = true;
	lastBounds: unknown = null;
	lastStyle: unknown = null;
	camera = { center: { lng: -63.9, lat: -8.76 }, zoom: 12, bearing: 0, pitch: 0 };
	// Os testes podem trocar para simular falhas do mapa real
	failOnAddSource = false;
	// Estilo atual do mapa: nulo simula um estilo que ainda não carregou
	style: unknown = {};
	panCalls: Array<[number, number]> = [];
	lastFitOptions: unknown = null;
	// Resposta de cameraForBounds: nulo simula limites sem enquadramento possível
	cameraForBoundsResult: { zoom?: number } | null = { zoom: 9 };
	minZoom: number | null = null;
	maxBounds: unknown = null;

	doubleClickZoom = { enabled: true, enable: () => this.setDoubleClick(true), disable: () => this.setDoubleClick(false) };
	dragPan = { enable: () => {}, disable: () => {} };
	scrollZoom = { enable: () => {}, disable: () => {} };

	constructor(public options: Record<string, unknown>) {
		this.lastStyle = options.style;
		FakeMap.instances.push(this);
	}

	static reset() {
		FakeMap.instances = [];
		FakeMarker.instances = [];
	}

	static last(): FakeMap {
		return FakeMap.instances[FakeMap.instances.length - 1]!;
	}

	private setDoubleClick(enabled: boolean) {
		this.doubleClickZoom.enabled = enabled;
	}

	on(event: string, layerOrHandler: string | Handler, handler?: Handler) {
		if (typeof layerOrHandler === 'string') {
			this.registrations.push({ event, layer: layerOrHandler, handler: handler! });
		} else {
			this.registrations.push({ event, layer: null, handler: layerOrHandler });
		}
		return this;
	}

	once(event: string, handler: Handler) {
		return this.on(event, handler);
	}

	off(event: string, handler: Handler) {
		this.registrations = this.registrations.filter((item) => item.event !== event || item.handler !== handler);
		return this;
	}

	// Dispara os ouvintes de um evento (opcionalmente os de uma camada)
	fire(event: string, payload?: unknown, layer: string | null = null) {
		for (const item of [...this.registrations]) {
			if (item.event === event && item.layer === layer) {
				item.handler(payload);
			}
		}
	}

	addControl(control: unknown) {
		this.controls.push(control);
		return this;
	}

	addSource(id: string, spec: Record<string, unknown>) {
		if (this.failOnAddSource) {
			throw new Error('estilo em transição');
		}
		this.sources.set(id, new FakeSource(spec));
	}

	getSource(id: string) {
		return this.sources.get(id);
	}

	removeSource(id: string) {
		this.sources.delete(id);
	}

	addLayer(layer: Record<string, unknown>, beforeId?: string) {
		const position = beforeId ? this.layers.findIndex((item) => item.id === beforeId) : -1;
		if (position >= 0) {
			this.layers.splice(position, 0, layer);
		} else {
			this.layers.push(layer);
		}
	}

	getLayer(id: string) {
		return this.layers.find((item) => item.id === id);
	}

	removeLayer(id: string) {
		this.layers = this.layers.filter((item) => item.id !== id);
	}

	moveLayer() {}

	setPaintProperty(id: string, name: string, value: unknown) {
		const layer = this.getLayer(id);
		if (layer) {
			layer.paint = { ...(layer.paint as object), [name]: value };
		}
	}

	setLayoutProperty(id: string, name: string, value: unknown) {
		const layer = this.getLayer(id);
		if (layer) {
			layer.layout = { ...(layer.layout as object), [name]: value };
		}
	}

	setFilter(id: string, filter: unknown) {
		const layer = this.getLayer(id);
		if (layer) {
			layer.filter = filter;
		}
	}

	// Trocar o estilo apaga fontes e camadas, como no MapLibre de verdade
	setStyle(style: unknown) {
		this.lastStyle = style;
		this.sources.clear();
		this.layers = [];
	}

	getStyle() {
		return this.style;
	}

	panBy(offset: [number, number]) {
		this.panCalls.push(offset);
	}

	isStyleLoaded() {
		return this.styleLoaded;
	}

	loaded() {
		return this.styleLoaded;
	}

	getCanvas() {
		return this.canvas;
	}

	getContainer() {
		return this.options.container as HTMLElement;
	}

	getCenter() {
		return this.camera.center;
	}

	getZoom() {
		return this.camera.zoom;
	}

	getBearing() {
		return this.camera.bearing;
	}

	getPitch() {
		return this.camera.pitch;
	}

	jumpTo(camera: Record<string, unknown>) {
		Object.assign(this.camera, camera);
		this.fire('move', { target: this });
	}

	easeTo(camera: Record<string, unknown>) {
		this.jumpTo(camera);
	}

	flyTo(camera: Record<string, unknown>) {
		this.jumpTo(camera);
	}

	fitBounds(bounds: unknown, options?: unknown) {
		this.lastBounds = bounds;
		this.lastFitOptions = options;
	}

	cameraForBounds() {
		return this.cameraForBoundsResult;
	}

	setMinZoom(zoom: number) {
		this.minZoom = zoom;
	}

	setMaxBounds(bounds: unknown) {
		this.maxBounds = bounds;
	}

	// Projeção simplificada: 1 grau = 1000 pixels
	project(point: [number, number]) {
		return { x: point[0] * 1000, y: point[1] * 1000 };
	}

	unproject(point: [number, number]) {
		return { lng: point[0] / 1000, lat: point[1] / 1000 };
	}

	queryRenderedFeatures() {
		return [];
	}

	resize() {}

	triggerRepaint() {}

	remove() {
		this.removed = true;
	}
}

export class FakeMarker {
	static instances: FakeMarker[] = [];

	removed = false;
	private point: [number, number] = [0, 0];
	private handlers = new Map<string, Handler>();
	element: HTMLElement;

	constructor(options: { element?: HTMLElement; draggable?: boolean } = {}) {
		this.element = options.element ?? document.createElement('div');
		FakeMarker.instances.push(this);
	}

	// Marcadores ainda visíveis no mapa
	static active(): FakeMarker[] {
		return FakeMarker.instances.filter((marker) => !marker.removed);
	}

	setLngLat(point: [number, number]) {
		this.point = point;
		return this;
	}

	getLngLat() {
		return { lng: this.point[0], lat: this.point[1] };
	}

	addTo(map: FakeMap) {
		map.getContainer().appendChild(this.element);
		return this;
	}

	on(event: string, handler: Handler) {
		this.handlers.set(event, handler);
		return this;
	}

	// Simula o usuário arrastando o marcador até um ponto
	dragTo(point: [number, number]) {
		this.point = point;
		this.handlers.get('dragend')?.();
	}

	getElement() {
		return this.element;
	}

	setPopup() {
		return this;
	}

	remove() {
		this.removed = true;
		this.element.remove();
		return this;
	}
}

export class FakeControl {
	constructor(public options?: unknown) {}
}

export const fakeMapLibre = {
	Map: FakeMap,
	Marker: FakeMarker,
	NavigationControl: FakeControl,
	ScaleControl: FakeControl,
	AttributionControl: FakeControl,
	Popup: FakeControl,
	setWorkerUrl: () => {},
};
