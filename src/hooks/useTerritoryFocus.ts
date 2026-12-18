import type { Feature } from 'geojson';
import { useEffect, useRef, useState } from 'react';
import { getBranding } from '@/lib/branding/brandingService';
import {
	getCountryOutline,
	getMunicipalityGeometry,
	getStateOutline,
	listTerritoryStates,
} from '@/lib/territories/territoryService';
import type { TerritoryMunicipalityItem, TerritoryStateItem } from '@/types/api';

type Bounds = [number, number, number, number];

// Tudo o que o mapa da nova AOI precisa saber do território: UF e município escolhidos, os contornos
// (país, UF e município) e a caixa para onde o mapa deve voar. Cada contorno é buscado quando a escolha muda.
export function useTerritoryFocus() {
	const [selectedUf, setSelectedUf] = useState('');
	const [selectedMunicipality, setSelectedMunicipality] = useState<TerritoryMunicipalityItem | null>(null);
	const [municipalityShape, setMunicipalityShape] = useState<Feature | null>(null);
	const [stateShape, setStateShape] = useState<Feature | null>(null);
	const [countryShape, setCountryShape] = useState<Feature | null>(null);
	const statesRef = useRef<TerritoryStateItem[]>([]);

	const [focusBounds, setFocusBounds] = useState<Bounds | null>(null);
	// O número muda a cada pedido de foco, para o mapa voar de novo mesmo para a mesma caixa
	const [focusSequence, setFocusSequence] = useState(0);

	function focusOnBounds(bounds: Bounds) {
		setFocusBounds(bounds);
		setFocusSequence((previous) => previous + 1);
	}

	function selectUf(uf: string) {
		setSelectedUf(uf);
		const state = statesRef.current.find((item) => item.ufCode === uf);
		if (state) focusOnBounds(state.bbox);
	}

	// UF padrão definida pelo administrador (Identidade Visual): já abre o mapa nela
	useEffect(() => {
		let active = true;
		void (async () => {
			try {
				const [branding, states] = await Promise.all([getBranding(), listTerritoryStates()]);
				if (!active) return;
				statesRef.current = states.items;
				const uf = states.items.find((st) => st.ufCode === branding.defaultUf) ?? states.items[0];
				if (uf) {
					setSelectedUf(uf.ufCode);
					focusOnBounds(uf.bbox);
				}
			} catch {
				// Sem UF padrão: o operador escolhe manualmente
			}
		})();
		return () => {
			active = false;
		};
	}, []);

	// Divisão territorial real do município em foco
	useEffect(() => {
		if (!selectedMunicipality) {
			setMunicipalityShape(null);
			return;
		}
		let active = true;
		void (async () => {
			try {
				const shape = await getMunicipalityGeometry(selectedMunicipality.ibgeCode);
				if (active) setMunicipalityShape(shape as unknown as Feature);
			} catch {
				if (active) setMunicipalityShape(null);
			}
		})();
		return () => {
			active = false;
		};
	}, [selectedMunicipality]);

	// Fronteira nacional (uma vez)
	useEffect(() => {
		let active = true;
		void (async () => {
			try {
				const shape = await getCountryOutline();
				if (active) setCountryShape(shape as unknown as Feature);
			} catch {
				// Camada opcional
			}
		})();
		return () => {
			active = false;
		};
	}, []);

	// Contorno da UF selecionada
	useEffect(() => {
		if (!selectedUf) {
			setStateShape(null);
			return;
		}
		let active = true;
		void (async () => {
			try {
				const shape = await getStateOutline(selectedUf);
				if (active) setStateShape(shape as unknown as Feature);
			} catch {
				if (active) setStateShape(null);
			}
		})();
		return () => {
			active = false;
		};
	}, [selectedUf]);

	return {
		selectedUf,
		selectedMunicipality,
		setSelectedMunicipality,
		municipalityShape,
		stateShape,
		countryShape,
		focusBounds,
		focusSequence,
		focusOnBounds,
		selectUf,
	};
}
