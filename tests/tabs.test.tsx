// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Tabs, type TabItem } from '@/components/ui/Tabs';

afterEach(cleanup);

const TABS: TabItem[] = [
	{ id: 'a', label: 'Primeira', content: <p>conteúdo A</p> },
	{ id: 'b', label: 'Segunda', badge: 3, content: <p>conteúdo B</p> },
	{ id: 'c', label: 'Terceira', content: <p>conteúdo C</p> },
];
const selectedTab = () => screen.getAllByRole('tab').find((tab) => tab.getAttribute('aria-selected') === 'true')!.textContent;

describe('abas', () => {
	it('abre na primeira, troca ao clicar e mostra só o painel da aba aberta', () => {
		render(<Tabs tabs={TABS} />);

		expect(screen.getByText('conteúdo A')).toBeTruthy();
		expect(screen.queryByText('conteúdo B')).toBeNull();

		fireEvent.click(screen.getByRole('tab', { name: /Segunda/ }));

		expect(screen.getByText('conteúdo B')).toBeTruthy();
		expect(screen.queryByText('conteúdo A')).toBeNull();
		expect(screen.getByRole('tabpanel').getAttribute('aria-labelledby')).toBe(screen.getByRole('tab', { name: /Segunda/ }).id);
	});

	it('começa na aba pedida em defaultValue e mostra o número ao lado do nome', () => {
		render(<Tabs tabs={TABS} defaultValue="b" />);

		expect(screen.getByText('conteúdo B')).toBeTruthy();
		expect(screen.getByRole('tab', { name: /Segunda/ }).textContent).toContain('3');
	});

	it('controlada: quem usa guarda a aba e é avisado a cada troca', () => {
		const onChange = vi.fn();
		function Controlled() {
			const [value, setValue] = useState('c');
			return <Tabs tabs={TABS} value={value} onChange={(id) => { onChange(id); setValue(id); }} />;
		}
		render(<Controlled />);
		expect(screen.getByText('conteúdo C')).toBeTruthy();

		fireEvent.click(screen.getByRole('tab', { name: /Primeira/ }));

		expect(onChange).toHaveBeenCalledWith('a');
		expect(screen.getByText('conteúdo A')).toBeTruthy();
	});

	it('com keepMounted as outras abas continuam montadas, só escondidas', () => {
		render(<Tabs tabs={TABS} keepMounted />);

		expect(screen.getByText('conteúdo B', { selector: 'p' }).closest('[role="tabpanel"]')!.hasAttribute('hidden')).toBe(true);
		expect(screen.getByText('conteúdo A').closest('[role="tabpanel"]')!.hasAttribute('hidden')).toBe(false);
	});

	it('setas, Home e End movem entre as abas, dando a volta nas pontas; outras teclas não fazem nada', () => {
		render(<Tabs tabs={TABS} />);
		const first = screen.getByRole('tab', { name: /Primeira/ });

		fireEvent.keyDown(first, { key: 'ArrowRight' });
		expect(selectedTab()).toContain('Segunda');
		fireEvent.keyDown(screen.getByRole('tab', { name: /Segunda/ }), { key: 'End' });
		expect(selectedTab()).toContain('Terceira');
		fireEvent.keyDown(screen.getByRole('tab', { name: /Terceira/ }), { key: 'ArrowRight' });
		expect(selectedTab()).toContain('Primeira');
		fireEvent.keyDown(screen.getByRole('tab', { name: /Primeira/ }), { key: 'ArrowLeft' });
		expect(selectedTab()).toContain('Terceira');
		fireEvent.keyDown(screen.getByRole('tab', { name: /Terceira/ }), { key: 'ArrowLeft' });
		expect(selectedTab()).toContain('Segunda');
		fireEvent.keyDown(screen.getByRole('tab', { name: /Segunda/ }), { key: 'Home' });
		expect(selectedTab()).toContain('Primeira');
		fireEvent.keyDown(screen.getByRole('tab', { name: /Primeira/ }), { key: 'a' });
		expect(selectedTab()).toContain('Primeira');
	});

	it('valor desconhecido cai na primeira aba, e sem nenhuma aba não quebra', () => {
		const { rerender } = render(<Tabs tabs={TABS} value="nao-existe" />);
		expect(screen.getByText('conteúdo A')).toBeTruthy();

		rerender(<Tabs tabs={[]} />);
		expect(screen.queryByRole('tab')).toBeNull();
	});
});
