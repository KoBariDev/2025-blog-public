'use client'

import { useEffect, useRef, useState } from 'react'
import { Images, Trash2 } from 'lucide-react'
import { DialogModal } from '@/components/dialog-modal'

export type AlbumDialogState =
	| { kind: 'create' }
	| { kind: 'rename'; albumId: string; name: string }
	| { kind: 'delete'; albumId: string; name: string }
	| null

interface AlbumDialogProps {
	state: AlbumDialogState
	existingNames: string[]
	onClose: () => void
	onCreate: (name: string) => void
	onRename: (albumId: string, name: string) => void
	onDelete: (albumId: string) => void
}

/** 相册新建/改名/删除弹窗：主题变量 + 圆角玻璃，替代系统 prompt/confirm */
export default function AlbumDialog({ state, existingNames, onClose, onCreate, onRename, onDelete }: AlbumDialogProps) {
	const [name, setName] = useState('')
	const [error, setError] = useState('')
	const inputRef = useRef<HTMLInputElement>(null)

	useEffect(() => {
		if (!state) return
		setName(state.kind === 'rename' ? state.name : '')
		setError('')
		if (state.kind !== 'delete') {
			// 等入场动画后聚焦并全选，移动端不强制弹键盘时也可直接点
			const t = setTimeout(() => {
				inputRef.current?.focus()
				inputRef.current?.select()
			}, 120)
			return () => clearTimeout(t)
		}
	}, [state])

	if (!state) return null

	const validate = (value: string) => {
		const trimmed = value.trim()
		if (!trimmed) return '请输入相册名称'
		if (trimmed.length > 30) return '名称最多 30 个字'
		const duplicated = existingNames.some(n => n === trimmed && !(state.kind === 'rename' && n === state.name))
		if (duplicated) return '已有同名相册'
		return ''
	}

	const submit = () => {
		if (state.kind === 'delete') {
			onDelete(state.albumId)
			onClose()
			return
		}
		const message = validate(name)
		if (message) {
			setError(message)
			return
		}
		if (state.kind === 'create') onCreate(name.trim())
		else onRename(state.albumId, name.trim())
		onClose()
	}

	const title = state.kind === 'create' ? '新建相册' : state.kind === 'rename' ? '相册改名' : '删除相册'

	return (
		<DialogModal open onClose={onClose} className='w-full max-w-sm'>
			<div className='border-border bg-card text-primary rounded-3xl border p-6 shadow-2xl backdrop-blur-xl'>
				<div className='mb-4 flex items-center gap-2.5'>
					<span className='bg-brand/15 text-brand flex h-9 w-9 items-center justify-center rounded-full'>
						{state.kind === 'delete' ? <Trash2 className='h-4.5 w-4.5' /> : <Images className='h-4.5 w-4.5' />}
					</span>
					<h2 className='text-base font-semibold'>{title}</h2>
				</div>

				{state.kind === 'delete' ? (
					<p className='text-secondary text-sm leading-relaxed'>
						删除相册「{state.name}」？其中图片将移入默认相册，不会被删除。
					</p>
				) : (
					<>
						<input
							ref={inputRef}
							value={name}
							onChange={e => {
								setName(e.target.value)
								setError('')
							}}
							onKeyDown={e => {
								if (e.key === 'Enter') submit()
							}}
							placeholder='相册名称'
							maxLength={40}
							className='border-border bg-card text-primary placeholder:text-secondary/60 focus:border-brand w-full rounded-2xl border px-4 py-2.5 text-sm outline-none transition-colors'
						/>
						{error && <p className='mt-2 text-xs text-red-500'>{error}</p>}
					</>
				)}

				<div className='mt-6 flex gap-3'>
					<button
						type='button'
						onClick={onClose}
						className='border-border bg-card text-secondary hover:text-primary flex-1 rounded-full border px-4 py-2.5 text-sm transition-colors'>
						取消
					</button>
					<button
						type='button'
						onClick={submit}
						className={
							state.kind === 'delete'
								? 'flex-1 rounded-full bg-red-500 px-4 py-2.5 text-sm text-white transition-opacity hover:opacity-90'
								: 'brand-btn flex-1 justify-center rounded-full px-4 py-2.5 text-sm'
						}>
						{state.kind === 'delete' ? '删除' : '确定'}
					</button>
				</div>
			</div>
		</DialogModal>
	)
}
