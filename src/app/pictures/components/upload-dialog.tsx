'use client'

import { useState, useRef } from 'react'
import { toast } from 'sonner'
import { FolderPlus, Plus } from 'lucide-react'
import { DialogModal } from '@/components/dialog-modal'
import { Select } from '@/components/select'
import type { Album } from '../types'
import type { ImageItem } from '../../projects/components/image-upload-dialog'

interface UploadDialogProps {
	albums: Album[]
	defaultAlbumId: string
	onClose: () => void
	onSubmit: (payload: { images: ImageItem[]; description: string; albumId: string; newAlbumName?: string }) => void
}

export default function UploadDialog({ albums, defaultAlbumId, onClose, onSubmit }: UploadDialogProps) {
	const [description, setDescription] = useState('')
	const [images, setImages] = useState<ImageItem[]>([])
	const [albumId, setAlbumId] = useState(defaultAlbumId)
	const [isCreatingAlbum, setIsCreatingAlbum] = useState(false)
	const [newAlbumName, setNewAlbumName] = useState('')
	const fileInputRef = useRef<HTMLInputElement>(null)

	const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
		const files = Array.from(e.target.files || [])
		if (files.length === 0) return

		const nextImages: ImageItem[] = []

		for (const file of files) {
			if (!file.type.startsWith('image/')) {
				toast.error('请选择图片文件')
				return
			}

			const previewUrl = URL.createObjectURL(file)
			nextImages.push({
				type: 'file',
				file,
				previewUrl
			})
		}

		setImages(nextImages)
	}

	const handleSubmit = () => {
		if (images.length === 0) {
			toast.error('请至少选择一张图片')
			return
		}

		const trimmedName = newAlbumName.trim()
		if (isCreatingAlbum && !trimmedName) {
			toast.error('请输入新相册名称')
			return
		}

		onSubmit({
			images,
			description,
			albumId,
			newAlbumName: isCreatingAlbum ? trimmedName : undefined
		})

		setImages([])
		setDescription('')
		setIsCreatingAlbum(false)
		setNewAlbumName('')
		onClose()
	}

	const handleClose = () => {
		images.forEach(image => {
			if (image.type === 'file') {
				URL.revokeObjectURL(image.previewUrl)
			}
		})
		setImages([])
		setDescription('')
		setIsCreatingAlbum(false)
		setNewAlbumName('')
		onClose()
	}

	return (
		<DialogModal open onClose={handleClose} className='card w-md max-sm:w-full'>
			<div className='space-y-4'>
				<h2 className='text-xl font-bold'>上传图片</h2>

				<div>
					<label className='text-secondary mb-2 block text-sm font-medium'>选择图片（可多选）</label>
					<input ref={fileInputRef} type='file' accept='image/*' multiple className='hidden' onChange={handleFileSelect} />

					{images.length === 0 ? (
						<div
							onClick={() => fileInputRef.current?.click()}
							className='flex h-32 cursor-pointer items-center justify-center rounded-xl border border-dashed border-border bg-card transition-colors hover:border-brand hover:bg-brand/10'>
							<div className='text-center'>
								<Plus className='text-secondary mx-auto mb-1 h-8 w-8' />
								<p className='text-secondary text-xs'>点击选择图片</p>
							</div>
						</div>
					) : (
						<>
							<div className='relative flex h-40 items-center justify-center overflow-visible rounded-xl bg-card'>
								{images.slice(0, 3).map((image, index) =>
									image.type === 'file' ? (
										<div
											key={index}
											className={`absolute h-32 w-44 overflow-hidden rounded-xl border-4 border-border bg-card shadow-xl transition-transform ${
												index === 0 ? '-left-4 -translate-y-2 -rotate-6' : index === 1 ? 'z-20 rotate-1' : 'right-0 translate-y-2 rotate-6'
											}`}>
											<img src={image.previewUrl} alt={`preview-${index}`} className='h-full w-full object-cover' />
										</div>
									) : null
								)}

								{images.length > 3 && (
									<div className='absolute right-4 -bottom-2 rounded-full bg-black/70 px-3 py-1 text-xs text-white shadow-lg'>共 {images.length} 张</div>
								)}
							</div>

							<div className='mt-3 flex items-center justify-between'>
								<span className='text-secondary text-xs'>已选择 {images.length} 张图片</span>
								<button
									type='button'
									onClick={() => fileInputRef.current?.click()}
									className='rounded-lg border border-border bg-card px-3 py-1.5 text-xs transition-colors hover:border-brand hover:bg-brand/10'>
									继续添加
								</button>
							</div>
						</>
					)}
				</div>

				<div>
					<label className='text-secondary mb-2 block text-sm font-medium'>归入相册</label>
					{isCreatingAlbum ? (
						<div className='flex items-center gap-2'>
							<input
								autoFocus
								value={newAlbumName}
								onChange={e => setNewAlbumName(e.target.value)}
								placeholder='新相册名称'
								className='min-w-0 flex-1 rounded-xl border border-border bg-card px-3 py-2 text-sm focus:border-brand focus:outline-none'
							/>
							<button
								type='button'
								onClick={() => setIsCreatingAlbum(false)}
								className='shrink-0 rounded-lg border border-border bg-card px-3 py-2 text-xs transition-colors hover:border-brand hover:bg-brand/10'>
								取消新建
							</button>
						</div>
					) : (
						<div className='flex items-center gap-2'>
							<Select
								value={albumId}
								onChange={setAlbumId}
								options={albums.map(album => ({ value: album.id, label: album.name }))}
								className='min-w-0 flex-1'
							/>
							<button
								type='button'
								onClick={() => setIsCreatingAlbum(true)}
								className='flex shrink-0 items-center gap-1 rounded-lg border border-border bg-card px-3 py-2 text-xs transition-colors hover:border-brand hover:bg-brand/10'>
								<FolderPlus className='h-3.5 w-3.5' />
								新建相册
							</button>
						</div>
					)}
				</div>

				<div>
					<label className='text-secondary mb-2 block text-sm font-medium'>描述（可选，应用于本次所有图片）</label>
					<textarea
						value={description}
						onChange={e => setDescription(e.target.value)}
						placeholder='这组图片的说明...'
						className='w-full rounded-md border border-border bg-card px-3 py-2 text-sm focus:border-brand focus:outline-none'
						rows={3}
					/>
				</div>

				<div className='mt-4 flex gap-3'>
					<button
						type='button'
						onClick={handleClose}
						className='flex-1 rounded-lg border border-border bg-card px-4 py-2 text-sm transition-colors hover:border-brand hover:bg-brand/10'>
						取消
					</button>
					<button type='button' onClick={handleSubmit} className='brand-btn flex-1 justify-center px-4'>
						确认上传
					</button>
				</div>
			</div>
		</DialogModal>
	)
}
