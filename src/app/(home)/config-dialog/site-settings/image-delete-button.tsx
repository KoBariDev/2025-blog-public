'use client'

import { useState } from 'react'
import { Trash2, X } from 'lucide-react'
import { DialogModal } from '@/components/dialog-modal'

interface ImageDeleteButtonProps {
	/** 图片种类，如「首图」「背景图」 */
	label: string
	previewSrc: string
	/** 是否为当前正在使用的图片 */
	isCurrent: boolean
	/** 删除当前图片后的去向说明 */
	currentFallbackHint: string
	onConfirm: () => void
}

/**
 * 视觉素材删除按钮：常驻小叉（触摸设备没有 hover，不能只靠悬停显示），
 * 点击弹主题确认弹窗，确认后才移除；保存更改时同步删除仓库文件与配置引用。
 */
export function ImageDeleteButton({ label, previewSrc, isCurrent, currentFallbackHint, onConfirm }: ImageDeleteButtonProps) {
	const [confirmOpen, setConfirmOpen] = useState(false)

	return (
		<>
			<button
				type='button'
				onClick={e => {
					e.stopPropagation()
					setConfirmOpen(true)
				}}
				title={`删除${label}`}
				aria-label={`删除${label}`}
				className='absolute top-1.5 right-1.5 flex h-7 w-7 items-center justify-center rounded-full bg-black/55 text-white shadow-sm backdrop-blur-xs transition-colors hover:bg-red-500 active:bg-red-500'>
				<X className='h-4 w-4' />
			</button>

			<DialogModal open={confirmOpen} onClose={() => setConfirmOpen(false)} className='w-full max-w-sm'>
				<div className='border-border bg-card text-primary rounded-3xl border p-6 shadow-2xl backdrop-blur-xl'>
					<div className='mb-4 flex items-center gap-2.5'>
						<span className='flex h-9 w-9 items-center justify-center rounded-full bg-red-500/15 text-red-500'>
							<Trash2 className='h-4.5 w-4.5' />
						</span>
						<h2 className='text-base font-semibold'>删除{label}</h2>
					</div>

					<img src={previewSrc} alt={`${label}预览`} className='mb-4 h-36 w-full rounded-2xl object-cover' />

					<p className='text-secondary text-sm leading-relaxed'>
						确定删除这张{label}？保存更改后将从仓库中移除，不可恢复。
						{isCurrent && <span className='mt-1 block'>这是当前正在使用的{label}，{currentFallbackHint}</span>}
					</p>

					<div className='mt-6 flex gap-3'>
						<button
							type='button'
							onClick={() => setConfirmOpen(false)}
							className='border-border bg-card text-secondary hover:text-primary flex-1 rounded-full border px-4 py-2.5 text-sm transition-colors'>
							取消
						</button>
						<button
							type='button'
							onClick={() => {
								setConfirmOpen(false)
								onConfirm()
							}}
							className='flex-1 rounded-full bg-red-500 px-4 py-2.5 text-sm text-white transition-opacity hover:opacity-90'>
							删除
						</button>
					</div>
				</div>
			</DialogModal>
		</>
	)
}
