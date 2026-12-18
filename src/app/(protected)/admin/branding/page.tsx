'use client';

import { ImageIcon, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RequireAuth } from '@/components/auth/RequireAuth';
import { PageHeader } from '@/components/layout/PageHeader';
import { AlertBanner } from '@/components/ui/AlertBanner';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { messageFromError } from '@/lib/api/problemDetails';
import { listTerritoryStates } from '@/lib/territories/territoryService';
import { fetchBrandingLogo, fileToLogoBody, getBranding, updateBranding } from '@/lib/branding/brandingService';
import type { BrandingResponse } from '@/types/api';

// O navegador tenta abrir a imagem; se não conseguir, o arquivo está corrompido ou não é uma imagem de verdade
async function assertBrowserCanDecodeImage(file: File): Promise<void> {
	const url = URL.createObjectURL(file);
	try {
		await new Promise<void>((resolve, reject) => {
			const img = new Image();
			img.onload = () => resolve();
			img.onerror = () => reject(new Error('O arquivo não é uma imagem PNG/JPEG válida.'));
			img.src = url;
		});
	} finally {
		URL.revokeObjectURL(url);
	}
}

function BrandingContent() {
	const [branding, setBranding] = useState<BrandingResponse | null>(null);
	const [name, setName] = useState('');
	const [subtitle, setSubtitle] = useState('');
	const [defaultUf, setDefaultUf] = useState('RO');
	const [ufOptions, setUfOptions] = useState<Array<{ ufCode: string; name: string }>>([]);
	const [logoUrl, setLogoUrl] = useState<string | null>(null);
	const [pendingFile, setPendingFile] = useState<File | null>(null);
	const [removeLogo, setRemoveLogo] = useState(false);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [ok, setOk] = useState<string | null>(null);
	const fileRef = useRef<HTMLInputElement>(null);

	const load = useCallback(async () => {
		try {
			const b = await getBranding();
			setBranding(b);
			setName(b.organizationName);
			setSubtitle(b.organizationSubtitle ?? '');
			setDefaultUf(b.defaultUf);
			try {
				setUfOptions((await listTerritoryStates()).items);
			} catch {
				setUfOptions([{ ufCode: b.defaultUf, name: b.defaultUf }]);
			}
			const blob = b.hasLogo ? await fetchBrandingLogo() : null;
			setLogoUrl((prev) => {
				if (prev) URL.revokeObjectURL(prev);
				return blob ? URL.createObjectURL(blob) : null;
			});
		} catch (err) {
			setError(messageFromError(err, 'Não foi possível carregar a identidade visual.'));
		}
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	const pendingUrl = useMemo(() => (pendingFile ? URL.createObjectURL(pendingFile) : null), [pendingFile]);
	useEffect(() => () => {
		if (pendingUrl) URL.revokeObjectURL(pendingUrl);
	}, [pendingUrl]);
	const previewUrl = pendingUrl ?? (removeLogo ? null : logoUrl);

	// Confere no navegador se o arquivo é mesmo uma imagem legível antes de enviar
	async function handlePick(file: File | null) {
		setError(null);
		setOk(null);
		setRemoveLogo(false);
		if (!file) {
			setPendingFile(null);
			return;
		}
		try {
			await fileToLogoBody(file); // tipo e tamanho
			await assertBrowserCanDecodeImage(file);
			setPendingFile(file);
		} catch (err) {
			setPendingFile(null);
			if (fileRef.current) fileRef.current.value = '';
			setError(err instanceof Error ? err.message : 'Arquivo inválido.');
		}
	}

	async function handleSave() {
		setBusy(true);
		setError(null);
		setOk(null);
		try {
			const logo = pendingFile ? await fileToLogoBody(pendingFile) : removeLogo ? null : undefined;
			await updateBranding({
				organizationName: name.trim(),
				organizationSubtitle: subtitle.trim() || null,
				defaultUf,
				...(logo !== undefined ? { logo } : {}),
			});
			setPendingFile(null);
			setRemoveLogo(false);
			if (fileRef.current) fileRef.current.value = '';
			setOk('Identidade visual atualizada. Os próximos PDFs já saem com ela.');
			await load();
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Falha ao salvar.');
		} finally {
			setBusy(false);
		}
	}

	if (!branding) {
		return error ? (
			<AlertBanner variant="error" message={error} />
		) : (
			<div className="flex justify-center py-16">
				<Spinner />
			</div>
		);
	}

	return (
		<div className="space-y-5">
			<PageHeader
				title="Identidade visual"
				description="Logo e nome da organização impressos no cabeçalho dos PDFs e das pranchas (carta-imagem e série multitemporal)."
			/>
			{error ? <AlertBanner variant="error" message={error} /> : null}
			{ok ? <AlertBanner variant="success" message={ok} /> : null}
			<Card>
				<CardHeader>
					<CardTitle>Cabeçalho dos documentos</CardTitle>
					<CardDescription>
						PNG ou JPEG até 1 MB; fundo transparente (PNG) funciona melhor. A imagem é reduzida a no máximo 800 px.
					</CardDescription>
				</CardHeader>
				<CardContent className="space-y-4 text-sm">
					<div className="grid gap-4 sm:grid-cols-2">
						<label className="space-y-1">
							<span className="block text-xs font-medium text-slate-700">Nome da organização</span>
							<input
								className="w-full rounded-md border border-slate-300 px-3 py-2"
								value={name}
								maxLength={120}
								onChange={(e) => setName(e.target.value)}
							/>
						</label>
						<label className="space-y-1">
							<span className="block text-xs font-medium text-slate-700">Subtítulo (opcional)</span>
							<input
								className="w-full rounded-md border border-slate-300 px-3 py-2"
								value={subtitle}
								maxLength={160}
								placeholder="Ex.: unidade, comando ou secretaria"
								onChange={(e) => setSubtitle(e.target.value)}
							/>
						</label>
						<label className="space-y-1">
							<span className="block text-xs font-medium text-slate-700">Estado padrão do sistema</span>
							<select
								className="w-full rounded-md border border-slate-300 bg-white px-3 py-2"
								value={defaultUf}
								onChange={(e) => setDefaultUf(e.target.value)}
							>
								{ufOptions.map((st) => (
									<option key={st.ufCode} value={st.ufCode}>
										{st.ufCode} - {st.name}
									</option>
								))}
							</select>
							<span className="block text-[11px] text-slate-500">
								Os operadores já abrem o mapa e a busca de municípios neste estado.
							</span>
						</label>
					</div>
					<div className="flex flex-wrap items-center gap-4">
						<div className="flex h-24 w-48 items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50">
							{previewUrl ? (
								// biome-ignore lint/performance/noImgElement: pré-visualização local (blob:)
								<img src={previewUrl} alt="Pré-visualização do logo" className="max-h-20 max-w-44 object-contain" />
							) : (
								<span className="flex items-center gap-2 text-xs text-slate-500">
									<ImageIcon className="h-4 w-4" aria-hidden="true" /> Sem logo
								</span>
							)}
						</div>
						<div className="flex flex-wrap gap-2">
							<input
								ref={fileRef}
								type="file"
								accept="image/png,image/jpeg"
								className="hidden"
								onChange={(e) => void handlePick(e.target.files?.[0] ?? null)}
							/>
							<Button size="sm" variant="outline" onClick={() => fileRef.current?.click()}>
								<Upload className="h-3.5 w-3.5" aria-hidden="true" />
								Escolher logo
							</Button>
							{(branding.hasLogo || pendingFile) && !removeLogo ? (
								<Button
									size="sm"
									variant="outline"
									onClick={() => {
										setPendingFile(null);
										setRemoveLogo(Boolean(branding.hasLogo));
										if (fileRef.current) fileRef.current.value = '';
									}}
								>
									<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
									Remover logo
								</Button>
							) : null}
						</div>
					</div>
					<div>
						<Button onClick={() => void handleSave()} isLoading={busy} disabled={name.trim().length < 2}>
							Salvar
						</Button>
					</div>
				</CardContent>
			</Card>
		</div>
	);
}

export default function AdminBrandingPage() {
	return (
		<RequireAuth allowedRoles={['admin']}>
			<BrandingContent />
		</RequireAuth>
	);
}
