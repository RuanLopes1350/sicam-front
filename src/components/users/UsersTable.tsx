'use client';

import { ChevronLeft, ChevronRight, Edit3, ShieldAlert, UserCheck, UserX } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Spinner } from '@/components/ui/Spinner';
import { ROLE_BADGE_VARIANTS, ROLE_LABELS } from '@/lib/auth/rbac';
import { formatDateTimePtBr } from '@/lib/utils/formatters';
import type { UserAccountItem } from '@/types/api';

const USERS_PAGE_SIZE = 20;

export interface UsersTableProps {
	users: readonly UserAccountItem[];
	totalCountBeforeSearch: number;
	currentUserId: string | null;
	isLoading: boolean;
	onEdit: (user: UserAccountItem) => void;
	onToggleStatus: (user: UserAccountItem) => void;
}

export function UsersTable({
	users,
	totalCountBeforeSearch,
	currentUserId,
	isLoading,
	onEdit,
	onToggleStatus,
}: UsersTableProps) {
	const [page, setPage] = useState(1);
	const totalPages = Math.max(1, Math.ceil(users.length / USERS_PAGE_SIZE));
	// Volta à 1ª página quando filtros/busca alteram o conjunto exibido
	useEffect(() => {
		setPage(1);
	}, [users.length]);
	const safePage = Math.min(page, totalPages);
	const pageUsers = users.slice((safePage - 1) * USERS_PAGE_SIZE, safePage * USERS_PAGE_SIZE);
	const activeCount = users.filter((user) => user.active).length;
	const inactiveCount = users.length - activeCount;

	return (
		<Card>
			<CardHeader className="flex-row flex-wrap items-center justify-between gap-3 space-y-0">
				<div className="space-y-1">
					<CardTitle>Contas de Operadores Cadastradas</CardTitle>
					<CardDescription>
						Controle RBAC estrito e revogação imediata de sessões ao desativar um acesso (RF-03).
					</CardDescription>
				</div>

				<div className="flex flex-wrap items-center gap-2 text-xs">
					<Badge variant="neutral">
						Exibindo {users.length} de {totalCountBeforeSearch}
					</Badge>
					<Badge variant="success">Ativos: {activeCount}</Badge>
					<Badge variant={inactiveCount > 0 ? 'danger' : 'neutral'}>
						Desativados: {inactiveCount}
					</Badge>
				</div>
			</CardHeader>

			<CardContent className="p-0">
				{isLoading && users.length === 0 ? (
					<div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-600">
						<Spinner size="md" />
						<span>Carregando lista de operadores...</span>
					</div>
				) : users.length === 0 ? (
					<div className="px-6 py-10 text-center text-sm text-slate-500">
						Nenhum operador encontrado para os filtros informados.
					</div>
				) : (
					<>
					<div className="hidden overflow-x-auto md:block">
						<table className="min-w-full divide-y divide-slate-200 text-left text-sm">
							<thead className="bg-surface-subtle text-[11px] font-bold uppercase tracking-wider text-slate-600">
								<tr>
									<th scope="col" className="px-4 py-3">
										Operador
									</th>
									<th scope="col" className="px-4 py-3">
										Matrícula
									</th>
									<th scope="col" className="px-4 py-3">
										Perfil RBAC
									</th>
									<th scope="col" className="px-4 py-3">
										Status
									</th>
									<th scope="col" className="px-4 py-3">
										Último Acesso (UTC)
									</th>
									<th scope="col" className="px-4 py-3 text-right">
										Ações
									</th>
								</tr>
							</thead>
							<tbody className="divide-y divide-slate-100 bg-white">
								{pageUsers.map((user) => {
									const isSelf = currentUserId !== null && user.id === currentUserId;
									const disableDeactivateSelf = isSelf && user.active;

									return (
										<tr
											key={user.id}
											className={!user.active ? 'bg-slate-50/70 text-slate-500' : 'hover:bg-slate-50/60'}
										>
											<td className="px-4 py-3">
												<div className="flex flex-wrap items-center gap-2">
													<span className="font-medium text-slate-900">
														{user.fullName}
													</span>
													{isSelf ? <Badge variant="info">Sua conta</Badge> : null}
												</div>
												<div className="text-xs text-slate-500">{user.email}</div>
											</td>

											<td className="whitespace-nowrap px-4 py-3 font-mono text-xs font-semibold text-slate-700">
												{user.registrationCode}
											</td>

											<td className="whitespace-nowrap px-4 py-3">
												<Badge variant={ROLE_BADGE_VARIANTS[user.role]}>
													{ROLE_LABELS[user.role]}
												</Badge>
											</td>

											<td className="whitespace-nowrap px-4 py-3">
												{user.active ? (
													<Badge variant="success">Ativo</Badge>
												) : (
													<Badge variant="danger">Desativado</Badge>
												)}
											</td>

											<td className="whitespace-nowrap px-4 py-3 font-mono text-xs text-slate-600">
												{user.lastLoginAt ? formatDateTimePtBr(user.lastLoginAt) : 'Nunca acessou'}
											</td>

											<td className="whitespace-nowrap px-4 py-3 text-right">
												<div className="inline-flex items-center gap-2">
													<Button
														size="sm"
														variant="outline"
														onClick={() => onEdit(user)}
													>
														<Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
														Editar
													</Button>

													<Button
														size="sm"
														variant={user.active ? 'danger' : 'outline'}
														disabled={disableDeactivateSelf}
														title={
															disableDeactivateSelf
																? 'Por segurança, você não pode desativar a própria conta ativa.'
																: undefined
														}
														onClick={() => onToggleStatus(user)}
													>
														{disableDeactivateSelf ? (
															<ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
														) : user.active ? (
															<UserX className="h-3.5 w-3.5" aria-hidden="true" />
														) : (
															<UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
														)}
														{user.active ? 'Desativar' : 'Reativar'}
													</Button>
												</div>
											</td>
										</tr>
									);
								})}
							</tbody>
						</table>
					</div>
					<ul className="divide-y divide-surface-border md:hidden">
						{pageUsers.map((user) => {
							const isSelf = currentUserId !== null && user.id === currentUserId;
							const disableDeactivateSelf = isSelf && user.active;
							return (
								<li key={user.id} className={user.active ? 'p-4' : 'bg-surface-subtle p-4 text-slate-500'}>
									<div className="flex flex-wrap items-start justify-between gap-2">
										<div className="min-w-0">
											<p className="break-words text-sm font-semibold text-slate-900">{user.fullName}</p>
											<p className="break-all text-xs text-slate-500">{user.email}</p>
										</div>
										<div className="flex flex-wrap gap-1.5">
											<Badge variant={ROLE_BADGE_VARIANTS[user.role]}>{ROLE_LABELS[user.role]}</Badge>
											<Badge variant={user.active ? 'success' : 'danger'}>{user.active ? 'Ativo' : 'Desativado'}</Badge>
											{isSelf ? <Badge variant="info">Sua conta</Badge> : null}
										</div>
									</div>
									<p className="mt-2 font-mono text-[11px] text-slate-600">
										{user.registrationCode} · {user.lastLoginAt ? formatDateTimePtBr(user.lastLoginAt) : 'Nunca acessou'}
									</p>
									<div className="mt-3 grid grid-cols-2 gap-2">
										<Button size="sm" variant="outline" onClick={() => onEdit(user)}>
											<Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
											Editar
										</Button>
										<Button
											size="sm"
											variant={user.active ? 'danger' : 'outline'}
											disabled={disableDeactivateSelf}
											onClick={() => onToggleStatus(user)}
										>
											{user.active ? <UserX className="h-3.5 w-3.5" aria-hidden="true" /> : <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />}
											{user.active ? 'Desativar' : 'Reativar'}
										</Button>
									</div>
								</li>
							);
						})}
					</ul>
					{totalPages > 1 ? (
						<div className="flex flex-wrap items-center justify-between gap-3 border-t border-surface-border bg-surface-subtle/70 px-4 py-3 text-xs text-slate-600 sm:px-5">
							<span>
								Página <strong>{safePage}</strong> de <strong>{totalPages}</strong>
							</span>
							<div className="flex items-center gap-2">
								<Button size="sm" variant="outline" disabled={safePage <= 1} onClick={() => setPage(safePage - 1)}>
									<ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
									Anterior
								</Button>
								<Button size="sm" variant="outline" disabled={safePage >= totalPages} onClick={() => setPage(safePage + 1)}>
									Próxima
									<ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
								</Button>
							</div>
						</div>
					) : null}
					</>
				)}
			</CardContent>
		</Card>
	);
}
