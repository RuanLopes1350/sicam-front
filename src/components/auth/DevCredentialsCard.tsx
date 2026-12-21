'use client';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import type { DevLogin } from '@/config/devLogins';

export interface DevCredentialsCardProps {
	logins: DevLogin[];
	onPick: (login: DevLogin) => void;
}

// Atalho de desenvolvimento: um clique preenche o e-mail e a senha do formulário (não entra sozinho)
export function DevCredentialsCard({ logins, onPick }: DevCredentialsCardProps) {
	if (logins.length === 0) {
		return null;
	}

	return (
		<Card className="w-full max-w-sm shadow-sm">
			<CardHeader>
				<CardTitle className="text-sm">Contas de teste</CardTitle>
				<CardDescription>Só no modo de desenvolvimento. Clique para preencher.</CardDescription>
			</CardHeader>
			<CardContent className="space-y-2 pt-4">
				{logins.map((login) => (
					<button
						key={login.email}
						type="button"
						onClick={() => onPick(login)}
						className="flex w-full items-center justify-between gap-3 rounded-md border border-slate-200 px-3 py-2 text-left text-sm hover:bg-slate-50 focus:outline-none focus:ring-2 focus:ring-brand-500"
					>
						<span className="font-medium text-slate-800">{login.label}</span>
						<span className="truncate text-xs text-slate-500">{login.email}</span>
					</button>
				))}
			</CardContent>
		</Card>
	);
}
