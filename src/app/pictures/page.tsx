'use client'

import { useState } from 'react'
import { toast } from 'sonner'
import { Images } from 'lucide-react'
import initialList from './list.json'
import { MasonryGallery } from './components/masonry-gallery'
import UploadDialog from './components/upload-dialog'
import AlbumDialog, { type AlbumDialogState } from './components/album-dialog'
import { pushPictures } from './services/push-pictures'
import type { ImageItem } from '../projects/components/image-upload-dialog'
import { useRouter } from 'next/navigation'
import { useEditPage } from '@/hooks/use-edit-page'
import { DEFAULT_ALBUM, normalizeList, type Album, type Picture } from './types'

export type { Album, Picture }
import { EditToolbar, EditToolbarActionButton } from '@/components/edit-toolbar'

const initialData = normalizeList(initialList)

export default function Page() {
	const [albums, setAlbums] = useState<Album[]>(initialData.albums)
	const [originalAlbums, setOriginalAlbums] = useState<Album[]>(initialData.albums)
	const [selectedAlbumId, setSelectedAlbumId] = useState<string>(initialData.albums[0]?.id ?? DEFAULT_ALBUM.id)
	const [pictures, setPictures] = useState<Picture[]>(initialData.pictures)
	const [originalPictures, setOriginalPictures] = useState<Picture[]>(initialData.pictures)
	const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false)
	const [albumDialog, setAlbumDialog] = useState<AlbumDialogState>(null)
	const [imageItems, setImageItems] = useState<Map<string, ImageItem>>(new Map())
	const router = useRouter()

	const { isEditMode, setIsEditMode, enterEditMode, isSaving, hideEditButton, keyInputRef, buttonText, handleSaveClick, handlePemChange } =
		useEditPage()

	const handleUploadSubmit = ({
		images,
		description,
		albumId,
		newAlbumName
	}: {
		images: ImageItem[]
		description: string
		albumId: string
		newAlbumName?: string
	}) => {
		const now = new Date().toISOString()

		if (images.length === 0) {
			toast.error('请至少选择一张图片')
			return
		}

		// 上传时新建相册：先建相册再归入，并切到该相册方便确认
		let targetAlbumId = albumId
		if (newAlbumName) {
			const album = { id: `album-${Date.now()}`, name: newAlbumName }
			setAlbums(prev => [...prev, album])
			targetAlbumId = album.id
		}
		setSelectedAlbumId(targetAlbumId)

		const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`
		const desc = description.trim() || undefined
		const imageUrls = images.map(imageItem => (imageItem.type === 'url' ? imageItem.url : imageItem.previewUrl))

		const newPicture: Picture = {
			id,
			uploadedAt: now,
			description: desc,
			images: imageUrls,
			albumId: targetAlbumId === DEFAULT_ALBUM.id ? undefined : targetAlbumId
		}

		const newMap = new Map(imageItems)
		images.forEach((imageItem, index) => {
			if (imageItem.type === 'file') {
				newMap.set(`${id}::${index}`, imageItem)
			}
		})

		setPictures(prev => [...prev, newPicture])
		setImageItems(newMap)
		setIsUploadDialogOpen(false)
	}

	const handleDeleteSingleImage = (pictureId: string, imageIndex: number | 'single') => {
		setPictures(prev => {
			return prev
				.map(picture => {
					if (picture.id !== pictureId) return picture

					if (imageIndex === 'single') {
						return null
					}

					if (picture.images && picture.images.length > 0) {
						const newImages = picture.images.filter((_, idx) => idx !== imageIndex)
						if (newImages.length === 0) {
							return null
						}
						return {
							...picture,
							images: newImages
						}
					}

					return picture
				})
				.filter((p): p is Picture => p !== null)
		})

		setImageItems(prev => {
			const next = new Map(prev)
			if (imageIndex === 'single') {
				for (const key of next.keys()) {
					if (key.startsWith(`${pictureId}::`)) {
						next.delete(key)
					}
				}
			} else {
				next.delete(`${pictureId}::${imageIndex}`)

				const keysToUpdate: Array<{ oldKey: string; newKey: string }> = []
				for (const key of next.keys()) {
					if (key.startsWith(`${pictureId}::`)) {
						const [, indexStr] = key.split('::')
						const oldIndex = Number(indexStr)
						if (!isNaN(oldIndex) && oldIndex > imageIndex) {
							keysToUpdate.push({
								oldKey: key,
								newKey: `${pictureId}::${oldIndex - 1}`
							})
						}
					}
				}

				for (const { oldKey, newKey } of keysToUpdate) {
					const value = next.get(oldKey)
					if (value) {
						next.set(newKey, value)
						next.delete(oldKey)
					}
				}
			}
			return next
		})
	}

	const handleUpdateDescription = (pictureId: string, description: string) => {
		setPictures(prev =>
			prev.map(picture => {
				if (picture.id !== pictureId) return picture
				return {
					...picture,
					description: description || undefined
				}
			})
		)
	}

	const persist = async () => {
		await pushPictures({ albums, pictures, imageItems })
		setOriginalAlbums(albums)
		setOriginalPictures(pictures)
		setImageItems(new Map())
	}

	const handleCancel = () => {
		setAlbums(originalAlbums)
		setPictures(originalPictures)
		setImageItems(new Map())
		setIsEditMode(false)
	}

	const albumOf = (picture: Picture) => picture.albumId ?? DEFAULT_ALBUM.id
	const visiblePictures = pictures.filter(p => albumOf(p) === selectedAlbumId)

	const handleAddAlbum = () => setAlbumDialog({ kind: 'create' })

	const handleRenameAlbum = () => {
		const album = albums.find(a => a.id === selectedAlbumId)
		if (album) setAlbumDialog({ kind: 'rename', albumId: album.id, name: album.name })
	}

	const handleDeleteAlbum = () => {
		const album = albums.find(a => a.id === selectedAlbumId)
		if (album && album.id !== DEFAULT_ALBUM.id) setAlbumDialog({ kind: 'delete', albumId: album.id, name: album.name })
	}

	const chipClass = (active: boolean) =>
		`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs whitespace-nowrap transition-all sm:px-3.5 ${active ? 'border-brand bg-brand text-white shadow-xs' : 'border-border bg-card text-secondary hover:text-primary backdrop-blur-md'}`

	const albumHeader = (
		<div className='pointer-events-auto order-3 mx-auto flex w-fit max-w-full flex-nowrap items-center justify-start gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:order-none lg:w-auto lg:justify-self-center lg:overflow-visible'>
			{albums.map(album => (
				<button key={album.id} type='button' onClick={() => setSelectedAlbumId(album.id)} className={chipClass(selectedAlbumId === album.id)}>
					<Images className='h-3.5 w-3.5 shrink-0' />
					{album.name}
				</button>
			))}
			{isEditMode && (
				<>
					<button type='button' onClick={handleAddAlbum} className={chipClass(false)}>
						＋ 新建相册
					</button>
					{(
						<button type='button' onClick={handleRenameAlbum} className={chipClass(false)}>
							改名
						</button>
					)}
					{selectedAlbumId !== DEFAULT_ALBUM.id && (
						<button type='button' onClick={handleDeleteAlbum} className={chipClass(false)}>
							删除相册
						</button>
					)}
				</>
			)}
		</div>
	)

	return (
		<>
			<input ref={keyInputRef} type='file' accept='.pem' className='hidden' onChange={handlePemChange} />

			<MasonryGallery
				header={albumHeader}
				pictures={visiblePictures}
				isEditMode={isEditMode}
				onDeleteSingle={handleDeleteSingleImage}
				onUpdateDescription={handleUpdateDescription}
			/>

			{visiblePictures.length === 0 && (
				<div className='text-secondary flex items-center justify-center pb-24 text-center text-sm'>
					{pictures.length === 0 ? '还没有上传图片，点击右上角「编辑」后即可开始上传。' : '这个相册还没有图片，编辑模式下上传将归入当前相册。'}
				</div>
			)}

			<EditToolbar
				isEditMode={isEditMode}
				isSaving={isSaving}
				hideEditButton={hideEditButton}
				buttonText={buttonText}
				onEdit={enterEditMode}
				onCancel={handleCancel}
				onSave={() => handleSaveClick(persist)}
				editButtonClassName='bg-white/60'
				leadingEditActions={
					<EditToolbarActionButton
						onClick={() => router.push('/image-toolbox')}
						label='压缩工具'
						className='bg-blue-50 px-4 text-blue-700'
					/>
				}
				extraEditActions={<EditToolbarActionButton onClick={() => setIsUploadDialogOpen(true)} label='上传' />}
			/>

			<AlbumDialog
				state={albumDialog}
				existingNames={albums.map(a => a.name)}
				onClose={() => setAlbumDialog(null)}
				onCreate={name => {
					const album = { id: `album-${Date.now()}`, name }
					setAlbums(prev => [...prev, album])
					setSelectedAlbumId(album.id)
				}}
				onRename={(albumId, name) => setAlbums(prev => prev.map(a => (a.id === albumId ? { ...a, name } : a)))}
				onDelete={albumId => {
					// 删除相册连同其中照片一并删除（保存后生效，取消编辑可恢复）
					const removedIds = new Set(pictures.filter(p => albumOf(p) === albumId).map(p => p.id))
					setPictures(prev => prev.filter(p => albumOf(p) !== albumId))
					setImageItems(prev => new Map([...prev].filter(([id]) => !removedIds.has(id))))
					setAlbums(prev => prev.filter(a => a.id !== albumId))
					setSelectedAlbumId(DEFAULT_ALBUM.id)
				}}
			/>

			{isUploadDialogOpen && (
				<UploadDialog albums={albums} defaultAlbumId={selectedAlbumId} onClose={() => setIsUploadDialogOpen(false)} onSubmit={handleUploadSubmit} />
			)}
		</>
	)
}
