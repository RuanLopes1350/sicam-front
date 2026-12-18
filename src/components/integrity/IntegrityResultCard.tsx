'use client';

import { Check, Copy, ShieldAlert, ShieldCheck } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { MATCHED_ARTIFACT_LABELS } from '@/lib/integrity/integrityService';
import {
	formatAreaHa,
	formatDateTimePtBr,
	formatScale,
} from '@/lib/utils/formatters';
import type { IntegrityVerifyResponse } from '@/types/api';

export interface IntegrityResultCardProps {
	result: IntegrityVerifyResponse;
}

type VerifiedRecord = NonNullable<IntegrityVerifyResponse['record']>;

// Botão que copia o SHA-256 para a área de transferência e mostra "Copiado" por 2 segundos
function CopyShaButton({ sha256 }: { sha256: string }) {
	const [copied, setCopied] = useState(false);

	async function handleCopySha() {
		try {
			if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
				await navigator.clipboard.writeText(sha256);
				setCopied(true);
				setTimeout(() => setCopied(false), 2000);
			}
		} catch {
			// Ignora erro caso clipboard esteja bloqueado no contexto do navegador
		}
	}

	return (
		<Button size="sm" variant="outline" onClick={handleCopySha}>
			{copied ? (
				<>
					<Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
					Copiado
				</>
			) : (
				<>
					<Copy className="h-3.5 w-3.5" aria-hidden="true" />
					Copiar SHA-256
				</>
			)}
		</Button>
	);
}

// Um par "rótulo e valor" da lista de dados da emissão
function RecordField(props: { label: string; className?: string; valueClassName: string; children: ReactNode }) {
	return (
		<div className={props.className}>
			<dt className="font-semibold text-slate-500">{props.label}</dt>
			<dd className={`mt-0.5 ${props.valueClassName}`}>{props.children}</dd>
		</div>
	);
}

// Dados da emissão oficial encontrada (mostrados só quando o documento é autêntico)
function VerifiedRecordFields({ record }: { record: VerifiedRecord }) {
	return (
		<dl className="grid grid-cols-1 gap-4 rounded-xl border border-slate-200 bg-white p-4 text-xs sm:grid-cols-2 lg:grid-cols-3">
			<RecordField label="Protocolo Oficial" valueClassName="font-mono text-sm font-bold text-brand-900">
				{record.protocolCode}
			</RecordField>
			<RecordField label="Título / Caso" valueClassName="font-medium text-slate-900">
				{record.title}
			</RecordField>
			<RecordField label="Município IBGE & Versão" valueClassName="font-medium text-slate-900">
				{record.municipality}{' '}
				<Badge variant="frozen" className="ml-1">
					v{record.runVersion}
				</Badge>
			</RecordField>
			<RecordField label="Aquisição da Cena T0 (Anterior)" valueClassName="font-mono text-slate-800">
				{formatDateTimePtBr(record.t0AcquiredAt)} UTC
			</RecordField>
			<RecordField label="Aquisição da Cena T1 (Posterior)" valueClassName="font-mono text-slate-800">
				{formatDateTimePtBr(record.t1AcquiredAt)} UTC
			</RecordField>
			<RecordField label="Data de Emissão Congelada" valueClassName="font-mono text-slate-800">
				{formatDateTimePtBr(record.generatedAt)} UTC
			</RecordField>
			<RecordField label="Supressão / Desmatamento Líquido" valueClassName="font-semibold text-red-700">
				{formatAreaHa(record.deforestationHa)}
			</RecordField>
			<RecordField label="Regeneração Vegetal" valueClassName="font-semibold text-emerald-700">
				{formatAreaHa(record.regrowthHa)}
			</RecordField>
			<RecordField label="Escala & Formato da Prancha" valueClassName="font-mono text-slate-800">
				{formatScale(record.cartographicScale)} • {record.paperFormat}
			</RecordField>
			<RecordField label="Responsável pela Emissão" valueClassName="font-medium text-slate-900">
				{record.issuer.fullName} (Matrícula{' '}
				<span className="font-mono">{record.issuer.registrationCode}</span>)
			</RecordField>
			<RecordField
				label="Identificador de Exportação (UUID)"
				className="sm:col-span-2"
				valueClassName="break-all font-mono text-slate-700"
			>
				{record.exportId}
			</RecordField>
		</dl>
	);
}

