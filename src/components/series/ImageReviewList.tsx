'use client';

import { useCallback, useEffect, useState } from 'react';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { messageFromError } from '@/lib/api/problemDetails';
import { decideImageReview, listImageReviews } from '@/lib/series/seriesService';
import type { ImageReviewItem } from '@/types/api';

export interface ImageReviewListProps {
	seriesId: string;
	canDecide: boolean;
	// Muda quando um pacote termina: é quando podem aparecer imagens novas para conferir
	refreshKey: string;
	// Chamado quando a última imagem em aberto recebe resposta
	onAllAnswered: () => void;
}

// Imagens em que o sistema ficou em dúvida se há nuvem sobre o lote: quem decide é o analista
export function ImageReviewList({ seriesId, canDecide, refreshKey, onAllAnswered }: ImageReviewListProps) {
	const [items, setItems] = useState<ImageReviewItem[]>([]);
	const [savingId, setSavingId] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const load = useCallback(async () => {
		try {
			setItems(await listImageReviews(seriesId));
		} catch (err) {
			setError(messageFromError(err, 'Não foi possível carregar as imagens para conferir.'));
		}
	}, [seriesId]);

	useEffect(() => {
		void load();
	}, [load, refreshKey]);

	async function answer(item: ImageReviewItem, decision: 'approved' | 'rejected') {
		setSavingId(item.id);
		setError(null);
		try {
			const saved = await decideImageReview(seriesId, item.id, decision);
			const next = items.map((current) => (current.id === saved.id ? saved : current));
			setItems(next);
			if (item.decision === null && next.every((current) => current.decision !== null)) {
				onAllAnswered();
			}
		} catch (err) {
			setError(messageFromError(err, 'Não foi possível registrar a resposta.'));
		} finally {
			setSavingId(null);
		}
	}

	if (items.length === 0) {
		return error ? <AlertBanner variant="error" message={error} /> : null;
	}

	const waiting = items.filter((item) => item.decision === null).length;
	return (
		<section aria-label="Conferência de nuvem" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-3">
			<p className="font-semibold text-amber-900">
				{waiting > 0 ? `Há nuvem sobre o lote? ${waiting} imagem(ns) para conferir` : 'Imagens conferidas'}
			</p>
			<p className="text-amber-900">
				Aprove se o lote aparece bem. Ao recusar, o sistema procura outra foto do mesmo ano. O pacote é gerado de novo quando
				todas tiverem resposta.
			</p>
			{error ? <AlertBanner variant="error" message={error} /> : null}
			<ul className="flex flex-wrap gap-3">
				{items.map((item) => {
					const taken = item.acquiredAt.split('-').reverse().join('/');
					return (
						<li key={item.id} className="w-56 space-y-1 rounded-lg border border-slate-200 bg-white p-2">
							{
								// eslint-disable-next-line @next/next/no-img-element
							}
							<img src={item.thumbnailDataUri} alt={`Lote em ${taken}`} className="h-52 w-full object-contain" />
							<p className="font-medium">
								{item.year} - {taken}
							</p>
							{item.decision === null ? null : (
								<Badge variant={item.decision === 'approved' ? 'success' : 'danger'}>
									{item.decision === 'approved' ? 'Aprovada' : 'Recusada'}
								</Badge>
							)}
							{canDecide ? (
								<div className="flex gap-2">
									{item.decision === 'approved' ? null : (
										<Button type="button" size="sm" onClick={() => void answer(item, 'approved')} disabled={savingId !== null}>
											Aprovar
										</Button>
									)}
									{item.decision === 'rejected' ? null : (
										<Button type="button" size="sm" variant="outline" onClick={() => void answer(item, 'rejected')} disabled={savingId !== null}>
											Recusar
										</Button>
									)}
								</div>
							) : null}
						</li>
					);
				})}
			</ul>
		</section>
	);
}