// Orientação mostrada quando o documento não é reconhecido
function RejectedAdvice() {
	return (
		<div className="rounded-lg border border-red-200 bg-red-50/50 p-4 text-xs leading-relaxed text-red-900">
			<p className="font-semibold">Recomendações de custódia pericial:</p>
			<ul className="mt-1 list-disc space-y-1 pl-4">
				<li>
					Qualquer modificação de metadados, regravação em leitor de PDF ou alteração de 1 único byte invalida o hash SHA-256 original.
				</li>
				<li>
					Solicite ao setor emissor o pacote técnico `.zip` íntegro ou consulte novamente o protocolo oficial pela trilha de auditoria.
				</li>
			</ul>
		</div>
	);
}

export function IntegrityResultCard({ result }: IntegrityResultCardProps) {
	const isAuthentic = result.verified && result.record !== null;

	return (
		<Card className={isAuthentic ? 'border-emerald-300' : 'border-red-300'}>
			<CardHeader
				className={
					isAuthentic
						? 'flex-row flex-wrap items-center justify-between gap-3 space-y-0 bg-emerald-50/70'
						: 'flex-row flex-wrap items-center justify-between gap-3 space-y-0 bg-red-50/70'
				}
			>
				<div className="flex items-start gap-3">
					{isAuthentic ? (
						<ShieldCheck className="mt-0.5 h-6 w-6 shrink-0 text-emerald-700" aria-hidden="true" />
					) : (
						<ShieldAlert className="mt-0.5 h-6 w-6 shrink-0 text-red-700" aria-hidden="true" />
					)}
					<div className="space-y-1">
						<CardTitle className={isAuthentic ? 'text-emerald-950' : 'text-red-950'}>
							{isAuthentic
								? 'DOCUMENTO AUTÊNTICO - INTEGRIDADE CRIPTOGRÁFICA CONFIRMADA'
								: 'NÃO RECONHECIDO OU ADULTERADO - SEM LASTRO NO SICAM'}
						</CardTitle>
						<CardDescription className={isAuthentic ? 'text-emerald-800' : 'text-red-800'}>
							{isAuthentic
								? 'O resumo SHA-256 corresponde exatamente a uma emissão oficial congelada (FROZEN) do sistema.'
								: 'O resumo SHA-256 informado não coincide com nenhum artefato emitido ou sofreu alteração de conteúdo.'}
						</CardDescription>
					</div>
				</div>

				<div className="flex flex-wrap items-center gap-2">
					{isAuthentic ? (
						<Badge variant="success">VERIFICADO - ÍNTEGRO</Badge>
					) : (
						<Badge variant="danger">NÃO RECONHECIDO</Badge>
					)}
					{result.matchedArtifact ? (
						<Badge variant="frozen">{MATCHED_ARTIFACT_LABELS[result.matchedArtifact]}</Badge>
					) : null}
				</div>
			</CardHeader>

			<CardContent className="space-y-5">
				<div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3">
					<div className="min-w-0 flex-1">
						<p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
							Digest SHA-256 Calculado / Consultado
						</p>
						<p className="mt-0.5 break-all font-mono text-xs font-semibold text-slate-900">{result.sha256}</p>
					</div>
					<CopyShaButton sha256={result.sha256} />
				</div>

				{isAuthentic && result.record ? <VerifiedRecordFields record={result.record} /> : <RejectedAdvice />}
			</CardContent>
		</Card>
	);
}
